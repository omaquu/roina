import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Vector3 } from "three";
import { makeSand } from "../engine/sand/kernel.js";
import { DuneTracks } from "../src/games/dune/tracks.js";
import { create, sand } from "../src/games/dune/sim.js";
import { makeTraveller } from "../src/games/dune/traveller.js";
import { DuneContact } from "../src/games/dune/contact.js";
import { makeSpray } from "../src/games/dune/spray.js";
import { disposeTree } from "../src/core/BaseGame.js";
const module = new WebAssembly.Module(
  readFileSync(process.env.ROINA_SAND ?? "engine/sand/sand.wasm"),
);
const open = () => makeSand(module);
const dt = 1 / 60;
const move = (...keys) => ({
  down: (k) => keys.includes(k),
  tap: () => false,
  dx: 0,
  action: "",
});
function play(t, input, n) {
  for (let i = 0; i < n; i++) t.step(dt, input);
}
const walk = move("KeyW"),
  idle = move();
const engine = () => new DuneTracks(create(), open);
test("sand: live soles coincide with world pressure through a run, turns, backpedalling and braking", () => {
  const t = engine(),
    s = t.s,
    hero = makeTraveller(),
    contact = new DuneContact(),
    point = new Vector3();
  let strikes = 0,
    contacts = 0,
    maxError = 0,
    maxDrift = 0;
  const locks = [null, null];
  for (const [keys, duration] of [
    [idle, 120],
    [walk, 170],
    [move("KeyD", "KeyW"), 95],
    [move("KeyS"), 125],
    [idle, 210],
  ]) {
    for (let i = 0; i < duration; i++) {
      t.step(dt, keys);
      const f = t.frame;
      hero.root.position.set(s.x, s.y, -s.z);
      hero.root.rotation.y = -s.yaw;
      hero.pose(contact.pose(s, f, t.height));
      hero.root.updateMatrixWorld();
      assert.equal(s.y, t.height(s.x, s.z));
      for (let j = 0; j < 2; j++) {
        const leg = f.feet[j];
        if (!leg.planted) {
          locks[j] = null;
          continue;
        }
        contacts++;
        const p = hero.soles[j].getWorldPosition(point);
        maxError = Math.max(
          maxError,
          Math.hypot(p.x - leg.x, -p.z - leg.z, p.y - t.height(leg.x, leg.z)),
        );
        if (locks[j])
          maxDrift = Math.max(
            maxDrift,
            Math.hypot(locks[j].x - p.x, locks[j].z - p.z),
          );
        locks[j] = p.clone();
        if (f.strikes.some((x) => x.side === leg.side)) {
          strikes++;
          assert.ok(t.surface.store.offset(leg.x, leg.z) < -0.006);
        }
      }
    }
  }
  assert.ok(strikes > 25 && contacts > 620, { strikes, contacts });
  assert.ok(maxError < 0.01 && maxDrift < 0.001, `${maxError} / ${maxDrift}`);
  const v = t.reading();
  assert.ok(v.footfalls >= 25 && v.releasedFlowL > 0 && v.downhillL > 0);
  assert.equal(v.balance, 0);
  assert.equal(v.steps, v.bloodSteps);
  assert.equal(v.backend, "Blood");
  assert.ok(v.rimMM >= 6 && v.depthMM > 42 && v.retainedMM >= 10);
  console.log("Sole trajectory", {
    strikes,
    contacts,
    maxError,
    maxDrift,
    ...v,
  });
  disposeTree(hero.root);
});
test("idle, airborne and stopped cases do not keep marking; finite grain lifetime; two-foot touchdown once", () => {
  const s = create();
  const fx = makeSpray();
  const t = new DuneTracks(s, open, fx);
  play(t, idle, 220);
  assert.equal(t.surface.steps, 0);
  assert.equal(fx.count, 0);
  play(t, move("Space"), 125);
  assert.ok(s.y - t.height(s.x, s.z) > 5);
  assert.equal(t.surface.marks, 0);
  assert.equal(fx.count, 0);
  for (let tick = 0; !t.frame.grounded && tick < 300; tick++) t.step(dt, idle);
  assert.equal(t.frame.grounded, true);
  assert.equal(t.surface.marks, 2);
  assert.equal(t.reading().footfalls, 0);
  assert.equal(t.reading().landings, 1);
  assert.ok(fx.count > 0);
  play(t, idle, 300);
  const marks = t.surface.marks;
  play(t, idle, 250);
  assert.equal(t.surface.marks, marks);
  assert.equal(fx.count, 0);
  assert.equal(t.surface.active, 0);
  disposeTree(fx.root);
});
test("changing the physical sheet is reversible, even on a footprint; the disabled path creates no evidence", () => {
  const t = engine();
  const s = t.s;
  t.enable(false);
  play(t, walk, 180);
  assert.equal(t.surface.marks, 0);
  assert.equal(t.reading().footfalls, 0);
  assert.equal(t.surface.steps, 0);
  t.enable(true);
  play(t, walk, 90);
  const w = t.witness;
  assert.ok(w);
  const marked = t.height(w.x, w.z),
    floor = sand(w.x, w.z, s.level);
  assert.ok(marked < floor - 0.01);
  t.enable(false);
  assert.equal(t.height(w.x, w.z), floor);
  t.enable(true);
  assert.equal(t.height(w.x, w.z), marked);
  assert.equal(s.vy, 0);
  assert.equal(t.height(s.x, s.z), s.y);
});
test("route: 45 metres away from the sand patch and back, the old depression comes back without re-stamping", () => {
  const t = engine(),
    s = t.s;
  play(t, walk, 110);
  const { x, z } = t.witness,
    depression = t.height(x, z);
  play(t, walk, 340);
  assert.ok(s.z > 45);
  assert.equal(t.height(x, z), depression);
  for (let i = 0; i < 1000 && s.z - z > 2; i++) t.step(dt, move("KeyS"));
  assert.ok(s.z - z <= 2);
  assert.equal(t.height(x, z), depression);
});
test("surf produces two continuous ruts with raised banks; a realm change clears settling, spray and evidence", () => {
  const s = create(),
    fx = makeSpray(true),
    t = new DuneTracks(s, open, fx);
  play(t, move("ShiftLeft"), 210);
  const v = t.reading();
  assert.ok(v.carves > 30 && v.rimMM >= 8);
  assert.equal(v.footfalls, 0);
  assert.equal(v.balance, 0);
  for (let j = 100; j < Math.floor(s.z / 0.04) - 18; j++)
    for (const sign of [-1, 1]) {
      const pos = sign * 0.18;
      assert.ok(
        t.surface.store.offset(pos, j * 0.04) < -0.005,
        `unpressed rut ${j} ${sign}`,
      );
    }
  assert.ok(fx.count > 0);
  s.echo = s.song.length - 1;
  t.step(dt, { ...idle, tap: (k) => k === "Digit" + (s.song.at(-1) + 1) });
  assert.equal(s.level, 1);
  assert.equal(t.surface.store.size, 0);
  assert.equal(t.surface.active, 0);
  assert.equal(t.surface.marks, 0);
  assert.equal(t.reading().carves, 0);
  assert.equal(fx.count, 0);
  assert.equal(t.witness, null);
  disposeTree(fx.root);
});
test("fallback midway through a run reproduces that same stamp, pose and world without leaking scratch values", () => {
  let calls = 0;
  const traps = () => {
    const fn = open();
    return (...args) => {
      if (++calls === 27) {
        args[1].fill(28);
        throw Error("test");
      }
      return fn(...args);
    };
  };
  const a = new DuneTracks(create(), traps),
    b = new DuneTracks(create(), null);
  for (const input of [walk, move("KeyD", "KeyW"), move("Space"), idle]) {
    play(a, input, 85);
    play(b, input, 85);
    assert.deepEqual(a.s, b.s);
    assert.deepEqual(a.frame, b.frame);
    for (const k of ["negative", "positive", "sum", "size", "revision"])
      assert.equal(a.surface.store[k], b.surface.store[k], k);
  }
  assert.equal(calls, 27);
  assert.equal(a.surface.bloodSteps, 26);
  assert.equal(a.surface.backend, "JS fallback");
});
