import { test } from "node:test";
import assert from "node:assert/strict";
import { create, simulate, sand } from "../src/games/dune/sim.js";
import { Stride } from "../engine/motion/stride.js";

const dt = 1 / 60;
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
function local(s, f) {
  const sin = Math.sin(s.yaw),
    cos = Math.cos(s.yaw),
    x = f.x - s.x,
    z = f.z - s.z;
  return {
    x: x * cos - z * sin,
    z: x * sin + z * cos,
    yaw: angle(f.yaw - s.yaw),
    lift: f.lift,
  };
}
const onSurface = (s) =>
  s.vy === 0 && Math.abs(s.y - sand(s.x, s.z, s.level)) < 1e-6;
function tick(s, stride, ...keys) {
  simulate(s, dt, { down: (key) => keys.includes(key), tap: () => false });
  const grounded = onSurface(s);
  return stride.advance(
    s,
    grounded,
    grounded && keys.includes("ShiftLeft"),
    dt,
  );
}

test("spawn and idle have two stable contacts, no impact or breathing steps", () => {
  const s = create(),
    stride = new Stride();
  Object.assign(s, { x: -31, z: 24, yaw: 1.9 });
  s.y = sand(s.x, s.z, s.level);
  const pose = stride.advance(s, true, false, dt);
  assert.deepEqual(
    pose.feet.map((f) => f.side),
    [-1, 1],
  );
  assert.equal(pose.strikes.length, 0);
  for (const f of pose.feet) {
    const p = local(s, f);
    assert.ok(
      f.planted &&
        Math.abs(p.x - 0.145 * f.side) < 1e-10 &&
        Math.abs(p.z) < 1e-10,
    );
    assert.equal(f.lift, 0);
  }
  const start = structuredClone(pose);
  for (let i = 0; i < 120; i++) assert.equal(tick(s, stride), pose);
  assert.deepEqual(pose, start);
});

// Sample the returned pose *before* the next advance reuses it.
function checkFrame(s, pose, prev) {
  const feet = pose.feet.map((f) => ({ ...f, local: local(s, f) }));
  assert.ok(pose.phase >= prev.phase && pose.phase - prev.phase < 0.65);
  for (const [j, f] of feet.entries()) {
    const old = prev.feet[j],
      q = f.local;
    assert.ok(q.x * f.side > 0.045 && q.x * f.side < 0.32);
    assert.ok(Math.abs(q.z) <= 0.48);
    assert.ok(f.lift >= 0 && f.lift < 0.32);
    assert.ok(
      distance(q, old.local) < Math.max(0.2, pose.speed * dt + 0.015),
      `sole jumped ${distance(q, old.local)} m`,
    );
    assert.ok(Math.abs(f.lift - old.lift) < 0.09);
    assert.ok(Math.abs(angle(f.yaw - old.yaw)) < 0.22);
    if (f.planted) {
      assert.equal(f.lift, 0);
      if (old.planted) {
        assert.equal(distance(f, old), 0);
        assert.equal(f.yaw, old.yaw);
      }
    }
  }
  for (const hit of pose.strikes) {
    const j = hit.side === -1 ? 0 : 1;
    const { x, z, side, yaw, planted } = feet[j];
    assert.ok(!prev.feet[j].planted && planted);
    assert.deepEqual(hit, {
      x,
      z,
      side,
      yaw,
      kind: prev.grounded ? "step" : "land",
    });
  }
  return { feet, phase: pose.phase, grounded: pose.grounded };
}
function start(s, stride) {
  const pose = stride.advance(s, true, false, dt);
  return {
    phase: pose.phase,
    grounded: true,
    feet: pose.feet.map((f) => ({ ...f, local: local(s, f) })),
  };
}

test("run alternates world-locked stances and swing; one full arm cycle per two steps", () => {
  const s = create(),
    stride = new Stride(),
    hits = [];
  let prev = start(s, stride),
    locked = 0,
    flight = 0,
    peak = 0;
  for (let i = 0; i < 220; i++) {
    const p = tick(s, stride, "KeyW");
    assert.ok(p.grounded && !p.surfing);
    assert.ok(Math.abs(p.speed - s.speed) < 1e-8);
    if (i > 75) {
      if (p.feet.every((f) => !f.planted)) flight++;
      for (const [j, f] of p.feet.entries()) {
        if (f.planted && prev.feet[j].planted) locked++;
        if (!f.planted) peak = Math.max(peak, f.lift);
        if (!prev.feet[j].planted && f.planted)
          assert.equal(p.strikes.length, 1);
      }
      for (const hit of p.strikes) {
        const beat = Math.floor(p.phase / Math.PI);
        assert.equal(hit.side, beat % 2 ? 1 : -1);
        const last = hits.at(-1);
        if (last) {
          assert.equal(last.beat + 1, beat);
          const spacing = hit.z - last.hit.z;
          assert.ok(spacing >= 1.1 && spacing <= 1.5, `step ${spacing} m`);
        }
        hits.push({ hit, beat });
      }
    }
    prev = checkFrame(s, p, prev);
  }
  assert.ok(hits.length >= 11 && locked > 35 && flight > 15 && peak > 0.13);
  assert.equal(new Set(hits.map((h) => h.hit)).size, hits.length);
});

test("real flight tucks both feet and lands both exactly once, even when resuming travel", () => {
  const s = create(),
    stride = new Stride();
  let prev = start(s, stride),
    landings = 0,
    air = 0;
  for (let i = 0; i < 330; i++) {
    const p = tick(
      s,
      stride,
      ...(i < 65 ? ["KeyW"] : i < 155 ? ["Space", "KeyA"] : []),
    );
    const grounded = onSurface(s);
    assert.equal(p.grounded, grounded);
    if (!grounded) {
      air++;
      assert.deepEqual(p.strikes, []);
      assert.ok(p.feet.every((f) => !f.planted && f.lift > 0));
      if (s.vy > 3 && air > 15) assert.ok(p.feet.every((f) => f.lift > 0.065));
    } else if (!prev.grounded) {
      landings++;
      assert.deepEqual(
        p.strikes.map((h) => h.kind),
        ["land", "land"],
      );
      assert.deepEqual(
        p.strikes.map((h) => h.side),
        [-1, 1],
      );
    } else assert.ok(p.strikes.every((h) => h.kind === "step"));
    prev = checkFrame(s, p, prev);
  }
  assert.ok(air > 120);
  assert.equal(landings, 1);
});

test("surf glides in a braced stance without printing, including air-to-slide", () => {
  const s = create(),
    stride = new Stride();
  let prev = start(s, stride),
    slides = 0,
    airToSurf = 0;
  for (let i = 0; i < 330; i++) {
    // A natural walkable descent must not generate a false airborne phase.
    // Launch from the slide deliberately and keep Shift held on touchdown.
    const p = tick(
      s,
      stride,
      i < 90 ? "KeyW" : "ShiftLeft",
      i >= 155 && i < 174 ? "Space" : "",
    );
    if (i >= 90) {
      assert.deepEqual(p.strikes, []);
      assert.ok(p.feet.every((f) => !f.planted));
      if (p.grounded) {
        if (!prev.grounded) airToSurf++;
        assert.ok(p.surfing);
        if (i > 110 && i < 150) {
          const [a, b] = p.feet.map((f) => local(s, f));
          assert.ok(Math.abs(a.z - b.z) > 0.25 && a.lift + b.lift < 0.01);
          slides++;
        }
      }
    }
    prev = checkFrame(s, p, prev);
  }
  assert.ok(slides > 30);
  assert.equal(airToSurf, 1);
  assert.ok(
    !tick(s, stride).strikes.some((h) => h.kind === "land") || !prev.grounded,
  );
});

test("settled walking has shorter steps than a run, and braking settles without foot creep", () => {
  const s = create(),
    stride = new Stride(),
    walk = [];
  let prev = start(s, stride);
  for (let i = 0; i < 600; i++) {
    const p = tick(s, stride, i < 245 && i % 4 === 0 ? "KeyW" : "");
    if (i > 75 && i < 245) walk.push(...p.strikes);
    if (i >= 450) {
      assert.equal(p.phase, prev.phase);
      assert.ok(p.feet.every((f) => f.planted));
      assert.equal(p.strikes.length, 0);
    }
    prev = checkFrame(s, p, prev);
  }
  assert.ok(walk.length >= 6);
  for (let i = 1; i < walk.length; i++) {
    const spacing = walk[i].z - walk[i - 1].z;
    assert.ok(spacing > 0.4 && spacing < 0.8);
  }
});

test("turn through the yaw seam, brake, reverse uphill and pivot in place", () => {
  const s = create(),
    stride = new Stride();
  let prev = start(s, stride),
    reverse = 0,
    pivot = 0;
  for (let i = 0; i < 680; i++) {
    const keys =
      i < 170
        ? ["KeyW"]
        : i < 205
          ? []
          : i < 350
            ? ["KeyS"]
            : i < 485
              ? []
              : ["KeyD"];
    const p = tick(s, stride, ...keys);
    if (i > 240 && i < 350) {
      for (const h of p.strikes) {
        assert.ok(local(s, h).z < 0);
        reverse++;
      }
    }
    if (i > 500) {
      pivot += p.strikes.length;
      for (const f of p.feet) assert.ok(Math.abs(local(s, f).yaw) < 0.65);
    }
    prev = checkFrame(s, p, prev);
  }
  assert.ok(reverse >= 6 && pivot >= 8 && s.yaw < 0);
});

test("slide releases at different phases do not snap to the next heel or double-strike", () => {
  for (let startSurf = 45; startSurf <= 70; startSurf++) {
    const s = create(),
      stride = new Stride();
    let prev = start(s, stride);
    for (let i = 0; i < 170; i++) {
      const p = tick(
        s,
        stride,
        i >= startSurf && i < startSurf + 55 ? "ShiftLeft" : "KeyW",
      );
      if (i === startSurf + 55) assert.deepEqual(p.strikes, []);
      prev = checkFrame(s, p, prev);
    }
  }
});

test("at a diagonal map boundary use actual horizontal travel, not the motor speed", () => {
  const s = create(),
    stride = new Stride();
  Object.assign(s, { yaw: 2.55, x: 8, z: -40 });
  s.y = sand(s.x, s.z, s.level);
  let prev = start(s, stride);
  for (let i = 0; i < 100; i++) {
    const p = tick(s, stride, "KeyW");
    prev = checkFrame(s, p, prev);
  }
  assert.ok(s.x > 11 && s.z === -40);
});

test("hard stops at the gate and direct reversals stay continuous through a whole stride", () => {
  for (const gate of [true, false]) {
    for (let brake = 120; brake < 145; brake++) {
      const s = create(),
        stride = new Stride();
      let prev = start(s, stride);
      for (let i = 0; i < brake + 95; i++) {
        if (i === brake && gate) {
          // The gate freezes travel immediately instead of coasting.
          s.index = s.glyphs.length;
          s.gate.z = s.z + 2;
        }
        const p = tick(s, stride, i < brake ? "KeyW" : "KeyS");
        prev = checkFrame(s, p, prev);
      }
      if (gate) assert.ok(s.echo === 0 && prev.feet.every((f) => f.planted));
      else assert.ok(s.speed < -3);
    }
  }
});

test("level changes and teleporting out of flight discard stale landings and anchors", () => {
  const s = create(),
    stride = new Stride();
  start(s, stride);
  for (let i = 0; i < 60; i++) tick(s, stride, "Space");
  s.z += 48;
  s.y = sand(s.x, s.z, s.level);
  assert.deepEqual(
    stride.advance(s, true, false, dt),
    new Stride().advance(s, true, false, dt),
  );
  // Complete the last tone of the real gate right at the new level's origin.
  Object.assign(s, { x: 0, z: 0, echo: s.song.length - 1 });
  stride.advance(s, false, false, dt);
  simulate(s, dt, { tap: () => false, action: `tone${s.song.at(-1)}` });
  assert.equal(s.level, 1);
  assert.deepEqual(
    stride.advance(s, true, false, dt),
    new Stride().advance(s, true, false, dt),
  );
});

test("downhill bounds and turning runs land on the exact ground edge, not the next stride", () => {
  for (const turn of ["", "KeyA", "KeyD"]) {
    const s = create(),
      stride = new Stride();
    let prev = start(s, stride),
      landings = 0;
    for (let i = 0; i < 600; i++) {
      // Two real bounds. Merely running over the crest no longer launches
      // the actor; both before and after each flight there must be no more.
      const launch = (i >= 95 && i < 124) || (i >= 362 && i < 391);
      const p = tick(s, stride, "KeyW", turn, launch ? "Space" : "");
      if (!p.grounded) assert.equal(p.strikes.length, 0);
      if (p.grounded && !prev.grounded) {
        landings++;
        assert.deepEqual(
          p.strikes.map((h) => h.kind),
          ["land", "land"],
        );
      }
      prev = checkFrame(s, p, prev);
    }
    assert.equal(landings, 2, turn);
  }
});

test("a slow shuffle along a boundary still releases a boot before it crosses lanes", () => {
  const s = create(),
    stride = new Stride();
  Object.assign(s, { yaw: Math.PI - 0.012, x: 8, z: -40 });
  s.y = sand(s.x, s.z, s.level);
  let prev = start(s, stride),
    steps = 0;
  for (let i = 0; i < 320; i++) {
    const p = tick(s, stride, "KeyW");
    assert.ok(p.speed < 0.16);
    steps += p.strikes.length;
    prev = checkFrame(s, p, prev);
  }
  assert.ok(steps > 1);
});
