import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { makeSight, stepSightJS } from "./abi/sight.js";
const bytes = readFileSync(
  process.env.ROINA_SIGHT || "engine/sight/sight.wasm",
);
const mod = new WebAssembly.Module(bytes);
test("Blood and JS agree for moving, overlapping, removed and edge-boundary observers", () => {
  const step = makeSight(mod);
  let seed = 8235;
  const random = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (const [w, h] of [
    [48, 34],
    [15, 15],
    [1, 1],
    [9, 44],
  ]) {
    const settings = { width: w, originX: -w + 1, originZ: -h + 1, spacing: 2 };
    const a = new Uint8Array(w * h),
      b = a.slice();
    for (let n = 0; n < 90; n++) {
      const sensors = Float64Array.from({ length: 3 * (n % 29) }, (_, i) =>
        i % 3 === 2 ? random() * 17 - 1 : (random() - 0.5) * 95,
      );
      assert.equal(step(a, sensors, settings), a.length);
      stepSightJS(b, sensors, settings);
      assert.deepEqual(a, b);
    }
  }
  const g = new Uint8Array(3);
  step(g, new Float64Array([0, 0, 5]), {
    width: 3,
    originX: 2,
    originZ: 4,
    spacing: 1,
  });
  assert.deepEqual([...g], [2, 0, 0]);
});
// Same four states as the native 'scout turns across rows' test in sight.blood.
test("native scout fixture matches the complete JS and WASM histories", () => {
  const layout = { width: 3, originX: -3, originZ: 1, spacing: 2 };
  for (const step of [stepSightJS, makeSight(mod)]) {
    const grid = new Uint8Array(6);
    for (const [x, z, expected] of [
      [-3, 1, [2, 0, 0, 0, 0, 0]],
      [-1, 1, [1, 2, 0, 0, 0, 0]],
      [-1, 3, [1, 1, 0, 0, 2, 0]],
      [-1, 1, [1, 2, 0, 0, 1, 0]],
    ]) {
      assert.equal(step(grid, new Float64Array([x, z, 1]), layout), 6);
      assert.deepEqual([...grid], expected);
    }
  }
});
