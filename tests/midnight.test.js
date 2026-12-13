import test from "node:test";
import assert from "node:assert/strict";
import {
  base,
  wall,
  clear,
  walkTo,
  move,
} from "../src/games/midnight/kernel.js";
const input = (...keys) => ({
  down: (k) => keys.includes(k),
  tap: (k) => keys.includes(k),
  action: "",
  dx: 0,
  dy: 0,
});
const tick = (fn, s, n = 1, ...keys) => {
  for (let i = 0; i < n; i++) fn(s, 1 / 60, input(...keys));
};
const place = (s, p) => Object.assign(s.p, { x: p.x, z: p.z });
test("closed sight line, wall sliding, detour and JSON snapshot", () => {
  let s = base(42, 20),
    a = { x: 0, z: 5 },
    b = { x: 0, z: -5 };
  wall(s, 0, 0, 6, 2, 4);
  assert(!clear(s, a, b));
  move(s, a, 0, -4);
  assert.equal(a.z, 5);
  for (let t = 0; t < 400; t++) {
    s.time += 1 / 60;
    walkTo(s, a, b, 3 / 60);
  }
  assert(Math.hypot(a.x, a.z + 5) < 0.2);
  assert.deepEqual(JSON.parse(JSON.stringify(s)), s);
});
import * as C from "../src/games/cyber/sim.js";
test("cyber pulse, relay, perks, finite campaign", () => {
  let s = C.create(),
    a = s.actors[0];
  Object.assign(a, { x: 0, z: s.p.z - 4 });
  tick(C.simulate, s, 1, "Space");
  assert(s.kick > 0 && s.hit > 0);
  let n = 0;
  while (!s.result && n++ < 100) {
    if (s.choose) tick(C.simulate, s, 1, "Digit1");
    else {
      for (let a of s.actors) a.hp = 0;
      place(s, s.goal);
      tick(C.simulate, s, 1, "KeyE");
    }
  }
  assert.equal(s.result, "win");
  assert(s.upgrades[0] > 2);
  assert(s.stage >= 6);
});
import * as X from "../src/games/extraction/sim.js";
test("salvage transfer rejects excess weight; raid exit requires uninterrupted hold", () => {
  let s = X.create();
  s.actors = [];
  const box = s.boxes[0];
  place(s, box);
  tick(X.simulate, s, 1, "KeyE");
  assert(s.open >= 0);
  s.limit = 0;
  let before = JSON.stringify(box.items);
  tick(X.simulate, s, 1, "Digit1");
  assert.equal(JSON.stringify(box.items), before);
  s.limit = 35;
  tick(X.simulate, s, 1, "Digit1");
  assert.equal(s.bag.length, 1);
  tick(X.simulate, s, 1, "KeyE");
  s.bleed = true;
  s.hp = 40;
  tick(X.simulate, s, 1, "KeyH");
  assert(!s.bleed && s.hp > 40);
  s.bag = [];
  for (let b of s.boxes)
    if (b.items.some((it) => it.type === "core")) {
      place(s, b);
      tick(X.simulate, s, 1, "KeyE");
      tick(X.simulate, s, 1, "Digit1");
      tick(X.simulate, s, 1, "KeyE");
    }
  place(s, s.exit);
  tick(X.simulate, s, 180);
  assert(!s.choose && s.hold > 0);
  place(s, box);
  tick(X.simulate, s);
  assert.equal(s.hold, 0);
  place(s, s.exit);
  tick(X.simulate, s, 400);
  assert(s.choose);
  tick(X.simulate, s, 1, "Digit2");
  assert.equal(s.stage, 2);
  s.clock = 0.01;
  tick(X.simulate, s);
  assert.equal(s.result, "loss");
});
import * as H from "../src/games/hollow/sim.js";
test("flashlight consumes cells, sound draws listener, real codes unlock the wards", () => {
  let s = H.create();
  tick(H.simulate, s, 60);
  assert(s.charge < 100);
  tick(H.simulate, s, 1, "KeyF");
  let t = s.charge;
  tick(H.simulate, s, 60);
  assert.equal(s.charge, t);
  const a = s.actors[0];
  Object.assign(a, { x: s.p.x, z: s.p.z - 9 });
  tick(H.simulate, s, 1, "ShiftLeft", "KeyW");
  assert(a.memory > 0);
  for (let j = 0; j < 12 && !s.result; j++) {
    s.actors[0].stun = 100;
    for (let item of s.nodes) {
      place(s, item);
      tick(H.simulate, s, 1, "KeyE");
    }
    place(s, s.exit);
    tick(H.simulate, s, 1, "KeyE");
    assert(s.panel);
    tick(H.simulate, s, 1, "Digit" + ((s.code[0] % 3) + 1));
    assert(!s.panel);
    tick(H.simulate, s, 1, "KeyE");
    for (const code of s.code) tick(H.simulate, s, 1, "Digit" + code);
    if (s.choose) tick(H.simulate, s, 1, "Digit3");
  }
  assert.equal(s.result, "win");
  assert(s.stage >= 5);
});
import * as F from "../src/games/frontier/sim.js";
test("range tracks, tags, switches, preserves progress, ride and focus", () => {
  let s = F.create(),
    a = s.actors[0];
  tick(F.simulate, s, 1, "KeyQ");
  assert(s.scan > 0);
  place(s, s.tracks[0]);
  tick(F.simulate, s, 1, "KeyE");
  assert(a.tracked);
  a.sleep = 5;
  place(s, a);
  tick(F.simulate, s, 1, "KeyE");
  assert(a.done);
  tick(F.simulate, s, 1, "KeyV");
  assert.equal(s.mode, "dust");
  tick(F.simulate, s, 1, "KeyH");
  assert(s.ride);
  let t = s.focus;
  tick(F.simulate, s, 15, "KeyQ", "KeyW");
  assert(s.focus < t && s.slow);
  tick(F.simulate, s, 1, "KeyV");
  assert(s.actors[0].done);
  for (let version = 0; version < 2; version++) {
    let g = F.create();
    if (version) tick(F.simulate, g, 1, "KeyV");
    for (let j = 0; j < 20 && !g.result; j++) {
      if (g.choose) tick(F.simulate, g, 1, "Digit1");
      else {
        g.actors.forEach((a) => (a.done = true));
        place(g, g.camp);
        tick(F.simulate, g, 1, "KeyE");
      }
    }
    assert.equal(g.result, "win");
  }
});
test("real Three scene generation, movement, mode rebuild, disposal", async () => {
  globalThis.innerWidth = 1280;
  globalThis.innerHeight = 720;
  for (let id of ["cyber", "extraction", "hollow", "frontier"]) {
    const Game = (await import(`../src/games/${id}/index.js`)).default;
    const hud = { replaceChildren() {}, removeAttribute() {} };
    let g = new Game(
      {
        hud,
        input: input(),
        audio: { sfx() {}, tone() {} },
        pipeline: { set() {} },
        renderer: { renderLists: { dispose() {} } },
      },
      { style: "pbr" },
    );
    g.init();
    g.update(1 / 60);
    g.step(1 / 60, input("KeyW"));
    g.update(1 / 60);
    assert(hud.innerHTML.length > 160);
    if (id === "frontier") {
      g.step(1 / 60, input("KeyV"));
      g.update(1 / 60);
      assert.equal(g.s.mode, "dust");
    }
    g.scene.updateMatrixWorld();
    let n = 0;
    g.scene.traverse((o) => {
      assert(o.matrixWorld.elements.every(Number.isFinite));
      if (o.isInstancedMesh) {
        n += o.count;
        assert(o.instanceMatrix.array.every(Number.isFinite));
        assert(o.count <= o.instanceMatrix.count);
      }
    });
    assert(n > 300);
    g.dispose();
    assert.equal(g.scene.children.length, 0);
  }
});
test("B overlays map without toggling engine M mute, restore from JSON is deterministic", () => {
  for (const mod of [C, X, F, H]) {
    let s = mod.create();
    tick(mod.simulate, s, 1, "KeyB");
    assert.equal(s.map, true);
    let t = JSON.parse(JSON.stringify(s));
    for (let g of [s, t])
      tick(mod.simulate, g, 180, "KeyW", "ArrowRight", "ShiftLeft");
    assert.deepEqual(s, t);
  }
});
test("all freight contracts allow a complete handoff and secure earnings", () => {
  let s = X.create();
  for (let j = 0; j < X.sectors.length; j++) {
    s.actors = [];
    for (let b of s.boxes)
      if (b.items[0].type === "core") {
        place(s, b);
        tick(X.simulate, s, 1, "KeyE");
        tick(X.simulate, s, 1, "Digit1");
        tick(X.simulate, s, 1, "KeyE");
      }
    assert.equal(X.copies(s), s.need);
    place(s, s.exit);
    tick(X.simulate, s, 365);
    if (!s.result) tick(X.simulate, s, 1, "Digit3");
  }
  assert.equal(s.result, "win");
  assert(s.points > 0);
});
test("actual capture and bounty input drains resolve; anti-stunlock and game overs", () => {
  for (const mode of ["dust", "dino"]) {
    let s = F.create(1878, mode),
      a = s.actors[0];
    s.actors = [a];
    s.tracks = s.tracks.slice(0, 1);
    a.tracked = true;
    Object.assign(a, { x: 0, z: s.p.z - 5, stun: 20 });
    tick(F.simulate, s, 300, "Space");
    assert(a.sleep > 0);
    place(s, a);
    tick(F.simulate, s, 1, "KeyE");
    assert(a.done);
  }
  for (const mod of [F, H, C, X]) {
    let s = mod.create();
    s.hp = 1;
    let a = s.actors[0];
    Object.assign(a, { x: s.p.x, z: s.p.z - 1 });
    tick(mod.simulate, s, 900);
    assert.equal(s.result, "loss", mod.sectors[0]);
  }
});
import { free } from "../src/games/midnight/kernel.js";
test("bulk tanks and freight map agree; all cases and exits are outside solids", () => {
  for (let k = 0; k < 18; k++) {
    let s = X.create(1000 + k);
    assert.equal(s.walls.filter((o) => o.kind === "tank").length, 4);
    for (let p of [s.exit, s.p, ...s.boxes])
      assert(free(s, p, 0.72), JSON.stringify(p));
  }
});
test("Dead Eye can mark a rival and a perfect draw earns a bonus", () => {
  const s = F.create(195, "dust"),
    a = s.actors[0];
  Object.assign(a, { x: 0, z: s.p.z - 7, wind: 0.6, wait: 0 });
  tick(F.simulate, s, 1, "KeyQ", "Space");
  assert(s.slow && s.points > 0);
  assert(a.sleep > 0);
});
test("raid case selection prefers closest and can rotate buried cargo without losing identities", () => {
  let s = X.create();
  s.actors = [];
  const a = s.boxes[0],
    b = s.boxes[1];
  b.x = a.x + 1;
  b.z = a.z;
  place(s, b);
  tick(X.simulate, s, 1, "KeyE");
  assert.equal(s.open, 1);
  b.items.push({ id: 9001, type: "core" });
  const ids = b.items.map((i) => i.id);
  tick(X.simulate, s, 1, "KeyZ");
  assert.deepEqual(
    b.items.map((i) => i.id),
    [...ids.slice(1), ids[0]],
  );
});
