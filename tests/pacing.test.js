import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { makePacing, measureJS } from "./abi/pacing.js";
const bytes = readFileSync(
  process.env.ROINA_PACING || "engine/pacing/pacing.wasm",
);
const module = new WebAssembly.Module(bytes);

test("two frame profiler instances can share compiled code without sharing memory", () => {
  const a = makePacing(module),
    b = makePacing(module);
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
  const measure = makePacing(module);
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
