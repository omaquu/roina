// Offline playback and shader checks on the actual one-file Arcana export.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
import sharp from "sharp";

const url = pathToFileURL("dist-web/arcana.html").href;
const native = (await readFile("checks/arcana.jsonl", "utf8"))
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
  const license = game.locator("summary", { hasText: "GameDev-AI license" });
  assert.equal(await license.count(), 1);
  assert.equal(await license.isVisible(), false);
  assert.equal(await game.evaluate(() => roina.test()), 1);
  await game.screenshot({ path: "checks/arcana.png" });
  const shot = async (mode, key) => {
    await game.keyboard.press("r");
    assert.equal(await advance(2), initial);
    for (let i = 0; i < 2; i++) {
      if (i < mode) await game.keyboard.press("c");
      await advance(2);
    }
    const value = await advance(11, key);
    const pixels = await sharp(await game.screenshot())
      .removeAlpha()
      .raw()
      .toBuffer();
    return { value, pixels };
  };
  const base = await shot(0);
  assert.equal(base.value, initial);
  for (const [mode, key, sign] of [
    [0, "w", 1],
    [1, "w", 1],
    [2, "s", -1],
  ]) {
    const frame = await shot(mode, key);
    assert.equal(Math.sign(frame.value - initial), sign);
    let changed = 0;
    for (let y = 64; y < 300; y++)
      for (let x = 130; x < 510; x++) {
        const i = (y * 640 + x) * 3;
        if (Math.abs(frame.pixels[i + 1] - base.pixels[i + 1]) > 5) changed++;
      }
    assert.ok(
      changed > 80,
      "No visible effect for mode " +
        mode +
        " (" +
        changed +
        " changed pixels)",
    );
    console.log("Arcana mode", mode, "changed pixels", changed);
  }
  await game.keyboard.press("p");
  const frozen = await advance(2);
  assert.equal(await advance(3, "d"), frozen);
  await game.keyboard.press("Escape");
  await game.evaluate(() => window.advanceGame(window.nowMs + 20));
  assert.equal(await license.isVisible(), true);
  assert.deepEqual(errors, []);
  console.log(
    "96 matching native and browser frames. Effect controls, pause and reset passed.",
  );
} finally {
  await browser.close();
}
