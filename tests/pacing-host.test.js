import test from "node:test";
import assert from "node:assert/strict";
import { makePacing, measureJS } from "../engine/pacing/kernel.js";

function checkInvalid(measure) {
  const detached = Float64Array.of(1);
  structuredClone(detached.buffer, { transfer: [detached.buffer] });
  for (const input of [
    [1],
    Float32Array.of(1),
    detached,
    new Float64Array(),
    new Float64Array(241).fill(1),
    Float64Array.of(Number.MIN_VALUE),
  ])
    assert.throws(() => measure(input), RangeError);
  for (const ms of [0, -1, NaN, Infinity, -Infinity, 86_400_000.01]) {
    const input = Float64Array.of(30, 10, ms);
    assert.throws(() => measure(input), RangeError);
    assert.deepEqual([...input], [30, 10, ms]);
  }
}

test("JS rejects invalid views, intervals and overflowing rates", () =>
  checkInvalid(measureJS));

const sample = [34, 33, 50, 51, 2, 10];
const expected = {
  frames: 6,
  elapsedMs: 180,
  fps: 6000 / 180,
  p50Ms: 33,
  p95Ms: 51,
  p99Ms: 51,
  maxMs: 51,
  over33: 3,
  over50: 1,
};

test("JS measures elapsed rate and strict stalls without sorting the caller's slice", () => {
  const storage = new Float64Array([NaN, ...sample, -1]);
  const input = storage.subarray(1, -1);
  const result = measureJS(input);
  assert.deepEqual(result, expected);
  assert.notEqual(result, measureJS(input));
  assert.deepEqual([...storage], [NaN, ...sample, -1]);
});

test("JS sums before sorting and uses nearest ranks through full capacity", () => {
  const ordered = new Float64Array([86_400_000, 6e-9, 6e-9]);
  assert.equal(measureJS(ordered).elapsedMs, 86_400_000);
  const full = Float64Array.from({ length: 240 }, (_, i) => 240 - i);
  assert.deepEqual(measureJS(full), {
    frames: 240,
    elapsedMs: 28920,
    fps: 240000 / 28920,
    p50Ms: 120,
    p95Ms: 228,
    p99Ms: 238,
    maxMs: 240,
    over33: 207,
    over50: 190,
  });
});

const output = [180, 6000 / 180, 33, 51, 51, 51, 3, 1];
const bytes = (240 + 8) * 8;

// Only the instance is synthetic: growing real memory detaches prior views.
function stub(t) {
  const api = {
    memory: new WebAssembly.Memory({ initial: 1 }),
    __wasm_call_ctors: t.mock.fn(),
    blood_alloc: t.mock.fn(() => 32),
    roina_pacing: t.mock.fn(),
  };
  t.mock.method(WebAssembly, "Instance", function () {
    return { exports: api };
  });
  return api;
}

test("Blood reuses one disjoint arena, survives growth and returns owned snapshots", (t) => {
  const api = stub(t);
  const storage = new Float64Array([0, ...sample, NaN]);
  const inputs = [
    storage.subarray(1, -1),
    new Float64Array(240).fill(10),
    Float64Array.of(10),
  ];
  let calls = 0;
  api.roina_pacing = (p, n, q, size) => {
    const input = inputs[calls++];
    assert.deepEqual([p, n, q, size], [32, input.length, 32 + 240 * 8, 8]);
    const scratch = new Float64Array(api.memory.buffer, p, n);
    assert.deepEqual(scratch, input);
    scratch.sort();
    api.memory.grow(1);
    new Float64Array(api.memory.buffer, q, size).set(
      n === 6 ? output : [10 * n, 100, 10, 10, 10, 10, 0, 0],
    );
    return n;
  };
  const measure = makePacing({});
  const snapshots = inputs.map(measure);
  new Uint8Array(api.memory.buffer).fill(0);
  assert.deepEqual([...storage], [0, ...sample, NaN]);
  assert.deepEqual(snapshots, [
    expected,
    measureJS(inputs[1]),
    measureJS(inputs[2]),
  ]);
  assert.equal(calls, inputs.length);
  assert.equal(api.__wasm_call_ctors.mock.callCount(), 1);
  assert.deepEqual(
    api.blood_alloc.mock.calls.map((c) => c.arguments),
    [[bytes, 16]],
  );
});

test("invalid intervals never reach Blood", (t) => {
  const api = stub(t);
  checkInvalid(makePacing({}));
  assert.equal(api.roina_pacing.mock.callCount(), 0);
});

test("host rejects wrong counts, corrupt statistics and traps without mutating input", (t) => {
  const api = stub(t);
  const input = new Float64Array(sample);
  function reject(values, count = sample.length) {
    api.roina_pacing = (p, n, q, size) => {
      new Float64Array(api.memory.buffer, p, n).sort();
      new Float64Array(api.memory.buffer, q, size).set(values);
      if (count === "trap") throw new WebAssembly.RuntimeError("trap");
      return count;
    };
    const measure = makePacing({});
    assert.throws(
      () => measure(input),
      count === "trap" ? WebAssembly.RuntimeError : /result/,
    );
    assert.deepEqual([...input], sample);
  }
  for (const count of [0, 5, 7, "trap"]) reject(output, count);
  for (let i = 0; i < output.length; i++) {
    reject(output.with(i, NaN));
    reject(output.with(i, Infinity));
  }
  for (const [i, value] of [
    [0, 0],
    [0, 181],
    [1, -1],
    [1, 25],
    [2, 0],
    [2, 32], // plausible but absent
    [2, 34], // observed but not the median
    [2, 52],
    [3, 50],
    [3, 52],
    [4, 52],
    [5, 181],
    [5, 52],
    [6, 2],
    [7, 0],
    [6, 1.5],
    [6, 7],
    [7, -1],
    [7, 0.5],
    [7, 4],
  ])
    reject(output.with(i, value));
});

test("partial output cannot inherit a valid stall count from the previous call", (t) => {
  const api = stub(t);
  let values = output;
  api.roina_pacing = (p, n, q, size) => {
    new Float64Array(api.memory.buffer, q, size).set(values);
    return n;
  };
  const measure = makePacing({});
  const input = new Float64Array(sample);
  assert.deepEqual(measure(input), expected);
  values = output.slice(0, -1);
  assert.throws(() => measure(input), /result/);
});

test("host rejects a missing kernel and null, misaligned or out-of-bounds arenas", (t) => {
  const api = stub(t);
  delete api.__wasm_call_ctors;
  const end = api.memory.buffer.byteLength - bytes;
  for (const p of [0, -16, 40, 32.5, 2 ** 32 + 32, end + 16, NaN]) {
    api.blood_alloc = () => p;
    assert.throws(() => makePacing({}), /allocation/);
  }
  api.blood_alloc = () => end;
  assert.equal(typeof makePacing({}), "function");
  delete api.roina_pacing;
  assert.throws(() => makePacing({}), /roina_pacing/);
});

test("host refuses input borrowed from its own memory before changing either slice", (t) => {
  const api = stub(t);
  const measure = makePacing({});
  for (const offset of [32, 32 + 240 * 8]) {
    const view = new Float64Array(api.memory.buffer, offset, sample.length);
    view.set(sample);
    assert.throws(() => measure(view), RangeError);
    assert.deepEqual([...view], sample);
  }
  assert.equal(api.roina_pacing.mock.callCount(), 0);
});
