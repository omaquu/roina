// Offline playback and shader checks on the actual one-file Spectrum export.
import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
import sharp from "sharp";

const effects = JSON.parse(await readFile("native/api/effects.json", "utf8"));
const url = pathToFileURL("dist-web/spectrum.html").href;
const native = (await readFile("checks/spectrum.jsonl", "utf8"))
  .trim()
  .split("\n")
  .map(JSON.parse);
const browser = await chromium.launch({
  args: ["--enable-unsafe-swiftshader"],
});
const errors = [];
async function open(replay) {
  const page = await browser.newPage({
    offline: true,
    viewport: { width: 640, height: 360 },
  });
  page.setDefaultTimeout(90000);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (!r.url().startsWith(url)) errors.push(r.url());
  });
  if (!replay)
    await page.addInitScript(() => {
      window.requestAnimationFrame = (fn) => {
        window.advanceGame = fn;
        return 7;
      };
    });
  await page.goto(url + (replay ? "?qa&benchmark" : "?qa"));
  await page.waitForFunction(
    () =>
      window.roina ||
      ["error", "complete"].includes(document.body.dataset.state),
    null,
    { polling: 100 },
  );
  assert.notEqual(
    await page.getAttribute("body", "data-state"),
    "error",
    await page.textContent("#status"),
  );
  return page;
}
const frames = (rows) =>
  rows
    .filter((r) => r.type === "frame")
    .map((r) => [r.ticks, r.draws, r.upload_bytes]);
try {
  const replay = await open(true);
  await replay.waitForFunction(() =>
    ["complete", "error"].includes(document.body.dataset.state),
  );
  const rows = await replay.evaluate(() => roinaProfile.rows);
  assert.equal(frames(rows).length, 96);
  assert.deepEqual(frames(rows), frames(native));
  assert.equal(rows.at(-1).type, "result");
  assert.deepEqual(rows.at(-1), native.at(-1));
  assert.ok(
    (await replay.textContent("main")).includes("Copyright (c) 2026 csdjk"),
  );
  assert.ok(
    (await replay.textContent("main")).includes("Copyright (c) 2026 dxu"),
  );
  await replay.close();

  const game = await open(false);
  const advance = async (n, key) => {
    if (key) await game.keyboard.down(key);
    const metric = await game.evaluate((n) => {
      for (let i = 0; i < n; i++) {
        window.advanceGame((window.nowMs = (window.nowMs ?? 0) + 1000 / 60));
        if (document.body.dataset.state !== "running")
          throw Error(document.querySelector("#status").textContent);
      }
      return roina.metric();
    }, n);
    if (key) await game.keyboard.up(key);
    return metric;
  };
  const initial = await advance(3);
  assert.equal(initial, 1085);
  assert.equal(await game.evaluate(() => roina.test()), 1);
  const pictures = [];
  const unique = new Set();
  for (let slot = 1; slot <= effects.length; slot++) {
    if (slot > 1) {
      await advance(2, "d");
      await advance(2);
    }
    const metric = await game.evaluate(() => roina.metric());
    assert.equal(metric, slot * 1000 + 85);
    const frame = await game.screenshot();
    if (slot === 1) await sharp(frame).png().toFile("checks/spectrum.png");
    const region = (frame) =>
      sharp(frame)
        .extract({ left: 80, top: 52, width: 480, height: 264 })
        .removeAlpha()
        .raw()
        .toBuffer();
    const centre = await region(frame);
    if (effects[slot - 1].category === "wobble") {
      await advance(6);
      const later = await region(await game.screenshot());
      assert.ok(!centre.equals(later), "Frozen scene in gallery slot " + slot);
    }
    let lo = 765,
      hi = 0;
    for (let i = 0; i < centre.length; i += 3) {
      const light = centre[i] + centre[i + 1] + centre[i + 2];
      lo = Math.min(lo, light);
      hi = Math.max(hi, light);
    }
    assert.ok(hi - lo > 25, "Flat image in gallery slot " + slot);
    unique.add(createHash("sha256").update(centre).digest("hex"));
    pictures.push({
      input: await sharp(frame).resize(320, 180).png().toBuffer(),
      left: ((slot - 1) % 6) * 320,
      top: Math.floor((slot - 1) / 6) * 180,
    });
  }
  assert.equal(unique.size, effects.length);
  await sharp({
    create: {
      width: 1920,
      height: Math.ceil(effects.length / 6) * 180,
      channels: 3,
      background: "#0b1020",
    },
  })
    .composite(pictures)
    .png()
    .toFile("checks/spectrum-all.png");
  assert.equal(await advance(2, "d"), initial);
  await advance(2);
  assert.ok((await advance(5, "s")) < initial);
  await game.keyboard.press("r");
  assert.equal(await advance(2), initial);
  await game.keyboard.press("c");
  await advance(2);
  await game.keyboard.press("c");
  await advance(2);
  const split = await sharp(await game.screenshot())
    .removeAlpha()
    .raw()
    .toBuffer();
  const pivot = (180 * 640 + 321) * 3;
  assert.ok(
    split[pivot] > 180 && split[pivot + 1] > 140,
    "Missing comparison divider",
  );
  await game.keyboard.press("p");
  const frozen = await advance(2);
  assert.equal(await advance(3, "d"), frozen);
  await game.keyboard.press("Escape");
  await game.evaluate(() => window.advanceGame(window.nowMs + 20));
  assert.equal(
    await game
      .locator("summary", { hasText: "GameDev-AI license" })
      .isVisible(),
    true,
  );
  assert.equal(
    await game.locator("summary", { hasText: "wobble-fx license" }).isVisible(),
    true,
  );
  assert.deepEqual(errors, []);
  console.log(
    `96 matching native and browser frames. ${effects.length} unique previews, controls, pause and reset passed.`,
  );
} finally {
  await browser.close();
}
