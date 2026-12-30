import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Trial, Tape } from "../engine/lab/session.js";
import { makeSight } from "../engine/sight/kernel.js";
import { engine } from "../src/lab/trials/engine.js";
import { createVision, layout, sees } from "../src/games/iron/vision.js";
import {
  create as createIron,
  simulate as iron,
} from "../src/games/iron/sim.js";
import {
  create as createBlock,
  simulate as block,
} from "../src/games/block/sim.js";
import { meshPacket } from "../src/games/block/packet.js";

const module = new WebAssembly.Module(readFileSync("engine/sight/sight.wasm"));
function scouting(open, drive = false) {
  const sight = createVision(open);
  const s = createIron(946, sight.update),
    initial = s.history.slice();
  const t = new Trial(engine.iron, s, drive);
  function play(...segments) {
    const tape = new Tape(segments);
    for (let tick = 0; tick < tape.length && !t.done; tick++) {
      const i = t.input(tape.next());
      const p = i.world ? { x: i.world[0], z: i.world[2] } : null;
      iron(s, 1 / 60, i, p, null, sight.update);
      t.observe(s, i, { sight });
    }
    assert.equal(sight.bloodSteps, open ? sight.steps : 0);
  }
  if (drive) play({ ticks: 400 });
  return { s, t, initial, sight, play };
}
test("Iron: moving scouts reveal new cells and leave a remembered frontier with both real kernels", () => {
  const js = scouting(null, true),
    blood = scouting(() => makeSight(module), true);
  assert.equal(blood.sight.bloodSteps, blood.sight.steps);
  assert.ok(blood.sight.bloodSteps > 5);
  assert.equal(js.sight.bloodSteps, 0);
  assert.deepEqual(js.s, blood.s);
  for (const { s, t, initial } of [js, blood]) {
    assert.equal(t.status, "passed");
    assert.ok(
      s.units.some((a) => a.side < 0 && a.kind === "rover" && a.x > -24),
    );
    assert.ok(
      s.history.filter((c, k) => c === 2 && initial[k] === 0).length >= 30,
    );
    assert.ok(s.history.some((c, k) => c === 1 && initial[k] === 2));
  }
});
const order = (x, z) => ({ ticks: 1, keys: ["Mouse2"], world: [x, 0, z] });
for (const [kernel, open] of [
  ["JS", null],
  ["Blood", () => makeSight(module)],
]) {
  test(`Iron (${kernel}): autonomous miners alone do not prove a player scouting order`, () => {
    const { s, t, initial, play } = scouting(open);
    play({ ticks: 400 });
    assert.notDeepEqual(s.history, initial);
    assert.equal(t.done, false);
    assert.equal(t.progress, 0);
  });
  test(`Iron (${kernel}): include discoveries on the command tick itself`, () => {
    const { s, t, play } = scouting(open);
    play({ ticks: 59 });
    const before = s.history.slice();
    play(order(-20, 4)); // Sight updates on tick 60, before the observer runs.
    const after = s.history.slice();
    play({ ticks: 101 });
    const rovers = s.units.filter((a) => s.selected.includes(a.id));
    const newInSight = (baseline) =>
      s.history.filter(
        (c, j) =>
          c === 2 &&
          !baseline[j] &&
          rovers.some((a) =>
            sees(a, {
              x: layout.originX + (j % layout.width) * layout.spacing,
              z: layout.originZ + Math.floor(j / layout.width) * layout.spacing,
            }),
          ),
      ).length;
    assert.ok(newInSight(after) < 30 && newInSight(before) >= 30);
    assert.equal(t.status, "passed");
    assert.equal(parseInt(t.value, 10), newInSight(before));
  });
  test(`Iron (${kernel}): following workers over known terrain earns no scouting credit`, () => {
    const { s, t, sight, play } = scouting(open);
    play({ ticks: 10, action: "miners" }, order(-20, 6), { ticks: 239 });
    const known = s.history.slice();
    play({ ticks: 10, action: "army" }, order(-20, 4), { ticks: 110 });
    assert.equal(sight.backend, kernel);
    assert.ok(
      s.units.some(
        (a) => s.selected.includes(a.id) && a.kind === "rover" && a.x > -23,
      ),
    );
    assert.ok(!s.history.some((c, j) => c && !known[j]));
    assert.equal(t.done, false, `tick ${t.ticks}: ${t.value}`);
    assert.equal(t.progress, 0);
    play(order(-9, 4), { ticks: 220 });
    assert.equal(t.status, "passed");
    assert.ok(s.history.filter((c, j) => c && !known[j]).length >= 30);
  });
  test(`Iron (${kernel}): workers scouting ahead during the order cannot lend their discoveries`, () => {
    const { s, t, play } = scouting(open);
    play({ ticks: 10, action: "miners" }, order(-20, 6), {
      ticks: 60,
      action: "army",
    });
    const known = s.history.slice();
    play(order(-20, 4), { ticks: 190 });
    assert.ok(s.history.filter((c, j) => c && !known[j]).length >= 30);
    assert.equal(t.done, false, `tick ${t.ticks}: ${t.value}`);
    assert.ok(t.progress > 0 && t.progress < 1);
  });
  test(`Iron (${kernel}): a short solo order cannot borrow other rovers still scouting`, () => {
    const { s, t, play } = scouting(open);
    play(order(-10, 4), { ticks: 40 });
    const rear = s.units.find((a) => s.selected.includes(a.id));
    const world = [rear.x, 0, rear.z];
    play({ ticks: 1, keys: ["Mouse0"], world }, { ticks: 1, world });
    assert.deepEqual(s.selected, [rear.id]);
    const known = s.history.slice(),
      x = rear.x;
    play(order(x + 1, rear.z), { ticks: 180 });
    assert.ok(rear.x > x && rear.x < x + 2);
    assert.ok(s.history.filter((c, j) => c && !known[j]).length >= 30);
    assert.equal(t.done, false, `tick ${t.ticks}: ${t.value}`);
    assert.equal(t.progress, 0);
  });
  test(`Iron (${kernel}): cancelling construction and changing selection are not rover orders`, () => {
    const { s, t, play } = scouting(open);
    play(order(-20, 4), { ticks: 50 }, { ticks: 1, action: "turret" });
    assert.equal(s.mode, "turret");
    play(order(-32, 2), { ticks: 70, action: "miners" });
    assert.equal(s.mode, "");
    assert.ok(
      s.units.some((a) => s.selected.includes(a.id) && a.kind === "worker"),
    );
    assert.equal(t.status, "passed");
  });
  test(`Iron (${kernel}): reorders measure rover travel from the tick before the command`, () => {
    for (const wait of [61, 62]) {
      const { s, t, play } = scouting(open);
      play(order(-10, 4), { ticks: wait });
      const start = s.units
        .filter((a) => s.selected.includes(a.id))
        .map((a) => ({ a, x: a.x, z: a.z }));
      // The next sight update at tick 141 is 79 or 78 moves after the new order.
      play(order(-9, 4), { ticks: 139 - wait });
      assert.equal(t.ticks, 141);
      const farEnough = wait === 61;
      for (const { a, x, z } of start)
        assert.equal(Math.hypot(a.x - x, a.z - z) > 5, farEnough);
      assert.equal(t.status === "passed", farEnough, t.value);
      if (!farEnough) {
        assert.equal(t.progress, 0);
        play({ ticks: 50 });
        assert.equal(t.status, "passed");
      }
    }
  });
  test(`Iron (${kernel}): memory counts only terrain visible at the start`, () => {
    const { s, t, initial, play } = scouting(open);
    play(order(-25, 6), { ticks: 140 });
    const remembered = s.history.filter(
      (c, j) => c === 1 && initial[j] === 2,
    ).length;
    assert.ok(
      remembered > 0 && remembered < s.history.filter((c) => c === 1).length,
    );
    assert.equal(Number(t.value.split("·")[1]), remembered);
  });
  test(`Iron (${kernel}): losing a later discovery remains an error across orders`, () => {
    const { s, t, initial, play } = scouting(open);
    play(order(-25, 6), { ticks: 140 });
    const j = s.history.findIndex((c, j) => c === 1 && !initial[j]);
    assert.ok(j >= 0);
    play(order(-12, 4));
    assert.equal(t.done, false);
    s.history[j] = 0; // Inject loss of a cell outside current sight.
    play({ ticks: 12 });
    assert.equal(s.history[j], 0);
    assert.equal(t.status, "failed");
    assert.equal(t.reason.en, "Explored terrain was lost.");
  });
}

// A real simulated walk; tile generation is synchronous here. Browser QA drives the real async pool and renderer.
function terrain({
  walk = true,
  stuck = false,
  hidden = false,
  waiting = false,
} = {}) {
  const s = createBlock(),
    scene = {},
    mat = { visible: !hidden },
    tiles = new Map();
  const game = {
    s,
    scene,
    mat,
    tiles,
    pool: { pending: new Set(waiting ? ["test"] : []) },
    jobStats: { workers: 0, kernel: "JS sync" },
  };
  const t = new Trial(engine.block, s, walk),
    idle = new Tape([{ ticks: 550 }]);
  let prev;
  for (let tick = 0; tick < 550 && !t.done; tick++) {
    const i = t.input(idle.next());
    block(s, 1 / 60, i);
    const x = Math.floor(s.x / 12),
      z = Math.floor(s.z / 12),
      cell = x + "," + z;
    if (prev !== cell && !(prev && stuck)) {
      prev = cell;
      const keep = new Set();
      for (let a = x - 4; a <= x + 4; a++)
        for (let b = z - 4; b <= z + 4; b++) {
          if (Math.hypot(a - x, b - z) > 4.4) continue;
          const key = a + "," + b;
          keep.add(key);
          if (!tiles.has(key)) {
            const packet = meshPacket(s, a, b);
            tiles.set(key, {
              a,
              b,
              obj: {
                parent: scene,
                visible: true,
                material: mat,
                geometry: { index: { count: packet.indices.length } },
              },
            });
          }
        }
      for (const k of tiles.keys()) if (!keep.has(k)) tiles.delete(k);
    }
    t.observe(s, i, game);
  }
  return { s, t, tiles };
}
test("Block: the input reaches a new, drained disk, including the far edge and evicting the old edge", () => {
  const { s, t, tiles } = terrain();
  assert.equal(t.status, "passed");
  assert.ok(s.z < -12);
  assert.equal(tiles.size, 61);
  assert.ok(tiles.has("0,-6"));
  assert.ok(!tiles.has("0,4"));
});
test("Block: an idle, stale, hidden or undrained 61-tile set cannot pass", () => {
  assert.equal(terrain({ walk: false }).t.done, false);
  for (const key of ["stuck", "hidden", "waiting"])
    assert.equal(terrain({ [key]: true }).t.status, "failed", key);
});
