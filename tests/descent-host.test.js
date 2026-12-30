import test from "node:test";
import assert from "node:assert/strict";
import { Descent, descentJS } from "../engine/descent/kernel.js";
const dt = 1 / 60;
const accelerate = (solver, grade, steer = 0, start = 7, ticks = 300) => {
  let v = start;
  for (let tick = 0; tick < ticks; tick++) v = solver(v, grade, steer, dt);
  return v;
};
test("descent: gravity accelerates on an incline, carving bleeds speed and both sides agree", () => {
  const flat = accelerate(descentJS, 0),
    down = accelerate(descentJS, -0.53),
    left = accelerate(descentJS, -0.53, -1);
  assert.ok(down > 15 && flat < 9 && flat > 7);
  assert.ok(accelerate(descentJS, 0.4) < flat);
  assert.ok(left < down * 0.65);
  assert.equal(left, accelerate(descentJS, -0.53, 1));
  assert.ok(descentJS(0, 0, 0, dt) > 0);
  assert.equal(descentJS(60, -0.6, 0, dt), 23);
  assert.equal(descentJS(-60, 0, 0, dt), -6);
  assert.ok(descentJS(12, 0, 0, dt) < 12);
});
test("descent: reject invalid inputs before either backend and do not claim a Blood step", () => {
  let calls = 0;
  const host = new Descent(() => (...args) => {
    calls++;
    return descentJS(...args);
  });
  for (const [j, invalid] of [
    [0, 61],
    [0, -60.001],
    [1, -3],
    [1, 2.1],
    [2, 1.01],
    [2, -1.25],
    [3, 0],
    [3, 0.12001],
    [3, -0.03],
  ]) {
    for (const a of [invalid, NaN, Infinity, -Infinity, "0", null]) {
      const args = [0.02, -0.16, -0.5, dt];
      args[j] = a;
      assert.throws(() => host.step(...args), RangeError);
      assert.throws(() => descentJS(...args), RangeError);
    }
  }
  assert.equal(calls, 0);
  assert.equal(host.steps, 0);
  assert.equal(host.bloodSteps, 0);
  assert.equal(host.step(7, 0, 0, dt), descentJS(7, 0, 0, dt));
  assert.equal(calls, 1);
});
test("descent: a late trap or bad scalar retires only that instance; same input is retried once", () => {
  for (const val of [
    () => {
      throw Error("test trap");
    },
    () => -999,
    () => undefined,
    () => NaN,
    () => 24,
    () => -7,
  ]) {
    let calls = 0;
    const lane = new Descent(
      () =>
        (...args) =>
          ++calls === 83 ? val() : descentJS(...args),
    );
    assert.equal(lane.backend, "Blood");
    assert.equal(accelerate(lane.step, -0.42), accelerate(descentJS, -0.42));
    assert.equal(lane.backend, "JS fallback");
    assert.equal(lane.steps, 300);
    assert.equal(lane.bloodSteps, 82);
    lane.reset();
    assert.equal(lane.steps, 0);
    assert.equal(lane.bloodSteps, 0);
    assert.equal(accelerate(lane.step, 0.44), accelerate(descentJS, 0.44));
    assert.equal(calls, 83);
  }
  for (const init of [
    null,
    () => null,
    () => {
      throw Error("disabled");
    },
  ]) {
    const lane = new Descent(init);
    assert.equal(lane.backend, init ? "JS fallback" : "JS");
    assert.equal(accelerate(lane.step, -0.28), accelerate(descentJS, -0.28));
    assert.equal(lane.bloodSteps, 0);
  }
});
