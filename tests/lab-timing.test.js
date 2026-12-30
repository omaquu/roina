import test from "node:test";
import assert from "node:assert/strict";
import { Tape, Trial } from "../engine/lab/session.js";
import { timing } from "../src/lab/trials/timing.js";
import * as apex from "../src/games/apex/sim.js";
import * as frontier from "../src/games/frontier/sim.js";
import * as tide from "../src/games/tide/sim.js";

function start(id, manual) {
  const sim = { apex, frontier, tide }[id];
  const s = sim.create();
  const trial = new Trial(timing[id], s, !manual);
  const tape = manual ? new Tape(manual) : trial.tape;
  function run(until = tape.length) {
    while (trial.ticks < until && !trial.done) {
      const input = trial.input(manual ? tape.next() : null);
      sim.simulate(s, 1 / 60, input);
      trial.observe(s, input);
    }
  }
  return { s, trial, run };
}

for (const id of ["apex", "frontier", "tide"]) {
  test(`${id}: idle play cannot complete a trial`, () => {
    const { trial, s, run } = start(id, [{ ticks: 900 }]);
    run();
    assert.equal(trial.status, "waiting");
    assert.equal(trial.ticks, 900);
    assert.equal(trial.progress, 0);
    if (id === "apex") assert.ok(Math.abs(s.ball.x) > 4); // AI still plays.
    if (id === "frontier") assert.equal(s.other, null);
    if (id === "tide") {
      assert.ok(s.at > 0);
      assert.equal(s.notes, 0);
    }
  });
}

test("apex: the opening shot deflects and slows during free travel", () => {
  const { trial, s, run } = start("apex");
  run(95);
  assert.equal(s.ball.owner, s.active);
  assert.ok(s.ball.vx > 0);
  run(96);
  const launch = { ...s.ball };
  assert.equal(launch.owner, -1);
  assert.equal(launch.last, s.active);
  assert.ok(launch.vx < 0);
  run(108);
  assert.ok(trial.progress > 0 && trial.progress < 1);
  run();
  assert.equal(trial.status, "passed");
  const b = s.ball;
  assert.equal(b.owner, -1);
  assert.ok(Math.hypot(b.x - launch.x, b.z - launch.z) >= 4);
  assert.ok(Math.hypot(b.vx, b.vz) < Math.hypot(launch.vx, launch.vz));
});

test("apex: manual possession is not enough; a separate shot works", () => {
  const { s, trial, run } = start("apex", [
    { ticks: 91, keys: ["KeyD"] },
    { ticks: 1, keys: ["Space"] },
    { ticks: 90 },
  ]);
  run(91);
  assert.equal(s.ball.owner, 0);
  assert.equal(trial.progress, 0);
  run();
  assert.equal(trial.status, "passed");
  assert.equal(s.ball.last, 0);
  assert.equal(s.ball.owner, -1);
});

test("frontier: both modified worlds resume with their own position and clock", () => {
  const { trial, s, run } = start("frontier");
  run(96);
  assert.equal(s.mode, "dino");
  assert.ok(s.actors[0].tracked);
  const dino = [s.time, s.p.z, s.scan];
  run(186);
  assert.equal(s.mode, "dust");
  assert.ok(s.ride);
  assert.equal(trial.progress, 0);
  const dust = [s.time, s.p.z, s.eye];
  run(187);
  assert.equal(s.mode, "dino");
  assert.ok(s.actors[0].tracked && !s.ride);
  assert.deepEqual([s.time, s.p.z, s.scan], dino);
  assert.equal(trial.value, "1 / 2");
  run();
  assert.equal(s.mode, "dust");
  assert.ok(s.ride);
  assert.deepEqual([s.time, s.p.z, s.eye], dust);
  assert.equal(trial.status, "passed");
  assert.equal(trial.value, "2 / 2");
});

test("frontier: mounting alone cannot pass; read the tracks on a later visit", () => {
  const { s, trial, run } = start("frontier", [
    { ticks: 40, keys: ["KeyW"] },
    { ticks: 1, keys: ["KeyV"] },
    { ticks: 28, keys: ["KeyH"] },
    { ticks: 1, keys: ["KeyV"] },
    { ticks: 1, keys: ["KeyE"] },
    { ticks: 1, action: "mode" },
    { ticks: 4 },
    { ticks: 1, action: "mode" },
  ]);
  run(70);
  assert.equal(trial.progress, 0);
  assert.ok(!s.actors[0].tracked && s.other.ride);
  run(72);
  assert.equal(trial.progress, 0.5);
  run();
  assert.ok(s.actors[0].tracked && s.other.ride);
  assert.equal(trial.status, "passed");
});

test("tide: an early tap misses, then a centered tap counts exactly once", () => {
  const { trial, s, run } = start("tide");
  run(137);
  assert.equal(s.msg, "Early");
  assert.equal(s.notes, 0);
  assert.ok(!s.route[0].hit);
  assert.equal(trial.value, "-574 ms");
  assert.ok(trial.progress > 0 && trial.progress < 1);
  run();
  assert.equal(trial.status, "passed");
  assert.equal(s.msg, "Perfect");
  assert.equal(s.notes, 1);
  assert.ok(s.route[0].hit && s.feedback > 0);
  const offset = (s.beat - s.route[0].at) / s.speed;
  assert.ok(Math.abs(offset) <= tide.windowSize(s));
  assert.equal(trial.value, `${Math.round(offset * 1000)} ms`);
});

test("tide: correct timing in the wrong lane fails; moving back allows a retry", () => {
  const { trial, s, run } = start("tide", [
    { ticks: 120 },
    { ticks: 1, keys: ["KeyD"] },
    { ticks: 49 },
    { ticks: 1, keys: ["Space"] },
    { ticks: 1, keys: ["KeyA"] },
    { ticks: 11 },
    { ticks: 1, action: "sing" },
  ]);
  run(171);
  assert.equal(s.notes, 0);
  assert.equal(trial.value, "-7 ms");
  assert.ok(!trial.done);
  run();
  assert.equal(s.msg, "In tune");
  assert.equal(s.notes, 1);
  assert.equal(trial.status, "passed");
});

test("tide: the first tick past the window still reports the missed ring", () => {
  const { trial, s, run } = start("tide", [
    { ticks: 186 },
    { ticks: 1, keys: ["Space"] },
  ]);
  run();
  assert.equal(s.at, 1);
  assert.equal(s.msg, "Late");
  assert.equal(s.notes, 0);
  assert.equal(trial.value, "260 ms");
  assert.ok(!trial.done);
});
