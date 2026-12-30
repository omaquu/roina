import test from "node:test";
import assert from "node:assert/strict";
import { Tape, Trial } from "../engine/lab/session.js";
import * as dune from "../src/games/dune/sim.js";
import { DuneTracks } from "../src/games/dune/tracks.js";
import * as skybound from "../src/games/skybound/sim.js";
import * as nordic from "../src/games/nordic/sim.js";
import { motion } from "../src/lab/trials/motion.js";

// A separate physical tape exercises manual play without consulting the example.
function play(sim, spec, controls, check) {
  const s = sim.create();
  const game = sim === dune ? { tracks: new DuneTracks(s, null) } : undefined;
  const manual = controls && new Tape(controls);
  const trial = new Trial(spec, s, !manual);
  const length = manual ? manual.length : trial.tape.length;
  let intermediate = false;
  for (let n = 1; n <= length && !trial.done; n++) {
    const input = trial.input(manual?.next());
    if (game) game.tracks.step(1 / 60, input);
    else sim.simulate(s, 1 / 60, input);
    trial.observe(s, input, game);
    if (trial.progress > 0 && trial.progress < 1) intermediate = true;
    check?.(s, trial, input, game?.tracks);
  }
  assert.notEqual(trial.status, "failed", trial.reason?.en);
  if (trial.done) assert.ok(intermediate, "missing intermediate sample");
  return { s, trial, tracks: game?.tracks };
}

test("dune: real walking marks, settling, a continuous 70 m descent, acceleration and two retained furrows", () => {
  for (const controls of [
    undefined,
    [
      { ticks: 30, keys: ["KeyW"] },
      { ticks: 25 },
      { ticks: 146, keys: ["KeyW"] },
      { ticks: 500, keys: ["ShiftRight"] },
    ],
  ]) {
    let stamps = 0,
      distance = 0,
      start,
      peak = 0,
      cut;
    const { s, trial, tracks } = play(
      dune,
      motion.dune,
      controls,
      (s, t, input, ground) => {
        assert.equal(s.y, ground.height(s.x, s.z));
        assert.equal(s.vy, 0);
        stamps += ground.frame.strikes.length;
        if (s.surfing) {
          start ??= { x: s.x, z: s.z, y: s.y, v: s.speed };
          peak = Math.max(peak, s.speed);
          distance += ground.frame.speed / 60;
          if (!cut && distance > 17) cut = structuredClone(ground.frame.feet);
        }
        if (stamps < 12 || distance < 69.99) assert.equal(t.done, false);
      },
    );
    assert.equal(trial.status, "passed");
    const { x, z, tick } = tracks.witness;
    assert.ok(tracks.tick - tick >= 32 && Math.hypot(s.x - x, s.z - z) > 1.5);
    const mm = Math.round(
      1000 * (dune.sand(x, z, s.level) - tracks.height(x, z)),
    );
    assert.ok(tracks.footfalls >= 12 && stamps >= tracks.footfalls);
    assert.ok(distance >= 70 && distance < 70.45 && s.index >= 1);
    assert.ok(start.y - s.y >= 16 && peak - start.v > 3 && peak > 11);
    assert.ok(Math.hypot(s.x - start.x, s.z - start.z) > 66);
    for (const f of cut)
      assert.ok(
        tracks.surface.store.offset(f.x, f.z) < -0.004,
        `empty groove at ${f.x},${f.z}`,
      );
    assert.ok(
      mm >= 10 &&
        tracks.surface.rimMM > 0 &&
        tracks.surface.releasedFlow > 0 &&
        tracks.surface.downhill > 0,
    );
    assert.equal(tracks.surface.store.sum, 0);
    assert.equal(
      trial.value,
      `${mm} mm · 70 m · ${Math.round(peak * 3.6)} km/h`,
    );
  }
});

test("dune: firm ground, ruts, and old counts without a real retained print cannot pass", () => {
  const input = { down: (k) => k === "KeyW", tap: () => false };
  const s = dune.create(),
    tracks = new DuneTracks(s, null),
    observe = motion.dune.track(s);
  tracks.enable(false);
  for (let i = 0; i < 30; i++) {
    tracks.step(1 / 60, input);
    assert.equal(observe(s, input, { tracks }).passed, false);
  }
  tracks.enable(true);
  for (let i = 0; i < 166; i++) tracks.step(1 / 60, input);
  assert.equal(observe(s, input, { tracks }).passed, false, "walking alone");
  const slide = { down: (k) => k === "ShiftLeft", tap: () => false };
  for (let i = 0; i < 398; i++) tracks.step(1 / 60, slide);
  assert.equal(observe(s, input, { tracks }).passed, true);
  for (const field of ["carved", "drop", "distance", "peak", "firstSteps"]) {
    const orig = tracks.slide[field];
    tracks.slide[field] = 0;
    assert.equal(observe(s, input, { tracks }).passed, false, field);
    tracks.slide[field] = orig;
  }
  const pair = tracks.slide.pair;
  tracks.slide.pair = null;
  assert.equal(
    observe(s, input, { tracks }).passed,
    false,
    "missing paired groove",
  );
  tracks.slide.pair = pair;
  const a = tracks.surface;
  for (const field of [
    "releasedFlow",
    "downhill",
    "rimMM",
    "depthMM",
    "compressed",
  ]) {
    const before = a[field];
    a[field] = 0;
    assert.equal(observe(s, input, { tracks }).passed, false, field);
    a[field] = before;
  }
  a.store.retired++;
  assert.equal(observe(s, input, { tracks }).passed, false);
  a.store.reset();
  assert.equal(observe(s, input, { tracks }).passed, false);
  const surf = play(dune, motion.dune, [{ ticks: 610, keys: ["ShiftLeft"] }]);
  assert.ok(surf.tracks.carves > 30 && !surf.trial.done);
});
test("dune: attempts split by a pause in sliding cannot add their distances", () => {
  const { trial, tracks } = play(dune, motion.dune, [
    { ticks: 151, keys: ["KeyW"] },
    { ticks: 231, keys: ["ShiftLeft"] },
    { ticks: 6 },
    { ticks: 216, keys: ["ShiftLeft"] },
  ]);
  assert.ok(tracks.s.z > 88 && tracks.slide.distance < 60);
  assert.equal(trial.done, false);
});

test("dune: flying above the same slope cannot count as a step", () => {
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
