// Exercise the packaged Sand Hopper loop in an offline browser. Advance
// presentation explicitly so even a fast worker can miss an update by design.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

const url = pathToFileURL("dist-web/sand.html").href + "?qa";
const browser = await chromium.launch({
  args: ["--enable-unsafe-swiftshader"],
});

function instrument(mode) {
  const trace = (window.trace = {
    started: 0,
    closed: 0,
    replies: 0,
    reads: 0,
    uploads: [],
  });
  Object.defineProperty(navigator, "hardwareConcurrency", { value: 6 });
  window.Worker = class extends Worker {
    constructor(...args) {
      if (mode === "blocked") throw new DOMException("Denied", "SecurityError");
      super(...args);
      trace.started++;
      this.addEventListener("message", () => trace.replies++);
    }
    postMessage(...args) {
      if (mode !== "hang") super.postMessage(...args);
    }
    terminate() {
      trace.closed++;
      super.terminate();
    }
  };

  let callback,
    frame = 0,
    now = 0;
  window.requestAnimationFrame = (fn) => {
    callback = fn;
    return ++frame;
  };
  window.cancelAnimationFrame = (id) => {
    if (id === frame) callback = null;
  };
  window.advanceFrame = (ticks) => {
    now += (ticks * 1000) / 60;
    const run = callback;
    callback = null;
    run(now);
  };

  WebAssembly.Instance = new Proxy(WebAssembly.Instance, {
    construct(target, args) {
      const env = args[1].env;
      const { roina_job_read, roina_mesh } = env;
      env.roina_job_read = (ptr, n) => {
        const status = roina_job_read(ptr, n);
        if (status) {
          trace.reads++;
          const values = new Float32Array(
            instance.exports.memory.buffer,
            ptr,
            n,
          );
          // A permitted colour change proves GL consumes the returned data.
          if (mode === "tint") values[6] = 0.125;
          if (mode === "corrupt") values[n - 1] = NaN;
        }
        return status;
      };
      env.roina_mesh = (id, ptr, n) => {
        if (id === 3) {
          const bytes = instance.exports.memory.buffer.slice(ptr, ptr + 4 * n);
          trace.uploads.push(
            crypto.subtle
              .digest("SHA-256", bytes)
              .then((hash) =>
                Array.from(new Uint8Array(hash), (x) =>
                  x.toString(16).padStart(2, "0"),
                ).join(""),
              ),
          );
        }
        return roina_mesh(id, ptr, n);
      };
      const instance = Reflect.construct(target, args);
      return instance;
    },
  });
}

async function run(mode) {
  const page = await browser.newPage({
    offline: true,
    viewport: { width: 420, height: 270 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (r.url() !== url && !/^(data:|blob:)/.test(r.url()))
      errors.push(r.url());
  });
  const wait = (fn, value) =>
    page.waitForFunction(fn, value, { polling: 20, timeout: 15000 });
  const ready = async () => {
    await wait(() =>
      ["running", "error"].includes(document.body.dataset.state),
    );
    assert.equal(
      await page.getAttribute("body", "data-state"),
      "running",
      await page.textContent("#status"),
    );
  };
  const step = (ticks = 0) =>
    page.evaluate((n) => window.advanceFrame(n), ticks);
  const press = async (key) => {
    await page.keyboard.press(key);
    await step();
  };
  const report = () =>
    page.evaluate(async () => ({
      ...trace,
      uploads: await Promise.all(trace.uploads),
    }));
  async function noWorkers() {
    const { started, closed } = await report();
    assert.equal(closed, started);
    // Chromium can send its worker-close events after terminate() returns.
    const deadline = Date.now() + 5000;
    while (page.workers().length && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, 20));
    }
    assert.equal(page.workers().length, 0);
  }
  try {
    await page.addInitScript(instrument, mode);
    await page.goto(url);
    await ready();
    await step();
    await step(8);
    if (mode === "blocked") {
      await step(8);
    } else if (mode === "hang") {
      // No worker replies. The age cap and then pause each force a fresh bed.
      for (let i = 0; i < 7; i++) await step();
      await noWorkers();
      await step(8);
      await press("p");
      await noWorkers();
      assert.equal((await report()).started, 8);
    } else {
      await wait(() => trace.replies === 8);
      // The next eight ticks change the bed. Deliver them before the read
      // to test that the previous, already complete batch gets dropped.
      await step(mode === "stale" ? 8 : 0);
      if (mode !== "stale") await step(8);
      await wait(() => trace.replies === 16);
      await step();
    }
    const before = await report();
    if (mode === "parallel") {
      // Reset while a batch is pending, then lose the new graphics context
      // with another outstanding batch. Neither generation can survive.
      await step(8);
      await press("r");
      await noWorkers();
      assert.equal((await report()).uploads.at(-1), before.uploads[0]);
      await step(8);
      assert.equal((await report()).started, 8);
      await page.evaluate(() => {
        const gl = document.querySelector("#screen").getContext("webgl2");
        gl.getExtension("WEBGL_lose_context").loseContext();
      });
      await wait(() => document.body.dataset.state === "error");
      assert.match(await page.textContent("#status"), /context.*lost/i);
      await noWorkers();
      await page.evaluate(() => document.querySelector("#restart").click());
      await ready();
      await step();
      await noWorkers();
      assert.equal((await report()).uploads.at(-1), before.uploads[0]);
      await step(8);
      assert.equal((await report()).started, 12);
    }
    await press("Escape");
    assert.equal(await page.getAttribute("body", "data-state"), "stopped");
    await noWorkers();
    assert.deepEqual(errors, []);
    console.log(
      "Sand",
      mode,
      before.started,
      "workers",
      before.reads,
      "batches read",
      before.uploads.length,
      "uploads",
    );
    return before;
  } finally {
    await page.close();
  }
}

try {
  const serial = await run("blocked");
  assert.equal(serial.started, 0);
  assert.equal(serial.uploads.length, 3);
  assert.equal(new Set(serial.uploads).size, 3);
  const parallel = await run("parallel");
  assert.equal(parallel.started, 4);
  assert.equal(parallel.reads, 2);
  assert.deepEqual(parallel.uploads, serial.uploads);
  const stale = await run("stale");
  assert.equal(stale.started, 4);
  assert.equal(stale.reads, 1);
  assert.deepEqual(stale.uploads, [serial.uploads[0], serial.uploads[2]]);
  const hung = await run("hang");
  assert.deepEqual(hung.uploads, serial.uploads);
  const bad = await run("corrupt");
  assert.equal(bad.reads, 2);
  assert.deepEqual(bad.uploads, serial.uploads);
  const tint = await run("tint");
  assert.equal(tint.uploads.length, 3);
  assert.notEqual(tint.uploads[1], serial.uploads[1]);
} finally {
  await browser.close();
}
