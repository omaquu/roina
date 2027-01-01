// Exercise all standalone exports with physical keyboard events. The QA port
// only reads the running Blood instance. No scene mutations or simulated ticks.
import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
import sharp from "sharp";

const browser = await chromium.launch(
  process.platform === "win32" && !process.argv.includes("--software")
    ? { channel: "chromium", args: ["--enable-gpu"] }
    : { args: ["--enable-unsafe-swiftshader"] },
);

async function exercise(id) {
  const file = `dist-web/${id}.html`;
  const hash = createHash("sha256")
    .update(await readFile(file))
    .digest("hex");
  const url = pathToFileURL(file).href + "?qa";
  const page = await browser.newPage({
    offline: true,
    viewport: { width: 960, height: 540 },
  });
  const errors = [];
  page.setDefaultTimeout(60000);
  page.on("request", (r) => {
    if (r.url() !== url && !/^(data:|blob:)/.test(r.url()))
      errors.push(r.url());
  });
  page.on("websocket", (ws) => errors.push(ws.url()));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  page.on("pageerror", (e) => errors.push(e.message));

  const state = () => page.getAttribute("body", "data-state");
  const metric = () => page.evaluate(() => roina.metric());
  async function ready() {
    await page.waitForFunction(
      () =>
        window.roina?.frames >= 2 || document.body.dataset.state === "error",
    );
    assert.equal(await state(), "running", await page.textContent("#status"));
    assert.deepEqual(errors, []);
  }
  async function frames(count) {
    const target = await page.evaluate((n) => roina.frames + n, count);
    await page.waitForFunction(
      (n) => !window.roina || roina.frames >= n,
      target,
    );
    assert.equal(await state(), "running", await page.textContent("#status"));
  }
  async function shot(suffix = "") {
    const png = await page.screenshot({ path: `checks/${id}${suffix}.png` });
    const { width, height } = page.viewportSize();
    const view = await sharp(png)
      .extract({
        left: Math.floor(width / 4),
        top: Math.floor(height / 4),
        width: Math.floor(width / 2),
        height: Math.floor(height / 2),
      })
      .removeAlpha()
      .raw()
      .toBuffer();
    let min = 255,
      max = 0;
    for (let i = 0; i < view.length; i += 3) {
      const l = (view[i] + view[i + 1] + view[i + 2]) / 3;
      min = Math.min(l, min);
      max = Math.max(l, max);
    }
    assert.ok(max - min > 15, id + " blank center");
  }

  try {
    await page.goto(url);
    await ready();
    assert.equal(await page.evaluate(() => roina.test()), 1);
    const initial = await metric();
    assert.ok(Number.isFinite(initial));
    // Capture the neighbourhood once the first three live batches can land.
    if (id === "probe") await frames(14);
    await shot();
    await page.setViewportSize({ width: 480, height: 270 });
    await frames(2);
    assert.deepEqual(
      await page.locator("#screen").evaluate((c) => [c.width, c.height]),
      [480, 270],
    );
    await shot("-compact");

    await page.keyboard.down("w");
    await page.waitForFunction((x) => roina.metric() !== x, initial);
    await page.keyboard.down("p");
    await frames(2);
    const paused = await metric();
    assert.ok(Number.isFinite(paused) && paused !== initial);
    await page.keyboard.up("p");
    await page.keyboard.up("w");

    // Echo counts sound replays. S locks an answer instead of moving.
    await page.keyboard.down("s");
    await frames(4);
    assert.equal(
      await metric(),
      paused,
      "input must not advance a paused game",
    );
    await page.keyboard.down("p");
    if (id === "echo") {
      await frames(3);
      await page.keyboard.up("s");
      await page.keyboard.press("w");
    }
    await page.waitForFunction((x) => roina.metric() !== x, paused);
    await page.keyboard.up("p");
    if (id !== "echo") await page.keyboard.up("s");
    await page.keyboard.down("r");
    await frames(3);
    await page.keyboard.up("r");
    assert.equal(await metric(), initial);
    assert.equal(
      await page
        .locator("#screen")
        .evaluate((c) => c.getContext("webgl2").getError()),
      0,
    );

    // Normal exit and context loss must both retire the old state and start
    // a fresh canvas and WASM instance without reloading the document.
    await page.keyboard.down("Escape");
    await page.waitForSelector('body[data-state="stopped"] #restart');
    await page.keyboard.up("Escape");
    assert.equal(await page.evaluate(() => typeof window.roina), "undefined");
    await page.click("#restart");
    await ready();
    assert.equal(await metric(), initial);
    const loss = await page.locator("#screen").evaluate((c) => {
      const ext = c.getContext("webgl2").getExtension("WEBGL_lose_context");
      ext?.loseContext();
      return !!ext;
    });
    if (loss) {
      await page.waitForSelector('body[data-state="error"] #restart');
      assert.match(await page.textContent("#status"), /context.*lost/i);
      await page.click("#restart");
      await ready();
      assert.equal(await metric(), initial);
    }
    assert.deepEqual(errors, []);
    console.log(id, {
      initial,
      paused,
      restarted: await metric(),
      contextLoss: loss,
      sha256: hash,
    });
  } finally {
    await page.close();
  }
}

try {
  await mkdir("checks", { recursive: true });
  for (const id of ["sund", "probe", "sand", "echo"]) await exercise(id);
  console.log(
    "Offline Blood browser checks passed on Chromium",
    browser.version(),
  );
} finally {
  await browser.close();
}
