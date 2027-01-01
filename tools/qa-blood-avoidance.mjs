// Exercise the packaged HTML offline. All movement and rendering stay in Blood.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

const browser = await chromium.launch({
  args: ["--enable-unsafe-swiftshader"],
});
const errors = [];
const url = pathToFileURL("dist-web/yieldway.html").href;

async function open(query, live = false) {
  const page = await browser.newPage({
    offline: true,
    viewport: { width: 960, height: 540 },
  });
  page.setDefaultTimeout(120000);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (!r.url().startsWith(url) && !r.url().startsWith("blob:"))
      errors.push(r.url());
  });
  if (live) {
    await page.addInitScript(() => {
      window.requestAnimationFrame = (fn) => {
        window.drawYieldway = fn;
        return 1;
      };
    });
  }
  await page.goto(url + query);
  return page;
}

try {
  await mkdir("checks/profiles", { recursive: true });
  const page = await open("?qa&benchmark");
  await page.waitForFunction(
    () => ["complete", "error"].includes(document.body.dataset.state),
    null,
    { polling: 50 },
  );
  assert.equal(
    await page.getAttribute("body", "data-state"),
    "complete",
    await page.textContent("#status"),
  );
  const rows = await page.evaluate(() => roinaProfile.rows);
  await page.close();
  assert.equal(rows.at(-1).type, "result");
  assert.equal(rows.filter((r) => r.type === "avoidance").length, 96);
  await writeFile(
    "checks/profiles/yieldway-web.jsonl",
    rows.map((r) => JSON.stringify(r)).join("\n") + "\n",
  );

  const live = await open("?qa&profile", true);
  await live.waitForFunction(() => !!window.roina, null, { polling: 20 });
  const at = (frame) =>
    live.evaluate((t) => {
      window.drawYieldway((t * 1000) / 60);
      return window.roinaProfile?.rows.findLast((r) => r.type === "avoidance");
    }, frame);
  const start = await at(0);
  await live.keyboard.down("s");
  const detour = await at(12);
  await live.keyboard.up("s");
  assert.deepEqual([detour.tick, detour.lane], [12, -6000]);
  const crossing = await at(24);
  assert.ok(crossing.total > 0);
  await live.keyboard.down("p");
  assert.deepEqual(await at(25), crossing);
  await live.keyboard.up("p");
  await live.keyboard.down("c");
  const close = await at(26);
  assert.deepEqual(close.pos, crossing.pos);
  assert.ok(close.drawn < crossing.drawn);
  await live.keyboard.up("c");
  await live.keyboard.down("p");
  await at(27);
  await live.keyboard.up("p");
  for (let t = 39; t < 151; t += 12) await at(t);
  const end = await at(151);
  assert.deepEqual([end.tick, end.arrived, end.pos[0]], [149, 20, [7200, 0]]);
  assert.ok(end.drawn < 20);
  await live.keyboard.down("r");
  assert.deepEqual(await at(152), start);
  await live.keyboard.up("r");
  await live.goto(url + "?qa");
  await live.waitForFunction(() => !!window.roina, null, { polling: 20 });
  await at(0);
  await live.keyboard.down("s");
  await at(12);
  await live.keyboard.up("s");
  await at(24);
  await live.screenshot({ path: "checks/yieldway.png" });
  await live.close();
  assert.deepEqual(errors, []);
  console.log(
    "Yieldway offline playback, alternate route and camera controls passed",
  );
} finally {
  await browser.close();
}
