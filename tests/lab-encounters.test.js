import test from "node:test";
import assert from "node:assert/strict";
import { Tape, Trial } from "../engine/lab/session.js";
import * as temple from "../src/games/temple/sim.js";
import * as crown from "../src/games/crown/sim.js";
import * as crypt from "../src/games/crypt/sim.js";
import { encounters } from "../src/lab/trials/encounters.js";

function run(game, spec, manual, inspect, seed) {
  const s = game.create(seed);
  const trial = new Trial(spec, s, !manual);
  const tape = manual ? new Tape(manual) : trial.tape;
  for (let n = 0; n < tape.length && !trial.done; n++) {
    const input = trial.input(manual ? tape.next() : null);
    game.simulate(s, 1 / 60, input);
    trial.observe(s, input);
    inspect?.(s, trial);
  }
  return { s, trial };
}

test("temple: two braziers unlock a climb, then the upper landing saves", () => {
  let first = false,
    climbing = false;
  const { s, trial } = run(temple, encounters.temple, null, (s, t) => {
    if (s.torches.filter((a) => a.lit).length === 1) {
      assert.ok(t.progress > 0 && t.progress < 1);
      first = true;
    }
    if (s.climb && s.y > 1) {
      assert.ok(s.torches.every((a) => a.lit));
      assert.equal(t.done, false);
      assert.equal(s.checkpoint.z, 1);
      climbing = true;
    }
  });
  assert.ok(first && climbing);
  assert.equal(trial.status, "passed");
  assert.equal(trial.value, "2 / 2 · 2.45 m");
  assert.equal(s.climb, null);
  assert.ok(s.z > 17);
  assert.equal(s.checkpoint.z, s.z);
  assert.equal(s.y, temple.floor(s.z));
});

test("temple: a blocked jump is retryable on foot without sprinting", () => {
  const { trial } = run(
    temple,
    encounters.temple,
    [
      { ticks: 150, keys: ["ShiftLeft", "KeyW"] },
      { ticks: 1, keys: ["Space"] },
      { ticks: 202, keys: ["KeyS"] },
      { ticks: 103, keys: ["KeyW", "KeyA"] },
      { ticks: 1, keys: ["KeyE"] },
      { ticks: 115, keys: ["KeyD"] },
      { ticks: 83, keys: ["KeyD", "KeyW"] },
      { ticks: 1, keys: ["KeyE"] },
      { ticks: 72, keys: ["KeyW"] },
      { ticks: 1, keys: ["Space"] },
      { ticks: 46 },
    ],
    (s, t) => {
      if (t.ticks === 151) {
        assert.equal(s.climb, null);
        assert.equal(s.checkpoint.z, 1);
        assert.equal(t.progress, 0);
      }
    },
  );
  assert.equal(trial.status, "passed");
});

test("crown: protection ends before the roll; stamina then recovers", () => {
  let protectedRoll = false,
    exposedRoll = false,
    refill = false;
  const { s, trial } = run(crown, encounters.crown, null, (s, t) => {
    if (s.roll > 0) {
      assert.equal(s.st, s.maxSt - 24);
      assert.ok(t.progress > 0 && t.progress < 1);
      if (s.inv > 0) protectedRoll = true;
      else exposedRoll = true;
    }
    if (s.st > 80 && s.st < s.maxSt) {
      assert.ok(exposedRoll && s.roll <= 0 && s.delay <= 0);
      assert.equal(t.done, false);
      refill = true;
    }
  });
  assert.ok(protectedRoll && exposedRoll && refill);
  assert.ok(s.x < -4);
  assert.equal(s.st, 104);
  assert.equal(trial.status, "passed");
  assert.equal(trial.value, "0.00 s · 104 / 104");
});

test("crown: a fire refill is not roll recovery; another roll still works", () => {
  const { trial } = run(
    crown,
    encounters.crown,
    [
      { ticks: 3, keys: ["KeyA", "Space"] },
      { ticks: 52 },
      { ticks: 1, keys: ["KeyE"] },
      { ticks: 100 },
      { ticks: 1, keys: ["Space"] },
      { ticks: 100 },
    ],
    (s, t) => {
      if (t.ticks === 56) {
        assert.equal(s.st, s.maxSt);
        assert.equal(s.x, 0);
        assert.equal(t.progress, 0);
      }
    },
  );
  assert.equal(trial.status, "passed");
  assert.ok(trial.ticks > 157);
});

test("crypt: two paid casts and three kills at spawn do not prove reach", () => {
  const { trial, s } = run(crypt, encounters.crypt, [
    { ticks: 30 },
    { ticks: 90, keys: ["KeyX"] },
    { ticks: 60, keys: ["KeyQ"] },
  ]);
  assert.ok(s.cd.w > 0 && s.cd.q > 0);
  assert.equal(s.kills, 3);
  assert.equal(trial.progress, 0);
  assert.equal(trial.status, "waiting");
});

for (const seed of [144, 1]) {
  test(`crypt: only Frost hits the distant thrall (seed ${seed})`, () => {
    let before, frost, sun;
    const { trial, s } = run(
      crypt,
      encounters.crypt,
      null,
      (s, t) => {
        const pack = s.foes
          .filter((a) => a.room === 0)
          .map((a) => ({
            id: a.id,
            hp: a.hp,
            slow: a.slow,
            d: Math.hypot(s.h.x - a.x, s.h.z - a.z),
          }));
        if (s.cd.w && !frost) {
          frost = { before, pack, focus: s.focus, x: s.h.x, z: s.h.z };
        }
        if (frost && !sun) {
          assert.equal(s.h.x, frost.x);
          assert.equal(s.h.z, frost.z);
          if (s.cd.q) sun = { before, pack, focus: s.focus };
        }
        if (s.fx.some((a) => a.r === 5.35)) assert.equal(t.done, false);
        before = { pack, focus: s.focus, value: t.value, progress: t.progress };
      },
      seed,
    );
    assert.equal(trial.status, "passed");
    assert.equal(frost.before.value, "[X]");
    assert.ok(frost.focus < frost.before.focus);
    assert.equal(frost.pack.length, 3);
    const far = frost.before.pack.find((a) => a.d > 5.35 && a.d < 7.4);
    assert.ok(far);
    const frozen = frost.pack.find((a) => a.id === far.id);
    assert.ok(frozen.hp < far.hp && frozen.slow > 0);
    assert.equal(sun.before.progress, 0.5);
    assert.ok(sun.focus < sun.before.focus);
    const close = sun.before.pack.filter((a) => a.d < 5.35);
    assert.equal(close.length, 2);
    assert.equal(s.kills, 2);
    assert.equal(s.xp, 22);
    assert.equal(sun.pack.length, 1);
    assert.equal(sun.pack[0].id, far.id);
    assert.equal(sun.pack[0].hp, frozen.hp);
    assert.ok(sun.pack[0].slow > 0);
    const near = Math.max(...close.map((a) => a.d));
    assert.equal(trial.value, `${far.d.toFixed(2)} m → ${near.toFixed(2)} m`);
  });
}

test("crypt: a manual cast on the cue tolerates a crowd pushing the frozen foe", () => {
  const { trial, s } = run(
    crypt,
    encounters.crypt,
    [
      { ticks: 90, keys: ["KeyW"] },
      { ticks: 51 },
      { ticks: 4, keys: ["KeyX"] },
      { ticks: 51 },
      { ticks: 4, keys: ["KeyQ"] },
      { ticks: 60 },
    ],
    (s, t) => {
      if (t.ticks === 130) assert.equal(t.value, "[X]");
      if (t.ticks === 196) {
        const foe = s.foes.find((a) => a.id === 2);
        assert.ok(foe.slow > 0);
        assert.ok(Math.hypot(s.h.x - foe.x, s.h.z - foe.z) < 6.26);
      }
    },
  );
  assert.equal(trial.status, "passed");
  assert.equal(s.kills, 1);
  assert.equal(trial.value, "6.27 m → 4.97 m");
});

test("crypt: an unavailable Sunburst cannot finish the trial; HUD retry can", () => {
  const { trial, s } = run(
    crypt,
    encounters.crypt,
    [
      { ticks: 90, keys: ["KeyW"] },
      { ticks: 90, action: "q" },
      { ticks: 10, action: "w" },
      { ticks: 135, action: "q" },
      { ticks: 60, action: "q" },
    ],
    (s, t) => {
      if (t.ticks === 191) {
        assert.ok(s.cd.q > 0 && s.cd.w > 0);
        assert.equal(t.progress, 0.5);
        assert.equal(s.kills, 0);
      }
    },
  );
  assert.ok(trial.ticks > 326);
  assert.equal(trial.status, "passed");
  assert.equal(s.kills, 2);
});

test("crypt: moving between casts invalidates the comparison", () => {
  const { trial, s } = run(
    crypt,
    encounters.crypt,
    [
      { ticks: 30 },
      { ticks: 90, keys: ["KeyW"] },
      { ticks: 80 },
      { ticks: 5, action: "w" },
      { ticks: 1, keys: ["KeyD"] },
      { ticks: 60, action: "q" },
    ],
    (s, t) => {
      if (t.ticks === 201) assert.equal(t.progress, 0.5);
    },
  );
  assert.equal(s.kills, 2);
  assert.equal(trial.progress, 0);
  assert.equal(trial.done, false);
});

for (const [id, game] of Object.entries({ temple, crown, crypt })) {
  test(`${id}: idle from spawn cannot complete the trial`, () => {
    const { trial } = run(game, encounters[id], [{ ticks: 900 }]);
    assert.equal(trial.status, "waiting");
    assert.equal(trial.progress, 0);
    assert.equal(trial.ticks, 900);
  });
}
