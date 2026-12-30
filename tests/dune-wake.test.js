import test from "node:test";
import assert from "node:assert/strict";
import { Stride } from "../engine/motion/stride.js";
import { disposeTree } from "../src/core/BaseGame.js";
import { makeWake } from "../src/games/dune/wake.js";
import { create, sand } from "../src/games/dune/sim.js";
import { DuneTracks } from "../src/games/dune/tracks.js";
import { Tape } from "../engine/lab/session.js";

const dt = 1 / 60;
const slope = (x, z) => 12 - 0.5 * z;

function pulse({
  speed = 18,
  grade = -0.5,
  steer = 0,
  yaw = 0,
  reduced = false,
} = {}) {
  const wake = makeWake(reduced);
  const s = { speed, grade, steer, yaw };
  const fx = Math.sin(yaw),
    fz = Math.cos(yaw);
  const height = (x, z) => 12 + grade * (x * fx + z * fz);
  const frame = {
    grounded: true,
    surfing: true,
    speed,
    feet: [-1, 1].map((side) => ({
      side,
      x: 0.18 * side * fz,
      z: -0.18 * side * fx,
    })),
  };
  return (ticks) => {
    while (ticks--) {
      wake.advance(dt, s, frame, height);
      frame.grounded = false;
    }
    return points(wake).map((p) => ({
      side: p.x * fz - p.z * fx,
      forward: p.x * fx + p.z * fz,
      h: p.y - height(p.x, p.z),
      a: p.a,
    }));
  };
}
const peak = (arr, key) => Math.max(...arr.map((p) => p[key]));

test("the 10–15 m/s descent keeps a raised crest on both banks and clear boots", () => {
  const s = create(),
    tracks = new DuneTracks(s),
    wake = makeWake();
  const tape = new Tape([
    { ticks: 152, keys: ["KeyW"] },
    { ticks: 340, keys: ["ShiftLeft"] },
  ]);
  let samples = 0;
  for (let i = 1; i <= tape.length; i++) {
    tracks.step(dt, tape.next());
    wake.advance(dt, s, tracks.frame, tracks.height);
    if (i % 10 || tracks.frame.speed < 10 || tracks.frame.speed > 15) continue;
    samples++;
    const peaks = [0, 0],
      base = (x, z) => sand(x, z, s.level);
    for (const { x, y, z, a } of points(wake)) {
      assert.ok(y >= tracks.height(x, z));
      if (tracks.frame.feet.some((f) => Math.hypot(f.x - x, f.z - z) < 0.14))
        assert.ok(a < 0.19, `heel alpha: ${a}`);
      if (a < 0.2) continue;
      // Distance along the local macro normal, not world Y or rut depth.
      const norm = Math.hypot(
        1,
        (base(x + 0.1, z) - base(x - 0.1, z)) / 0.2,
        (base(x, z + 0.1) - base(x, z - 0.1)) / 0.2,
      );
      const h = (y - base(x, z)) / norm;
      const bank = x > s.x ? 1 : 0;
      peaks[bank] = Math.max(peaks[bank], h);
    }
    assert.ok(
      peaks.every((h) => h > 0.32 && h < 0.92),
      `tick ${i}: ${peaks}`,
    );
  }
  assert.ok(samples >= 20);
});

test("powder curls over, separates from the heel and collapses onto the live slope", () => {
  const tick = pulse();
  const start = tick(1),
    rise = tick(9),
    crest = tick(11),
    fall = tick(20);
  assert.ok(peak(rise, "h") > peak(start, "h") + 0.25);
  assert.ok(peak(crest, "h") > peak(rise, "h") && peak(crest, "h") > 0.52);
  assert.ok(peak(fall, "h") < peak(crest, "h") - 0.15);
  assert.ok(peak(fall, "forward") > peak(crest, "forward") + 0.2);
  assert.ok(peak(fall, "a") < peak(crest, "a"));
  for (const p of [...start, ...rise, ...crest, ...fall]) assert.ok(p.h >= 0);
  const rim = crest
    .filter((p) => p.side > 0 && p.a > 0)
    .sort((a, b) => a.side - b.side);
  assert.ok(rim.at(-1).h < peak(rim, "h") - 0.04);
  assert.ok(rim[0].h < peak(rim, "h") - 0.1);
});

test("speed and drop lift the plume, carving sends the outer fan farther on either heading", () => {
  const fast = pulse()(12),
    slow = pulse({ speed: 5 })(12),
    flat = pulse({ grade: 0 })(12);
  assert.ok(peak(fast, "h") > peak(slow, "h") + 0.24);
  assert.ok(peak(fast, "h") > peak(flat, "h") + 0.07);
  for (const yaw of [0, Math.PI / 2])
    for (const steer of [-1, 1]) {
      const turn = pulse({ steer, yaw })(12);
      const extent = (dir) => Math.max(...turn.map((p) => dir * p.side));
      assert.ok(extent(-steer) > extent(steer) + 0.4);
      assert.ok(extent(-steer) > peak(fast, "side") + 0.15);
      const density = (dir) =>
        peak(
          turn.filter((p) => p.side * dir > 0),
          "a",
        );
      assert.ok(density(-steer) > density(steer) * 1.6);
    }
});

// Read only vertices referenced by the live index range, in simulation space.
function points(wake) {
  const {
    index,
    attributes: { position, color },
    drawRange,
  } = wake.root.children[0].geometry;
  const live = new Set(index.array.subarray(0, drawRange.count));
  return Array.from(live, (i) => ({
    x: position.getX(i),
    y: position.getY(i),
    z: -position.getZ(i),
    a: color.getW(i),
  }));
}

test("only actual sliding contact emits, from both world heels even when unplanted", () => {
  const wake = makeWake(),
    stride = new Stride();
  const s = { x: 4, z: 15, yaw: 0, speed: 18, grade: -0.5, steer: 0 };
  const idle = () => assert.fail("sampled empty wake");
  wake.advance(dt, s, stride.advance(s, true, true, dt), idle);
  for (const [grounded, surfing] of [
    [true, false],
    [false, true],
  ]) {
    s.z += dt * s.speed;
    wake.advance(dt, s, stride.advance(s, grounded, surfing, dt), idle);
    assert.equal(wake.count, 0);
  }
  s.z += dt * s.speed;
  const frame = stride.advance(s, true, true, dt);
  wake.advance(0, s, frame, idle);
  wake.advance(dt, s, frame, slope);
  assert.ok(wake.count > 0);
  const birth = points(wake);
  for (const foot of frame.feet) {
    assert.ok(!foot.planted);
    assert.ok(
      birth.some(
        (p) =>
          p.a > 0 &&
          Math.hypot(p.x - foot.x, p.y - slope(foot.x, foot.z), p.z - foot.z) <
            0.18,
      ),
    );
  }
  s.x += 50;
  for (let i = 0; i < 80; i++) {
    const n = wake.count;
    wake.advance(dt, s, stride.advance(s, false, true, dt), slope);
    assert.ok(wake.count <= n);
    assert.ok(points(wake).every((p) => Math.abs(p.x - 4) < 4));
  }
  assert.equal(wake.count, 0);
  assert.deepEqual(points(wake), []);
});

test("a frozen last stride cannot keep raising powder during the gate or result", () => {
  for (const stop of [{ echo: 0, speed: 0 }, { result: "loss" }]) {
    const wake = makeWake(),
      stride = new Stride();
    const s = { x: 0, z: 0, speed: 12, yaw: 0, grade: -0.5 };
    stride.advance(s, true, true, dt);
    s.z += s.speed * dt;
    const frame = stride.advance(s, true, true, dt);
    wake.advance(dt, s, frame, slope);
    assert.ok(wake.count > 0);
    // DuneTracks exits before refreshing its borrowed frame at the gate.
    Object.assign(s, stop);
    for (let i = 0; i < 70; i++) wake.advance(dt, s, frame, slope);
    assert.equal(wake.count, 0);
  }
});

test("landing on a raised bed removes the old packet even when the terrain drops again", () => {
  const wake = makeWake();
  const frame = {
    grounded: true,
    surfing: true,
    speed: 14,
    feet: [
      { x: 0.2, z: 5, side: 1 },
      { x: -0.2, z: 5, side: -1 },
    ],
  };
  wake.advance(dt, { yaw: 0 }, frame, slope);
  assert.ok(wake.count > 0);
  frame.grounded = false;
  wake.advance(dt, {}, frame, () => 20);
  assert.equal(wake.count, 0);
  wake.advance(dt, {}, frame, () => 0);
  assert.deepEqual(points(wake), []);
});

test("the plume is one lit, feathered batch with scene-owned buffers and mask", () => {
  const wake = makeWake();
  assert.equal(wake.root.children.length, 1);
  const [mesh] = wake.root.children;
  const { geometry, material } = mesh;
  assert.ok(mesh.receiveShadow && material.isMeshLambertMaterial);
  assert.ok(
    material.transparent && !material.depthWrite && material.forceSinglePass,
  );
  const map = material.map;
  assert.ok(map?.isDataTexture);
  const { width, height, data } = map.image;
  const alpha = (x, y) => data[4 * (x + y * width) + 3];
  let clear = 0,
    dense = 0;
  for (let y = 0; y < height; y++) {
    assert.equal(alpha(0, y) + alpha(width - 1, y), 0);
    for (let x = 0; x < width; x++) {
      if (alpha(x, y) < 20) clear++;
      if (alpha(x, y) > 170) dense++;
    }
  }
  assert.ok(clear > width * height * 0.1 && dense > width * height * 0.02);
  // A low-density seam separates the fast lip from the heavier core.
  const band = (v) => {
    let sum = 0;
    for (let x = 0; x < width; x++) sum += alpha(x, Math.floor(v * height));
    return sum / width;
  };
  assert.ok(band(0.54) < Math.min(band(0.35), band(0.65)) / 3);
  let disposed = 0;
  for (const a of [geometry, material, map])
    a.addEventListener("dispose", () => disposed++);
  disposeTree(wake.root);
  assert.equal(disposed, 3);
});

test("fixed pools reset deterministically and reduced motion retains a much lower contact cue", () => {
  assert.ok(
    peak(pulse({ reduced: true })(12), "h") < 0.7 * peak(pulse()(12), "h"),
  );
  for (const reduced of [false, true]) {
    const wake = makeWake(reduced);
    const [mesh] = wake.root.children;
    const { position, color } = mesh.geometry.attributes;
    const buffer = position.array;
    const run = (ticks) => {
      const stride = new Stride(),
        s = { x: 4, z: 0, speed: 23, grade: -0.5, yaw: 0, steer: 1 };
      for (let i = 0; i < ticks; i++) {
        s.z += s.speed * dt;
        wake.advance(dt, s, stride.advance(s, true, true, dt), slope);
        assert.ok(wake.count <= (reduced ? 48 : 128));
      }
      return points(wake);
    };
    const first = run(6);
    assert.ok(first.some((p) => p.a > 0));
    const trail = run(240);
    assert.equal(position.array, buffer);
    assert.ok(
      buffer.every(Number.isFinite) && color.array.every(Number.isFinite),
    );
    assert.ok(
      trail.every((p) => p.a >= 0 && p.a <= 1 && p.y >= slope(p.x, p.z)),
    );
    assert.ok(trail.some((p) => p.z > 90 && p.a > 0));
    wake.clear();
    wake.clear();
    assert.ok(!mesh.visible && !wake.count && !mesh.geometry.drawRange.count);
    assert.deepEqual(run(6), first);
  }
});
