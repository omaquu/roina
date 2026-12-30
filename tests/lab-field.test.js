import test from "node:test";
import assert from "node:assert/strict";
import { Tape, Trial } from "../engine/lab/session.js";
import { field } from "../src/lab/trials/field.js";
import * as wilds from "../src/games/wilds/sim.js";
import * as deep from "../src/games/deep/sim.js";
import * as grid from "../src/games/grid/sim.js";

for (const [id, sim] of Object.entries({ wilds, deep, grid })) {
  test(`${id}: idle cannot pass`, () => {
    const { trial, play } = session(id, sim);
    play([{ ticks: 900 }]);
    assert.equal(trial.status, "waiting");
    assert.equal(trial.ticks, 900);
    assert.equal(trial.progress, 0);
  });
}

function session(id, sim, example = false, inspect) {
  const s = sim.create();
  const trial = new Trial(field[id], s, example);
  const readings = new Set();
  function play(segments) {
    const manual = new Tape(segments);
    for (let n = 0; n < manual.length && !trial.done; n++) {
      const i = trial.input(manual.next());
      if (sim === grid && i.world) {
        const [x, y, z] = i.world;
        assert.equal(y, 0.06);
        sim.simulate(
          s,
          1 / 60,
          i,
          grid.index(Math.round(x) + 7, Math.round(z) + 7),
        );
      } else sim.simulate(s, 1 / 60, i);
      inspect?.(s);
      trial.observe(s, i);
      if (trial.progress > 0 && trial.progress < 1) readings.add(trial.value);
    }
  }
  if (example) {
    play([{ ticks: trial.tape.length }]);
    assert.equal(trial.status, "passed");
    assert.ok(readings.size > 0, "show intermediate evidence before passing");
  }
  return { s, trial, play };
}

test("wilds: the example leaves the meadow and swims five metres in the lake", () => {
  let shore;
  const { s, trial } = session("wilds", wilds, true, (state) => {
    if (state.swim) shore ??= state.travelled;
  });
  assert.equal(wilds.biome(0, 0), "Gold meadow");
  assert.equal(wilds.biome(s.x, s.z), "Lake");
  assert.ok(s.swim && s.y < -0.1);
  assert.ok(
    shore > 0 && s.travelled - shore >= 5,
    "exclude the walk to the shore",
  );
  assert.equal(trial.value, "5.0 / 5 m");
});

test("wilds: travel on dry ground earns no swimming distance; return and swim", () => {
  const { s, trial, play } = session("wilds", wilds);
  play([
    { ticks: 100, keys: ["KeyD"] },
    { ticks: 100, keys: ["KeyA"] },
  ]);
  assert.ok(s.travelled > 18);
  assert.equal(trial.progress, 0);
  play([{ ticks: 200, keys: ["KeyW"] }]);
  assert.ok(s.swim && trial.progress > 0 && !trial.done);
  const value = trial.value;
  play([{ ticks: 120 }]);
  assert.equal(trial.value, value);
  play([{ ticks: 100, keys: ["KeyW"] }]);
  assert.equal(trial.status, "passed");
});

test("deep: the example cuts through stone and two copper blocks", () => {
  const { s, trial } = session("deep", deep, true);
  assert.equal(s.mined, 3);
  assert.equal(s.bag.stone, 1);
  assert.equal(s.bag.copper, 2);
  for (const y of [-1, -2, -3]) assert.equal(deep.tile(s, 0, y), 0);
  assert.equal(s.y, -2);
  assert.equal(trial.value, "3 / 3");
});

test("deep: chopping a tree and stopping mid-dig do not count as mining", () => {
  const { s, trial, play } = session("deep", deep);
  const dig = { ticks: 20, keys: ["KeyS", "KeyF"] };
  play([{ ticks: 1, keys: ["KeyE"] }, dig]);
  assert.ok(s.bag.wood > 0 && s.load > 0);
  assert.equal(deep.tile(s, 0, -1), 1);
  assert.equal(trial.progress, 0);
  play([{ ticks: 10 }, { ...dig, ticks: 50 }]);
  assert.equal(trial.value, "1 / 3");
  assert.equal(s.bag.stone, 1);
  assert.equal(s.bag.copper, 0);
  play([{ ticks: 10 }, { ...dig, ticks: 120 }]);
  assert.equal(trial.status, "passed");
  assert.equal(s.bag.copper, 2);
});

test("grid: one road powers the isolated home and opens twelve places", () => {
  const { s, trial } = session("grid", grid, true);
  const home = s.map[grid.index(9, 9)],
    road = s.map[grid.index(8, 9)];
  assert.equal(road.t, 0);
  assert.equal(home.t, 1);
  assert.ok(road.connected && home.connected && home.online);
  assert.equal(s.disconnected, 0);
  assert.equal(s.capacity, 48);
  assert.equal(s.need, 9);
  assert.equal(s.supply, 18);
  assert.equal(trial.value, "0 · 48");
});

test("grid: an unrelated capacity gain cannot substitute for the missing road", () => {
  const { s, trial, play } = session("grid", grid);
  const build = (tool, x, z) =>
    play([
      { ticks: 1, keys: [tool] },
      { ticks: 1, keys: ["Mouse0"], world: [x, 0.06, z] },
    ]);
  build("Digit2", -2, 2);
  const home = s.map[grid.index(5, 9)];
  assert.ok(!home.connected && !home.online);
  assert.equal(s.disconnected, 1);
  assert.equal(trial.value, "1 · 36");
  build("Digit2", 1, 2);
  build("Digit1", 1, 3);
  assert.equal(s.capacity, 48);
  assert.equal(trial.value, "1 · 48");
  assert.equal(trial.done, false);
  build("Digit1", -1, 2);
  assert.ok(home.connected && home.online);
  assert.equal(s.capacity, 60);
  assert.equal(trial.status, "passed");
});
