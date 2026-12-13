import test from "node:test";
import assert from "node:assert/strict";
const load = (id) => import(`../src/games/${id}/sim.js`);
function tick(m, s, n = 1, keys = "", press = "", args = {}) {
  for (let t = 0; t < n; t++)
    m.simulate(s, 1 / 60, {
      down: (k) => keys.split(" ").includes(k),
      tap: (k) => !t && press.split(" ").includes(k),
      up: () => false,
      dx: 0,
      dy: 0,
      wheel: 0,
      ...args,
    });
}
for (const id of ["block", "deep", "wilds", "skybound"])
  test(id + " movement, replay and death", async () => {
    const m = await load(id),
      s = m.create(),
      b = JSON.parse(JSON.stringify(s)),
      x = s.x;
    for (const a of [s, b]) tick(m, a, 10, "KeyD");
    assert.ok(s.x > x);
    assert.deepEqual(
      JSON.parse(JSON.stringify(s)),
      JSON.parse(JSON.stringify(b)),
    );
    s.hp = 0;
    tick(m, s);
    assert.equal(s.result, "loss");
  });
test("skybound air controls and summit check", async () => {
  const m = await load("skybound"),
    s = m.create();
  tick(m, s, 23, "KeyW Space", "Space");
  assert.ok(s.y > 1 && s.z < 0);
  tick(m, s, 1, "Space", "Space");
  assert.ok(s.vy > 8);
  tick(m, s, 3, "KeyW", "ShiftLeft");
  assert.ok(s.vz < -12);
  Object.assign(s, { y: -40 });
  tick(m, s);
  assert.equal(s.hp, s.max - 1);
  const end = s.track.at(-1);
  s.check = end.id - 6;
  Object.assign(s, { x: end.x, y: end.y, z: end.z, vy: 0, on: end.id });
  tick(m, s);
  assert.notEqual(s.result, "win");
  s.track.forEach((p) => (p.got = true));
  s.check = end.id - 6;
  tick(m, s);
  assert.equal(s.result, "win");
});
test("atlas instancing recycles partial pools and tracks transforms", async () => {
  const T = await import("three"),
    { Batch } = await import("../src/games/atlas/view.js");
  const g = new T.Group(),
    b = new Batch(g);
  b.begin();
  b.box(1, 2, 3, 1, 1, 1, 0xdead00);
  b.end();
  assert.equal(g.children.length, 1);
  const m = new T.Matrix4();
  g.children[0].getMatrixAt(0, m);
  assert.equal(m.elements[14], 3);
  b.begin();
  b.end();
  assert.equal(g.children[0].count, 0);
});
test("block mining, placement and ward defence", async () => {
  const m = await load("block"),
    s = m.create();
  s.pitch = -1.52;
  const hit = m.aim(s);
  assert.ok(hit);
  tick(m, s, 40, "Mouse0");
  assert.ok(s.mined > 0);
  const supply = s.bag.soil;
  s.pitch = -0.8;
  tick(m, s, 1, "", "Mouse2");
  assert.equal(s.bag.soil, supply - 1);
  const t = m.create();
  tick(m, t, 1, "", "KeyC");
  assert.equal(t.pick, 0);
  Object.assign(t.bag, { wood: 100, stone: 100, amber: 100, star: 100 });
  tick(m, t, 1, "", "KeyC");
  assert.equal(t.pick, 1);
  for (const a of t.altars) {
    t.x = a.x + 0.5;
    t.z = a.z + 0.5;
    t.y = m.height(a.x, a.z) + 1;
    tick(m, t, 1, "", "KeyE");
    assert.ok(t.raid > 0);
    t.raid = 1;
    t.mobs = [];
    tick(m, t, 2);
  }
  assert.equal(t.result, "win");
});
test("block chunk has valid opaque faces and supports remeshing", async () => {
  const m = await load("block"),
    { mesh } = await import("../src/games/block/terrain.js"),
    s = m.create();
  const g = mesh(s, 0, 0),
    n = g.attributes.position.count;
  assert.ok(n > 0 && n < 90000);
  assert.equal(n, g.attributes.color.count);
  s.edits["2,2"] = { 40: 4 };
  assert.equal(mesh(s, 0, 0).attributes.position.count, n + 24);
});
test("deep chops, mines, crafts, fights, base loss and extraction", async () => {
  const m = await load("deep"),
    s = m.create();
  const tree = s.trees.find((a) => !a.cut);
  s.x = tree.x;
  s.y = tree.y;
  tick(m, s, 1, "", "KeyE");
  assert.ok(s.bag.wood > 0);
  s.x = 0.5;
  s.y = 0;
  tick(m, s, 42, "KeyS KeyF");
  assert.ok(s.mined > 0);
  tick(m, s, 1, "", "KeyR");
  assert.ok(s.y >= 0);
  for (const k of Object.keys(s.bag)) s.bag[k] = 180;
  tick(m, s, 1, "", "Digit1");
  assert.equal(s.bench, 1);
  const t = m.create();
  t.base = 0;
  tick(m, t);
  assert.equal(t.result, "loss");
  for (const [j, a] of s.vaults.entries()) {
    s.pick = j + 1;
    s.x = a.x;
    s.y = a.y;
    tick(m, s, 1, "", "KeyE");
    assert.ok(s.boss);
    s.boss.hp = 1;
    s.boss.x = s.x + 1;
    s.boss.y = s.y + 1;
    s.cool = 0;
    tick(m, s, 1, "Space");
    assert.equal(s.stage, j + 1);
  }
  tick(m, s, 1, "", "KeyR");
  s.mobs = [];
  s.wave = 0;
  tick(m, s, 1, "", "KeyE");
  assert.equal(s.result, "win");
});
test("wilds shrine route, inventory gates, soaring, night and storm", async () => {
  const m = await load("wilds"),
    s = m.create();
  tick(m, s, 1, "Space", "Space");
  tick(m, s, 29, "Space KeyW");
  assert.ok(s.glide);
  const node = m.nodes(0, 0)[0];
  Object.assign(s, {
    x: node.x,
    z: node.z,
    y: m.land(node.x, node.z),
    ground: true,
  });
  tick(m, s, 1, "", "KeyE");
  assert.ok(s.bag[node.kind] > 0);
  s.t = 145;
  tick(m, s);
  assert.ok(s.night);
  s.t = 220;
  tick(m, s);
  assert.ok(s.weather);
  for (const a of s.shrines) {
    const at = (v) => {
      Object.assign(s, {
        x: v.x,
        z: v.z,
        y: m.land(v.x, v.z),
        ground: true,
        vy: 0,
      });
      tick(m, s, 1, "", "KeyE");
    };
    for (const p of a.runes) at(p);
    at(a);
    assert.ok(!a.lit);
    for (const k of Object.keys(s.bag)) s.bag[k] = 100;
    tick(m, s, 1, "", "KeyC");
    at(a);
    assert.ok(a.lit);
  }
  assert.equal(s.result, "win");
});
test("block pick settles and every raid can finish without stranded shades", async () => {
  const m = await load("block"),
    s = m.create();
  tick(m, s, 90);
  assert.equal(s.thump, 0);
  for (const a of s.altars) {
    Object.assign(s.bag, { wood: 100, amber: 100, star: 100, stone: 100 });
    Object.assign(s, { x: a.x + 0.5, z: a.z + 0.5, y: a.y, pick: 3 });
    tick(m, s, 1, "", "KeyE");
    assert.ok(s.raid);
    for (let n = 0; s.raid && !s.result && n < 5100; n++) tick(m, s, 1, "KeyR");
    assert.equal(s.raid, 0, JSON.stringify(s.mobs));
    assert.ok(s.stage > s.altars.indexOf(a));
  }
  assert.equal(s.result, "win");
});
test("skybound moving platforms carry, wall kicks renew dash, crumble recovers", async () => {
  const m = await load("skybound"),
    s = m.create();
  function stand(kind) {
    const q = s.track.find((p) => p.kind === kind);
    Object.assign(s, {
      check: q.id - (q.id % 6),
      x: q.x,
      y: q.y,
      z: q.z,
      on: q.id,
      vy: 0,
    });
    return q;
  }
  const lift = stand("m");
  tick(m, s, 10);
  assert.ok(Math.abs(s.x - lift.x) < 0.001);
  assert.notEqual(lift.x, lift.baseX);
  const w = stand("w");
  s.x += w.side * 1.52;
  s.on = -1;
  s.y++;
  s.air = 0;
  s.charges = 0;
  s.grace = 0;
  tick(m, s);
  tick(m, s, 1, "Space", "Space");
  assert.ok(s.vy > 11 && s.vx * w.side < 0 && s.charges);
  const q = stand("c");
  s.vx = 0;
  tick(m, s, 60);
  assert.ok(!m.intact(q, s.t));
  assert.ok(m.intact(q, s.t + 4));
});
test("deep surface defense spawns, workshop fires and enemies resolve", async () => {
  const m = await load("deep"),
    s = m.create();
  Object.assign(s.bag, { wood: 80, stone: 80, copper: 50 });
  for (const a of ["Digit1", "Digit3", "Digit2"]) tick(m, s, 1, "", a);
  assert.equal(s.pick, 1);
  assert.ok(m.siege(s));
  tick(m, s, 1800, "Space");
  assert.ok(!m.siege(s) && s.base > 0);
});
test("wilds track and walk to the first echo using only keyboard", async () => {
  const m = await load("wilds"),
    s = m.create();
  tick(m, s);
  const goal = s.shrines[0].runes[0];
  for (let j = 0; j < 600 && m.dist(s, goal) > 1; j++)
    tick(m, s, 1, "KeyQ KeyW KeyF");
  tick(m, s, 1, "", "KeyE");
  assert.ok(goal.found);
});
test("deep each vault guardian announces and executes its own pattern", async () => {
  const m = await load("deep"),
    modes = [];
  for (let j = 0; j < 5; j++) {
    const s = m.create(),
      q = s.vaults[j];
    Object.assign(s, { x: q.x, y: q.y, stage: j, pick: j + 1 });
    tick(m, s, 1, "", "KeyE");
    tick(m, s, 106);
    assert.equal(s.boss.mode, "tell");
    modes.push(s.boss.pattern);
    tick(m, s, 48);
    assert.ok(s.bolts.length + s.mobs.length > 0);
  }
  assert.equal(new Set(modes).size, 5);
});
// Navigation replays use input only: no inventory grants, health edits or teleports.
test("skybound input replay clears all 48 sectors", async () => {
  const m = await load("skybound");
  const s = m.create();
  let id = 1,
    last = 0,
    air = 0,
    loss = 0;
  for (let n = 0; n < 60 * 2000 && !s.result; n++) {
    const p = s.track[id],
      dx = p.x - s.x,
      dz = p.z - s.z,
      keys = ["Space"],
      hit = [];
    if (Math.abs(dx - s.vx * 0.12) > 0.16)
      keys.push(dx - s.vx * 0.12 > 0 ? "KeyD" : "KeyA");
    if (Math.abs(dz - s.vz * 0.12) > 0.16)
      keys.push(dz - s.vz * 0.12 > 0 ? "KeyS" : "KeyW");
    if (s.wind)
      hit.push(s.spring < 4 ? "Digit2" : s.magnet < 4 ? "Digit1" : "Digit3");
    if (s.on >= 0 && n - last >= 11) {
      hit.push("Space");
      air = 0;
    }
    if (s.on < 0 && s.air && s.vy < 0.38 && air > 13) hit.push("Space");
    if (s.on < 0 && !s.air && s.vy < 1 && Math.hypot(dx, dz) > 3.7 && s.charges)
      hit.push("ShiftLeft");
    const prev = s.hp;
    m.simulate(s, 1 / 60, {
      tap: (k) => hit.includes(k),
      down: (k) => keys.includes(k),
      up: () => false,
    });
    air++;
    if (
      s.on === id ||
      (p.kind === "s" && s.vy >= 15 && Math.hypot(dx, dz) < 3)
    ) {
      last = n;
      id++;
      air = 0;
    }
    if (s.hp < prev && s.on === s.check) {
      id = s.on + 1;
      loss++;
    }
    if (n - last > 450) break;
  }
  assert.equal(s.result, "win", `Failed at ${id}, ${loss} falls`);
  assert.equal(s.check, 288);
  assert.ok(s.gems >= 150);
});
test("wilds input replay forages and lights all 12 shrines", async () => {
  const m = await load("wilds");
  const s = m.create();
  let stage = 0,
    stuck = 0;
  for (let n = 0; n < 60 * 2000 && !s.result; n++) {
    const a = s.shrines[s.stage],
      keys = ["KeyF", "KeyW", "KeyQ"],
      hit = [];
    if (s.stamina > 80) keys.push("ShiftLeft");
    if (s.foes.some((q) => m.dist(q, s) < 5)) hit.push("KeyR");
    if (s.hp < 55 && s.bag.reed > 1 && s.bag.resin > 1) hit.push("KeyH");
    if (!s.seal && s.track < 0 && s.charted && !m.unlit(s).length)
      hit.push("KeyC");
    if (m.dist(m.target(s), s) < 2.3) hit.push("KeyE");
    if (s.boost > 0) hit.push("Space");
    if (!s.ground || s.boost > 0) keys.push("Space");
    m.simulate(s, 1 / 60, {
      tap: (k) => hit.includes(k),
      down: (k) => keys.includes(k),
    });
    if (s.stage !== stage) {
      stage = s.stage;
      stuck = 0;
    }
    if (++stuck > 16000) break;
  }
  assert.equal(s.result, "win", `Failed at ${stage}`);
  assert.equal(s.stage, 12);
  assert.ok(s.travelled > 5000);
});
