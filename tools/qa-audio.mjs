// Inspect Echo's real WASM imports and scheduled Web Audio buffers. Only
// navigator.getGamepads is simulated. No changes to the exported HTML.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

const browser = await chromium.launch({
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
try {
  const url = pathToFileURL("dist-web/echo.html").href + "?qa";
  const page = await browser.newPage({
    offline: true,
    viewport: { width: 640, height: 360 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (r.url() !== url && !r.url().startsWith("data:")) errors.push(r.url());
  });
  await page.addInitScript(() => {
    const q = (window.capture = {
      contexts: [],
      pad: null,
      keys: [],
      flushes: 0,
      blocks: 0,
      bad: 0,
      left: 0,
      right: 0,
      separation: 0,
      pending: new Set(),
    });
    navigator.getGamepads = () => [null, q.pad];
    window.AudioContext = new Proxy(AudioContext, {
      construct(target, args) {
        const context = Reflect.construct(target, args);
        q.contexts.push(context);
        return context;
      },
    });

    // Keep the borrowed PCM view only for the duration of the import.
    let pcm;
    WebAssembly.Instance = new Proxy(WebAssembly.Instance, {
      construct(target, args) {
        const env = args[1].env;
        const { roina_sound, roina_input } = env;
        env.roina_input = (ptr, n) => {
          roina_input(ptr, n);
          q.keys = Array.from(
            new Int32Array(instance.exports.memory.buffer, ptr, n),
          );
        };
        env.roina_sound = (ptr, n) => {
          if (n) pcm = new Float32Array(instance.exports.memory.buffer, ptr, n);
          const result = roina_sound(ptr, n);
          pcm = null;
          if (!n) {
            q.flushes++;
            if (!result || q.pending.size) q.bad++;
          }
          return result;
        };
        const instance = Reflect.construct(target, args);
        return instance;
      },
    });
    const source = AudioBufferSourceNode.prototype;
    const { start, stop } = source;
    source.start = function (...args) {
      const buffer = this.buffer;
      if (
        buffer.numberOfChannels !== 2 ||
        buffer.sampleRate !== 48000 ||
        buffer.length * 2 !== pcm?.length
      ) {
        q.bad++;
      } else {
        const left = buffer.getChannelData(0),
          right = buffer.getChannelData(1);
        for (let i = 0; i < buffer.length; i++) {
          const l = left[i],
            r = right[i];
          if (
            l !== pcm[i * 2] ||
            r !== pcm[i * 2 + 1] ||
            !(Math.abs(l) <= 1 && Math.abs(r) <= 1)
          )
            q.bad++;
          q.left = Math.max(q.left, Math.abs(l));
          q.right = Math.max(q.right, Math.abs(r));
          q.separation = Math.max(q.separation, Math.abs(l - r));
        }
      }
      start.apply(this, args);
      q.blocks++;
      q.pending.add(this);
      this.addEventListener("ended", () => q.pending.delete(this), {
        once: true,
      });
    };
    source.stop = function (...args) {
      stop.apply(this, args);
      q.pending.delete(this);
    };
  });

  async function frames(count = 3) {
    const target = await page.evaluate(
      (n) => (window.roina?.frames ?? 0) + n,
      count,
    );
    await page.waitForFunction(
      (n) =>
        window.roina?.frames >= n || document.body.dataset.state === "error",
      target,
    );
    assert.equal(
      await page.getAttribute("body", "data-state"),
      "running",
      await page.textContent("#status"),
    );
  }
  const metric = () => page.evaluate(() => roina.metric());
  async function pad(button = -1, y = 0) {
    await page.evaluate(
      ([button, y]) => {
        capture.pad =
          button < 0 && !y
            ? null
            : {
                mapping: "standard",
                connected: true,
                axes: [0, y],
                buttons: Array.from({ length: 16 }, (_, i) => ({
                  pressed: i === button,
                })),
              };
      },
      [button, y],
    );
    await frames();
    assert.deepEqual(await page.evaluate(() => capture.keys.slice(10, 14)), [
      Number(button >= 0 || y !== 0),
      0,
      y * 32767,
      button < 0 ? 0 : 1 << button,
    ]);
  }
  await page.goto(url);
  await frames();
  assert.equal(await page.evaluate(() => roina.test()), 1);
  assert.equal(await metric(), 0);
  await page.evaluate(() => document.querySelector("#screen").click());
  assert.equal(await page.evaluate(() => capture.contexts.length), 0);
  await page.click("#screen");
  await page.waitForFunction(() => capture.contexts[0]?.state === "running");
  await page.keyboard.down("w");
  await frames(4);
  assert.equal(await metric(), 1);
  // Echo's first effect sits to the left of the listener.
  assert.ok(
    await page.evaluate(
      () => capture.left > capture.right && capture.right > 0,
    ),
  );
  await page.keyboard.up("w");

  const before = await page.evaluate(() => capture.flushes);
  await page.keyboard.press("p");
  await frames();
  assert.ok(
    await page.evaluate(
      (n) => capture.flushes > n && !capture.pending.size,
      before,
    ),
  );
  const paused = await page.evaluate(() => capture.blocks);
  await pad(0);
  assert.equal(await metric(), 1);
  assert.equal(await page.evaluate(() => capture.blocks), paused);
  await pad();
  await pad(9); // Start resumes.
  await pad();
  await pad(0);
  assert.equal(await metric(), 2);
  await pad(); // Disconnect releases held controls.
  await pad(-1, -1);
  assert.equal(await metric(), 3);
  await pad();
  const stats = await page.evaluate(() => {
    const { blocks, bad, left, right, separation, flushes } = capture;
    return { blocks, bad, left, right, separation, flushes };
  });
  assert.equal(stats.bad, 0);
  assert.ok(stats.blocks > paused && stats.right > 0);
  await page.keyboard.press("r");
  await frames();
  assert.equal(await metric(), 0);
  assert.ok(
    await page.evaluate(
      (n) => capture.flushes > n && capture.bad === 0,
      stats.flushes,
    ),
  );
  await page.keyboard.press("Escape");
  await page.waitForSelector('body[data-state="stopped"] #restart');
  await page.waitForFunction(() => capture.contexts[0].state === "closed");
  assert.equal(await page.evaluate(() => capture.contexts.length), 1);
  // Device denial must leave the visual training mode and keyboard usable.
  await page.evaluate(() => {
    window.AudioContext = undefined;
    navigator.getGamepads = () => {
      throw new DOMException("Denied", "SecurityError");
    };
  });
  await page.click("#restart");
  await frames();
  await page.keyboard.press("w");
  await frames();
  assert.equal(await metric(), 1);
  assert.equal(await page.evaluate(() => capture.contexts.length), 1);
  await page.evaluate(() => {
    for (const type of ["keydown", "keyup"])
      window.dispatchEvent(new KeyboardEvent(type, { code: "ArrowUp" }));
  });
  await frames();
  assert.equal(await metric(), 2);
  assert.deepEqual(errors, []);
  console.log(
    "Echo Web Audio and simulated gamepad passed",
    browser.version(),
    stats,
  );
} finally {
  await browser.close();
}
