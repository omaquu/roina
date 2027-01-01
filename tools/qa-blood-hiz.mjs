// Compare device submissions and pixels in a separate pass from profiling.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

function observe() {
  const proto = WebGL2RenderingContext.prototype;
  const { getExtension, clear, drawArrays, drawElements } = proto;
  const raf = requestAnimationFrame.bind(window);
  const frames = [];
  let gl, frame;
  proto.getExtension = function (name) {
    return name === "WEBGL_multi_draw" ? null : getExtension.call(this, name);
  };
  proto.clear = function (mask) {
    if (mask & this.COLOR_BUFFER_BIT) {
      gl = this;
      frame = { triangles: 0, couriers: 0 };
    }
    return clear.call(this, mask);
  };
  proto.drawArrays = function (mode, first, n) {
    if (frame && mode === this.TRIANGLES) {
      frame.triangles += n / 3;
      if (n === 172 * 3) frame.couriers++;
    }
    return drawArrays.call(this, mode, first, n);
  };
  proto.drawElements = function (mode, n, type, offset) {
    if (frame && mode === this.TRIANGLES) frame.triangles += n / 3;
    return drawElements.call(this, mode, n, type, offset);
  };
  window.requestAnimationFrame = (cb) =>
    raf((now) => {
      cb(now);
      if (!frame) return;
      const w = gl.drawingBufferWidth, h = gl.drawingBufferHeight;
      const pixels = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      if (gl.getError() !== gl.NO_ERROR) throw Error("Failed reading Hi-Z frame");
      const item = frame;
      frame = null;
      frames.push(crypto.subtle.digest("SHA-256", pixels).then((hash) => ({
        ...item, hash: Array.from(new Uint8Array(hash)).join("."),
      })));
    });
  window.hizPixels = () => Promise.all(frames);
}

const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
const errors = [];

async function run(game, inspect) {
  const page = await browser.newPage({
    offline: true,
    viewport: { width: 640, height: 360 },
  });
  const url = pathToFileURL("dist-web/" + game + ".html").href;
  page.setDefaultTimeout(120000);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (!r.url().startsWith(url) && !r.url().startsWith("blob:")) errors.push(r.url());
  });
  if (inspect) await page.addInitScript(observe);
  await page.goto(url + "?qa&benchmark");
  await page.waitForSelector('body[data-state="complete"],body[data-state="error"]');
  assert.equal(await page.getAttribute("body", "data-state"), "complete", await page.textContent("#status"));
  const rows = await page.evaluate(() => roinaProfile.rows);
  const frames = inspect ? await page.evaluate(() => hizPixels()) : [];
  await page.close();
  assert.equal(rows.at(-1).type, "result");
  const samples = rows.filter((r) => r.type === "hiz");
  assert.equal(samples.length, 96);
  if (!inspect) {
    await writeFile("checks/profiles/hiz-web-" + game + ".jsonl", rows.map((r) => JSON.stringify(r)).join("\n") + "\n");
  } else {
    assert.equal(frames.length, 96);
    assert.ok(new Set(frames.map((r) => r.hash)).size > 8);
    if (game.startsWith("patrol")) {
      const patrol = rows.filter((r) => r.type === "patrol");
      assert.equal(patrol.length, 96);
      for (const [i, f] of frames.entries()) assert.equal(f.couriers, patrol[i].drawn + 1);
    }
  }
  return { samples, frames };
}

// Live controls, without the input tape. Move the camera away before
// arrival, then pan back. Keep the simulation and the actual game binary.
async function walkOffscreen() {
  const page = await browser.newPage({ offline: true, viewport: { width: 720, height: 640 } });
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    window.requestAnimationFrame = (cb) => { window.renderMarket = cb; return 1; };
  });
  const url = pathToFileURL("dist-web/patrol.html").href;
  const ready = () => page.waitForFunction(() => !!window.roina, null, { polling: 20 });
  const at = (tick) => page.evaluate((t) => {
    window.renderMarket(t * 1000 / 60);
    return window.roinaProfile?.rows.findLast((r) => r.type === "patrol");
  }, tick);
  await page.goto(url + "?qa&profile");
  await ready();
  assert.equal((await at(0)).marked, 1);
  await page.keyboard.down("a");
  for (let t = 10; t <= 80; t += 10) {
    const row = await at(t);
    assert.equal(row.tick, t);
    assert.equal(row.x_mm, -5000 + 125*t);
    assert.equal(row.arrived, Number(t === 80));
    if (t >= 70) assert.equal(row.marked, -1);
  }
  await page.keyboard.up("a");
  await page.keyboard.down("d");
  for (let t = 90; t < 160; t += 10) await at(t);
  const end = await at(160);
  assert.deepEqual([end.tick, end.marked, end.x_mm, end.z_mm, end.arrived], [160, 1, 5000, -2000, 1]);
  await page.keyboard.up("d");
  console.log("patrol live, gold courier arrived offscreen at tick 80 and reappeared at the goal");

  await page.setViewportSize({ width: 960, height: 540 });
  await page.goto(url + "?qa");
  await ready();
  await at(0);
  await at(12);
  await page.screenshot({ path: "checks/patrol.png" });
  await page.close();
}

try {
  await mkdir("checks/profiles", { recursive: true });
  await walkOffscreen();
  for (const game of ["patrol", "quarry-hiz"]) {
    const baseline = game + "-control";
    await run(baseline, false);
    await run(game, false);
    const ref = await run(baseline, true);
    const actual = await run(game, true);
    let reduction = 0;
    for (const [i, f] of actual.frames.entries()) {
      assert.equal(f.hash, ref.frames[i].hash, game + " RGB mismatch at frame " + (i + 1));
      const saved = ref.frames[i].triangles - f.triangles;
      assert.equal(saved, actual.samples[i].saved);
      reduction += saved;
    }
    assert.ok(reduction > 0);
    console.log(game, "96 identical offline frames, submitted triangle reduction", reduction);
  }
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
