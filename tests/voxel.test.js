import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { makeFaces } from "./abi/voxel.js";
const bytes = readFileSync(process.env.ROINA_WASM || "engine/voxel/faces.wasm");
const mod = new WebAssembly.Module(bytes);
test("Blood ABI matches all six neighbor tests on dense, empty and random halos", () => {
  assert.deepEqual(WebAssembly.Module.imports(mod), []);
  const faces = makeFaces(mod);
  const field = new Uint8Array(10976);
  let seed = 99;
  assert.throws(() => faces(field.subarray(1)), RangeError);
  for (let t = 0; t < 33; t++) {
    for (let i = 0; i < field.length; i++)
      field[i] =
        t === 0
          ? 1
          : t === 1
            ? 0
            : ((seed = (Math.imul(seed, 1664525) + 0x3c6ef35f) >>> 0) >>> 29) %
              3;
    const out = faces(field);
    const expected = new Uint8Array(field.length);
    for (let y = 1; y <= 54; y++)
      for (let z = 1; z <= 12; z++)
        for (let x = 1; x <= 12; x++) {
          const i = x + z * 14 + y * 196;
          if (field[i])
            [-1, 1, -196, 196, -14, 14].forEach((d, b) => {
              if (!field[i + d]) expected[i] |= 1 << b;
            });
        }
    assert.deepEqual(out, expected);
  }
});
