import test from "node:test";
import assert from "node:assert/strict";
import { SandStore, PITCH } from "../engine/sand/store.js";

const patch = (w, v, i = 0) => {
  const a = new Int32Array(w * w);
  a[i] = v;
  return a;
};
test("no resident memory is allocated by sampling or copying out clean sand", () => {
  const s = new SandStore();
  const a = patch(33, 101);
  s.read(-17, -17, 33, a);
  assert.equal(s.size, 0);
  assert.ok(a.every((x) => x === 0));
  assert.equal(s.offset(-475.2, 119.7), 0);
  s.write(-17, -17, 33, a);
  assert.equal(s.size, 0);
  assert.equal(s.revision, 0);
  assert.equal(s.dirty, null);
});
test("sparse 40 mm grid interpolates signed mm across negative and positive page boundaries", () => {
  const s = new SandStore();
  const a = new Int32Array(65 * 65);
  for (let j = 0; j < a.length; j++) a[j] = ((j * 13) % 241) - 120;
  s.write(-32, -32, 65, a);
  const b = new Int32Array(a.length);
  s.read(-32, -32, 65, b);
  assert.deepEqual(b, a);
  assert.equal(s.size, 9);
  assert.deepEqual(s.dirty, [-32, -32, 32, 32]);
  assert.equal(s.revision, 1);
  assert.equal(
    s.sum,
    a.reduce((x, y) => x + y),
  );
  const bins = [-32, -1, 0, 1, 30, 31];
  const at = (i, j) => a[(j + 32) * 65 + (i + 32)];
  for (const i of bins)
    for (const j of bins) {
      assert.equal(s.mm(i, j), at(i, j));
      for (const [u, v] of [
        [0.5, 0.5],
        [0.23, 0.03],
        [0.72, 0.59],
      ]) {
        const expected =
          (u + v <= 1
            ? at(i, j) * (1 - u - v) + at(i + 1, j) * u + at(i, j + 1) * v
            : at(i + 1, j + 1) * (u + v - 1) +
              at(i, j + 1) * (1 - u) +
              at(i + 1, j) * (1 - v)) / 1000;
        assert.ok(
          Math.abs(s.offset((i + u) * PITCH, (j + v) * PITCH) - expected) <
            1e-10,
        );
      }
    }
  s.clean();
  s.write(-32, -32, 65, a);
  assert.equal(s.dirty, null);
  assert.equal(s.revision, 1);
  a.fill(0);
  s.write(-32, -32, 65, a);
  assert.equal(s.size, 0);
  assert.equal(s.sum, 0);
  assert.equal(s.revision, 2);
  assert.equal(s.positive, 0);
  assert.equal(s.negative, 0);
});
test("history survives leave and return; sampling cannot evict old pages; limits only evict old writes", () => {
  const s = new SandStore(16);
  for (let j = 0; j < 16; j++) s.write(j * 32, -1, 1, patch(1, -10));
  assert.equal(s.size, 16);
  assert.equal(s.mm(0, -1), -10);
  s.write(32, -1, 1, patch(1, 7));
  s.write(1000, -1, 1, patch(1, 3));
  assert.equal(s.size, 16);
  assert.equal(s.evicted, 1);
  assert.equal(s.mm(0, -1), 0);
  assert.equal(s.mm(32, -1), 7);
  assert.equal(s.mm(1000, -1), 3);
  assert.equal(s.negative, 140);
  assert.equal(s.positive, 10);
  assert.equal(s.sum, -130);
  assert.equal(s.sum + s.retired, -140);
  s.reset();
  assert.equal(s.size, 0);
  assert.equal(s.retired, 0);
  assert.equal(s.sum, 0);
  assert.equal(s.mm(32, -1), 0);
  assert.equal(s.evicted, 0);
});
test("a cross-page update cannot evict another participating page or alias any coordinate", () => {
  const s = new SandStore(16);
  const a = new Int32Array(65 ** 2).fill(-14);
  s.write(-33, -33, 65, a);
  for (let j = 0; j < 10; j++) s.write(192 * j + 500, -300, 1, patch(1, 5));
  a.fill(32);
  s.write(-33, -33, 65, a);
  const b = new Int32Array(a.length);
  s.read(-33, -33, 65, b);
  assert.deepEqual(a, b);
  assert.equal(s.mm(-33, -33), 32);
  assert.equal(s.mm(-33 + 65536 * 32, -33), 0);
  const rev = s.revision;
  for (const bad of [
    () => s.write(0, 0, 8, new Int32Array(2)),
    () => s.write(0, 0, 3, patch(3, 121, 8)),
    () => s.write(0.25, 0, 1, patch(1, -2)),
    () => s.write(-(2 ** 20), 2 ** 20, 1, patch(1, -1)),
  ])
    assert.throws(bad, RangeError);
  assert.equal(s.revision, rev);
  s.read(-33, -33, 65, b);
  assert.deepEqual(a, b);
});
