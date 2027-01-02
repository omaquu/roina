// Exercise both packaged targets. Browser instrumentation is local to this test.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
import sharp from "sharp";

const url = pathToFileURL("dist-web/helio.html").href;
const browser = await chromium.launch({
  args: ["--enable-unsafe-swiftshader"],
});
const errors = [];

function watch() {
  const api = WebGL2RenderingContext.prototype;
  const { texImage2D, drawArrays, uniform2fv, clear } = api;
  const log = (window.depthLog = { sides: [], draws: 0, clears: 0 });
  api.texImage2D = function (...args) {
    if (args[2] === this.DEPTH_COMPONENT24) log.sides.push(args.slice(3, 5));
    return texImage2D.apply(this, args);
  };
  api.drawArrays = function (...args) {
    if (this.getParameter(this.DRAW_FRAMEBUFFER_BINDING)) log.draws++;
    return drawArrays.apply(this, args);
  };
  api.clear = function (mask) {
    if (mask === this.DEPTH_BUFFER_BIT) log.clears++;
    return clear.call(this, mask);
  };
  api.uniform2fv = function (location, values, start, count) {
    if (count === 12) {
      log.layers = Array.from(values.subarray(start, start + count));
      if (log.strip)
        return uniform2fv.call(this, location, new Float32Array(12));
    }
    return uniform2fv.apply(this, arguments);
  };
  window.requestAnimationFrame = (fn) => {
    window.advance = fn;
    return 7;
  };
}

async function ready(page, expected) {
  await page.waitForFunction(
    (state) => [state, "error"].includes(document.body.dataset.state),
    expected,
    { polling: 50 },
  );
  assert.equal(
    await page.getAttribute("body", "data-state"),
    expected,
    await page.textContent("#status"),
  );
}

async function open(replay, touch = false) {
  const page = await browser.newPage({
    offline: true,
    hasTouch: touch,
    isMobile: touch,
    viewport: touch ? { width: 360, height: 720 } : { width: 640, height: 360 },
  });
  page.setDefaultTimeout(90000);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (!r.url().startsWith(url)) errors.push(r.url());
  });
  if (!replay) await page.addInitScript(watch);
  await page.goto(url + (replay ? "?qa&benchmark" : "?qa"));
  await ready(page, replay ? "complete" : "running");
  return page;
}

async function replay() {
  const native = (await readFile("checks/helio.jsonl", "utf8"))
    .trim()
    .split("\n")
    .map(JSON.parse);
  const page = await open(true);
  const web = await page.evaluate(() => roinaProfile.rows);
  const frames = (rows) =>
    rows
      .filter((r) => r.type === "frame")
      .map((r) => [r.ticks, r.draws, r.upload_bytes]);
  const poses = (rows) => rows.filter((r) => r.type === "sunmap");
  const tape = frames(native);
  const checks = poses(web);
  assert.equal(frames(web).length, 96);
  assert.deepEqual(frames(web), tape);
  assert.equal(checks.length, 96);
  assert.equal(poses(native).length, 96);
  for (const [i, pose] of poses(native).entries()) {
    assert.equal(pose.casts, 8);
    assert.equal(tape[i][1], 20);
    const actual = checks[i];
    for (const k of ["sun", "x", "z", "roll", "mode", "local", "casts", "pads"])
      assert.ok(Math.abs(actual[k] - pose[k]) < 1e-5, k + " mismatch at " + i);
  }
  assert.equal(native.at(-1).type, "result");
  assert.deepEqual(web.at(-1), native.at(-1));
  await page.close();
}

// Allow the two rasterizers to differ at triangle edges. Downsample the
// native 1280x720 PPM and the WebGL framebuffer to the same grid.
async function imageError(png) {
  const ppm = await readFile("dist-native/helio/roina.ppm");
  const header = /^P6\n(\d+) (\d+)\n255\n/.exec(ppm.toString("ascii", 0, 40));
  assert.ok(header);
  const raw = {
    width: Number(header[1]),
    height: Number(header[2]),
    channels: 3,
  };
  const scene = (s) =>
    s
      .removeAlpha()
      .resize(96, 54)
      .extract({ left: 3, top: 9, width: 90, height: 38 })
      .raw()
      .toBuffer();
  const a = await scene(sharp(ppm.subarray(header[0].length), { raw }));
  const b = await scene(sharp(png));
  const error = a.reduce((sum, c, i) => sum + Math.abs(c - b[i]), 0) / a.length;
  assert.ok(error < 3, "Native / WebGL mean channel error " + error);
  return error;
}

function changes(a, b, x = 0, y = 55, w = 640, h = 260) {
  let n = 0;
  for (let j = y; j < y + h; ++j) {
    for (let i = x; i < x + w; ++i) {
      const k = 3 * (640 * j + i);
      if (
        Math.abs(a[k] - b[k]) +
          Math.abs(a[k + 1] - b[k + 1]) +
          Math.abs(a[k + 2] - b[k + 2]) >
        12
      )
        n++;
    }
  }
  return n;
}

async function play() {
  const page = await open(false);
  const step = async (ticks = 1, key) => {
    if (key) await page.keyboard.down(key);
    const metric = await page.evaluate((ticks) => {
      do {
        const n = Math.min(12, ticks);
        advance((window.nowMs = (window.nowMs ?? 0) + (n * 1000) / 60));
        if (!window.roina)
          throw Error(document.querySelector("#status").textContent);
        ticks -= n;
      } while (ticks > 0);
      return roina.metric();
    }, ticks);
    if (key) await page.keyboard.up(key);
    return metric;
  };
  const scene = async () =>
    sharp(await page.screenshot())
      .removeAlpha()
      .raw()
      .toBuffer();
  const cycle = async () => {
    await step(1, "c");
    await step();
    return scene();
  };
  const stats = () => page.evaluate(() => depthLog);
  assert.equal(await page.evaluate(() => roina.test()), 1);
  assert.equal(await step(), 8050);
  const initial = await page.screenshot({ path: "checks/helio.png" });
  const error = await imageError(initial);
  assert.deepEqual((await stats()).sides, [[1024, 1024]]);
  assert.equal((await stats()).draws, 8);
  assert.equal((await stats()).clears, 1);
  await step(1, "p");
  const soft = await scene();
  assert.equal(await step(12, "d"), 8050);
  const hard = await cycle();
  const before = await stats();
  const off = await cycle();
  assert.deepEqual(
    await stats(),
    before,
    "Disabled shadows must skip the depth pass",
  );
  assert.equal(changes(soft, await cycle()), 0);
  const penumbra = changes(hard, soft);
  const shadow = changes(hard, off);
  assert.ok(penumbra > 80 && shadow > 1500 && penumbra < shadow / 2);
  assert.ok(changes(hard, off, 245, 196, 86, 45) > 160, "Missing wing shadow");
  assert.ok(changes(hard, off, 203, 140, 80, 52) > 180, "Missing vane shadow");
  for (let i = 640 * 55 * 3; i < 640 * 315 * 3; ++i)
    assert.ok(
      off[i] + 1 >= soft[i] && off[i] + 1 >= hard[i],
      "Unexpected shadow gain",
    );
  assert.equal(before.layers[4], 1);
  await page.evaluate(() => {
    depthLog.strip = true;
  });
  await step();
  const coat = changes(soft, await scene());
  assert.ok(coat > 50, "Removing clear coat has no visible effect");
  await page.evaluate(() => {
    depthLog.strip = false;
  });
  await step(1, "p");
  await step(24);
  const moved = await scene();
  assert.ok(changes(soft, moved) > 2000, "Frozen light or wing transforms");
  await step(1, "p");
  const nextHard = await cycle();
  const nextOff = await cycle();
  const mask = (a, b) => a.map((v, i) => Math.max(0, b[i] - v));
  assert.ok(
    changes(mask(hard, off), mask(nextHard, nextOff)) > 1200,
    "Stale shadow map",
  );
  assert.equal(await step(1, "r"), 8050);
  for (const [key, ticks] of [
    ["d", 48],
    ["w", 23],
    ["a", 94],
    ["d", 46],
    ["s", 57],
  ])
    await step(ticks, key);
  assert.equal(await step(), 308084);
  await page.evaluate(() => {
    const gl = document.querySelector("canvas").getContext("webgl2");
    if (gl.getError() !== gl.NO_ERROR) throw Error("WebGL error");
    gl.getExtension("WEBGL_lose_context").loseContext();
  });
  await ready(page, "error");
  await page.evaluate(() => document.getElementById("restart").click());
  await ready(page, "running");
  assert.equal(await step(), 8050);
  assert.deepEqual((await stats()).sides, [
    [1024, 1024],
    [1024, 1024],
  ]);
  assert.equal(changes(soft, await scene()), 0);
  await page.close();
  console.log(
    "Helio passed 96 frames, controls, shadows, clear coat and restart",
    { error, penumbra, shadow, coat },
  );
}

async function phone() {
  const page = await open(false, true);
  const tap = async (code, time) => {
    const box = await page
      .locator('#touch [data-code="' + code + '"]')
      .boundingBox();
    assert.ok(box && box.width >= 44 && box.height >= 44);
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    return page.evaluate((t) => {
      advance(t);
      const metric = roina.metric();
      advance(t + 1000 / 60);
      return metric;
    }, time);
  };
  await page.evaluate(() => advance(0));
  await page.screenshot({ path: "checks/helio-portrait.png" });
  assert.equal(await tap("KeyD", 1000 / 60), 8150);
  await tap("KeyC", 50);
  const before = await page.evaluate(() => depthLog.draws);
  await tap("KeyC", 500 / 6);
  assert.equal(await page.evaluate(() => depthLog.draws), before);
  assert.equal(await tap("KeyR", 700 / 6), 8050);
  await page.close();
}

try {
  await replay();
  await play();
  await phone();
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
