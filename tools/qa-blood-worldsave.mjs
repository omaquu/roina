// Run only the packaged single-file player. Drive exact ticks, reload at
// the far portal, then compare the raw file to the Linux save byte for byte.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
import sharp from "sharp";

const game = pathToFileURL("dist-web/frontier-partition.html").href;
const file = "roina-world-v1-frontier-partition-731-0.bin";
const browser = await chromium.launch({
  args: ["--enable-unsafe-swiftshader"],
});
const errors = [];

try {
  const page = await browser.newPage({
    offline: true,
    viewport: { width: 640, height: 360 },
  });
  page.on("pageerror", (e) => errors.push(e.message));
  page.setDefaultTimeout(60000);
  await page.addInitScript(() => {
    window.requestAnimationFrame = (fn) => {
      window.draw = fn;
      return 1;
    };
    window.now = 0;
    window.reads = window.writes = 0;
    const { getItem, setItem } = Storage.prototype;
    Storage.prototype.getItem = function (key) {
      window.reads++;
      return getItem.call(this, key);
    };
    Storage.prototype.setItem = function (key, value) {
      window.writes++;
      if (window.deny) throw Error("No quota");
      setItem.call(this, key, value);
    };
    window.packet = (key) => getItem.call(localStorage, key);
  });
  async function open(query = "profile") {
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
  async function step(n = 0, keys = "") {
    for (const key of keys) await page.keyboard.down(key);
    const state = await page.evaluate(
      ({ n, file }) => {
        draw((now += n * (1000 / 60)));
        if (document.body.dataset.state !== "running")
          throw Error(document.querySelector("#status").textContent);
        const rows = roinaProfile.rows;
        return {
          fields: rows.findLast((r) => r.type === "frontier"),
          patrol: rows.findLast((r) => r.type === "partition"),
          bytes: packet(file),
          reads,
          writes,
        };
      },
      { n, file },
    );
    for (const key of keys) await page.keyboard.up(key);
    return state;
  }
  await open();
  assert.equal((await step()).bytes, null);
  const home = await step(1);
  assert.equal(home.fields.saved, 1);
  assert.equal(home.writes, 1);
  const far = await step(1, "ad");
  assert.equal(far.patrol.lit, 2);
  assert.equal(far.reads, 1);
  assert.equal(far.writes, 2);
  const linux = await readFile("checks/worldsave.bin");
  assert.deepEqual(Buffer.from(far.bytes, "base64"), linux);
  await open();
  const resumed = await step();
  assert.equal(resumed.writes, 0);
  assert.equal(resumed.fields.x, "9007199254740993");
  assert.equal(resumed.fields.z, "-9007199254740995");
  assert.equal(resumed.fields.digest, far.fields.digest);
  assert.equal(resumed.patrol.tick, far.patrol.tick);
  assert.equal(resumed.patrol.sum_mm, far.patrol.sum_mm);
  assert.equal((await step(7)).writes, 0);
  const back = await step(1, "ad");
  assert.equal(back.fields.x, "0");
  assert.equal(back.fields.saved, 1);
  assert.equal(back.patrol.lit, 2);
  assert.equal(back.patrol.x_mm, 12000 + 9 * 53);
  await open("benchmark");
  assert.deepEqual(
    await page.evaluate(() => {
      for (let i = 0; i < 96; i++) draw((i * 1000) / 60);
      return [document.body.dataset.state, reads, writes];
    }),
    ["complete", 0, 0],
  );
  assert.equal(await page.evaluate((file) => packet(file), file), back.bytes);
  await open("profile&slot=15");
  const secondFile = file.replace("-0.bin", "-15.bin");
  assert.equal((await step()).fields.saved, 0);
  assert.equal((await step(1)).writes, 1);
  const secondBytes = await page.evaluate((name) => packet(name), secondFile);
  assert.equal(Buffer.from(secondBytes, "base64").readUInt32LE(16), 15);
  for (const bad of ["16", "01", "0&slot=1"]) {
    await open("profile&slot=" + bad);
    assert.equal((await step()).reads, 0);
    const attempt = await step(1);
    assert.equal(attempt.writes, 0);
    assert.equal(attempt.bytes, back.bytes);
  }
  assert.equal(
    await page.evaluate((name) => packet(name), secondFile),
    secondBytes,
  );
  // A denied write keeps the previous good save and suppresses retries.
  await open();
  assert.equal((await step()).fields.digest, back.fields.digest);
  await page.evaluate(() => {
    window.deny = true;
  });
  assert.equal((await step(1, "ad")).writes, 1);
  const reset = await step(1, "r");
  assert.equal(reset.bytes, back.bytes);
  assert.equal(reset.writes, 1);
  const broken = back.bytes.slice(0, -4);
  await page.evaluate(
    ([key, data]) => {
      window.deny = false;
      localStorage.setItem(key, data);
    },
    [file, broken],
  );
  await open();
  assert.equal((await step()).fields.saved, 0);
  assert.equal((await step(1)).writes, 0);
  assert.equal((await step(1, "r")).bytes, broken);
  assert.equal((await step(1, "ad")).writes, 0);
  await page.evaluate(
    ([key, data]) => localStorage.setItem(key, data),
    [file, far.bytes],
  );
  await open();
  assert.equal((await step()).fields.x, far.fields.x);
  const returned = await step(1, "r");
  assert.equal(returned.fields.x, "0");
  assert.equal(returned.patrol.lit, 2);
  assert.equal(returned.fields.saved, 1);
  await step();
  // Separate taps latched within one frame must not erase the world.
  await page.keyboard.press("c");
  await page.keyboard.press("r");
  assert.equal((await step()).patrol.lit, 2);
  await step();
  await page.keyboard.down("c");
  await step();
  const fresh = await step(1, "r");
  await page.keyboard.up("c");
  assert.equal(fresh.fields.saved, 0);
  assert.equal(fresh.patrol.lit, 0);
  await open();
  assert.equal((await step()).fields.saved, 0);
  assert.equal((await step(1)).writes, 1);
  // At 320 px the map is hidden. The left panel must still show the
  // selected slot (gold at right) or the storage warning (gold at left).
  await page.setViewportSize({ width: 320, height: 568 });
  async function compactStatus(slot) {
    await open("profile&touch=1&slot=" + slot);
    await step();
    await step(1);
    const pixels = await page.screenshot({
      clip: { x: 50, y: 34, width: 125, height: 12 },
    });
    const rgb = await sharp(pixels).removeAlpha().raw().toBuffer();
    let left = 0;
    let right = 0;
    for (let i = 0; i < rgb.length; i += 3) {
      if (rgb[i] > 225 && rgb[i + 1] > 150 && rgb[i + 2] < 145) {
        if ((i / 3) % 125 < 75) left++;
        else right++;
      }
    }
    return [left > 30, right > 30];
  }
  assert.deepEqual(await compactStatus(15), [false, true]);
  assert.deepEqual(await compactStatus(16), [true, false]);
  assert.deepEqual(errors, []);
  console.log(
    "World save matched Linux bytes. Browser reload restored far keys, patrols and pickups. Replays bypassed storage and failed slots stayed locked.",
  );
} finally {
  await browser.close();
}
