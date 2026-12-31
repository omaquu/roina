// Device boundary only. Use real WebGL 2 draw calls. Control timer readiness
// separately because a software WebGL implementation may not expose timers.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";

const source = await readFile("native/platform/web.js", "base64");
const browser = await chromium.launch({
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({ offline: true });
  const result = await page.evaluate(async (url) => {
    const { createHost } = await import(url);
    const canvas = document.createElement("canvas");
    const gl = canvas.getContext("webgl2");
    const host = createHost(canvas);
    const memory = new WebAssembly.Memory({ initial: 1 });
    host.attach({ memory });
    const api = host.imports;
    const shader = (offset, code) => {
      const bytes = new TextEncoder().encode("#version 330 core\n" + code);
      new Uint8Array(memory.buffer, offset, bytes.length).set(bytes);
      return bytes.length;
    };
    const vert = shader(
      0,
      "layout(std140) uniform Frame{mat4 m;}; uniform mat4 model; void main(){gl_Position=m*model*vec4(0.,0.,0.,1.);}",
    );
    const frag = shader(512, "out vec4 color; void main(){color=vec4(1.0);}");
    if (!api.roina_open(1, 1, 0, vert, 512, frag))
      throw Error("WebGL setup failed");
    const ext = { TIME_ELAPSED_EXT: 0x88bf, GPU_DISJOINT_EXT: 0x8fbb };
    const allocated = new Set();
    let active,
      reads = 0,
      requests = 0,
      peak = 0;
    let available = false,
      disjoint = false,
      supported = false;
    gl.getExtension = (name) => {
      if (name !== "EXT_disjoint_timer_query_webgl2") throw Error(name);
      requests++;
      return supported ? ext : null;
    };
    gl.createQuery = () => {
      const q = {};
      allocated.add(q);
      peak = Math.max(peak, allocated.size);
      return q;
    };
    gl.beginQuery = (target, q) => {
      if (active || !allocated.has(q) || target !== ext.TIME_ELAPSED_EXT)
        throw Error("Invalid query");
      active = q;
    };
    gl.endQuery = () => {
      if (!active) throw Error("No active query");
      active = null;
    };
    gl.deleteQuery = (q) => {
      if (q === active || !allocated.delete(q)) throw Error("Invalid deletion");
    };
    gl.getParameter = (key) => {
      if (key !== ext.GPU_DISJOINT_EXT) throw Error("Unexpected parameter");
      return disjoint;
    };
    gl.getQueryParameter = (q, key) => {
      if (!allocated.has(q) || active === q) throw Error("Invalid query read");
      if (key === gl.QUERY_RESULT_AVAILABLE) return available;
      if (key !== gl.QUERY_RESULT || !available || disjoint)
        throw Error("Unsafe timer read");
      reads++;
      return 2500000;
    };
    const draw = () => {
      api.roina_mesh(0, 1024, 30);
      api.roina_mesh(1, 1024, 29);
      api.roina_begin(1280, 48);
      api.roina_draw(0, 1536, 16);
      api.roina_draw(1, 1536, 16);
    };
    const frame = (id) => {
      api.roina_profile_begin(id);
      draw();
      api.roina_present();
      if (id === 2) memory.grow(1);
      const stats = new Float64Array(memory.buffer, 2048, 12);
      stats.fill(17);
      api.roina_profile_end(2048, 11);
      if (
        stats[11] !== 17 ||
        stats[0] !== 120 ||
        !(stats[1] >= 0) ||
        stats[2] !== 1 ||
        gl.getError()
      )
        throw Error("Counter mismatch");
      return Array.from(stats.slice(3, 6));
    };
    draw();
    api.roina_present();
    if (requests) throw Error("Profiling was not enabled");
    const missing = frame(0);
    supported = true;
    const setup = frame(0);
    if (allocated.size) throw Error("Setup used frame timers");
    for (let i = 1; i <= 5; i++) frame(i);
    available = true;
    const delayed = frame(6);
    disjoint = true;
    const rejected = frame(7);
    disjoint = false;
    const recovered = frame(8);
    frame(0);
    if (allocated.size) throw Error("Reset leaked queries");
    frame(1);
    api.roina_profile_begin(2);
    draw();
    canvas.dispatchEvent(new Event("webglcontextlost"));
    if (allocated.size || active) throw Error("Loss leaked queries");
    host.dispose();
    return { missing, setup, delayed, rejected, recovered, peak, reads };
  }, "data:text/javascript;base64," + source);
  assert.deepEqual(result, {
    missing: [-1, -1, 0],
    setup: [-1, -1, 1],
    delayed: [0.0025, 1, 1],
    rejected: [-1, -1, 1],
    recovered: [0.0025, 7, 1],
    peak: 4,
    reads: 3,
  });
  console.log(
    "WebGL counters, unavailable, delayed and disjoint timers, teardown passed",
  );
} finally {
  await browser.close();
}
