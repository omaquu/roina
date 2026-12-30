import test from "node:test";
import assert from "node:assert/strict";
import { SoftSand } from "../engine/sand/soft.js";
const base = (x, z) => 0.4 * x - 0.17 * z;
const mark = { x: 1.28, z: -0.05, yaw: 0.7, kind: "step" };
// Test scheduling without a native compiler, real terrain or the browser.
// This substitute only exercises the host's ownership and failure model.
function reference(bed, delta, brush, report, n, talus, phase) {
  assert.ok(n === 33 && talus === 25 && (phase === 0 || phase === 1));
  assert.equal(bed[544], Math.round(base(1.28, -0.04) * 1000));
  if (brush[544] > 0) {
    delta[544] -= 44;
    delta[545] += 44;
    report.set([44, 0, 0]);
  } else if (delta[545] > 42) {
    delta[545] -= 2;
    delta[544] += 2;
    report.set([0, 2, 2]);
  } else report.fill(0);
  return n * n;
}
test("marks are in world space; pressure ends, gravity continues then stops; restart releases all pages", () => {
  const s = new SoftSand(base, reference);
  assert.equal(s.backend, "JS");
  assert.equal(s.steps, 0);
  for (let tick = 0; tick < 120; tick++) s.advance();
  assert.equal(s.steps, 0);
  assert.equal(s.store.size, 0);
  s.press(mark);
  assert.equal(s.depthMM, 44);
  assert.equal(s.marks, 1);
  assert.equal(s.flow, 0);
  assert.equal(s.store.mm(32, -1), -44);
  assert.equal(s.store.sum, 0);
  for (let tick = 0; tick < 120; tick++) s.advance();
  assert.equal(s.flow, 2);
  assert.equal(s.downhill, 2);
  assert.equal(s.compressed, 44);
  assert.equal(s.store.mm(32, -1), -42);
  assert.equal(s.store.sum, 0);
  assert.equal(s.active, 0);
  assert.ok(s.steps <= 5);
  assert.equal(s.bloodSteps, 0);
  assert.ok(Math.abs(s.height(1.28, -0.04) - base(1.28, -0.04) + 0.042) < 1e-8);
  s.reset();
  assert.equal(s.active, 0);
  assert.equal(s.marks, 0);
  assert.equal(s.steps, 0);
  assert.equal(s.store.size, 0);
  assert.equal(s.height(1.28, -0.04), base(1.28, -0.04));
});
test("late backend trap after corrupting the patch retries the exact same input and permanently retires the instance", () => {
  let calls = 0;
  function failAfterStamp(...args) {
    calls++;
    if (calls === 1) return reference(...args);
    for (const a of args.slice(0, 4)) a.fill(46);
    throw new WebAssembly.RuntimeError("late");
  }
  const s = new SoftSand(base, reference, () => failAfterStamp);
  s.press(mark);
  assert.equal(s.backend, "Blood");
  assert.equal(s.bloodSteps, 1);
  for (let tick = 0; tick < 60; tick++) s.advance();
  assert.equal(s.backend, "JS fallback");
  assert.equal(s.bloodSteps, 1);
  assert.equal(calls, 2);
  assert.equal(s.flow, 2);
  assert.equal(s.store.mm(32, -1), -42);
  assert.equal(s.store.sum, 0);
  s.reset();
  s.press(mark);
  assert.equal(calls, 2);
  assert.equal(s.bloodSteps, 0);
});
test("disabled, missing and malformed backends all preserve the caller grid semantics", () => {
  for (const open of [
    () => {
      throw Error("disabled");
    },
    () => null,
    () => () => 0,
  ]) {
    const s = new SoftSand(base, reference, open);
    s.press(mark);
    assert.equal(s.store.sum, 0);
    assert.equal(s.backend, "JS fallback");
    assert.equal(s.bloodSteps, 0);
    for (const bad of [
      { ...mark, x: NaN },
      { ...mark, kind: "air" },
      { ...mark, yaw: Infinity },
    ])
      assert.throws(() => s.press(bad));
    assert.equal(s.marks, 1);
  }
});
