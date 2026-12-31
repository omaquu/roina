// Exercise the packaged Blood streaming client offline. Drive the normal frame
// callback so a completed batch can become stale before the next presentation.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

const url = pathToFileURL("dist-web/probe.html").href + "?qa&profile";

function instrument(mode) {
  Object.defineProperty(navigator, "hardwareConcurrency", { value: 6 });
  const test = (window.test = {
    started: 0,
    closed: 0,
    replies: 0,
    expected: 0,
    corrupt: 0,
    hold: mode === "hung",
  });
  const check = (ok, reason) => {
    if (!ok) throw Error(reason);
  };
  // Only withhold streaming messages. Startup still exercises its nine jobs.
  let streaming = false;
  window.Worker = class extends Worker {
    constructor(...args) {
      if (mode === "denied") throw new DOMException("Denied", "SecurityError");
      super(...args);
      test.started++;
      this.addEventListener("message", () => {
        if (streaming) test.replies++;
      });
    }
    postMessage(...args) {
      if (!streaming || !test.hold) super.postMessage(...args);
    }
    terminate() {
      test.closed++;
      super.terminate();
    }
  };

  let callback,
    frame = 0,
    now = 0,
    uploads,
    evicted,
    bytes;
  const slots = new Map();
  window.requestAnimationFrame = (fn) => {
    callback = fn;
    return ++frame;
  };
  window.cancelAnimationFrame = (id) => {
    if (id === frame) callback = null;
  };
  window.advance = (ticks) => {
    now += (ticks * 1000) / 60;
    const run = callback;
    callback = null;
    uploads = evicted = 0;
    run(now);
    if (document.body.dataset.state === "stopped") return;
    check(
      document.body.dataset.state === "running",
      document.querySelector("#status").textContent,
    );
    const row = roinaProfile.rows.at(-1);
    const r = row.type === "summary" ? roinaProfile.rows.at(-2) : row;
    const s = r.stream;
    check(
      s.uploads === uploads && uploads <= s.budget && s.budget === 3,
      "Upload budget",
    );
    check(s.evicted === evicted, "Eviction count");
    check(s.resident_bytes === bytes && slots.size <= 9, "Resident accounting");
    check(
      s.inflight >= 0 && s.inflight <= 3 && s.queue_us >= 0,
      "Queue limits",
    );
    check(
      s.missing >= 0 && s.missing <= 9 && s.revision > 0,
      "Invalid revision",
    );
    return { ...s, tick: r.ticks, metric: roina.metric(), backend: r.backend };
  };

  WebAssembly.Instance = new Proxy(WebAssembly.Instance, {
    construct(target, args) {
      slots.clear();
      bytes = 0;
      streaming = false;
      const gl = () => document.querySelector("canvas").getContext("webgl2");
      const env = args[1].env;
      const {
        roina_stream_submit,
        roina_job_read,
        roina_mesh,
        roina_mesh_release,
        roina_draw,
      } = env;
      env.roina_stream_submit = (rev, count, ...rest) => {
        streaming = true;
        check(count >= 1 && count <= 3, "Request count");
        const result = roina_stream_submit(rev, count, ...rest);
        if (result === 1) test.expected = test.replies + count;
        return result;
      };
      env.roina_job_read = (ptr, n) => {
        const status = roina_job_read(ptr, n);
        if (status && streaming && ["corrupt", "reordered"].includes(mode)) {
          const batch = new Float32Array(
            instance.exports.memory.buffer,
            ptr,
            n,
          );
          if (mode === "corrupt") batch[n - 1] = NaN;
          else {
            // Each header holds x, z, payload length and two checksum words.
            // Rotate the first valid packet to the end without breaking its
            // checksum. Only the expected order of the request has changed.
            const end = 5 + batch[2];
            check(Number.isInteger(end) && end > 5 && end < n, "Packet size");
            const first = batch.slice(0, end);
            batch.copyWithin(0, end);
            batch.set(first, n - end);
          }
          test.corrupt++;
        }
        return status;
      };
      env.roina_mesh = (id, ptr, n) => {
        const ok = roina_mesh(id, ptr, n);
        if (id >= 3 && id <= 12) {
          check(ok && !slots.has(id), "Failed upload or overwritten live slot");
          const g = gl();
          const buffer = g.getParameter(g.ARRAY_BUFFER_BINDING);
          const vao = g.getParameter(g.VERTEX_ARRAY_BINDING);
          check(
            g.getBufferParameter(g.ARRAY_BUFFER, g.BUFFER_SIZE) === n * 4,
            "GL allocation",
          );
          slots.set(id, { buffer, vao, size: n * 4 });
          bytes += n * 4;
          check(
            slots.size <= 10 && bytes <= 7864320,
            "Transient residency limit",
          );
          uploads++;
        }
        return ok;
      };
      env.roina_mesh_release = (id) => {
        const old = slots.get(id);
        const result = roina_mesh_release(id);
        if (old) {
          check(
            !gl().isBuffer(old.buffer) && !gl().isVertexArray(old.vao),
            "Live GL handle after eviction",
          );
          if (uploads) {
            check(slots.size === 10, "Eviction before replacement");
            evicted++;
          }
          bytes -= old.size;
          slots.delete(id);
        }
        return result;
      };
      env.roina_draw = (id, ptr, n) => {
        if (id >= 3 && id <= 12) {
          const slot = slots.get(id);
          const model = new Float32Array(
            instance.exports.memory.buffer,
            ptr,
            n,
          );
          const key = [model[12] / 40, model[14] / 40].join(",");
          check(
            slot && (!slot.key || slot.key === key),
            "Mesh moved between cells",
          );
          slot.key = key;
        }
        return roina_draw(id, ptr, n);
      };
      const instance = Reflect.construct(target, args);
      return instance;
    },
  });
  // Read settled resident VBOs, including chunks culled on the current frame.
  window.readGrid = async () => {
    const gl = document.querySelector("canvas").getContext("webgl2");
    const previous = gl.getParameter(gl.ARRAY_BUFFER_BINDING);
    const cells = {};
    for (const { buffer, key, size } of slots.values()) {
      check(key && !cells[key], "Duplicate or never drawn cell " + key);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      const data = new Uint8Array(size);
      gl.getBufferSubData(gl.ARRAY_BUFFER, 0, data);
      const hash = await crypto.subtle.digest("SHA-256", data);
      cells[key] = Array.from(new Uint8Array(hash), (v) =>
        v.toString(16).padStart(2, "0"),
      ).join("");
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, previous);
    check(gl.getError() === gl.NO_ERROR, "GL error after readback");
    return cells;
  };
}

async function run(browser, mode) {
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
  const wait = (fn) =>
    page.waitForFunction(fn, null, { polling: 20, timeout: 15000 });
  const ready = () => wait(() => document.body.dataset.state === "running");
  const rows = [];
  async function step(ticks = 0, key) {
    // Let healthy workers deliver before polling, even on a busy CI runner.
    // A held batch instead advances to cancellation or the frame timeout.
    if (rows.at(-1)?.inflight)
      await wait(() => test.hold || test.replies >= test.expected);
    if (key) await page.keyboard.press(key);
    const row = await page.evaluate((n) => advance(n), ticks);
    if (row) rows.push(row);
    return row;
  }
  async function settle(x, z) {
    for (let i = 0; i < 40; i++) {
      const row = rows.at(-1);
      assert.deepEqual([row.x, row.z], [x, z]);
      if (!row.missing && !row.inflight) return row;
      await step();
    }
    assert.fail("Unsettled " + mode + " " + JSON.stringify(rows.at(-1)));
  }
  async function stopped() {
    assert.ok(await page.evaluate(() => test.started === test.closed));
    const deadline = Date.now() + 5000;
    while (page.workers().length && Date.now() < deadline)
      await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(page.workers().length, 0);
  }
  try {
    await page.addInitScript(instrument, mode);
    await page.goto(url);
    await ready();
    assert.equal((await step()).missing, 9);
    const origin = await settle(0, 0);
    const away = await step(15, "w");
    assert.equal(away.z, -1);
    if (mode === "workers") assert.equal(away.inflight, 3);
    const back = await step(15, "s");
    if (mode === "workers") {
      assert.equal(back.stale, 3);
      assert.equal(back.uploads, 0);
    }
    assert.equal((await settle(0, 0)).digest, origin.digest);
    for (let i = 0; i < 8; i++) await step(15, "w");
    await step(0, "c");
    for (let i = 0; i < 4; i++) await step(15, "s");
    const final = await settle(3, -6);
    assert.ok(rows.some((r) => r.evicted > 0));
    // Orbit once so the draw boundary has identified all nine world positions.
    for (let i = 0; i < 20; i++) await step(15, "d");
    const cells = await page.evaluate(() => readGrid());
    assert.equal(Object.keys(cells).length, 9);
    for (let x = 2; x <= 4; x++)
      for (let z = -7; z <= -5; z++) assert.ok(cells[[x, z].join(",")]);
    const counts = await page.evaluate(() => test);
    if (mode === "denied") assert.equal(counts.started, 0);
    if (["hung", "corrupt", "reordered"].includes(mode)) {
      assert.ok(counts.expected > 0 && rows.some((r) => r.fallback));
      if (mode === "hung") {
        assert.equal(counts.replies, 0);
        const start = rows.findIndex((r) => r.inflight > 0);
        assert.ok(start >= 0);
        assert.equal(rows.findIndex((r) => r.fallback) - start, 8);
      } else assert.ok(counts.corrupt > 0);
    }
    if (mode === "workers") {
      assert.ok(rows.some((r) => r.backend === "web"));
      await page.evaluate(() => {
        test.hold = true;
      });
      assert.ok((await step(15, "s")).inflight);
      const pause = await step(0, "p");
      assert.equal(pause.inflight + pause.missing, 0);
      await stopped();
      assert.equal((await step(15, "s")).metric, pause.metric);
      await step(0, "p");
      assert.ok((await step(15, "s")).inflight);
      const reset = await step(0, "r");
      assert.equal(reset.tick, 0);
      assert.equal(reset.resident_bytes, 0);
      await stopped();
      assert.ok((await step()).inflight);
      await page.evaluate(() => {
        document
          .querySelector("canvas")
          .getContext("webgl2")
          .getExtension("WEBGL_lose_context")
          .loseContext();
      });
      await wait(() => document.body.dataset.state === "error");
      assert.match(await page.textContent("#status"), /context.*lost/i);
      await stopped();
      await page.evaluate(() => document.querySelector("#restart").click());
      await ready();
      await step();
      assert.ok((await step()).inflight);
    }
    await step(0, "Escape");
    assert.equal(await page.getAttribute("body", "data-state"), "stopped");
    await stopped();
    assert.deepEqual(errors, []);
    console.log(
      "Citadel",
      mode,
      "digest",
      final.digest,
      "batches",
      rows.filter((r) => r.backend === "web").length,
    );
    return {
      tick: final.tick,
      metric: final.metric,
      digest: final.digest,
      cells,
    };
  } finally {
    await page.close();
  }
}

const browser = await chromium.launch({
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const serial = await run(browser, "denied");
  for (const mode of ["workers", "corrupt", "reordered", "hung"])
    assert.deepEqual(await run(browser, mode), serial);
} finally {
  await browser.close();
}
