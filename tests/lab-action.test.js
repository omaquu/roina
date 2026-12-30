import test from "node:test";
import assert from "node:assert/strict";
import { Tape, Trial } from "../engine/lab/session.js";
import { action } from "../src/lab/trials/action.js";
import * as cyber from "../src/games/cyber/sim.js";
import * as extraction from "../src/games/extraction/sim.js";
import * as hollow from "../src/games/hollow/sim.js";

const games = { cyber, extraction, hollow };
function play(id, manual, inspect, seed) {
  const { create, simulate } = games[id];
  const s = create(seed);
  assert.ok(action[id], `Missing ${id} trial`);
  const t = new Trial(action[id], s, !manual);
  const physical = manual && new Tape(manual);
  const limit = (physical ?? t.tape).length;
  let intermediate = false;
  for (let n = 0; n < limit && !t.done; n++) {
    const input = t.input(physical?.next());
    assert.equal(input.locked, false);
    simulate(s, 1 / 60, input);
    t.observe(s, input);
    inspect?.(s, t);
    if (t.progress > 0 && t.progress < 1 && /\d/.test(t.value))
      intermediate = true;
  }
  if (!manual) {
    assert.equal(t.status, "passed", t.reason?.en);
    assert.ok(intermediate);
    assert.equal(s.result, "");
  }
  return { s, t };
}

for (const id of Object.keys(games)) {
  test(`${id}: idle player never passes`, () => {
    const { t } = play(id, [{ ticks: 300 }]);
    assert.equal(t.status, "waiting");
    assert.equal(t.progress, 0);
  });
}

test("cyber: the burst kicks, hits the first drone and refills only after sync", () => {
  let kicked = false,
    syncing = false;
  const { s, t } = play("cyber", null, (s, t) => {
    if (s.effects.length && s.kick > 0 && s.hit > 0) kicked = true;
    if (s.reload > 0) {
      syncing = true;
      assert.equal(s.ammo, 14);
      assert.equal(t.done, false);
    }
  });
  assert.ok(kicked && syncing);
  assert.equal(s.kills, 1);
  assert.equal(s.points, 100);
  assert.equal(s.ammo, 18);
  assert.ok(s.reload <= 0);
  assert.equal(t.value, "18 → 14 → 18");
});

test("cyber: early reload does nothing; one shot and a fresh reload suffice", () => {
  const { t } = play(
    "cyber",
    [
      { ticks: 5, keys: ["KeyR"] },
      { ticks: 2, keys: ["Space"] },
      { ticks: 45 },
      { ticks: 3, keys: ["KeyR"] },
      { ticks: 100 },
    ],
    (s, t) => {
      if (t.ticks <= 5) assert.equal(t.progress, 0);
      if (s.ammo < 18) assert.equal(t.done, false);
    },
  );
  assert.equal(t.status, "passed");
  assert.equal(t.value, "18 → 17 → 18");
});

test("extraction: the same iridium moves into six pack slots and back to the case", () => {
  let packed = false;
  const { s, t } = play("extraction", null, (s, t) => {
    if (!s.bag.length) return;
    packed = true;
    assert.equal(t.done, false);
    assert.equal(s.open, 0);
    assert.equal(s.boxes[0].items.length, 2);
    assert.ok(!s.boxes[0].items.some((it) => it.id === 1));
    assert.deepEqual(s.bag, [{ type: "ore", id: 1, w: 3, h: 2, cell: 0 }]);
    assert.deepEqual(
      extraction.grid(s).slice(0, 12),
      [1, 1, 1, 0, 0, 0, 1, 1, 1, 0, 0, 0],
    );
    assert.equal(extraction.weight(s), 7);
    assert.equal(extraction.value(s), 850);
  });
  assert.ok(packed);
  assert.deepEqual(s.boxes[0].items, extraction.create().boxes[0].items);
  assert.equal(s.bag.length, 0);
  assert.ok(extraction.grid(s).every((id) => id === 0));
  assert.equal(extraction.weight(s), 0);
  assert.equal(t.value, "0 → 7 → 0 kg");
});

test("extraction: a one-slot optic round trip cannot satisfy the iridium example", () => {
  const s = extraction.create(2);
  const t = new Trial(action.extraction, s, true);
  const lens = { type: "lens", id: 1 };
  assert.deepEqual(s.boxes[0].items[0], lens);
  let packed = false;
  while (!t.done) {
    const input = t.input();
    extraction.simulate(s, 1 / 60, input);
    t.observe(s, input);
    if (s.bag.length) {
      packed = true;
      assert.equal(extraction.weight(s), 1);
      assert.deepEqual(extraction.grid(s).filter(Boolean), [lens.id]);
    }
  }
  assert.ok(packed);
  assert.deepEqual(s.boxes[0].items[0], lens);
  assert.equal(extraction.weight(s), 0);
  assert.equal(t.status, "failed", t.value);
  assert.equal(t.ticks, t.tape.length);
});

test("extraction: after returning the optic, try another case manually without resetting", () => {
  const { s, t } = play(
    "extraction",
    [
      { ticks: 36, keys: ["KeyW"] },
      { ticks: 1, keys: ["KeyE"] },
      { ticks: 1, keys: ["Digit1"] },
      { ticks: 1, keys: ["KeyX"] },
      { ticks: 1, keys: ["KeyE"] },
      { ticks: 40, keys: ["KeyS"] },
      { ticks: 330, keys: ["KeyA"] },
      { ticks: 1, keys: ["KeyE"] },
      { ticks: 1, action: "loot1" },
      { ticks: 1, keys: ["KeyX"] },
    ],
    (s, t) => {
      if (s.open === 0) assert.ok(t.progress <= 1 / 3);
      if (s.bag[0]?.type === "ore") {
        assert.equal(s.open, 5);
        assert.equal(t.progress, 2 / 3);
      }
    },
    2,
  );
  assert.deepEqual(s.boxes[5].items[0], { type: "ore", id: 16 });
  assert.equal(s.bag.length, 0);
  assert.equal(t.status, "passed");
  assert.equal(t.value, "0 → 7 → 0 kg");
});

test("extraction: both transfers must conserve ore identity, footprint and weight", () => {
  const states = [];
  const { t } = play(
    "extraction",
    [
      { ticks: 36, keys: ["KeyW"] },
      { ticks: 1, keys: ["KeyE"] },
      { ticks: 1, keys: ["Digit3"] },
      { ticks: 1, keys: ["Digit1"] },
      { ticks: 1, keys: ["KeyX"] },
    ],
    (s) => {
      if (s.open === 0 && s.bag.length) states.push(structuredClone(s));
    },
  );
  assert.equal(t.value, "1 → 8 → 1 kg");
  // Corrupt copies of the observations only, never the running simulation.
  for (const [label, corrupt] of [
    [
      "six slots in one row",
      (_, pickup) => Object.assign(pickup.bag[1], { cell: 6, w: 6, h: 1 }),
    ],
    ["overwritten optic", (_, pickup) => (pickup.bag[1].cell = 0)],
    ["wrong weight gain", (before) => (before.bag[0].type = "wire")],
    ["not offered", (before) => (before.boxes[0].items[0].type = "lens")],
    [
      "wrong case",
      (_, __, back) => back.boxes[1].items.push(back.boxes[0].items.shift()),
    ],
    ["different ore", (_, __, back) => (back.boxes[0].items[0].id = 99)],
    [
      "same ID, different type",
      (_, __, back) => (back.boxes[0].items[0].type = "lens"),
    ],
    ["slot still occupied", (_, __, back) => (back.bag[0].cell = 1)],
    ["wrong weight loss", (_, __, back) => (back.bag[0].type = "wire")],
  ]) {
    const [before, pickup, back] = structuredClone(states);
    corrupt(before, pickup, back);
    const sample = action.extraction.track(before);
    sample(pickup);
    assert.equal(sample(back).passed, false, label);
  }
  const [before, pickup, back] = states;
  const sample = action.extraction.track(before);
  sample(pickup);
  const moved = structuredClone(pickup);
  moved.bag[1].cell = 3;
  sample(moved);
  assert.equal(sample(back).passed, false, "not the original six slots");
  sample(pickup);
  assert.equal(sample(back).passed, true, "clean retry");
});

test("extraction: using a medkit pickup is not packing; manual loot can still pass", () => {
  const { s, t } = play(
    "extraction",
    [
      { ticks: 4, keys: ["KeyE"] },
      { ticks: 40, keys: ["KeyW"] },
      { ticks: 5, keys: ["KeyE"] },
      { ticks: 5, keys: ["Digit2"] },
      { ticks: 5, keys: ["KeyX"] },
      { ticks: 5, keys: ["Digit1"] },
      { ticks: 5, keys: ["KeyX"] },
    ],
    (s, t) => {
      if (t.ticks <= 59) assert.equal(t.done, false);
    },
  );
  assert.equal(s.kits, 3);
  assert.equal(t.status, "passed");
  assert.equal(s.boxes[0].items[0].id, 1);
});

test("hollow: sprint alerts the echo, then creeping lowers the noise radius while moving", () => {
  let sprintEnd,
    heard = false;
  const { s, t } = play("hollow", null, (s, t) => {
    if (s.sprint) {
      assert.equal(s.noise, 24);
      assert.equal(t.done, false);
      sprintEnd = s.p.z;
      if (s.actors[0].state === "listen") heard = true;
    }
  });
  assert.ok(heard);
  assert.ok(sprintEnd - s.p.z >= 1.5);
  assert.equal(s.eye, 1.1);
  assert.equal(s.noise, 1.2);
  assert.ok(s.moving && !s.sprint);
  assert.equal(t.value, "24 → 1.2 m");
});

test("hollow: creeping first, stopping and walking do not complete the task", () => {
  const { t } = play(
    "hollow",
    [
      { ticks: 68, keys: ["KeyW", "KeyC"] },
      { ticks: 25, keys: ["KeyW", "ShiftLeft"] },
      { ticks: 70, keys: ["KeyC"] },
      { ticks: 32, keys: ["KeyW"] },
      { ticks: 85, keys: ["KeyW", "KeyC"] },
    ],
    (s, t) => {
      if (t.ticks <= 195) assert.equal(t.done, false);
    },
  );
  assert.equal(t.status, "passed");
});
