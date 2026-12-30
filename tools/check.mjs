import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import fs from "node:fs/promises";
import assert from "node:assert/strict";
import sharp from "sharp";
import { createHash } from "node:crypto";
const report = {
  sha256: createHash("sha256")
    .update(await fs.readFile("dist/index.html"))
    .digest("hex"),
  errors: [],
  warnings: [],
  network: [],
  games: [],
  pipelines: [],
};
const hubOnly = process.argv.includes("--hub");
const url = pathToFileURL(resolve("dist/index.html")).href;
const browser = await chromium.launch(
  process.platform === "win32"
    ? { channel: "chromium", args: ["--enable-gpu", "--use-angle=d3d11"] }
    : { args: ["--enable-unsafe-swiftshader"] },
);
const p = await browser.newPage({
  offline: true,
  viewport: { width: 1366, height: 768 },
});
// Test inputs in an isolated browser, never request the user's OS cursor.
await p.addInitScript(() => {
  Object.defineProperty(Element.prototype, "requestPointerLock", {
    value: undefined,
    configurable: false,
    writable: false,
  });
});
let id = "hub";
p.on("pageerror", (e) => {
  if (report.errors.length < 30)
    report.errors.push([id, e.stack?.slice(0, 800)]);
});
p.on("console", (m) => {
  if (m.type() === "error" || m.type() === "warning") {
    let list = m.type() === "error" ? report.errors : report.warnings;
    if (list.length < 30) list.push([id, m.text().slice(0, 900)]);
  }
});
p.on("request", (r) => {
  if (/^https?:/.test(r.url())) report.network.push(r.url());
});
const wait = async (n) =>
  p.evaluate(async (n) => {
    while (n-- > 0) await new Promise((r) => requestAnimationFrame(r));
  }, n);
const shot = async (label) => {
  const data = await p.screenshot(
    process.argv.includes("--memory") ? {} : { path: `checks/${label}.png` },
  );
  const st = await sharp(data).stats();
  assert(
    st.channels[0].stdev + st.channels[1].stdev + st.channels[2].stdev > 10,
    label + " blank",
  );
  return data;
};
try {
  await fs.mkdir("checks", { recursive: true });
  await p.goto(url);
  await p.waitForSelector("#strip .card");
  await p.evaluate(() => document.fonts.ready);
  await wait(15);
  await shot("hub");
  assert.equal(await p.locator("#tiles button").count(), 20);
  await p.keyboard.press("ArrowRight");
  await p.waitForFunction(() =>
    document.querySelector("#title").textContent.startsWith("Relic"),
  );
  await p.keyboard.press("ArrowLeft");
  await p.click("#library");
  await shot("library");
  await p.click("#close");
  await p.goto(url + "?qa");
  assert.equal(
    await p.evaluate(() => typeof roina.canvas.requestPointerLock),
    "undefined",
  );
  await wait(10);
  report.gpu = await p.evaluate(() => {
    const gl = roina.renderer.getContext();
    return gl.getParameter(
      gl.getExtension("WEBGL_debug_renderer_info").UNMASKED_RENDERER_WEBGL,
    );
  });
  await p.keyboard.press("Backquote");
  await p.waitForSelector("#dev");
  for (const style of ["cel", "analog", "toy", "voxel", "pbr"]) {
    await p.selectOption("#pipeline", style);
    await wait(6);
    await shot("style-" + style);
    report.pipelines.push(style);
  }
  await p.check("#free");
  const z = () => p.evaluate(() => roina.free.position.z);
  let old = await z();
  await p.keyboard.down("w");
  await p.waitForTimeout(170);
  await p.keyboard.up("w");
  assert((await z()) < old);
  await p.uncheck("#free");
  await p.locator("#weather").fill("0.4");
  await p.locator("#day").fill("18");
  await wait(3);
  assert(await p.evaluate(() => roina.game.scene.fog.density > 0.02));
  await shot("inspector");
  await p.keyboard.press("Backquote");
  await p.click("#next");
  await wait(6);
  report.audio = await p.evaluate(() => {
    let a = roina.audio.meter,
      b = new Float32Array(a.fftSize);
    a.getFloatTimeDomainData(b);
    return Math.max(...b.map(Math.abs));
  });
  assert(report.audio > 0);
  await p.keyboard.press("m");
  await p.waitForTimeout(300);
  assert(
    await p.evaluate(
      () => roina.audio.muted && roina.audio.master.gain.value < 0.001,
    ),
  );
  await p.keyboard.press("m");
  const ids = await p
    .locator("#tiles button")
    .evaluateAll((bs) => bs.map((b) => b.dataset.game));
  assert.equal(new Set(ids).size, 20);
  if (!hubOnly) {
    assert.equal(await p.evaluate(() => roina.games.size), 20);
    const tiles = [];
    for (const [index, name] of ids.entries()) {
      id = name;
      await p.click("#library");
      await p.click(`#tiles [data-game=${id}]`);
      await wait(12);
      const state = await p.evaluate(() => {
        const g = roina.game,
          r = roina.renderer.info;
        return {
          id: g.meta.id,
          style: roina.pipeline.style,
          tick: roina.clock.ticks,
          ...r.render,
          ...r.memory,
          hud: g.hud.innerText.slice(0, 420),
          stateSize: JSON.stringify(g.s).length,
        };
      });
      assert.equal(state.id, id);
      assert(state.calls > 1 && state.triangles > 10 && state.tick > 0);
      assert(state.hud.length > 1);
      const pic = await shot(id);
      tiles.push({
        input: await sharp(pic).resize(480, 270).png().toBuffer(),
        left: (index % 4) * 480,
        top: Math.floor(index / 4) * 270,
      });
      await p.keyboard.down("w");
      await p.waitForTimeout(200);
      await p.keyboard.up("w");
      await p.keyboard.press("Space");
      await wait(4);
      await p.mouse.click(683, 384);
      await wait(6);
      await p.keyboard.press("p");
      await p.waitForSelector("#menu[open]", { timeout: 2500 });
      let paused = await p.evaluate(() => roina.clock.ticks);
      await wait(6);
      assert.equal(await p.evaluate(() => roina.clock.ticks), paused);
      if (await p.isVisible("#resume")) {
        await p.click("#resume");
        await wait(6);
        assert((await p.evaluate(() => roina.clock.ticks)) > paused);
        await p.keyboard.press("p");
      }
      await p.click("#retry");
      await wait(4);
      assert.equal(await p.evaluate(() => roina.game.meta.id), id);
      await p.click("#homeBtn");
      await wait(10);
      state.back = await p.evaluate(() => ({ ...roina.renderer.info.memory }));
      assert(await p.isVisible("#home"));
      report.games.push(state);
      console.log(id, state.calls, state.triangles, state.back);
    }
    if (!process.argv.includes("--memory"))
      await sharp({
        create: {
          width: 1920,
          height: 1350,
          channels: 3,
          background: "#102033",
        },
      })
        .composite(tiles)
        .jpeg({ quality: 92 })
        .toFile("checks/worlds.jpg");
  }
  assert.equal(report.errors.length, 0);
  assert.equal(report.network.length, 0);
} finally {
  await browser.close();
  await fs.writeFile("checks/qa.json", JSON.stringify(report, null, 2));
  console.log(
    JSON.stringify({ ...report, games: report.games.length }).slice(0, 2800),
  );
}
