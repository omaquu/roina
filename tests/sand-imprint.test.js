import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { makeSand, stepSandJS } from "../engine/sand/kernel.js";
import { stamp, WIDTH, RADIUS } from "../engine/sand/brush.js";
import { PITCH } from "../engine/sand/store.js";
import { SoftSand } from "../engine/sand/soft.js";
const module = new WebAssembly.Module(
  readFileSync(process.env.ROINA_SAND ?? "engine/sand/sand.wasm"),
);
const N = WIDTH ** 2;
test("sand: Blood builds the oriented pressure field before moving grains; JS and shipped exports agree through the entire stencil", () => {
  const step = makeSand(module);
  const a = new Int32Array(N),
    b = new Int32Array(N);
  assert.equal(typeof step.stamp, "function");
  let count = 0;
  let seed = 36501;
  const random = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (const kind of ["step", "land", "surf"])
    for (let i = 0; i < 357; i++) {
      const x =
        i < 8 ? [-0.02, 0.02, -0.04, 0.04][i % 4] : random() * 390 - 195;
      const z = i < 8 ? 0 : random() * 1900 - 40;
      const yaw = i < 8 ? (i * Math.PI) / 4 : random() * Math.PI * 2 - Math.PI;
      const args = [
        Math.round(x / PITCH) - RADIUS,
        Math.round(z / PITCH) - RADIUS,
        x,
        z,
        yaw,
        kind,
      ];
      a.fill(86);
      b.fill(-119);
      step.stamp(a, ...args);
      stamp(b, ...args);
      assert.deepEqual(a, b, `${kind} ${i}`);
      count += a.length;
    }
  console.log("Blood pressure parity, cells:", count);
});
test("sand: malformed direct stencil calls preserve every word, including NaN and infinity", () => {
  const api = new WebAssembly.Instance(module).exports;
  api.__wasm_call_ctors?.();
  assert.equal(api.roina_sole.length, 7);
  const address = api.blood_alloc(N * 4, 16) >>> 0;
  const field = new Int32Array(api.memory.buffer, address, N);
  field.fill(-28);
  const args = [address, N, 0, 0, 0, 1, 1];
  for (const [k, v] of [
    [1, N - 1],
    [2, NaN],
    [2, 0.021],
    [3, Infinity],
    [3, -0.05],
    [4, -Infinity],
    [4, NaN],
    [5, NaN],
    [5, 0],
    [6, 3],
  ]) {
    const input = args.slice();
    input[k] = v;
    assert.equal(api.roina_sole(...input), 0);
    assert.ok(field.every((x) => x === -28));
  }
  assert.equal(api.roina_sole(...args), N);
  assert.ok(field.includes(88));
});
test("sand: the production surface actually uses the Blood stencil, a late stencil failure must retry in JS", () => {
  const wasm = makeSand(module);
  const reference = wasm.stamp;
  let attempts = 0;
  wasm.stamp = (a, ...args) => {
    if (++attempts > 1) {
      a.fill(97);
      throw Error("interrupted stencil");
    }
    reference(a, ...args);
  };
  const base = (x, z) => x * 0.23 - z * 0.31;
  const t = new SoftSand(base, stepSandJS, () => wasm),
    control = new SoftSand(base, stepSandJS);
  for (let j = 0; j < 3; j++)
    for (const g of [t, control]) {
      g.advance();
      g.press({ x: 0.03, z: j * 0.46, yaw: 0.91, kind: "step" });
    }
  assert.equal(t.backend, "JS fallback");
  assert.equal(attempts, 2);
  assert.equal(t.bloodStamps, 1);
  const a = new Int32Array(65 * 65),
    b = a.slice();
  t.store.read(-32, -12, 65, a);
  control.store.read(-32, -12, 65, b);
  assert.deepEqual(a, b);
  assert.ok(t.store.sum === 0);
});
