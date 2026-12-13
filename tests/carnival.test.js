import test from "node:test";
import assert from "node:assert/strict";
import * as a from "../src/games/arcana/sim.js";
import * as city from "../src/games/grid/sim.js";
import * as rink from "../src/games/apex/sim.js";
import * as sea from "../src/games/tide/sim.js";
import { shuffle } from "../src/games/carnival/math.js";
const dt = 1 / 60,
  input = (keys = [], action = "") => ({
    tap: (k) => keys.includes(k),
    down: (k) => keys.includes(k),
    action,
  }),
  idle = input();
function checkCards(s) {
  let all = s.players.flatMap((p) => [
    ...p.hand,
    ...p.deck,
    ...p.row.filter(Boolean),
    ...p.discard,
  ]);
  assert.equal(new Set(all.map((c) => c.id)).size, all.length);
  assert.equal(all.length, 60);
  for (let p of s.players) {
    assert(p.hand.length <= 7);
    assert(p.mana >= 0);
  }
}
test("Arcana • invalid placement costs nothing; cycle, cast, redraw and clash work", () => {
  let s = a.create(),
    p = s.players[0];
  for (let j = 0; j < 320 && s.phase !== "play"; j++) a.simulate(s, dt, idle);
  assert.equal(s.phase, "play");
  let mana = p.mana,
    l = p.row.findIndex(Boolean);
  assert(l >= 0);
  a.simulate(s, dt, input(["Digit1"]));
  a.simulate(s, dt, input(["Key" + "ASDFG"[l]]));
  assert.equal(p.mana, mana);
  a.simulate(s, dt, input(["KeyR"]));
  assert.equal(s.redraw, 0);
  let x = a.best(s, ...s.players);
  a.simulate(s, dt, input([], "hand" + x.index));
  a.simulate(s, dt, input([], "lane" + x.l));
  assert(p.mana < mana);
  checkCards(s);
  a.simulate(s, dt, input(["Space"]));
  assert.equal(s.phase, "clash");
});
test("Arcana • constrained greedy bot clears eight rivals; replay and defeat", () => {
  function auto(seed) {
    let s = a.create(seed);
    for (let n = 0; n < 100000 && !s.result; n++) {
      let act = "";
      if (s.phase === "play") {
        let m = a.best(s, ...s.players);
        act = m ? "hand" + m.index : "end";
        if (m) {
          a.simulate(s, dt, input([], act));
          act = "lane" + m.l;
        }
        checkCards(s);
      } else if (["gift", "retry"].includes(s.phase)) act = "pick0";
      a.simulate(s, dt, input([], act));
      s.events.length = 0;
    }
    return s;
  }
  let s = auto(23042);
  assert.equal(s.result, "win");
  assert.equal(s.perks.length, 7);
  assert.deepEqual(auto(23042), s);
  assert.equal(auto(2).result, "loss");
});
test("Arcana • all 24 orders represented without a biased shuffle", () => {
  let seed = { seed: 703 },
    hist = {};
  for (let k = 0; k < 24000; k++) {
    let x = shuffle(seed, [0, 1, 2, 3]).join("");
    hist[x] = (hist[x] ?? 0) + 1;
  }
  assert.equal(Object.keys(hist).length, 24);
  assert(
    Object.values(hist).reduce((a, v) => a + (v - 1000) ** 2 / 1000, 0) < 41.6,
  );
});
test("Gridopolis • road graph, input drag, power outages, zoning and insolvency", () => {
  let s = city.create(),
    i = city.index;
  city.simulate(s, dt, input(["Digit1", "Mouse0"]), i(3, 7));
  assert.equal(s.map[i(3, 7)].online, true);
  city.simulate(s, dt, { ...idle, down: (k) => k === "Mouse0" }, i(2, 7));
  assert(s.map[i(2, 7)].online);
  s.tool = 7;
  assert(!city.build(s, i(7, 7)));
  assert(city.build(s, i(2, 6)));
  assert(s.map[i(2, 6)].online);
  s.tool = 9;
  assert(city.build(s, i(3, 7)));
  assert(!s.map[i(2, 6)].online);
  for (let x of [8, 10]) city.build(s, i(x, 6));
  assert.equal(s.supply, 0);
  assert.equal(s.capacity, 0);
  s.cash = -100;
  for (let j = 0; j < 120; j++) city.simulate(s, dt, idle);
  assert.equal(s.result, "loss");
});
test("Gridopolis • real orders deliver grain, bread, ore and machinery through all five charters", () => {
  let s = city.create(),
    loads = new Set();
  const wait = () => {
    for (let n = 0; n < 120 && s.phase === "build" && !s.result; n++)
      city.simulate(s, dt, idle);
    for (let t of s.trucks) loads.add(t.item);
  };
  for (let stage = 0; stage < 5; stage++) {
    function place(t, x, z) {
      if (s.phase !== "build" || s.result) return;
      s.tool = t;
      let a = city.index(x, z);
      for (let n = 0; n < 36 && s.cash < city.cost(s, t) && !s.result; n++)
        wait();
      if (s.phase === "build" && !s.result) assert(city.build(s, a), s.tip);
      s.events = [];
    }
    for (let x of [3, 2, 11, 12]) place(0, x, 7);
    place(7, 2, 6);
    place(8, 3, 8);
    place(1, 5, 6);
    place(1, 10, 8);
    place(1, 4, 8);
    place(10, 8, 6);
    place(7, 12, 8);
    place(8, 11, 6);
    for (let z of [4, 10])
      for (let x of [6, 5, 4, 8, 9, 10]) {
        if (!(z === 10 && x === 6)) place(0, x, z);
      }
    for (let cmd of [
      [10, 10, 6],
      [6, 5, 5],
      [6, 10, 9],
      [1, 9, 6],
      [1, 9, 5],
      [1, 6, 5],
      [1, 4, 5],
      [2, 8, 9],
      [3, 5, 9],
      [4, 4, 9],
      [5, 6, 9],
      [10, 8, 8],
      [10, 6, 6],
      [10, 9, 6],
      [10, 9, 8],
      [10, 5, 6],
      [10, 8, 5],
      [10, 4, 6],
      [10, 5, 8],
      [10, 3, 8],
    ])
      place(...cmd);
    for (let n = 0; n < 200 && s.phase === "build" && !s.result; n++) wait();
    assert(city.goals(s).every(([, v, g]) => v >= g));
    if (s.phase !== "policy") break;
    city.simulate(s, dt, input(["Digit1"]));
  }
  assert.equal(s.result, "win");
  assert.equal(loads.size, 4);
  assert.equal(s.perks.length, 4);
});
test("Apex • inertia, steal, power shot, post rebound and golden goal", () => {
  let s = rink.create();
  s.warm = 0;
  let p = s.team[0],
    victim = s.team[3];
  victim.x = p.x + 1.6;
  s.ball.owner = 3;
  s.ball.x = victim.x;
  rink.simulate(s, dt, input(["KeyD", "ShiftLeft"]));
  assert.equal(s.ball.owner, 0);
  assert(victim.stun > 0);
  assert(p.x > -5.4);
  s.meter = 100;
  rink.simulate(s, dt, input(["KeyZ"]));
  assert(s.ball.power > 0);
  assert.equal(s.meter, 0);
  assert(s.ball.vx > 30);
  Object.assign(s.ball, { x: 17.65, z: 7, vx: 33, vz: 0 });
  rink.simulate(s, dt, idle);
  assert(s.ball.vx < 0);
  s.clock = 0.001;
  rink.simulate(s, dt, idle);
  assert(s.extra);
  Object.assign(s.ball, { x: 17.69, z: 0, vx: 30 });
  rink.simulate(s, dt, idle);
  assert.equal(s.score[0], 1);
  for (let j = 0; j < 105; j++) rink.simulate(s, dt, idle);
  assert.equal(s.phase, "draft");
});
test("Apex • playable regulation + advancing elimination bracket and replay budget", () => {
  let s = rink.create(28);
  for (
    let n = 0;
    n < 16500 && s.phase !== "draft" && s.phase !== "replay";
    n++
  ) {
    let b = s.ball,
      p = s.team[s.active],
      a = b.owner === s.active;
    rink.simulate(s, dt, {
      tap: (k) =>
        (k === "KeyX" &&
          Math.hypot(p.x - b.x, p.z - b.z) < 3 &&
          !a &&
          n % 10 === 0) ||
        (k === "KeyZ" && a && p.x > 3),
      down: (k) =>
        ({
          KeyW: !a && b.z < p.z - 0.25,
          KeyS: !a && b.z > p.z + 0.25,
          KeyD: a || b.x > p.x,
          KeyA: !a && b.x < p.x,
          Space: a && p.x > 6,
        })[k],
    });
    assert(s.team.every((p) => Number.isFinite(p.x + p.z)));
  }
  assert(s.time >= 180);
  assert(s.score[0] + s.score[1] > 0);
  assert(["draft", "replay"].includes(s.phase));
  for (let won of [true, false]) {
    let s = rink.create();
    for (let j = 0; j < 6 && !s.result; j++) {
      s.clock = 0.001;
      s.warm = 0;
      s.score = won ? [3, 2] : [0, 1];
      rink.simulate(s, dt, idle);
      if (!s.result) rink.simulate(s, dt, input(["Digit1"]));
      assert.equal(s.bracket.length, 32 >> s.round);
    }
    assert.equal(s.result, won ? "win" : "loss");
  }
});
test("Tide • 200 seeded routes leave a navigable rescue lane and 12-note answer", () => {
  for (let seed = 0; seed < 200; seed++) {
    let route = sea.phrase(seed, seed % 10);
    assert.deepEqual(route, sea.phrase(seed, seed % 10));
    assert.equal(route.filter((n) => n.rescue).length, 8);
    assert.equal(route.filter((n) => n.verse === 4).length, 12);
    for (let j = 0; j < route.length; j++) {
      let n = route[j];
      assert(!n.reefs.includes(n.lane));
      if (j) {
        assert(n.at - route[j - 1].at >= 2);
        assert(Math.abs(n.lane - route[j - 1].lane) <= 2);
      }
    }
  }
});
test("Tide • full fixed-step ten-port rescue by input alone, plus a missed chorus", () => {
  let s = sea.create();
  for (let j = 0; j < 80000 && !s.result; j++) {
    let n = s.route[s.at],
      d = (n?.lane ?? 0) - s.lane,
      k = d < 0 ? "KeyA" : d > 0 ? "KeyD" : "";
    sea.simulate(s, dt, {
      action: "pick0",
      tap: (x) => x === k || (x === "Space" && Math.abs(n?.at - s.beat) < 0.02),
      down: () => false,
    });
    s.events = [];
  }
  assert.equal(s.result, "win");
  assert.equal(s.total, 80);
  assert(s.time > 900 && s.time < 1800);
  let missed = sea.create();
  for (let j = 0; j < 32000 && !missed.result; j++)
    sea.simulate(missed, dt, input([], "pick0"));
  assert.equal(missed.result, "loss");
});
test("Carnival • every state round-trips JSON and resumes deterministically", () => {
  for (let sim of [a, city, rink, sea]) {
    let s = sim.create();
    for (let j = 0; j < 450; j++) sim.simulate(s, dt, idle);
    let other = JSON.parse(JSON.stringify(s));
    for (let j = 0; j < 700; j++) {
      sim.simulate(s, dt, idle);
      sim.simulate(other, dt, idle);
    }
    assert.equal(JSON.stringify(s), JSON.stringify(other));
  }
});
