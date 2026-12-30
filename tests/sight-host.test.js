import test from "node:test";
import assert from "node:assert/strict";
import { makeSight, stepSightJS } from "../engine/sight/kernel.js";

const layout = { width: 3, originX: -2, originZ: 5, spacing: 2 };

test("sight uses strict circles at z-major cell centers and remembers prior visits", () => {
  const grid = new Uint8Array([0, 2, 0, 0, 255, 1]);
  const sensors = new Float64Array([-2, 5, 2, 2, 7, 0.5, 0, 5, -3, 2, 5, 0]);
  const before = sensors.slice();
  assert.equal(stepSightJS(grid, sensors, layout), 6);
  assert.deepEqual([...grid], [2, 1, 0, 0, 1, 2]);
  assert.deepEqual(sensors, before);
  assert.equal(stepSightJS(grid, new Float64Array(), layout), 6);
  assert.deepEqual([...grid], [1, 1, 0, 0, 1, 1]);
});

function checkInvalid(step) {
  const grid = new Uint8Array([0, 2, 255]);
  const sensors = new Float64Array([-2, 5, 1]);
  const detached = sensors.slice();
  structuredClone(detached.buffer, { transfer: [detached.buffer] });
  const invalid = (history, observers, params) => {
    const before = history.slice();
    assert.throws(() => step(history, observers, params));
    assert.deepEqual(history, before);
  };
  for (const history of [
    [0, 2, 1],
    new Uint8ClampedArray(3),
    new Uint8Array(),
    new Uint8Array(4),
    new Uint8Array(65538),
  ])
    invalid(history, sensors, layout);
  for (const observers of [
    [],
    new Float32Array(3),
    new Float64Array(4),
    new Float64Array(3 * 1025),
    detached,
    new Float64Array([-2, 5, 1, 0, NaN, 2]),
    new Float64Array([Infinity, 0, 1]),
    new Float64Array([0, 0, -Infinity]),
    new Float64Array([0, 0, Number.MAX_VALUE]),
  ])
    invalid(grid, observers, layout);
  invalid(new Uint8Array(sensors.buffer, 2, 3), sensors, layout);
  for (const bad of [
    { width: 0 },
    { width: -1 },
    { width: 1.5 },
    { width: 2 },
    { width: "3" },
    { originX: NaN },
    { originZ: -Infinity },
    { spacing: 0 },
    { spacing: -1 },
    { spacing: Infinity },
    { spacing: Number.MAX_VALUE },
  ])
    invalid(grid, sensors, { ...layout, ...bad });
  invalid(grid, sensors, null);
  invalid(grid, sensors, {});
}

test("JS rejects invalid inputs before writing any cells", () =>
  checkInvalid(stepSightJS));

// Replace only the instance boundary. Real linear memory detaches old views on growth.
function stub(t) {
  const api = {
    memory: new WebAssembly.Memory({ initial: 2 }),
    __wasm_call_ctors: t.mock.fn(),
    blood_alloc: t.mock.fn(() => 32),
    roina_sight: t.mock.fn(),
  };
  t.mock.method(WebAssembly, "Instance", function () {
    return { exports: api };
  });
  return api;
}

test("host reuses aligned slices and commits from current memory after growth", (t) => {
  const api = stub(t);
  const storage = new ArrayBuffer(48);
  const sensors = new Float64Array(storage, 8, 3);
  sensors.set([-2, 5, 1.25]);
  const bytes = new Uint8Array(storage, 32, 5);
  bytes.set([42, 0, 2, 1, 42]);
  const grid = bytes.subarray(1, 4);
  let calls = 0;
  api.roina_sight = (p, n, q, count, width, x, z, spacing) => {
    assert.equal(p % 8, 0);
    assert.ok(p + n * 8 <= q || q + count <= p);
    assert.deepEqual(
      [n, count, width, x, z, spacing],
      [calls ? 0 : 3, 3, 3, -2, 5, 2],
    );
    assert.deepEqual(
      [...new Float64Array(api.memory.buffer, p, n)],
      calls ? [] : [-2, 5, 1.25],
    );
    const history = new Uint8Array(api.memory.buffer, q, count);
    assert.deepEqual([...history], calls ? [2, 1, 1] : [0, 2, 1]);
    history.set(calls ? [1, 1, 1] : [2, 1, 1]);
    if (!calls++) api.memory.grow(1);
    return count;
  };
  const step = makeSight({});
  assert.equal(step(grid, sensors, layout), 3);
  assert.deepEqual([...bytes], [42, 2, 1, 1, 42]);
  assert.equal(step(grid, new Float64Array(), layout), 3);
  assert.deepEqual([...bytes], [42, 1, 1, 1, 42]);
  assert.deepEqual([...sensors], [-2, 5, 1.25]);
  assert.equal(calls, 2);
  assert.equal(api.__wasm_call_ctors.mock.callCount(), 1);
  assert.equal(api.blood_alloc.mock.callCount(), 1);
  assert.deepEqual(api.blood_alloc.mock.calls[0].arguments, [
    3 * 1024 * 8 + 65536,
    16,
  ]);
});

test("invalid data never reaches the WASM kernel", (t) => {
  const api = stub(t);
  checkInvalid(makeSight({}));
  assert.equal(api.roina_sight.mock.callCount(), 0);
});

test("host rejects a missing kernel or null, misaligned or short arena", (t) => {
  const api = stub(t);
  for (const p of [0, 33, 65536, -16, 32.5, 4294967328]) {
    api.blood_alloc = () => p;
    assert.throws(() => makeSight({}), /allocation/);
  }
  api.blood_alloc = () => 32;
  delete api.roina_sight;
  assert.throws(() => makeSight({}), /roina_sight/);
});

test("a candidate cannot silently erase memory, invent exploration or retain observer-free sight", (t) => {
  const api = stub(t);
  for (const invalid of [
    [0, 0, 1],
    [1, 1, 1],
    [0, 1, 2],
  ]) {
    api.roina_sight = (p, n, q, count) => {
      new Uint8Array(api.memory.buffer, q, count).set(invalid);
      return count;
    };
    const step = makeSight({});
    const grid = new Uint8Array([0, 1, 2]);
    assert.throws(() => step(grid, new Float64Array(), layout), /result/);
    assert.deepEqual([...grid], [0, 1, 2]);
  }
});

test("host never commits partial, corrupt or trapped results", (t) => {
  const api = stub(t);
  const grid = new Uint8Array([0, 1, 2]);
  for (const outcome of [0, 2, 4, "corrupt", "trap"]) {
    api.roina_sight = (p, n, q, count) => {
      const history = new Uint8Array(api.memory.buffer, q, count);
      history[0] = 2;
      if (outcome === "trap") throw new WebAssembly.RuntimeError("trap");
      if (outcome === "corrupt") {
        history[count - 1] = 3;
        return count;
      }
      return outcome;
    };
    const step = makeSight({});
    assert.throws(
      () => step(grid, new Float64Array(), layout),
      outcome === "trap" ? WebAssembly.RuntimeError : /result/,
    );
    assert.deepEqual([...grid], [0, 1, 2]);
  }
});

test("JS distinguishes a diagonal on the circle from one just inside", () => {
  const grid = new Uint8Array(3);
  const sensors = new Float64Array([1, 9, 5]);
  stepSightJS(grid, sensors, layout);
  assert.deepEqual([...grid], [0, 2, 2]);
  sensors[2] += 1e-12;
  stepSightJS(grid, sensors, layout);
  assert.deepEqual([...grid], [2, 2, 2]);
});

test("both paths accept full capacity without crossing the slice boundary", (t) => {
  const grid = new Uint8Array(65536);
  const sensors = new Float64Array(3 * 1024);
  const params = { ...layout, width: 256 };
  sensors.set([0, 0, 1000]);
  sensors[sensors.length - 1] = 15;
  const api = stub(t);
  api.roina_sight = (p, n, q, count) => {
    assert.equal(n, sensors.length);
    assert.equal(count, grid.length);
    assert.ok(p + n * 8 <= q || q + count <= p);
    assert.deepEqual(new Float64Array(api.memory.buffer, p, n), sensors);
    new Uint8Array(api.memory.buffer, q, count).fill(2);
    return count;
  };
  for (const step of [stepSightJS, makeSight({})]) {
    grid.fill(0);
    assert.equal(step(grid, sensors, params), grid.length);
    assert.ok(grid.every((byte) => byte === 2));
  }
});
