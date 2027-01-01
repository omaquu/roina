// Confirm that the real offline build uses ordered worker bytes. Compare the
// uploaded geometry to the one-lane path and to recovery from a bad result.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

const url = pathToFileURL("dist-web/probe.html").href + "?qa";
const browser = await chromium.launch({
  args: ["--enable-unsafe-swiftshader"],
});

async function capture(mode) {
  const page = await browser.newPage({
    offline: true,
    viewport: { width: 480, height: 270 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (r.url() !== url && !/^(data:|blob:)/.test(r.url()))
      errors.push(r.url());
  });
  await page.addInitScript((mode) => {
    const seen = (window.trace = { started: 0, closed: 0, jobs: 0, read: 0 });
    Object.defineProperty(navigator, "hardwareConcurrency", { value: 6 });
    window.Worker = class extends Worker {
      constructor(...args) {
        if (mode === "blocked")
          throw new DOMException("Blocked", "SecurityError");
        super(...args);
        seen.started++;
        this.addEventListener("message", () => seen.jobs++);
      }
      terminate() {
        seen.closed++;
        super.terminate();
      }
    };
    WebAssembly.Instance = new Proxy(WebAssembly.Instance, {
      construct(target, args) {
        const env = args[1].env;
        // Isolate startup counters from the later archipelago batches.
        // qa-stream-blood.mjs exercises that independent worker lifetime.
        env.roina_stream_submit = () => 0;
        const { roina_job_read, roina_mesh } = env;
        const bytes = (p, n) =>
          instance.exports.memory.buffer.slice(p, p + 4 * n);
        env.roina_job_read = (p, n) => {
          const status = roina_job_read(p, n);
          seen.read += status;
          if (status) {
            // A legal colour edit proves the accepted batch really reaches GL.
            if (mode === "tint")
              new Float32Array(instance.exports.memory.buffer, p, n)[6] = 0.125;
            seen.batch = bytes(p, n);
            if (mode === "corrupt")
              new Float32Array(instance.exports.memory.buffer, p, n)[n - 1] =
                NaN;
          }
          return status;
        };
        env.roina_mesh = (id, p, n) => {
          if (id === 0) seen.upload = bytes(p, n);
          return roina_mesh(id, p, n);
        };
        const instance = Reflect.construct(target, args);
        return instance;
      },
    });
  }, mode);
  try {
    await page.goto(url);
    await page.waitForFunction(
      () =>
        window.roina?.frames >= 2 || document.body.dataset.state === "error",
    );
    assert.equal(
      await page.getAttribute("body", "data-state"),
      "running",
      await page.textContent("#status"),
    );
    const result = await page.evaluate(async () => {
      const digest = async (data) =>
        Array.from(
          new Uint8Array(await crypto.subtle.digest("SHA-256", data)),
          (byte) => byte.toString(16).padStart(2, "0"),
        ).join("");
      const { batch, upload, ...counts } = window.trace;
      return {
        ...counts,
        workers: roina.workers,
        width: roina.poolWidth,
        length: upload.byteLength,
        mesh: await digest(upload),
        batch: batch ? await digest(batch) : null,
      };
    });
    const blocked = mode === "blocked";
    assert.equal(result.workers, blocked ? 0 : 4);
    assert.equal(result.started, result.workers);
    assert.equal(result.closed, result.started);
    assert.equal(result.jobs, blocked ? 0 : 9);
    assert.equal(result.read, blocked ? 0 : 1);
    assert.equal(result.width, 1);
    assert.ok(result.length > 0 && result.length % 240 === 0);
    if (!blocked) assert.equal(result.batch, result.mesh);
    assert.deepEqual(errors, []);
    console.log(
      mode,
      result.workers,
      "workers,",
      result.length,
      "bytes,",
      result.mesh,
    );
    return result.mesh;
  } finally {
    await page.close();
  }
}

try {
  const serial = await capture("blocked");
  assert.equal(await capture("parallel"), serial);
  assert.notEqual(await capture("tint"), serial);
  assert.equal(await capture("corrupt"), serial);
} finally {
  await browser.close();
}
