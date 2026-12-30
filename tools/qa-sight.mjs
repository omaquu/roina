// Exercise the real packaged module, not a reconstruction of its shader or a synthetic result.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { create } from "../src/games/iron/sim.js";
import { sightPixels } from "./sight-pixels.mjs";

const html = "dist/index.html";
const hash = () =>
  createHash("sha256").update(readFileSync(html)).digest("hex");
const sha = hash();
const spawn = create().history;
const browser = await chromium.launch(
  process.platform === "win32" && !process.argv.includes("--software")
    ? { channel: "chromium", args: ["--enable-gpu", "--use-angle=d3d11"] }
    : { args: ["--enable-unsafe-swiftshader"] },
);
function install(block) {
  Object.defineProperty(Element.prototype, "requestPointerLock", {
    value: undefined,
    writable: false,
  });
  if (block) Object.defineProperty(window, "WebAssembly", { value: undefined });
  Object.defineProperty(window, "roina", {
    configurable: true,
    set(engine) {
      Object.defineProperty(window, "roina", { value: engine });
      const game = engine.game;
      window.startSight = {
        history: game.s.history.slice(),
        fog: Array.from(game.fog.image.data),
        steps: game.sight.steps,
      };
      const sample = (window.proof = { draws: 0, updates: 0, frames: 0 });
      const renderer = engine.renderer,
        draw = renderer.renderBufferDirect;
      const frame = engine.frame.bind(engine);
      let previous = -1,
        version = -1;
      renderer.renderBufferDirect = function (
        camera,
        scene,
        geometry,
        mat,
        obj,
        group,
      ) {
        const count = this.info.render.triangles;
        const result = draw.call(
          this,
          camera,
          scene,
          geometry,
          mat,
          obj,
          group,
        );
        if (
          scene === game.scene &&
          mat.uniforms?.mapFog?.value === game.fog &&
          this.info.render.triangles > count
        )
          sample.draws++;
        return result;
      };
      game.cleanup(() => {
        renderer.renderBufferDirect = draw;
        engine.frame = frame;
      });
      engine.frame = function () {
        frame();
        if (engine.game !== game) return;
        sample.frames++;
        if (sample.draws !== sample.frames) throw Error("Missing fog draw");
        const { steps, visible, explored } = game.sight;
        if (
          game.uploaded !== steps ||
          (previous === steps) !== (version === game.fog.version)
        )
          throw Error("Texture update not aligned to simulation");
        if (previous === steps) return;
        sample.updates++;
        previous = steps;
        version = game.fog.version;
        const grid = game.s.history,
          pixels = game.fog.image.data;
        if (
          grid.length !== 1632 ||
          pixels.length !== grid.length ||
          visible !== grid.filter((c) => c === 2).length ||
          explored !== grid.filter(Boolean).length ||
          grid.some((c, j) => pixels[j] !== [255, 134, 0][c])
        )
          throw Error("Bad visibility state or texture");
      };
    },
  });
}
try {
  for (const backend of ["Blood", "JS", "JS fallback"]) {
    const page = await browser.newPage({
      offline: true,
      viewport: { width: 800, height: 520 },
    });
    page.setDefaultTimeout(60000);
    const errors = [];
    page.on("pageerror", (err) => errors.push(err.message));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    page.on("request", (req) => {
      if (/^https?:/.test(req.url())) errors.push(req.url());
    });
    await page.addInitScript(install, backend === "JS fallback");
    await page.goto(
      `${pathToFileURL(html).href}?qa&game=iron${backend === "JS" ? "&kernel=js" : ""}`,
    );
    await page.waitForFunction(() => window.proof?.draws > 0);
    const initial = await page.evaluate(() => window.startSight);
    assert.deepEqual(initial.history, spawn);
    assert.equal(initial.steps, 1);
    assert.deepEqual(
      initial.fog,
      spawn.map((c) => [255, 134, 0][c]),
    );
    const point = await page.evaluate(() => {
      const { game, canvas } = roina;
      const at = game.hit.clone().set(-20, 0, 4).project(game.camera);
      const rect = canvas.getBoundingClientRect();
      if (Math.max(Math.abs(at.x), Math.abs(at.y)) >= 1)
        throw Error("Rover destination offscreen");
      return [
        rect.left + (rect.width * (at.x + 1)) / 2,
        rect.top + (rect.height * (1 - at.y)) / 2,
      ];
    });
    await page.mouse.click(...point, { button: "right" });
    await page.waitForFunction(() => {
      const { s, sight } = roina.game;
      return (
        s.units.some((a) => a.side < 0 && a.kind === "rover" && a.x > -23) &&
        sight.explored > sight.visible &&
        s.history.filter((c, k) => c === 2 && !startSight.history[k]).length >
          30
      );
    });
    // Two page.evaluate calls may observe different sight updates, especially
    // under software rendering. Capture both sides of this claim in one task.
    const { info, gpu } = await page.evaluate(sightPixels);
    assert.equal(info.backend, backend);
    assert.equal(info.gl, 0);
    assert.ok(info.updates > 3 && info.frames >= info.updates);
    assert.equal(info.bloodSteps, backend === "Blood" ? info.steps : 0);
    assert.equal(
      gpu.live.counts[2],
      info.visible,
      "Readback must match the captured simulation tick",
    );
    assert.equal(gpu.live.counts[2] + gpu.live.counts[1], info.explored);
    assert.ok(
      gpu.live.counts.every((n) => n > 0),
      "Need unexplored, explored and visible pixels",
    );
    assert.equal(gpu.live.errors, 0, JSON.stringify(gpu));
    assert.ok(gpu.reversedMismatches > 0, "Reversed fog passed");
    assert.equal(
      await page.evaluate(() => roina.renderer.getContext().getError()),
      0,
    );
    await page.keyboard.press("Backquote");
    await page.waitForFunction(
      (label) =>
        document
          .querySelector("#metrics")
          .textContent.includes("Sight: " + label),
      backend,
    );
    await page.keyboard.press("Backquote");
    await page.keyboard.press("p");
    await page.evaluate(() => {
      const old = roina.game;
      document.getElementById("retry").click();
      window.cleanRetry =
        roina.game !== old &&
        roina.game.sight !== old.sight &&
        roina.game.sight.steps === 1 &&
        roina.game.s.history.every((v, k) => v === startSight.history[k]);
    });
    assert.ok(await page.evaluate(() => cleanRetry));
    await page.click("#homeBtn");
    await page.waitForFunction(() => roina.atHub);
    assert.deepEqual(errors, []);
    console.log("Iron sight", JSON.stringify({ ...info, gpu }));
    await page.close();
  }
  assert.equal(sha, hash());
  console.log("offline sight QA passed", sha);
} finally {
  await browser.close();
}
