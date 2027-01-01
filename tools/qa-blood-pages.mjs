// Observe GPU-written commands and indices in an isolated offline page.
// No readback flags, synchronization or test buffers ship in the game.
import { inspect } from "./blood-readback.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
import sharp from "sharp";

const url = pathToFileURL("dist-web/quarry.html").href;
const native = (await readFile("checks/quarry.jsonl", "utf8"))
  .trim()
  .split("\n")
  .map(JSON.parse);
const reference = (await readFile("checks/quarry-gpu.log", "utf8"))
  .split("\n")
  .filter((line) => line.startsWith('{"type":"compute"'))
  .map(JSON.parse);
assert.equal(reference.length, 96);
const browser = await chromium.launch({
  args: [
    "--enable-unsafe-webgpu",
    "--enable-unsafe-swiftshader",
    "--enable-features=Vulkan",
    "--use-vulkan=swiftshader",
    "--use-angle=swiftshader",
    "--disable-vulkan-surface",
  ],
});
const errors = [];
async function open(mode, probe, gpu) {
  const page = await browser.newPage({
    offline: true,
    viewport: mode ? { width: 640, height: 360 } : { width: 1280, height: 720 },
  });
  page.setDefaultTimeout(90000);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (!r.url().startsWith(url)) errors.push(r.url());
  });
  if (probe) await page.addInitScript(probe);
  await page.goto(url + (gpu ? "?qa&webgpu&" : "?qa&") + mode);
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

try {
  for (const gpu of [false, true]) {
    const run = await open("benchmark", gpu ? inspect : null, gpu);
    await run.waitForFunction(() =>
      ["complete", "error"].includes(document.body.dataset.state),
    );
    assert.equal(
      await run.getAttribute("body", "data-state"),
      "complete",
      await run.textContent("#status"),
    );
    const rows = await run.evaluate(() => roinaProfile.rows);
    const select = (data) =>
      data.filter((r) => r.type === "pages" || r.type === "result");
    assert.deepEqual(select(rows), select(native));
    if (gpu) {
      assert.equal(await run.getAttribute("body", "data-renderer"), "webgpu");
      assert.deepEqual(
        await run.evaluate((data) => window.matches(data), reference),
        { frames: 96, draws: 96, dispatches: 192, released: true },
      );
    }
    await run.close();

    const game = await open(
      "",
      () => {
        window.requestAnimationFrame = (fn) => {
          window.advanceGame = fn;
          return 7;
        };
      },
      gpu,
    );
    const advance = async (count, key) => {
      if (key) await game.keyboard.down(key);
      await game.evaluate((n) => {
        for (let i = 0; i < n; i++)
          window.advanceGame((window.nowMs = (window.nowMs ?? 0) + 1000 / 60));
      }, count);
      if (key) await game.keyboard.up(key);
      assert.equal(
        await game.getAttribute("body", "data-state"),
        "running",
        await game.textContent("#status"),
      );
    };
    const pixels = async (path) =>
      sharp(await game.screenshot({ path }))
        .extract({ left: 0, top: 114, width: 1280, height: 500 })
        .removeAlpha()
        .raw()
        .toBuffer();
    await advance(7);
    const covered = await pixels(
      gpu ? "checks/quarry-webgpu.png" : "checks/quarry.png",
    );
    await advance(2, "c");
    const referenceImage = await pixels();
    assert.ok(
      covered.equals(referenceImage),
      "Visible pixels changed under conservative occlusion",
    );
    await advance(1);
    await advance(2, "c");
    const revealed = await pixels(gpu ? "checks/quarry-open.png" : undefined);
    assert.ok(!revealed.equals(covered), "Occluder was never drawn");
    await advance(1);
    await advance(2, "r");
    await advance(7);
    assert.ok(
      covered.equals(await pixels()),
      "Stale page selection after reset",
    );
    await game.close();
  }
  assert.deepEqual(errors, []);
  console.log(
    "96 matching paged cuts on desktop and offline HTML. GPU indices and occlusion pixels verified.",
  );
} finally {
  await browser.close();
}
