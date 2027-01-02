// Feed the real keyboard/touch controls and compare the unmodified Blood
// replay to the packaged native trace. Only the frame clock is manual.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

const game = pathToFileURL("dist-web/city.html").href;
const native = (await readFile("checks/city.jsonl", "utf8"))
  .trim()
  .split("\n")
  .map((row) => JSON.parse(row));
const browser = await chromium.launch({
  args: ["--enable-unsafe-swiftshader"],
});
const errors = [];
const file = "roina-city-v1-city-1079.bin";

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
  const page = await browser.newPage({
    offline: true,
    hasTouch: true,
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
      window.renderCity = fn;
      return 1;
    };
    window.tick = 0;
  });
  async function open(query) {
    await page.goto(game + "?qa&" + query);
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
  }
  async function step(n = 1) {
    return await page.evaluate((n) => {
      for (let i = 0; i < n; i++) renderCity(tick++ * 250);
      return {
        marks: roina.metric(),
        rows: window.roinaProfile?.rows
          .filter((r) => r.type === "frame")
          .slice(-n),
      };
    }, n);
  }
  async function toggle(expected) {
    await page.keyboard.down("a");
    await page.keyboard.down("d");
    assert.equal((await step(3)).marks, expected);
    await page.keyboard.up("a");
    await page.keyboard.up("d");
    await step();
  }
  async function drive(key, n) {
    await page.keyboard.down(key);
    const { rows } = await step(n);
    await page.keyboard.up(key);
    const stop = await step(5);
    assert.equal(stop.marks, 1);
    const trip = rows.concat(stop.rows);
    assert.equal(trip.filter((r) => r.jobs === 5).length, 6);
    for (const r of trip) {
      assert.ok(r.jobs === 0 || r.jobs === 5);
      assert.equal(r.buffered_bytes > 0, r.jobs > 0);
      assert.ok(r.upload_bytes >= r.buffered_bytes);
    }
  }

  await open("profile&touch=0");
  assert.equal((await step()).rows[0].jobs, 25);
  await toggle(1);
  const bytes = await page.evaluate(
    (file) => atob(localStorage.getItem(file)).length,
    file,
  );
  assert.equal(bytes, 536);
  await drive("w", 24);
  await drive("s", 24);
  await drive("a", 26);
  await drive("d", 26);
  await toggle(0); // Same key after completely evicting the first window twice.
  await toggle(1);
  await page.keyboard.press("r");
  assert.equal((await step()).marks, 1);

  // The benchmark ignores the actual persisted edit.
  await open("benchmark");
  const web = await page.evaluate(() => {
    for (let i = 0; i < 96; i++) renderCity((i * 1000) / 60);
    return roinaProfile.rows;
  });
  assert.equal(web.at(-1).type, "result");
  assert.deepEqual(web.at(-1), native.at(-1));
  assert.equal(workload(web).length, 96);
  assert.deepEqual(workload(web), workload(native));

  await page.setViewportSize({ width: 390, height: 844 });
  await open("touch=1");
  assert.equal((await step()).marks, 1);
  const session = await page.context().newCDPSession(page);
  const touches = await page.locator(".steer button").evaluateAll((buttons) =>
    buttons.map((b, id) => {
      const r = b.getBoundingClientRect();
      return { id: id + 1, x: r.x + r.width / 2, y: r.y + r.height / 2 };
    }),
  );
  const contact = (type, touchPoints) =>
    session.send("Input.dispatchTouchEvent", { type, touchPoints });
  await contact("touchStart", touches);
  assert.equal((await step(3)).marks, 0);
  await contact("touchEnd", []);
  await step();
  await page.screenshot({ path: "checks/city-mobile.png" });

  // A malformed save stays untouched, even after an in-memory edit.
  await page.evaluate((file) => localStorage.setItem(file, "damaged"), file);
  await open("touch=0");
  assert.equal((await step()).marks, 0);
  await toggle(1);
  assert.equal(
    await page.evaluate((file) => localStorage.getItem(file), file),
    "damaged",
  );
  assert.deepEqual(errors, []);
  console.log(
    "City matched 96 native frames, 24 strip replacements, reset, reload, touch and corrupt storage",
  );
} finally {
  await browser.close();
}
