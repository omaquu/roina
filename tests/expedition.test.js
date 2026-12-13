import test from "node:test";
import assert from "node:assert/strict";
const games = ["temple", "dune", "nordic", "crown"];
const load = (id) => import(`../src/games/${id}/sim.js`);
function tick(g, s, held = [], tap = [], n = 1) {
  for (let j = 0; j < n; j++)
    g.simulate(s, 1 / 60, {
      down: (k) => held.includes(k),
      tap: (k) => !j && tap.includes(k),
      dx: 0,
      dy: 0,
      action: "",
    });
}
for (const id of games)
  test(id + " deterministic replay, serialized resume and input", async () => {
    const g = await load(id),
      a = g.create(),
      b = g.create();
    let start = JSON.stringify(a);
    for (const s of [a, b]) tick(g, s, ["KeyW"], ["Space"], 120);
    assert.notEqual(start, JSON.stringify(a));
    assert.deepEqual(a, b);
    const c = JSON.parse(JSON.stringify(a));
    for (const s of [a, c]) tick(g, s, ["KeyD"], ["KeyQ"], 180);
    assert.deepEqual(a, c);
  });
test("temple full route, input only", async () => {
  const g = await load("temple");
  let s = g.create();
  for (let j = 0; !s.result && j < 100000; j++) {
    let q = g.goal(s),
      dx = q.x - s.x,
      dz = q.z - s.z,
      d = Math.hypot(dx, dz),
      keys = ["KeyF"],
      tap = [];
    if (s.rope && s.rope.t > 0.81) tap.push("Space");
    if (!s.rope && !s.climb) {
      if (q.text.includes("E ·") && d < 2.32) tap.push("KeyE");
      else if (q.text.includes("Space") && dz < 1.6) tap.push("Space");
      else if (!q.text.includes("warden") || d > 10) {
        if (Math.abs(dx) > 0.15) keys.push(dx > 0 ? "KeyD" : "KeyA");
        if (Math.abs(dz) > 0.15) keys.push(dz > 0 ? "KeyW" : "KeyS");
      }
    }
    if (
      !s.rope &&
      !s.climb &&
      s.z >= 17 &&
      s.z < 39 &&
      s.count < s.plates.length
    ) {
      for (const p of s.plates) {
        if (p.id === q.id) continue;
        const D = Math.hypot(s.x - p.x, s.z - p.z);
        if (D >= 1.35 && D < 1.6) tap.push("Space");
      }
    }
    g.simulate(s, 1 / 60, {
      tap: (k) => tap.includes(k),
      down: (k) => keys.includes(k),
    });
    s.events.length = 0;
  }
  assert.equal(s.result, "win", s.summary);
  console.log(`${s.summary} · scripted route ${(s.time / 60).toFixed(1)} min`);
});
test("dune full route, input only", async () => {
  const g = await load("dune");
  let s = g.create();
  for (let j = 0; !s.result && j < 130000; j++) {
    let q = g.target(s),
      keys = ["KeyQ", "ShiftLeft"],
      tap = [],
      d = Math.hypot(s.x - q.x, s.z - q.z),
      alt = s.y - g.sand(s.x, s.z, s.level);
    if (q.alt && d < 47 && alt < q.alt + 0.5) keys.push("Space");
    if (s.echo >= 0) tap.push("Digit" + (s.song[s.echo] + 1));
    if (s.pulse < 0) tap.push("KeyE");
    g.simulate(s, 1 / 60, {
      tap: (k) => tap.includes(k),
      down: (k) => keys.includes(k),
    });
    s.events.length = 0;
  }
  assert.equal(s.result, "win", s.summary);
  console.log(`${s.summary} · scripted route ${(s.time / 60).toFixed(1)} min`);
});
test("nordic full route, input only", async () => {
  const g = await load("nordic");
  let s = g.create();
  for (let j = 0; !s.result && j < 100000; j++) {
    let held = s.mode === "run" ? ["KeyW"] : [],
      pressed =
        s.mode === "score" ||
        s.mode === "ready" ||
        (s.mode === "run" && s.x > -2.75) ||
        (s.mode === "fly" && s.clearance < 4 && s.vy < 0);
    if (s.roll > 0.05) held.push("KeyA");
    if (s.roll < -0.05) held.push("KeyD");
    g.simulate(s, 1 / 60, {
      tap: (k) => k === "Space" && pressed,
      down: (k) => held.includes(k),
    });
  }
  assert.equal(s.result, "win", s.summary);
  console.log(`${s.summary} · scripted route ${(s.time / 60).toFixed(1)} min`);
});
test("crown full route, input only", async () => {
  const g = await load("crown");
  let s = g.create();
  for (let j = 0; !s.result && j < 120000; j++) {
    let foes = g.living(s),
      target = s.enemies[s.lock] || foes[0],
      tap = [],
      keys = [];
    if (s.cleared) {
      let a = Math.atan2(g.fire.x - s.x, g.fire.z - s.z) - s.cam;
      if (Math.hypot(s.x - g.fire.x, s.z - g.fire.z) < 2.9)
        tap.push(s.souls ? (s.wave === 1 ? "Digit1" : "Digit2") : "KeyE");
      else {
        if (Math.abs(Math.cos(a)) > 0.3)
          keys.push(Math.cos(a) > 0 ? "KeyW" : "KeyS");
        if (Math.abs(Math.sin(a)) > 0.3)
          keys.push(Math.sin(a) > 0 ? "KeyD" : "KeyA");
      }
    } else {
      if (s.lock === -1) tap.push("KeyQ");
      let d = Math.hypot(s.x - target.x, s.z - target.z);
      if (d > 2.13) keys.push("KeyW");
      if (foes.some((e) => e.mode === "cast" && e.timer < 0.27))
        tap.push("Space");
      else if (d < 3.41 && j % 10 === 0) tap.push("KeyK");
      if (s.hp < 55) tap.push("KeyF");
    }
    g.simulate(s, 1 / 60, {
      tap: (k) => tap.includes(k),
      down: (k) => keys.includes(k),
    });
    s.events.length = 0;
  }
  assert.equal(s.result, "win", s.summary);
  console.log(`${s.summary} · scripted route ${(s.time / 60).toFixed(1)} min`);
});
test("dune: feet stay planted on a slope without input", async () => {
  const g = await load("dune"),
    s = g.create();
  tick(g, s, [], [], 600);
  assert.equal(s.z, 0);
});
test("dune: wrong note resets; collisions exhaust hearts", async () => {
  const g = await load("dune"),
    s = g.create();
  s.echo = 1;
  tick(g, s, [], ["Digit" + (((s.song[1] + 1) % 4) + 1)]);
  assert.equal(s.echo, 0);
  s.echo = -1;
  s.grace = 0;
  s.hp = 1;
  const a = s.storms[0];
  s.z = a.z;
  s.x = Math.sin(a.phase) * 100;
  s.y = g.sand(s.x, s.z, 0);
  tick(g, s);
  assert.equal(s.result, "loss");
});
test("nordic: skipping takeoff, trim and telemark loses the cup", async () => {
  const g = await load("nordic"),
    s = g.create();
  for (let j = 0; j < 80000 && !s.result; j++)
    tick(g, s, [], ["ready", "score"].includes(s.mode) ? ["Space"] : []);
  assert.equal(s.records.length, g.hills.length * 3);
  assert.equal(s.result, "loss");
});
test("temple: torch gate, TTS, wrong plate, dart and last life", async () => {
  const g = await load("temple"),
    s = g.create();
  s.z = 16;
  tick(g, s, [], ["Space"]);
  assert.equal(s.climb, null);
  tick(g, s, [], ["KeyJ"]);
  assert.equal(s.book, true);
  assert.ok(s.events.some((e) => e.startsWith(":")));
  tick(g, s, [], ["KeyJ"]);
  const p = s.plates[s.order[2]];
  s.x = p.x;
  s.z = p.z;
  s.y = 2.45;
  s.count = 1;
  tick(g, s);
  assert.equal(s.count, 0);
  s.hp = s.lives = 1;
  s.inv = 0;
  s.darts.push({ x: s.x, y: 3, z: s.z, t: 1, dx: 1, dz: 0 });
  tick(g, s);
  assert.equal(s.result, "loss");
});
test("temple: missed rope release returns to bank, timed vault reaches checkpoint", async () => {
  const g = await load("temple"),
    s = g.create();
  s.level = 3;
  g.chamber(s);
  s.count = s.order.length;
  s.z = 38;
  s.x = s.anchor;
  s.y = 2.45;
  s.traps = [];
  s.torches.forEach((t) => (t.lit = true));
  tick(g, s, [], ["KeyE"], 210);
  assert.ok(s.z < 39);
  assert.equal(s.rope, null);
  tick(g, s, [], ["KeyE"], 84);
  tick(g, s, [], ["Space"], 30);
  assert.ok(s.checkpoint.z > 50);
});
test("temple: later mirrors turn their downstream neighbour, never an upstream one", async () => {
  const g = await load("temple"),
    s = g.create();
  s.level = 8;
  g.chamber(s);
  s.guards = [];
  s.count = s.order.length;
  const m = s.mirrors[1],
    before = s.mirrors.map((m) => m.dir);
  s.x = m.x;
  s.z = m.z;
  s.y = 5;
  tick(g, s, [], ["KeyE"]);
  assert.equal(s.mirrors[0].dir, before[0]);
  assert.equal(s.mirrors[2].dir, (before[2] + 1) % 4);
});
test("crown: boss armour is weaker in recovery than during a cast", async () => {
  const g = await load("crown");
  function dealt(mode) {
    const s = g.create();
    s.wave = 2;
    g.populate(s);
    const b = s.enemies[0];
    Object.assign(b, { mode, timer: 1, x: 0, z: -6 });
    tick(g, s, [], ["KeyJ"], 15);
    return b.max - b.hp;
  }
  assert.ok(dealt("recover") > dealt("cast"));
});
test("crown: dodge protects only during i-frames, then death resolves", async () => {
  const g = await load("crown"),
    s = g.create(),
    e = s.enemies[0];
  Object.assign(e, { mode: "cast", skill: "nova", timer: 0.05, x: 0, z: -6 });
  tick(g, s, [], ["Space"], 10);
  assert.equal(s.hp, s.maxHp);
  assert.ok(s.st < s.maxSt);
  tick(g, s, [], [], 33);
  s.hp = s.lives = 1;
  Object.assign(e, {
    mode: "cast",
    skill: "nova",
    timer: 0.01,
    x: s.x,
    z: s.z + 2,
  });
  tick(g, s);
  assert.equal(s.result, "loss");
});
test("crown: a heavy blow cannot hit twice or behind the player", async () => {
  const g = await load("crown"),
    s = g.create(),
    [a, b] = s.enemies;
  Object.assign(a, { x: 0, z: -6 });
  Object.assign(b, { x: 0, z: -10 });
  tick(g, s, [], ["KeyK"], 29);
  assert.ok(a.hp < a.max);
  let once = a.hp;
  tick(g, s, [], [], 25);
  assert.equal(a.hp, once);
  assert.equal(b.hp, b.max);
});
