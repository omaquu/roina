// Run the actual uploaded corridor meshes, then travel far enough to reuse
// every slot. Only the frame clock is manual. Inputs go through the keyboard.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

const game = pathToFileURL("dist-web/valley.html").href;
const native = (await readFile("checks/valley.jsonl", "utf8"))
  .trim()
  .split("\n")
  .map((line) => JSON.parse(line));
const browser = await chromium.launch({
  args: ["--enable-unsafe-swiftshader"],
});
const errors = [];

async function open(mode) {
  const page = await browser.newPage({
    offline: true,
    viewport: { width: 640, height: 360 },
  });
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (!r.url().startsWith(game + "?") && !r.url().startsWith("blob:"))
      errors.push(r.url());
  });
  page.setDefaultTimeout(90000);
  await page.addInitScript(() => {
    window.requestAnimationFrame = (fn) => {
      window.renderValley = fn;
      return 1;
    };
  });
  await page.goto(game + "?qa&" + mode);
  await page.waitForFunction(
    () => ["running", "error"].includes(document.body.dataset.state),
    null,
    { polling: 25 },
  );
  assert.equal(
    await page.getAttribute("body", "data-state"),
    "running",
    await page.textContent("#status"),
  );
  return page;
}

const workload = (rows) =>
  rows
    .filter((r) => r.type === "frame")
    .map(
      ({ frame, ticks, steps, jobs, buffered_bytes, upload_bytes, draws }) => [
        frame,
        ticks,
        steps,
        jobs,
        buffered_bytes,
        upload_bytes,
        draws,
      ],
    );
try {
  const replay = await open("benchmark");
  const web = await replay.evaluate(() => {
    for (let i = 0; i < 96; i++) renderValley((i * 1000) / 60);
    return roinaProfile.rows;
  });
  assert.equal(web.at(-1).type, "result");
  assert.deepEqual(web.at(-1), native.at(-1));
  assert.equal(workload(web).length, 96);
  assert.deepEqual(workload(web), workload(native));
  await replay.close();

  const page = await open("profile");
  let time = 0;
  async function step(n = 1) {
    const report = await page.evaluate(
      ({ time, n }) => {
        for (let i = 0; i < n; i++) renderValley(time + i * 250);
        return {
          distance: roina.metric(),
          rows: roinaProfile.rows.filter((r) => r.type === "frame").slice(-n),
        };
      },
      { time, n },
    );
    time += n * 250;
    assert.equal(report.rows.length, n);
    return report;
  }
  assert.equal((await step()).rows[0].jobs, 6);
  await page.screenshot({ path: "checks/valley-web.png" });
  const travel = async (key, expected) => {
    await page.keyboard.down(key);
    const { distance, rows } = await step(84);
    await page.keyboard.up(key);
    assert.ok(
      Math.abs(distance - expected) < 0.00001,
      "unexpected journey distance " + distance,
    );
    assert.equal(rows.filter((r) => r.jobs === 1).length, 7);
    for (const row of rows) {
      assert.ok(row.jobs === 0 || row.jobs === 1);
      assert.equal(row.buffered_bytes > 0, row.jobs === 1);
      assert.ok(row.upload_bytes >= row.buffered_bytes);
    }
  };
  await travel("w", 226.8);
  await travel("s", 0);
  await page.keyboard.down("s");
  const previous = await step();
  await page.keyboard.up("s");
  assert.ok(previous.distance < 0);
  assert.equal(previous.rows[0].jobs, 1);
  await page.keyboard.press("r");
  const reset = await step();
  assert.equal(reset.distance, 0);
  assert.equal(reset.rows[0].jobs, 6);
  await page.close();
  assert.deepEqual(errors, []);
  console.log(
    "Valley matched 96 native frames, 14 sector replacements, signed travel and reset",
  );
} finally {
  await browser.close();
}
