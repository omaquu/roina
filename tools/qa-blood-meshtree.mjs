// Isolated WebGL readback. The game has no visibility queries or readbacks.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

const url = pathToFileURL(process.argv[2]).href;
const native = (await readFile(process.argv[3], "utf8"))
  .trim()
  .split("\n")
  .map(JSON.parse);
const pages = JSON.parse(await readFile(process.argv[4], "utf8"));
const browser = await chromium.launch({
  args: ["--enable-unsafe-swiftshader"],
});
const errors = [];
const rows = (items, type) => items.filter((r) => r.type === type);
async function open(suffix) {
  const page = await browser.newPage({
    offline: true,
    viewport: { width: 640, height: 360 },
  });
  page.setDefaultTimeout(90000);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (!r.url().startsWith(url)) errors.push(r.url());
  });
  await page.addInitScript(() => {
    const proto = WebGL2RenderingContext.prototype;
    const get = proto.getExtension;
    proto.getExtension = function (name) {
      return name === "WEBGL_multi_draw" ? null : get.call(this, name);
    };
    const draw = proto.drawElements;
    window.ranges = [];
    proto.drawElements = function (mode, count, type, offset) {
      if (mode !== this.TRIANGLES || type !== this.UNSIGNED_SHORT)
        throw Error("Unexpected geometry bank");
      const data = new Uint16Array(count);
      this.getBufferSubData(this.ELEMENT_ARRAY_BUFFER, offset, data);
      window.ranges.push([...data]);
      if (window.ranges.length > 4096) throw Error("Unexpected draw count");
      return draw.call(this, mode, count, type, offset);
    };
  });
  await page.goto(url + suffix);
  await page.waitForFunction(
    () =>
      window.roina ||
      ["error", "complete"].includes(document.body.dataset.state),
  );
  assert.notEqual(
    await page.getAttribute("body", "data-state"),
    "error",
    await page.textContent("#status"),
  );
  return page;
}

try {
  const bench = await open("?qa&benchmark");
  await bench.waitForFunction(() =>
    ["complete", "error"].includes(document.body.dataset.state),
  );
  const web = await bench.evaluate(() => roinaProfile.rows);
  const cuts = rows(web, "meshtree");
  assert.equal(cuts.length, 96);
  assert.deepEqual(cuts, rows(native, "meshtree"));
  assert.deepEqual(rows(web, "result"), rows(native, "result"));
  assert.equal(rows(web, "result").length, 1);
  const counts = new Set(cuts.map((r) => r.triangles));
  for (const n of [850, 1114, 1400])
    assert.ok(counts.has(n), "Missing tier " + n);
  assert.ok(cuts.some((r) => r.triangles > 1114 && r.triangles < 1400));
  const expected = cuts.flatMap((r) => r.ids.map((id) => pages[id]));
  const actual = await bench.evaluate(() => window.ranges);
  assert.equal(actual.length, expected.length);
  for (let i = 0; i < actual.length; i++)
    assert.deepEqual(actual[i], expected[i]);
  await bench.close();

  const game = await open("?qa");
  await game.waitForFunction(() => window.ranges.length > 0);
  // Exclude the HUD to verify that the geometry itself changes.
  const snapshot = () => game.screenshot({
    clip: { x: 220, y: 56, width: 200, height: 250 },
  });
  const initial = await snapshot();
  await game.keyboard.press("c");
  // Wait through two frames with the key released so the next edge is distinct.
  await game.waitForFunction(() =>
    window.ranges.slice(-3).every((ids) => ids.length === 850 * 3),
  );
  const coarse = await snapshot();
  assert.ok(!coarse.equals(initial));
  await game.keyboard.press("c");
  await game.waitForFunction(
    () =>
      window.ranges.length >= 13 &&
      window.ranges.slice(-13).reduce((n, ids) => n + ids.length, 0) ===
        1336 * 3,
  );
  const mixed = await game.evaluate(() => window.ranges.slice(-13));
  assert.deepEqual(mixed, [pages[1], ...pages.slice(9)]);
  const detail = await snapshot();
  assert.ok(!detail.equals(initial) && !detail.equals(coarse));
  const loss = await game.locator("#screen").evaluate((c) => {
    const ext = c.getContext("webgl2").getExtension("WEBGL_lose_context");
    ext?.loseContext();
    return !!ext;
  });
  assert.ok(loss);
  await game.waitForSelector('body[data-state="error"] #restart');
  assert.match(await game.textContent("#status"), /context.*lost/i);
  await game.evaluate(() => {
    window.ranges.length = 0;
  });
  await game.click("#restart");
  await game.waitForFunction(
    () => document.body.dataset.state === "running" && window.ranges.length > 0,
  );
  assert.deepEqual(
    await game.evaluate(() => window.ranges.slice(0, 4)),
    pages.slice(1, 5),
  );
  assert.ok((await snapshot()).equals(initial), "Device restart changed geometry");
  assert.deepEqual(errors, []);
  console.log(
    "96 matching selections and",
    actual.reduce((sum, ids) => sum + ids.length, 0),
    "WebGL indices. Withheld leaf and device restart passed.",
  );
} finally {
  await browser.close();
}
