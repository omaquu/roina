import test from "node:test";
import assert from "node:assert/strict";
import { Tape, Trial } from "../engine/lab/session.js";
import * as dune from "../src/games/dune/sim.js";
import * as skybound from "../src/games/skybound/sim.js";
import * as nordic from "../src/games/nordic/sim.js";
import { motion } from "../src/lab/trials/motion.js";

// A separate physical tape exercises manual play without consulting the example.
function play(sim, spec, controls, check) {
  const s = sim.create();
  const manual = controls && new Tape(controls);
  const trial = new Trial(spec, s, !manual);
  const length = manual ? manual.length : trial.tape.length;
  let intermediate = false;
  for (let n = 1; n <= length && !trial.done; n++) {
    const input = trial.input(manual?.next());
    sim.simulate(s, 1 / 60, input);
    trial.observe(s, input);
    if (trial.progress > 0 && trial.progress < 1) intermediate = true;
    check?.(s, trial, input);
  }
  assert.notEqual(trial.status, "failed", trial.reason?.en);
  if (trial.done) assert.ok(intermediate, "missing intermediate sample");
  return { s, trial };
}

test("dune: the climb follows the sand on every step, including a pause to coast", () => {
  for (const controls of [
    undefined,
    [
      { ticks: 30, keys: ["KeyW"] },
      { ticks: 25 },
      { ticks: 150, keys: ["KeyW"] },
    ],
  ]) {
    let low = dune.sand(0, 0, 0);
    const { s, trial } = play(dune, motion.dune, controls, (s, t) => {
      assert.equal(s.y, dune.sand(s.x, s.z, s.level));
      assert.equal(s.vy, 0);
      low = Math.min(low, s.y);
      assert.equal(t.done, s.y - low >= 2.5);
    });
    assert.equal(trial.status, "passed");
    assert.ok(s.z > 11 && s.y - low >= 2.5);
  }
});

test("dune: flying above the same slope cannot count as a climb", () => {
  const { s, trial } = play(dune, motion.dune, [
    { ticks: 90, keys: ["Space"] },
  ]);
  assert.ok(dune.sand(s.x, s.z, s.level) - dune.sand(0, 0, 0) > 2.5);
  assert.ok(s.y - dune.sand(s.x, s.z, s.level) > 5);
  assert.equal(trial.progress, 0);
  assert.ok(!trial.done);
});

const space = (ticks) => ({ ticks, keys: ["Space"] });

test("skybound: second press reverses descent, third cannot boost, landing restores the jump", () => {
  const manual = [
    space(5),
    { ticks: 18 },
    space(6),
    { ticks: 10 },
    space(4),
    { ticks: 65 },
  ];
  for (const controls of [undefined, manual]) {
    let vy = 0,
      boosts = 0,
      landed = false;
    const { s, trial } = play(
      skybound,
      motion.skybound,
      controls,
      (s, t, i) => {
        if (s.on < 0 && s.vy > vy) {
          assert.ok(i.tap("Space"));
          if (++boosts === 2) assert.ok(vy < 0 && s.vy > 0 && s.air === 0);
        }
        if (s.on === 0 && s.air === 0) {
          assert.ok(vy < 0 && !t.done);
          landed = true;
        }
        vy = s.vy;
      },
    );
    assert.equal(boosts, 2);
    assert.ok(
      landed && s.on === 0 && s.y === s.track[0].y && s.air === 1 && s.vy === 0,
    );
    assert.equal(trial.status, "passed");
  }
});

test("skybound: the ground can restore the air jump and launch a buffered jump on the same tick", () => {
  let landing = 0;
  const { trial, s } = play(
    skybound,
    motion.skybound,
    [
      space(14),
      { ticks: 12 },
      space(15),
      { ticks: 30 },
      space(1),
      { ticks: 110 },
    ],
    (s, t) => {
      if (s.on >= 0 && s.air === 0) landing = t.ticks;
    },
  );
  assert.ok(landing > 0);
  assert.equal(trial.status, "passed");
  assert.equal(trial.ticks, landing + 1);
  assert.ok(s.vy > 0 && s.on < 0 && s.air === 1);
});

test("skybound: a held jump and a rewind are not a double jump landing; retry works", () => {
  const attempts = [
    space(65),
    { ticks: 10 },
    space(6),
    { ticks: 12 },
    space(5),
    { ticks: 6 },
    { ticks: 1, keys: ["KeyR"] },
    { ticks: 14 },
  ];
  const { s, trial } = play(skybound, motion.skybound, attempts);
  assert.ok(s.on === 0 && s.air === 1 && s.inv > 0);
  assert.ok(!trial.done);
  const retry = play(skybound, motion.skybound, [
    ...attempts,
    space(6),
    { ticks: 12 },
    space(5),
    { ticks: 55 },
  ]);
  assert.equal(retry.trial.status, "passed");
  assert.ok(retry.trial.ticks > trial.ticks);
});

test("nordic: timed takeoff rises above the lip, descends and scores at snow contact", () => {
  for (const controls of [
    undefined,
    [space(5), { ticks: 496 }, space(6), { ticks: 350 }],
  ]) {
    let rose = false,
      descending = false;
    const { s, trial } = play(nordic, motion.nordic, controls, (s, t) => {
      if (s.mode === "fly") {
        assert.ok(s.y > nordic.track(s.x, s.k));
        if (s.vy > 0 && s.y > 0) rose = true;
        if (rose && s.vy < 0 && s.x > 0) descending = true;
      }
      if (s.mode !== "score") assert.ok(!t.done);
    });
    assert.ok(descending && s.jump > 0 && s.jump < 7);
    assert.equal(s.mode, "score");
    assert.equal(s.y, nordic.track(s.x, s.k));
    assert.equal(s.records.length, 1);
    assert.equal(s.records[0].distance, Math.round(s.x * 2) / 2);
    assert.equal(trial.value, `${s.distance.toFixed(1)} m`);
    assert.equal(trial.status, "passed");
  }
});

test("nordic: riding off the end or jumping too early scores but never lifts off upwards", () => {
  for (const controls of [
    [space(800)],
    [space(5), { ticks: 194 }, space(6), { ticks: 595 }],
  ]) {
    const { s, trial } = play(nordic, motion.nordic, controls, (s) => {
      if (s.mode === "fly") assert.ok(s.vy < 0 && s.y <= 0);
    });
    assert.equal(s.mode, "score");
    assert.equal(s.records.length, 1);
    assert.ok(s.distance > 0 && s.quality === 0);
    assert.ok(!trial.done);
  }
});

for (const [id, sim] of Object.entries({ dune, skybound, nordic })) {
  test(`${id}: idle for 900 ticks leaves the player at spawn and the trial waiting`, () => {
    const initial = sim.create();
    const { s, trial } = play(sim, motion[id], [{ ticks: 900 }]);
    assert.equal(trial.status, "waiting");
    assert.equal(trial.progress, 0);
    assert.equal(trial.ticks, 900);
    assert.deepEqual(
      [s.x, s.y, s.z, s.vy],
      [initial.x, initial.y, initial.z, initial.vy],
    );
  });
}
