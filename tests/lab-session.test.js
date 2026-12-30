import test from "node:test";
import assert from "node:assert/strict";
import { Tape, Trial } from "../engine/lab/session.js";
const manual = { down: () => false };
const recipe = {
  demo: [{ ticks: 2, keys: ["KeyW"] }, { ticks: 1 }],
  track(initial) {
    const x = initial.x;
    return (s) => ({
      value: `${s.x - x} m`,
      progress: (s.x - x) / 2,
      passed: s.x - x >= 2,
    });
  },
};
test("virtual samples derive edges, never repeat a button action or wheel, and release at transitions", () => {
  const seg = [
    { ticks: 2, keys: ["KeyA"], action: "focus", dx: 7, dy: -4, wheel: 31 },
    { ticks: 1, keys: ["KeyA", "KeyS"], cursor: [-0.2, 0.6] },
    { ticks: 1, world: [5, 2, 1] },
  ];
  const tape = new Tape(seg);
  const a = tape.next();
  assert.ok(a.tap("KeyA") && a.down("KeyA") && !a.up("KeyA"));
  assert.equal(a.action, "focus");
  assert.equal(a.locked, true);
  assert.equal(a.wheel, 31);
  const b = tape.next();
  assert.ok(!b.tap("KeyA") && b.down("KeyA"));
  assert.equal(b.action, "");
  assert.equal(b.dx, 7);
  assert.equal(b.dy, -4);
  assert.equal(b.wheel, 0);
  const c = tape.next();
  assert.ok(!c.tap("KeyA") && c.tap("KeyS"));
  assert.equal(c.locked, false);
  assert.equal(c.x, -0.2);
  assert.equal(c.y, 0.6);
  const d = tape.next(([x, y]) => [x / 10, y / 10]);
  assert.deepEqual(d.world, [5, 2, 1]);
  assert.equal(d.x, 0.5);
  assert.equal(d.y, 0.2);
  assert.ok(d.up("KeyS") && d.up("KeyA") && !d.down("KeyA"));
  assert.ok(a.tap("KeyA"));
  assert.equal(tape.next(), null);
});
test("trial passes from evidence, not the tape; completion stops automation and returns control", () => {
  const s = { x: 1 };
  const a = new Trial(recipe, s, true);
  assert.equal(a.auto, true);
  for (let tick = 1; tick <= 2; tick++) {
    const i = a.input(manual);
    if (i.down("KeyW")) s.x++;
    a.observe(s, i);
    assert.equal(a.progress, tick / 2);
  }
  assert.equal(a.status, "passed");
  assert.equal(a.ticks, 2);
  assert.equal(a.value, "2 m");
  assert.ok(a.done);
  assert.equal(a.auto, false);
  assert.equal(a.input(manual), manual);
  s.x = 0;
  a.observe(s, manual);
  assert.equal(a.status, "passed");
  assert.equal(a.value, "2 m");
  const b = new Trial(recipe, s, true);
  for (let n = 0; n < 3; n++) b.observe(s, b.input(manual));
  assert.equal(b.status, "failed");
  assert.ok(b.reason.en);
  assert.equal(b.ticks, 3);
});
test("manual sessions never time out, latch a real pass once, and can be cancelled", () => {
  const s = { x: 0 };
  const trial = new Trial(recipe, s, false);
  assert.equal(trial.status, "waiting");
  for (let j = 0; j < 20; j++) {
    assert.equal(trial.input(manual), manual);
    trial.observe(s, manual);
  }
  assert.ok(!trial.done);
  s.x = 1;
  trial.observe(s, manual);
  assert.equal(trial.status, "running");
  trial.cancel();
  assert.equal(trial.status, "cancelled");
  const t = new Trial(recipe, s, false);
  s.x = 3;
  t.observe(s, manual);
  assert.equal(t.status, "passed");
  t.cancel();
  assert.equal(t.status, "passed");
});
test("invalid inputs and impossible readings cannot produce passing results", () => {
  for (const demo of [
    [],
    [{ ticks: 0 }],
    [{ ticks: 1.5 }],
    [{ ticks: 901 }],
    [{ ticks: 5, keys: "W" }],
    [{ ticks: 1, cursor: [3, 0] }],
    [{ ticks: 1, cursor: [0, 0], world: [1, 2, 3] }],
    [{ ticks: 1, dx: Infinity }],
  ])
    assert.throws(() => new Tape(demo));
  const s = { x: 0 };
  for (const result of [
    { progress: NaN, value: "?", passed: true },
    { progress: 1, passed: true },
    {
      progress: 1,
      value: "x",
      passed: true,
      error: { fi: "Virhe", en: "Fault" },
    },
  ]) {
    const t = new Trial({ ...recipe, track: () => () => result }, s, false);
    t.observe(s, manual);
    assert.equal(t.status, "failed");
    assert.ok(t.reason.fi);
  }
  const t = new Trial(
    { ...recipe, track: () => () => ({ progress: 1, value: "full" }) },
    s,
    false,
  );
  t.observe(s, manual);
  assert.ok(!t.done);
});
test("a failed observer constructor cannot leave the previous game's pass active", () => {
  const s = { x: 0 };
  let current = new Trial(recipe, s, true);
  s.x = 2;
  current.observe(s, {});
  assert.equal(current.status, "passed");
  for (const track of [
    () => {
      throw new Error("test setup");
    },
    () => null,
  ]) {
    current = new Trial({ ...recipe, track }, s, true);
    assert.equal(current.status, "failed");
    assert.equal(current.ticks, 0);
    assert.ok(current.reason.en && current.reason.fi);
    assert.equal(current.value, "—");
    assert.equal(current.input(manual), manual);
  }
});

test("playback cannot change source state and reports an escaped world target", () => {
  const s = Object.freeze({ x: 1 });
  const trial = new Trial(
    { ...recipe, demo: [{ ticks: 2, world: [1, 0, 1] }] },
    s,
    true,
  );
  assert.equal(
    trial.input(manual, () => [1.2, 0]),
    manual,
  );
  assert.equal(trial.status, "failed");
  assert.equal(trial.auto, false);
});
