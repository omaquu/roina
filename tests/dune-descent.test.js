import test from "node:test";
import assert from "node:assert/strict";
import { create, sand, simulate } from "../src/games/dune/sim.js";
import { DuneTracks } from "../src/games/dune/tracks.js";
const key = (...keys) => ({
  down: (k) => keys.includes(k),
  tap: () => false,
  dx: 0,
});
const walk = key("KeyW"),
  slide = key("ShiftLeft"),
  dt = 1 / 60;
test("drag stops when the mouse stops, even when held down throughout the descent", () => {
  const s = create();
  for (let tick = 0; tick < 17; tick++)
    simulate(s, dt, { ...key("Mouse0", "ShiftLeft"), dx: 5 });
  const face = s.yaw;
  assert.ok(face > 0.25 && s.steer > 0.5);
  for (let n = 0; n < 75; n++) simulate(s, dt, key("Mouse0", "ShiftLeft"));
  assert.ok(
    Math.abs(face - s.yaw) < 1e-8 && s.steer < 0.001,
    `${face} to ${s.yaw}`,
  );
});
test("the first run is a safe place to learn; every realm still has its storms", () => {
  const s = create();
  assert.equal(s.storms.length, 4);
  assert.ok(
    s.storms.every((storm) => storm.z >= 135),
    "first 125 m must be clear",
  );
});
const run = (t, i, n) => {
  for (let j = 0; j < n; j++) t.step(dt, i);
};
test("first crest: walk up 2 metres to the first glyph and drop over 25 m without flying or a cliff", () => {
  const crest = sand(0, 15, 0),
    h = sand(0, 0, 0);
  assert.ok(crest - h > 2 && crest - sand(0, 101, 0) > 25);
  for (let z = 18; z <= 104; z += 0.125) {
    const drop = sand(0, z, 0) - sand(0, z + 0.125, 0);
    assert.ok(drop > 0.001 && drop < 0.082, `${z} -> ${drop}`);
  }
});
test("the slope feeds a real descent solver on the ground, never in the air or while walking", () => {
  const s = create();
  const args = [];
  const solver = (...params) => {
    args.push(params);
    return 11.6;
  };
  for (let i = 0; i < 228; i++) simulate(s, dt, walk, sand, solver);
  assert.equal(args.length, 0);
  assert.equal(s.index, 1);
  simulate(s, dt, slide, sand, solver);
  assert.equal(args.length, 1);
  assert.equal(s.speed, 11.6);
  assert.ok(args[0][1] < -0.1 && args[0][2] === 0 && args[0][3] === dt);
  for (let i = 0; i < 30; i++)
    simulate(s, dt, key("ShiftLeft", "Space"), sand, solver);
  assert.ok(s.vy > 0);
  assert.equal(args.length, 1);
});
test("slide from the first crest: gain real speed and leave two banks as the same slope goes by", () => {
  const s = create(),
    t = new DuneTracks(s, null);
  run(t, walk, 160);
  const start = s.speed,
    z = s.z;
  let top = 0,
    broken = 0;
  for (let i = 0; i < 355; i++) {
    t.step(dt, slide);
    if (s.z < 90 && !t.frame.grounded) broken++;
    top = Math.max(s.speed, top);
  }
  const v = t.reading();
  assert.ok(top >= 12 && top > start + 5, `${top} vs ${start}`);
  assert.equal(broken, 0, "false airborne interval carved a gap");
  assert.ok(s.z > z + 50 && s.surfing && s.glide > 0.95);
  assert.ok(
    v.slide.distance > 45 &&
      v.slide.drop > 14 &&
      v.slide.gain > 4 &&
      v.slide.rutMM >= 5,
    JSON.stringify(v),
  );
  assert.ok(
    v.footfalls >= 10 &&
      v.slide.carved > 120 &&
      v.slide.solverSteps > 300 &&
      v.slide.bloodSteps === 0,
  );
  assert.equal(v.balance, 0);
  assert.equal(v.slide.backend, "JS");
  const after = v.slide;
  run(t, key("Space"), 80);
  assert.equal(t.frame.grounded, false);
  assert.equal(t.reading().slide.solverSteps, after.solverSteps);
  assert.equal(t.reading().slide.distance, after.distance);
});
test("turn steering is signed and goes neutral; the downhill metric does not advance on firm ground", () => {
  for (const turn of [-1, 1]) {
    const s = create(),
      t = new DuneTracks(s, null);
    run(t, walk, 152);
    run(t, key("ShiftLeft", turn === 1 ? "KeyD" : "KeyA"), 14);
    assert.ok(turn * s.steer > 0.5);
    run(t, slide, 65);
    assert.ok(Math.abs(s.steer) < 0.01);
    t.enable(false);
    const before = t.reading().slide;
    run(t, slide, 84);
    const after = t.reading().slide;
    assert.equal(after.carved, before.carved);
    assert.equal(after.distance, before.distance);
    assert.equal(t.carving, false);
  }
});
