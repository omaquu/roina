import test from "node:test";
import assert from "node:assert/strict";
import * as A from "../src/games/aether/sim.js";
import * as I from "../src/games/iron/sim.js";
import * as C from "../src/games/crypt/sim.js";
import * as V from "../src/games/vael/sim.js";
const keys = (action = "", tap = "", down = "", up = "") => ({
  action,
  x: 0,
  y: 0,
  wheel: 0,
  tap: (k) => k === tap,
  down: (k) => k === down,
  up: (k) => k === up,
});
const idle = keys(),
  frame = (m, s, input = idle, ...args) =>
    m.simulate(s, 1 / 60, input, ...args);
function run(m, s, n, input = idle) {
  for (let j = 0; j < n && !s.result; j++) frame(m, s, input);
}
function act(m, s, a) {
  frame(m, s, keys(a));
}
const json = (a) => JSON.parse(JSON.stringify(a));
for (const m of [A, C])
  test((m === A ? "Mend" : "Frost") + " only casts on X, not movement", () => {
    const s = m.create();
    frame(m, s, keys("", "KeyW", "KeyW"));
    assert.ok(!s.cd.w);
    frame(m, s, keys("", "KeyX", "KeyX"));
    assert.ok(s.cd.w > 0);
  });
for (const [id, m] of Object.entries({ aether: A, iron: I, crypt: C, vael: V }))
  test(id + " fixed-step replay from a JSON snapshot", () => {
    const s = m.create(10);
    run(m, s, 53, keys("", "", "KeyD"));
    const b = json(s);
    for (const a of [s, b]) run(m, a, 151, keys("", "", "KeyA"));
    assert.deepEqual(json(s), json(b));
    assert.equal(s.result, null);
  });
test("Aether lanes: waves, click orders, spells, leveling, shop and objectives", () => {
  const s = A.create(),
    h = A.hero(s);
  assert.deepEqual(
    [...new Set(s.units.filter((a) => a.kind === "guard").map((a) => a.lane))],
    [-1, 0, 1],
  );
  frame(A, s, keys("", "Mouse0"), { x: -26, z: 0 });
  run(A, s, 16);
  assert.ok(h.x > -37);
  const tower = s.units.find((a) => a.kind === "spire" && a.side === 1);
  h.x = tower.x - 2;
  h.z = tower.z;
  tower.hp = 1;
  act(A, s, "q");
  assert.equal(A.towers(s, 1), 5);
  assert.equal(s.level, 2);
  assert.ok(s.cd.q > 0);
  act(A, s, "w");
  act(A, s, "e");
  assert.ok(s.ward > 0 && s.cd.e);
  s.gold = 120;
  const before = h.power;
  act(A, s, "buy0");
  assert.ok(h.power > before);
  act(A, s, "r");
  assert.ok(h.x < -38);
  const base = s.units.find((a) => a.side === 1 && a.kind === "core");
  base.hp = 1;
  h.x = 42;
  h.z = 0;
  h.cd = 0;
  frame(A, s, keys("", "Mouse0"), base);
  assert.equal(base.hp, 1);
  s.units = s.units.filter((a) => a.kind !== "spire");
  h.cd = 0;
  frame(A, s, keys("", "Mouse0"), base);
  assert.ok(s.transition);
  act(A, s, "relic1");
  assert.equal(s.stage, 1);
  assert.equal(s.load[1], 1);
  s.stage = A.stages.length - 1;
  s.units.find((a) => a.kind === "core" && a.side === 1).hp = 0;
  frame(A, s);
  assert.equal(s.result, "win");
  const loss = A.create();
  loss.units[0].hp = 0;
  frame(A, loss);
  assert.equal(loss.result, "loss");
});
test("Iron: drag selection, formation commands, fog, extraction and production", () => {
  const s = I.create(),
    fleet = I.forces(s),
    end = I.getHQ(s, 1);
  assert.ok(!I.seen(s, end));
  assert.ok(I.seen(s, I.getHQ(s)));
  frame(I, s, { ...keys("", "Mouse0"), x: -0.7 }, { x: -33, z: 4 });
  frame(I, s, keys("", "", "", "Mouse0"), { x: -20, z: 4 }, [fleet[4].id]);
  assert.deepEqual(s.selected, [fleet[4].id]);
  frame(I, s, keys("", "Mouse2"), end);
  assert.equal(fleet[4].target, 0);
  assert.ok(fleet[4].goal.x > 30);
  act(I, s, "barracks");
  frame(I, s, keys("", "Mouse0"), { x: -26, z: 0 });
  const b = s.units.find((a) => a.kind === "barracks");
  assert.ok(b.build > 0);
  run(I, s, 520);
  assert.ok(s.total > 0);
  assert.equal(b.build, 0);
  const count = I.forces(s).length;
  act(I, s, "rover");
  run(I, s, 375);
  assert.ok(I.forces(s).length > count);
  assert.ok(s.history.includes(2));
  act(I, s, "turret");
  frame(I, s, keys("", "Mouse0"), { x: -23, z: 6 });
  assert.ok(s.units.some((a) => a.kind === "turret" && a.side === -1));
  s.waveT = 0;
  frame(I, s);
  assert.equal(s.wave, 1);
  end.hp = 0;
  frame(I, s);
  act(I, s, "tech0");
  assert.equal(s.stage, 1);
  assert.equal(s.ore, 425);
  s.stage = I.stages.length - 1;
  I.getHQ(s, 1).hp = 0;
  frame(I, s);
  assert.equal(s.result, "win");
  const loss = I.create();
  I.getHQ(loss).hp = 0;
  frame(I, loss);
  assert.equal(loss.result, "loss");
});
test("Crypt: 200 unique seeds, deterministic and traversable room trees", () => {
  const layouts = new Set();
  for (let n = 0; n < 200; n++) {
    const s = C.dungeon(772 + n, (n % 12) + 1);
    assert.deepEqual(s, C.dungeon(772 + n, (n % 12) + 1));
    layouts.add(JSON.stringify(s.rooms));
    const reached = new Set([0]);
    for (const [a, b] of s.edges) {
      assert.ok(reached.has(a));
      reached.add(b);
      assert.ok(
        C.clearPath(s, s.rooms[a], s.rooms[b]),
        `seed ${n} ${a} -> ${b}`,
      );
    }
    assert.equal(reached.size, s.rooms.length);
    assert.equal(s.rooms.filter((a) => a.gate).length, 1);
    assert.ok(s.rooms.filter((a) => a.seal).length >= 3);
  }
  assert.equal(layouts.size, 200);
});
test("Crypt: movement, cooldowns, rare loot, seals and both endings", () => {
  const s = C.create(),
    x = s.h.x;
  run(C, s, 7, keys("", "", "KeyD"));
  assert.ok(s.h.x > x);
  act(C, s, "q");
  assert.ok(s.cd.q > 0);
  act(C, s, "w");
  assert.ok(s.cd.w > 0);
  act(C, s, "e");
  assert.ok(s.cd.e > 0);
  const item = C.item(s, s.h, 4);
  s.loot = [item];
  frame(C, s);
  assert.equal(s.gear[item.slot].rarity, 4);
  const gate = s.rooms.find((a) => a.gate);
  for (const a of s.foes.filter((a) => a.kind === "keeper")) {
    a.hp = 1;
    s.h.x = a.x;
    s.h.z = a.z;
    s.cd.q = 0;
    s.focus = 100;
    act(C, s, "q");
  }
  assert.equal(s.seals, s.need);
  const b = s.foes.find((a) => a.kind === "boss");
  assert.equal(b.room, gate.id);
  s.floor = C.depth;
  s.h.x = b.x;
  s.h.z = b.z;
  b.hp = 1;
  s.cd.q = 0;
  act(C, s, "q");
  assert.equal(s.result, "win");
  const loss = C.create();
  loss.h.hp = 0;
  frame(C, loss);
  assert.equal(loss.result, "loss");
});
test("Vael: TTS quest, overland, gear, targeting, guard, fight and hand-in", () => {
  const s = V.create();
  act(V, s, "npc0");
  let n = 0;
  while (!s.panel && n++ < 300) frame(V, s);
  assert.equal(s.panel, "talk");
  assert.ok(s.events.some((a) => a.startsWith("say:")));
  act(V, s, "accept");
  assert.ok(s.accepted);
  act(V, s, "bag");
  const power = V.damage(s, s.party[0]);
  act(V, s, "fit1");
  assert.ok(V.damage(s, s.party[0]) > power);
  act(V, s, "close");
  act(V, s, "map");
  act(V, s, "go5");
  assert.equal(s.travel, null);
  act(V, s, "go1");
  run(V, s, 31);
  assert.equal(s.mode, "battle");
  act(V, s, "next");
  assert.equal(s.pick, 1);
  act(V, s, "guard");
  assert.ok(s.party[0].guard);
  run(V, s, 20);
  act(V, s, "art");
  assert.ok(s.enemies[1].stun);
  run(V, s, 20);
  act(V, s, "strike");
  run(V, s, 100);
  assert.equal(s.round, 2);
  for (let k = 0; k < 2000 && s.mode === "battle"; k++) act(V, s, "strike");
  assert.ok(s.cleared.includes(1));
  assert.equal(s.panel, "reward");
  act(V, s, "close");
  act(V, s, "map");
  run(V, s, 35);
  assert.equal(s.mode, "town");
  s.chapter = V.chapters.length - 1;
  s.cleared.push(5);
  act(V, s, "npc0");
  run(V, s, 180);
  act(V, s, "turn");
  assert.equal(s.result, "win");
  const loss = V.create();
  V.battle(loss, 5);
  for (const a of loss.party) a.hp = 1;
  for (let j = 0; j < 1200 && !loss.result; j++) act(V, loss, "strike");
  assert.equal(loss.result, "loss");
});
