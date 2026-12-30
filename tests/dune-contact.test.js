import test from "node:test";
import assert from "node:assert/strict";
import { DuneContact } from "../src/games/dune/contact.js";

// A world-locked sole under a translated yawing actor, away from world zero.
function pose(yaw, grounded = true) {
  const s = { x: -42, z: 511, y: 3, yaw, speed: 5, time: 1, capacity: 4 };
  const surface = (x, z) => 3 + 0.25 * (x + 42) - 0.17 * (z - 511);
  const feet = [-1, 1].map((side) => ({
    x: s.x + side * 0.145 * Math.cos(yaw) + 0.22 * Math.sin(yaw),
    z: s.z - side * 0.145 * Math.sin(yaw) + 0.22 * Math.cos(yaw),
    side,
    planted: side === -1 && grounded,
    lift: side === -1 ? 0 : 0.13,
    yaw: yaw - 0.06,
  }));
  const step = { feet, phase: 0.7, grounded, surfing: false };
  const contact = new DuneContact();
  return { s, feet, step, contact, surface };
}
test("contact rotates planted soles and swing clearance into local -Z; no swapped axes or inverted gradients", () => {
  for (const angle of [0, 0.83, -1.2, Math.PI, 4.2]) {
    const { s, feet, step, contact, surface } = pose(angle);
    const p = contact.pose(s, step, surface);
    for (const [j, f] of p.feet.entries()) {
      const ref = feet[j];
      assert.ok(Math.abs(f.x - ref.side * 0.145) < 1e-8);
      assert.ok(Math.abs(f.z + 0.22) < 1e-8);
      assert.ok(Math.abs(s.y + f.y - ref.lift - surface(ref.x, ref.z)) < 1e-8);
      assert.ok(Math.abs(f.yaw - 0.06) < 1e-8);
      const slope = 0.25 * Math.sin(ref.yaw) - 0.17 * Math.cos(ref.yaw);
      assert.ok(Math.abs(Math.tan(f.pitch) - slope) < 0.00001);
      const along = 0.25 * Math.cos(ref.yaw) + 0.17 * Math.sin(ref.yaw);
      assert.ok(
        Math.abs(Math.tan(f.roll) / Math.cos(f.pitch) - along) < 0.00001,
      );
      assert.equal(f.planted, ref.planted);
    }
  }
});
test("flight releases foot IK; steep normals are limited, pose buffers reused", () => {
  const { s, step, contact, surface } = pose(0.8, false);
  s.y += 11;
  const airborne = contact.pose(s, step, surface);
  assert.ok(airborne.feet.every((f) => Math.abs(f.y) < 0.6 && !f.planted));
  const f = airborne.feet[0];
  step.grounded = true;
  s.y = 3;
  const p = contact.pose(
    s,
    step,
    (x, z) => surface(x, z) + 3 * Math.sin((x + z) * 14),
  );
  assert.equal(f, p.feet[0]);
  for (const foot of p.feet)
    assert.ok(
      Math.max(Math.abs(foot.pitch), Math.abs(foot.roll)) <= Math.PI / 6 + 1e-8,
    );
});
