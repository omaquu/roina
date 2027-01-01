// Observe GPU-written commands and indices in an isolated offline page.
// No readback flags, synchronization or test buffers ship in the game.
import { inspect } from "./blood-readback.mjs";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
import sharp from "sharp";

const url = pathToFileURL("dist-web/prism.html").href;
const native = (await readFile("checks/prism.jsonl", "utf8"))
  .trim()
  .split("\n")
  .map(JSON.parse);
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
async function open(mode, probe) {
  const page = await browser.newPage({
    offline: true,
    viewport: { width: 640, height: 360 },
  });
  page.setDefaultTimeout(90000);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (!r.url().startsWith(url)) errors.push(r.url());
  });
  if (probe) await page.addInitScript(probe);
  await page.goto(url + "?qa&webgpu&" + mode);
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
  const run = await open("benchmark", inspect);
  assert.equal(await run.getAttribute("body", "data-renderer"), "webgpu");
  await run.waitForFunction(() =>
    ["complete", "error"].includes(document.body.dataset.state),
  );
  assert.equal(
    await run.getAttribute("body", "data-state"),
    "complete",
    await run.textContent("#status"),
  );
  const rows = await run.evaluate(() => roinaProfile.rows);
  const cuts = native.filter((r) => r.type === "asset");
  assert.equal(cuts.length, 96);
  assert.deepEqual(
    rows.filter((r) => r.type === "result"),
    native.filter((r) => r.type === "result"),
  );
  assert.deepEqual(
    rows
      .filter((r) => r.type === "asset_gpu")
      .map((r) => [r.all, r.total, r.first]),
    cuts.map((r) => [r.all, 48, 8]),
  );
  assert.equal(rows.filter((r) => r.type === "asset").length, 0);
  assert.deepEqual(await run.evaluate((rows) => window.matches(rows), cuts), {
    frames: 96,
    draws: 96,
    dispatches: 192,
    released: true,
  });
  await run.close();
  console.log(
    "96 GPU argument blocks, visible cluster IDs and all compacted indices match native Blood.",
  );

  const game = await open("", () => {
    window.requestAnimationFrame = (fn) => {
      window.advanceGame = fn;
      return 7;
    };
  });
  assert.equal(await game.getAttribute("body", "data-renderer"), "webgpu");
  const steps = async (n, key) => {
    if (key) await game.keyboard.down(key);
    const value = await game.evaluate((n) => {
      for (let i = 0; i < n; i++) {
        window.advanceGame((window.nowMs = (window.nowMs ?? 0) + 1000 / 60));
        if (document.body.dataset.state !== "running")
          throw Error(document.querySelector("#status").textContent);
      }
      return roina.metric();
    }, n);
    if (key) await game.keyboard.up(key);
    return value;
  };
  await steps(4);
  const first = await game.screenshot({ path: "checks/prism-webgpu.png" });
  const stats = await sharp(first)
    .extract({ left: 200, top: 60, width: 240, height: 240 })
    .png()
    .toBuffer();
  const colors = await sharp(stats).stats();
  assert.ok(colors.channels[1].max > 200 && colors.channels[1].min < 60);
  await steps(39, "w");
  await steps(12, "d");
  await steps(3);
  const before = await game.screenshot();
  assert.notDeepEqual(first, before);
  await game.keyboard.press("c");
  await steps(3);
  const after = await game.screenshot();
  const raw = (png) => sharp(png).removeAlpha().raw().toBuffer();
  const a = await raw(before),
    b = await raw(after);
  let changed = 0;
  for (let i = 0; i < a.length; i++) {
    if (a[i] === b[i]) continue;
    const x = Math.floor(i / 3) % 640,
      y = Math.floor(i / 3 / 640);
    assert.ok(
      x >= 90 && x < 116 && y >= 36 && y < 46,
      "scene changed outside the mode label",
    );
    changed++;
  }
  assert.ok(changed > 0);
  await game.setViewportSize({ width: 360, height: 640 });
  await game.keyboard.press("r");
  assert.equal(await steps(4), 0);
  await game.close();

  const fallback = await open("", () =>
    Object.defineProperty(navigator, "gpu", { value: undefined }),
  );
  await fallback.waitForFunction(() => roina.frames >= 3);
  assert.equal(await fallback.getAttribute("body", "data-renderer"), "webgl2");
  assert.equal(await fallback.evaluate(() => roina.test()), 1);
  await fallback.close();
  const rejected = await open("", () => {
    GPUCanvasContext.prototype.configure = function () {
      throw Error("Simulated canvas configuration failure");
    };
  });
  await rejected.waitForFunction(() => roina.frames >= 3);
  assert.equal(await rejected.getAttribute("body", "data-renderer"), "webgl2");
  assert.equal(
    await rejected.evaluate(() => document.activeElement.id),
    "screen",
  );
  await rejected.close();
  assert.deepEqual(errors, []);
  console.log(
    "WebGPU zoom, orbit, identical CULL/ALL scene, portrait resize, reset and WebGL fallback passed.",
  );
} finally {
  await browser.close();
}
