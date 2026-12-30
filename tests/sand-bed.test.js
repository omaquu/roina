import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { makeSand, stepSandJS } from "../engine/sand/kernel.js";
import { SoftSand } from "../engine/sand/soft.js";
import { WIDTH } from "../engine/sand/brush.js";
const wasm = new WebAssembly.Module(readFileSync("engine/sand/sand.wasm"));
test("sand: the immutable bed is sampled once per contact, not every settling pass or across realms", () => {
  let calls = 0,
    sign = 1;
  const base = (x, z) => {
    calls++;
    return sign * x * 0.37 + z * 0.094;
  };
  const a = new SoftSand(base, stepSandJS, () => makeSand(wasm));
  const moved = [];
  for (const direction of [1, -1, 1]) {
    a.reset();
    sign = direction;
    calls = 0;
    for (const [x, z] of [
      [-0.648, 0.48],
      [0.52, 0.083],
    ])
      a.press({ x, z, yaw: 0.7, kind: "step" });
    for (let n = 0; n < 62; n++) a.advance();
    assert.ok(a.steps > 5 && a.releasedFlow > 0 && a.bloodStamps === 2);
    assert.equal(calls, 2 * WIDTH * WIDTH);
    const patch = new Int32Array(65 * 65);
    a.store.read(-33, -21, 65, patch);
    moved.push(patch);
  }
  assert.deepEqual(moved[0], moved[2]);
  assert.notDeepEqual(moved[0], moved[1]);
});
