import test from "node:test";
import assert from "node:assert/strict";
import { PerspectiveCamera, Vector3 } from "three";
import { sand, create } from "../src/games/dune/sim.js";
import { DuneCamera } from "../src/games/dune/camera.js";

const dt = 1 / 60;
const make = (aspect = 16 / 9, reduced = false) => {
  const camera = new PerspectiveCamera(55, aspect, 0.06, 900);
  return { camera, rig: new DuneCamera(camera, reduced) };
};
function check(p, desc, limit = 1) {
  for (const a of ["x", "y", "z"])
    assert.ok(
      Number.isFinite(p[a]) && Math.abs(p[a]) <= limit,
      `${desc} ${a}=${p[a]}`,
    );
}
test("all realms: shoulders and boots stay framed in travel shots; the close view sees the sand under a trailing foot", () => {
  for (const aspect of [0.46, 1.2, 2.38]) {
    const { rig, camera } = make(aspect);
    const s = create();
    for (let k = 0; k < 9; k++)
      for (let j = 0; j < 12; j++) {
        Object.assign(s, {
          level: k,
          x: 130 * Math.sin(1.33 * j),
          z: 135 * j,
          yaw: j * 0.762,
          speed: Math.sin(j) * 13,
        });
        s.y = sand(s.x, s.z, k);
        for (let id = 0; id < 4; id++) {
          rig.set(id);
          rig.follow(s, 0);
          camera.updateMatrixWorld();
          const p = camera.position;
          assert.ok(p.y - sand(p.x, -p.z, k) > 0.37, `view ${id} in sand`);
          const proj = (x, y, z) => new Vector3(x, y, -z).project(camera);
          if (id === 1) {
            for (const side of [-0.16, 0.16]) {
              const x = s.x - 1.42 * Math.sin(s.yaw) + side * Math.cos(s.yaw),
                z = s.z - 1.42 * Math.cos(s.yaw) - side * Math.sin(s.yaw);
              check(proj(x, sand(x, z, k), z), `close at ${k}/${j}`);
            }
          } else {
            for (const y of [0.04, 1.95])
              check(proj(s.x, s.y + y, s.z), `shot ${id} at ${k}/${j}`);
          }
        }
      }
  }
});
function project(s, camera, distance, height = 0, right = 0) {
  const u = Math.sin(s.yaw),
    v = Math.cos(s.yaw);
  const x = s.x + distance * u + right * v,
    z = s.z + distance * v - right * u;
  return new Vector3(x, sand(x, z, s.level) + height, -z).project(camera);
}

function checkRide(s, camera) {
  camera.updateMatrixWorld();
  assert.equal(camera.fov, 55);
  assert.equal(camera.zoom, 1);
  const p = camera.position;
  assert.ok(p.y - sand(p.x, -p.z, s.level) > 0.5);
  for (let j = 1; j < 20; j++) {
    const t = j / 20;
    assert.ok(
      s.y + (p.y - s.y) * t >
        sand(s.x + (p.x - s.x) * t, s.z - (p.z + s.z) * t, s.level),
      "ridge hides boots",
    );
  }
  const feet = project(s, camera, 0),
    head = project(s, camera, 0, 1.95);
  check(feet, "boots");
  check(head, "head");
  assert.ok(head.y - feet.y > 0.25, "rider below 12.5% screen height");
  assert.ok(
    project(s, camera, 0, 0, 0.4).x > feet.x,
    "right must remain screen right",
  );
  return feet;
}

test("Follow opens smoothly over the crest and shows both wake and runout at 60 Hz", () => {
  for (const aspect of [16 / 9, 1, 0.46]) {
    const { camera, rig } = make(aspect);
    const s = { ...create(), z: 15, speed: 7, steer: 0 };
    s.y = sand(0, s.z, 0);
    rig.follow(s, 0);
    const prev = camera.position.clone(),
      rotation = camera.quaternion.clone();
    for (let tick = 1; s.z < 100; tick++) {
      s.surfing = true;
      s.glide = Math.min(1, tick / 48);
      s.speed = Math.min(19, s.speed + 3 * dt);
      s.z += s.speed * dt;
      s.y = sand(0, s.z, 0);
      s.grade = sand(0, s.z + 1, 0) - s.y;
      rig.follow(s, dt);
      const p = camera.position,
        feet = checkRide(s, camera);
      assert.ok(p.distanceTo(prev) < 0.5, `eye jump at ${tick}`);
      assert.ok(
        rotation.angleTo(camera.quaternion) < 0.026,
        `pitch or pan jump at ${tick}`,
      );
      prev.copy(p);
      rotation.copy(camera.quaternion);
      if (s.z < 45) continue;
      assert.ok(Math.hypot(p.x, p.z + s.z) > 7.5, "dolly back");
      const wake = project(s, camera, -4),
        runout = project(s, camera, 16);
      check(wake, "wake");
      check(runout, "runout");
      assert.ok(
        wake.x < feet.x && feet.x < runout.x,
        "travel reads left to right",
      );
      if (aspect > 1) {
        assert.ok(
          p.x > 5.5 && feet.x < -0.15,
          "three-quarter side with lead room",
        );
        assert.ok(runout.x - wake.x > 0.85, "wake separated from runout");
      }
    }
  }
});
test("Follow carries heading across wrapped carves and levels out on release at 60 Hz", () => {
  // The first arc descends; the second pushes back into a steep bank.
  for (const z of [250, 190])
    for (const aspect of [16 / 9, 0.46])
      for (const sign of [-1, 1]) {
        const { camera, rig } = make(aspect);
        const s = {
          ...create(),
          z,
          yaw: sign * (Math.PI - 0.8),
          speed: 16,
          surfing: true,
          glide: 1,
          steer: 0,
        };
        s.y = sand(s.x, s.z, 0);
        rig.follow(s, 0);
        const p = camera.position,
          old = p.clone();
        const orbit = () => Math.atan2(s.x - p.x, s.z + p.z) - s.yaw;
        const straight = orbit();
        const path = [];
        for (let tick = 0; tick < 180; tick++) {
          s.steer = tick < 90 ? sign : 0;
          const yaw = s.yaw + s.steer * 1.1 * dt;
          s.yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
          s.x += s.speed * dt * Math.sin(s.yaw);
          s.z += s.speed * dt * Math.cos(s.yaw);
          s.y = sand(s.x, s.z, 0);
          s.grade = sand(s.x + Math.sin(s.yaw), s.z + Math.cos(s.yaw), 0) - s.y;
          rig.follow(s, dt);
          checkRide(s, camera);
          path.push(new Vector3(s.x, s.y, -s.z));
          if (tick >= 11) check(path[tick - 11].project(camera), "carved wake");
          check(project(s, camera, 12), "turn exit");
          assert.ok(p.distanceTo(old) < 0.56, `eye jump on turn ${tick}`);
          old.copy(p);
          const bank = new Vector3(1, 0, 0).applyQuaternion(
            camera.quaternion,
          ).y;
          const lag = sign * Math.sin(straight - orbit());
          assert.ok(Math.abs(bank) < 0.05 && Math.abs(lag) < 0.2);
          if (tick === 90) {
            assert.ok(
              -sign * bank > 0.015,
              "bank should carry through release",
            );
            assert.ok(lag > 0.05, "heading should trail the carve");
          }
          if (tick === 179) assert.ok(Math.abs(bank) + Math.abs(lag) < 0.001);
        }
      }
});
test("switching camera or wrapping yaw keeps the eye outside the traveller and above the dune, including during flight", () => {
  const { rig, camera } = make();
  const s = create();
  rig.follow(s, 0);
  const old = camera.position.clone();
  for (let tick = 0; tick < 600; tick++) {
    if (tick % 107 === 0) rig.next();
    s.yaw = Math.atan2(Math.sin(tick * 0.032), Math.cos(tick * 0.032));
    s.z += 0.12 * Math.cos(s.yaw);
    s.x += 0.12 * Math.sin(s.yaw);
    s.y = sand(s.x, s.z, 0) + Math.max(0, Math.sin(0.016 * tick)) * 6;
    rig.follow(s, dt);
    const p = camera.position;
    assert.ok(p.distanceTo(old) < 1.9, `jump ${tick}: ${p.distanceTo(old)}`);
    assert.ok(Math.hypot(p.x - s.x, -p.z - s.z) > 1.8);
    assert.ok(p.y - sand(p.x, -p.z, 0) > 0.37);
    old.copy(p);
  }
});
test("surf data leaves reduced motion, stationary Follow and inspection shots unchanged", () => {
  const surf = { surfing: true, glide: 1, grade: -0.55, steer: 1 };
  for (const [index, reduced, speed] of [
    [0, true, 18],
    [0, false, 0],
    [1, false, 18],
    [2, false, 18],
    [3, false, 18],
  ]) {
    const normal = make(1.7, reduced),
      active = make(1.7, reduced);
    normal.rig.set(index);
    active.rig.set(index);
    const s = { ...create(), speed };
    for (let tick = 0; tick < 30; tick++) {
      s.yaw += dt;
      normal.rig.follow(s, dt);
      active.rig.follow({ ...s, ...surf }, dt);
      assert.deepEqual(
        active.camera.position.toArray(),
        normal.camera.position.toArray(),
      );
      assert.deepEqual(
        active.camera.quaternion.toArray(),
        normal.camera.quaternion.toArray(),
      );
    }
  }
});
test("less motion snaps on change and a realm transition never inherits a camera orbit", () => {
  const { rig, camera } = make(1.6, true);
  const s = create();
  rig.follow(s, 0);
  rig.next();
  rig.follow(s, dt);
  const p = camera.position.clone();
  rig.follow(s, 0);
  assert.ok(camera.position.distanceTo(p) < 1e-8);
  s.level++;
  s.y = sand(0, 0, s.level);
  rig.follow(s, dt);
  const reference = make(1.6);
  reference.rig.set(1);
  reference.rig.follow(s, 0);
  assert.ok(camera.position.distanceTo(reference.camera.position) < 1e-8);
  assert.throws(() => rig.set(-1));
  assert.throws(() => rig.set(4));
});
