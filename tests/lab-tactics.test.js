import test from "node:test";
import assert from "node:assert/strict";
import { Tape, Trial } from "../engine/lab/session.js";
import * as aether from "../src/games/aether/sim.js";
import * as vael from "../src/games/vael/sim.js";
import * as arcana from "../src/games/arcana/sim.js";
import { tactics } from "../src/lab/trials/tactics.js";

const games = { aether, vael, arcana };
function session(id, example = false) {
  const game = games[id];
  const s = game.create();
  const t = new Trial(tactics[id], s, example);
  function play(segments, inspect) {
    const manual = example ? null : new Tape(segments);
    const ticks = (manual ?? t.tape).length;
    for (let j = 0; j < ticks && !t.done; j++) {
      const input = t.input(manual?.next());
      // These controls need no ground projection or Mouse0 hit translation.
      game.simulate(s, 1 / 60, input);
      t.observe(s, input);
      inspect?.(s, t);
    }
  }
  return { s, t, play };
}

for (const id of Object.keys(games)) {
  test(`${id}: idle simulation is not evidence`, () => {
    const { t, play } = session(id);
    play([{ ticks: 900 }]);
    assert.equal(t.status, "waiting");
    assert.equal(t.progress, 0);
  });
}

test("Aether: the hero advances east beside at least three moving middle-lane allies", () => {
  const { s, t, play } = session("aether", true);
  const start = aether.hero(s).x;
  const starts = new Map(s.units.map((a) => [a.id, a.x]));
  let partial = false;
  play(null, (_, trial) => {
    if (trial.progress > 0 && trial.progress < 1) partial = true;
  });
  const h = aether.hero(s);
  assert.ok(partial);
  assert.equal(t.status, "passed");
  assert.equal(t.value, "6.0 / 6 m");
  assert.ok(h.moving && h.x - start >= 6);
  const allies = s.units.filter(
    (u) =>
      ["spark", "guard"].includes(u.kind) &&
      u.side === h.side &&
      u.lane === 0 &&
      u.x > starts.get(u.id) &&
      u.moving &&
      Math.hypot(u.x - h.x, u.z - h.z) <= 6,
  );
  assert.ok(allies.length >= 3);
});

test("Aether: six metres east away from the middle lane do not count", () => {
  const { s, t, play } = session("aether");
  const start = aether.hero(s).x;
  play([
    { ticks: 80, keys: ["KeyS"] },
    { ticks: 120, keys: ["KeyD"] },
  ]);
  assert.ok(aether.hero(s).x - start > 6);
  assert.equal(t.progress, 0);
});

test("Aether: moving away does not count; a late player can catch the wave", () => {
  const { s, t, play } = session("aether");
  play([{ ticks: 20, keys: ["KeyA"] }, { ticks: 180 }]);
  assert.ok(aether.hero(s).x < -38);
  assert.equal(t.progress, 0);
  play([{ ticks: 230, keys: ["KeyW", "KeyD"] }]);
  assert.equal(t.status, "passed");
});

test("Vael: Orrin's quest opens the road and travel starts the Willow Ford encounter", () => {
  const { s, t, play } = session("vael", true);
  const visited = new Set();
  play(null, (state, trial) => {
    if (state.panel === "talk" && !state.accepted) {
      assert.equal(state.talk, 0);
      assert.ok(trial.progress > 0 && trial.progress < 1);
      visited.add("Orrin");
    }
    if (state.accepted && state.mode === "town") visited.add("quest");
    if (state.mode === "map" && state.travel?.[0] === 1 && state.clock > 0)
      visited.add("road");
  });
  assert.deepEqual([...visited], ["Orrin", "quest", "road"]);
  assert.equal(s.mode, "battle");
  assert.equal(s.node, 1);
  assert.equal(s.travel, null);
  assert.equal(s.enemies.length, 2);
  assert.equal(t.status, "passed");
  assert.equal(t.value, "5 / 5");
});

test("Vael: early map access and a cancelled talk cannot bypass acceptance", () => {
  const { s, t, play } = session("vael");
  play([
    { ticks: 1, keys: ["KeyG"] },
    { ticks: 100, keys: ["Digit1"] },
    { ticks: 2, keys: ["KeyX"] },
    { ticks: 1, action: "map" },
  ]);
  assert.equal(s.mode, "town");
  assert.equal(s.panel, "");
  assert.equal(s.accepted, false);
  assert.equal(t.progress, 0);
  play([
    { ticks: 5, keys: ["KeyE"] },
    { ticks: 2, action: "accept" },
    { ticks: 1, action: "map" },
    { ticks: 30, keys: ["Digit5"] },
  ]);
  assert.equal(s.mode, "map");
  assert.equal(s.node, 0);
  assert.equal(t.status, "running");
  play([{ ticks: 40, action: "go1" }]);
  assert.equal(t.status, "passed");
});

test("Arcana: a paid Moon owl draws one, rests through clash and readies next round", () => {
  const { s, t, play } = session("arcana", true);
  const p = s.players[0];
  const owl = p.hand[0].id;
  const drawn = p.deck.at(-1).id;
  const phases = new Set();
  play(null, () => {
    if (s.turn !== 1 || p.row[2]?.id !== owl) return;
    assert.ok(t.progress > 0 && t.progress < 1);
    assert.equal(p.mana, 1);
    assert.equal(p.row[2].ready, false);
    assert.ok(!p.hand.some((card) => card.id === owl));
    assert.equal(p.hand.at(-1).id, drawn);
    phases.add(s.phase);
  });
  assert.deepEqual([...phases], ["play", "clash"]);
  assert.equal(s.turn, 2);
  assert.equal(p.mana, 3);
  assert.equal(p.row[2].id, owl);
  assert.equal(p.row[2].ready, true);
  assert.equal(t.status, "passed");
  assert.equal(t.value, "3 / 3");
});

test("Arcana: a paid spell cannot replace a summon; the next turn still works", () => {
  const { s, t, play } = session("arcana");
  play([
    { ticks: 90 },
    { ticks: 6, keys: ["Digit4"] },
    { ticks: 6, keys: ["KeyR"] },
    { ticks: 6, keys: ["Digit5"] },
    { ticks: 6, keys: ["KeyD"] },
  ]);
  assert.equal(s.players[0].mana, 0);
  assert.equal(s.players[1].hp, 18);
  play([{ ticks: 160, action: "end" }]);
  assert.equal(s.turn, 2);
  assert.equal(t.progress, 0);
  assert.equal(t.done, false);
  play([
    { ticks: 12, keys: ["Digit1"] },
    { ticks: 16, keys: ["KeyD"] },
    { ticks: 120, keys: ["Space"] },
  ]);
  assert.equal(s.turn, 3);
  assert.equal(t.status, "passed");
});

test("Arcana: unaffordable and occupied plays can be retried in a free column", () => {
  const { s, t, play } = session("arcana");
  const p = s.players[0];
  const howler = p.hand[1].id;
  const shell = p.row[3].id;
  play([
    { ticks: 120 },
    { ticks: 8, keys: ["Digit4"] },
    { ticks: 6, keys: ["KeyD"] },
    { ticks: 8, keys: ["Digit2"] },
    { ticks: 8, keys: ["KeyF"] },
  ]);
  assert.equal(p.mana, 2);
  assert.equal(p.row[2], null);
  assert.equal(p.row[3].id, shell);
  assert.equal(p.hand[s.selected].id, howler);
  assert.equal(t.progress, 0);
  play([{ ticks: 18, keys: ["KeyA"] }]);
  assert.equal(p.row[0].id, howler);
  assert.equal(p.mana, 0);
  assert.equal(t.status, "running");
  play([{ ticks: 120, action: "end" }]);
  assert.equal(t.status, "passed");
});
