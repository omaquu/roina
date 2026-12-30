import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { stepSandJS, makeSand } from "../engine/sand/kernel.js";
import { SoftSand } from "../engine/sand/soft.js";
import { sand } from "../src/games/dune/sim.js";
const dir = "engine/sand/";
const module = new WebAssembly.Module(
  readFileSync(process.env.ROINA_SAND ?? dir + "sand.wasm"),
);
const sum = (arr) => arr.reduce((a, b) => a + b, 0);
const buf = (n) => new Int32Array(n);

test("sand: build pins the release, source, ABI and compiler; the WASM needs no host imports", () => {
  const lock = JSON.parse(readFileSync(dir + "build.json", "utf8"));
  assert.equal(lock.abi, 1);
  assert.equal(lock.blood, "0.0.28");
  for (const name of ["package.blood", "sand.blood", "sand.wasm"])
    assert.equal(
      createHash("sha256")
        .update(readFileSync(dir + name))
        .digest("hex"),
      lock.sha256[name],
      name,
    );
  assert.deepEqual(WebAssembly.Module.imports(module), []);
  assert.equal(new WebAssembly.Instance(module).exports.roina_sand.length, 11);
});
test("sand: a late invalid cell cannot alter caller deltas or the report at the raw ABI", () => {
  const api = new WebAssembly.Instance(module).exports;
  api.__wasm_call_ctors?.();
  const p = api.blood_alloc(4 * 16 * 4, 16) >>> 0;
  const words = new Int32Array(api.memory.buffer, p, 64);
  const args = [p, 9, p + 64, 9, p + 128, 9, p + 192, 3, 3, 25, 0];
  for (const [index, value] of [
    [8, 1000001],
    [8, -1000001],
    [24, -121],
    [24, 121],
    [40, 121],
    [40, -121],
  ]) {
    words.fill(0);
    words[32] = 30;
    words[34] = -35;
    words[48] = 47;
    words[index] = value;
    const before = words.slice();
    assert.equal(api.roina_sand(...args), 0);
    assert.deepEqual(words, before);
  }
  words.fill(0);
  words[32] = 30;
  words[34] = -35;
  for (const [index, value] of [
    [1, 8],
    [3, 8],
    [5, 7],
    [7, 2],
    [8, 2],
    [9, 0],
    [10, 2],
  ]) {
    const alt = args.slice();
    alt[index] = value;
    const before = words.slice();
    assert.equal(api.roina_sand(...alt), 0);
    assert.deepEqual(words, before);
  }
  assert.equal(api.roina_sand(...args), 9);
  assert.equal(words[48], 30);
});
test("sand: the shipped bridge agrees cell-for-cell across the width range, subviews, steep and saturated cells", () => {
  const wasm = makeSand(module);
  let seed = 24113,
    cells = 0;
  const pick = (size) => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed % size;
  };
  for (let w = 3; w <= 65; w++)
    for (const h of [3, pick(63) + 3, 65]) {
      const n = w * h;
      const base = new Int32Array(2 * n + 2);
      const bed = base.subarray(1, n + 1),
        brush = base.subarray(n + 2),
        a = buf(n),
        r = buf(3),
        t = buf(3);
      for (let i = 0; i < n; i++) {
        bed[i] = 7 * (i % w) - 18 * Math.floor(i / w) + pick(7);
        brush[i] = pick(241) - 120;
        a[i] = pick(241) - 120;
      }
      const b = a.slice(),
        snapshot = base.slice(),
        total = sum(a);
      for (let phase = 0; phase < 2; phase++) {
        const talus = 1 + pick(100);
        assert.equal(wasm(bed, a, brush, r, w, talus, phase), n);
        assert.equal(stepSandJS(bed, b, brush, t, w, talus, phase), n);
        assert.deepEqual(a, b);
        assert.deepEqual(r, t);
        assert.deepEqual(base, snapshot);
        assert.equal(sum(a), total);
        assert.ok(a.every((x) => Math.abs(x) <= 120));
        cells += n;
      }
    }
  console.log("Sand parity, i32 cells:", cells);
});
test("sand: real boots cross a negative world seam, retrace an old print and send loose grains down a dune after release", () => {
  const base = (x, z) => sand(x, z, 0);
  const a = new SoftSand(base, stepSandJS, () => makeSand(module)),
    b = new SoftSand(base, stepSandJS);
  for (let tick = 0; tick < 150; tick++) {
    for (const s of [a, b]) {
      s.advance();
      if (tick === 0 || tick === 32 || tick === 79)
        s.press({
          x: -1.28,
          z: tick === 32 ? 0.35 : 0,
          yaw: 0.33,
          kind: tick === 32 ? "land" : "step",
        });
      assert.equal(s.store.sum, 0);
    }
    const x = buf(65 * 65),
      y = buf(65 * 65);
    a.store.read(-64, -30, 65, x);
    b.store.read(-64, -30, 65, y);
    assert.deepEqual(x, y);
    for (const field of [
      "marks",
      "compressed",
      "flow",
      "releasedFlow",
      "downhill",
      "steps",
      "active",
    ])
      assert.equal(a[field], b[field], field);
  }
  assert.equal(a.backend, "Blood");
  assert.equal(a.steps, a.bloodSteps);
  assert.equal(a.marks, 3);
  assert.ok(
    a.downhill > 0 && a.releasedFlow > 0 && a.depthMM >= 45 && a.rimMM >= 6,
  );
  assert.ok(a.store.negative > 0 && a.store.negative === a.store.positive);
  assert.ok(a.height(-1.28, 0) < base(-1.28, 0) - 0.01);
  assert.equal(a.active, 0);
});
test("sand: a reversed slope reverses transport; on undisturbed or level ground downhill is exactly zero", () => {
  const step = makeSand(module);
  for (const slope of [-16, 0, 16]) {
    const w = 33,
      n = w * w,
      bed = Int32Array.from({ length: n }, (_, i) => (i % w) * slope);
    const change = buf(n),
      brush = buf(n),
      report = buf(3);
    step(bed, change, brush, report, w, 25, 1);
    assert.equal(sum(report), 0);
    assert.equal(sum(change), 0);
    change[16 + 16 * w] = 120;
    let downhill = 0,
      drift = 0;
    for (let tick = 0; tick < 32; tick++) {
      step(bed, change, brush, report, w, 25, tick % 2);
      assert.equal(report[0], 0);
      downhill += report[2];
      assert.equal(sum(change), 120);
    }
    for (let i = 0; i < n; i++) drift += ((i % w) - 16) * change[i];
    if (slope) {
      assert.ok(downhill > 0);
      assert.ok(slope * drift < 0);
    } else assert.equal(downhill, 0);
  }
});
