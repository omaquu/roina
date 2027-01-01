// Exercise the offline export with recorded input, then real keyboard events.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { chromium } from "playwright";

const game = new URL("../dist-web/terrace.html", import.meta.url).href;
const checks = new URL("../checks/", import.meta.url);
const errors = [];
const browser = await chromium.launch({
  args: ["--enable-unsafe-swiftshader"],
});

async function open(live) {
  const page = await browser.newPage({
    offline: true,
    viewport: live ? { width: 960, height: 540 } : { width: 640, height: 360 },
  });
  page.setDefaultTimeout(120000);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("request", (req) => {
    if (!req.url().startsWith(game + "?")) errors.push(req.url());
  });
  if (live) {
    // Keep the 60 Hz simulation deterministic across different browser speeds.
    await page.addInitScript(() => {
      window.requestAnimationFrame = (fn) => {
        window.renderTerrace = fn;
        return 1;
      };
    });
  }
  return page;
}

async function launch(page, mode, state) {
  await page.goto(game + "?qa" + mode);
  await page.waitForFunction(
    (target) => [target, "error"].includes(document.body.dataset.state),
    state,
    { polling: 20 },
  );
  assert.equal(
    await page.getAttribute("body", "data-state"),
    state,
    await page.textContent("#status"),
  );
}

async function replay() {
  const page = await open(false);
  await launch(page, "&benchmark", "complete");
  const rows = await page.evaluate(() => roinaProfile.rows);
  assert.equal(rows.filter((r) => r.type === "terrace").length, 96);
  assert.equal(rows.at(-1).type, "result");
  await writeFile(
    new URL("profiles/terrace-web.jsonl", checks),
    rows.map((r) => JSON.stringify(r)).join("\n") + "\n",
  );
  await launch(page, "&replay", "complete");
  assert.deepEqual(
    await page.evaluate(() => roinaProfile.rows.at(-1)),
    rows.at(-1),
  );
  await page.close();
}

async function play() {
  const page = await open(true);
  await launch(page, "&profile", "running");
  const at = (frame) =>
    page.evaluate((t) => {
      window.renderTerrace((t * 1000) / 60);
      if (!window.roina)
        throw Error(document.querySelector("#status").textContent);
      return window.roinaProfile?.rows.findLast((r) => r.type === "terrace");
    }, frame);
  const start = await at(0);
  assert.deepEqual(
    [start.x_mm, start.y_mm, start.z_mm, start.west],
    [0, 0, 5000, 0],
  );
  await page.keyboard.press("a");
  for (const t of [12, 24, 36]) await at(t);
  const ramp = await at(48);
  assert.equal(ramp.west, 1);
  assert.ok(ramp.x_mm < -1500 && ramp.y_mm > 0 && ramp.y_mm < 2000);
  assert.ok(Math.abs(2 * ramp.y_mm + ramp.x_mm + 1500) <= 1);
  await page.keyboard.press("p");
  assert.deepEqual(await at(49), ramp);
  await page.keyboard.press("c");
  assert.deepEqual(await at(50), { ...ramp, view: 1 });
  await page.keyboard.press("p");
  for (const t of [51, 63, 75, 87]) await at(t);
  const end = await at(96);
  assert.deepEqual(
    [end.arrived, end.west, end.x_mm, end.y_mm, end.z_mm],
    [1, 1, -7000, 2000, 0],
  );
  await page.keyboard.press("r");
  assert.deepEqual(await at(97), start);
  await launch(page, "", "running");
  for (const t of [0, 12, 24, 36, 48]) await at(t);
  // Read only the unprofiled presentation before WebGL discards the buffer.
  const colours = await page.evaluate(() => {
    window.renderTerrace((55 * 1000) / 60);
    const gl = document.querySelector("#screen").getContext("webgl2");
    const w = gl.drawingBufferWidth,
      h = gl.drawingBufferHeight;
    const pixels = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    if (gl.getError() !== gl.NO_ERROR) throw Error("Terrace pixel read failed");
    return new Set(new Uint32Array(pixels.buffer)).size;
  });
  assert.ok(colours > 48, "Blank or incomplete terrace render");
  assert.equal(await page.evaluate(() => window.roina.frames), 6);
  await writeFile(new URL("terrace.png", checks), await page.screenshot());
  await page.close();
}

try {
  await mkdir(new URL("profiles/", checks), { recursive: true });
  await replay();
  await play();
  assert.deepEqual(errors, []);
  console.log(
    "Terrace replay, west ramp, pause, camera and reset passed offline",
  );
} finally {
  await browser.close();
}
