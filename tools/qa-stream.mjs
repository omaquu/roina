// A short falsification check on the real scene; never use its frames for timing.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { installReplay } from "./stream/probe.mjs";

const browser = await chromium.launch(
  process.platform === "win32" && !process.argv.includes("--software")
    ? { channel: "chromium", args: ["--enable-gpu", "--use-angle=d3d11"] }
    : { args: ["--enable-unsafe-swiftshader"] },
);
try {
  const page = await browser.newPage({
    offline: true,
    viewport: { width: 720, height: 450 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url());
  });
  const keys = [];
  for (let x = -4; x <= 4; x++)
    for (let z = -4; z <= 4; z++)
      if (Math.hypot(x, z) <= 4.4) keys.push(`${x},${z}`);
  await page.addInitScript(installReplay, keys);
  await page.addInitScript(() =>
    Object.defineProperty(Element.prototype, "requestPointerLock", {
      value: undefined,
      writable: false,
    }),
  );
  await page.goto(
    `${pathToFileURL("dist/index.html").href}?qa&game=block&lab=0&jobs=0`,
  );
  await page.waitForFunction(
    () => window.__roinaStream?.cold.completeMs || window.__roinaStream?.error,
    null,
    { timeout: 60000 },
  );
  assert.deepEqual(errors, []);
  const result = await page.evaluate(async () => {
    const { game } = roina;
    if (!window.__roinaStream.cold.completeMs || game.tiles.size !== 61)
      throw Error("No healthy baseline");
    // Even with a full map and a live postprocess, hiding the shared material must invalidate this trace.
    game.mat.visible = false;
    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve)),
    );
    return {
      reason: window.__roinaStream.error,
      tiles: game.tiles.size,
      calls: roina.renderer.info.render.calls,
    };
  });
  assert.equal(result.tiles, 61);
  assert.ok(
    result.calls >= 2,
    "Expected props and a postprocess, not a blank frame",
  );
  assert.equal(result.reason, "No terrain draw submitted");
  assert.deepEqual(errors, [result.reason]);
  console.log(
    "Hidden terrain rejected despite",
    result.tiles,
    "resident tiles and",
    result.calls,
    "other draws",
  );
} finally {
  await browser.close();
}
