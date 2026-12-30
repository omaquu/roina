import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { makePacing, measureJS } from "../engine/pacing/kernel.js";
import { FrameWindow } from "../engine/pacing/window.js";
import { embeddedModule } from "../engine/blood/embedded.js";
const bytes = readFileSync(
  process.env.ROINA_PACING || "engine/pacing/pacing.wasm",
);
const load = embeddedModule(
  `data:application/wasm;base64,${bytes.toString("base64")}`,
);

test("pinned frame profiler can be initialized offline and shares only compiled code", () => {
  const lock = JSON.parse(readFileSync("engine/pacing/build.json", "utf8"));
  assert.equal(lock.abi, 1);
  assert.equal(lock.blood, "0.0.28");
  for (const name of ["package.blood", "pacing.blood", "pacing.wasm"])
    assert.equal(
      createHash("sha256")
        .update(readFileSync("engine/pacing/" + name))
        .digest("hex"),
      lock.sha256[name],
    );
  assert.equal(load(), load());
  assert.deepEqual(WebAssembly.Module.imports(load()), []);
  assert.throws(embeddedModule("https://invalid.invalid/not-local.wasm"));
  assert.throws(embeddedModule("data:application/wasm;base64,AA=="));
  const a = makePacing(load()),
    b = makePacing(load());
  const values = new Float64Array([34, 33, 50, 51, 2, 10]);
  const result = a(values);
  assert.deepEqual(b(new Float64Array([1])).p50Ms, 1);
  assert.deepEqual(result, {
    frames: 6,
    elapsedMs: 180,
    fps: 6000 / 180,
    p50Ms: 33,
    p95Ms: 51,
    p99Ms: 51,
    maxMs: 51,
    over33: 3,
    over50: 1,
  });
});
test("all 240 supported window lengths agree across the JS and real Blood ABI and never mutate inputs", () => {
  const measure = makePacing(load());
  const source = new Float64Array(242);
  let state = 12345;
  for (let n = 1; n <= 240; n++) {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    source[n] =
      n % 15 === 0 ? 50 : n % 7 === 0 ? 33 : ((state % 120000) + 1) / 1000;
    const view = source.subarray(1, n + 1),
      copy = view.slice();
    const values = measure(view);
    assert.deepEqual(values, measureJS(copy));
    assert.deepEqual(view, copy);
    const sorted = Array.from(copy).sort((a, b) => a - b);
    for (const p of [50, 95, 99])
      assert.equal(values[`p${p}Ms`], sorted[Math.ceil((p * n) / 100) - 1]);
  }
});
test("a wrapped frame window and paused profile agree with raw samples, no hidden fallback", () => {
  const meter = new FrameWindow(() => makePacing(load()));
  let t = 10;
  meter.push(t);
  const gaps = [];
  for (let i = 0; i < 600; i++) {
    const dt = i % 29 === 0 ? 78.25 : 8.5;
    gaps.push(dt);
    meter.push((t += dt));
    if (i === 270) {
      meter.pause();
      meter.push((t += 36000));
    }
    if (i % 11 === 0)
      assert.deepEqual(meter.snapshot(), {
        ...measureJS(new Float64Array(gaps.slice(-240))),
        backend: "Blood",
      });
  }
  assert.equal(meter.snapshot().frames, 240);
  meter.reset();
  assert.equal(meter.snapshot(), null);
});
