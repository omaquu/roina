import test from "node:test";
import assert from "node:assert/strict";
import { Box3, PerspectiveCamera, Raycaster, Triangle, Vector3 } from "three";
import { Tape } from "../engine/lab/session.js";
import { motion } from "../src/lab/trials/motion.js";
import { DuneTracks } from "../src/games/dune/tracks.js";
import { DuneCamera } from "../src/games/dune/camera.js";
import { makeObservatory } from "../src/games/dune/observatory.js";
import { create, sand } from "../src/games/dune/sim.js";
import { disposeTree } from "../src/core/BaseGame.js";

test("split observatory: a clear chase lane under raised arc tips in all nine realms", () => {
  const o = makeObservatory(),
    s = create();
  for (let k = 0; k < 9; k++) {
    s.level = k;
    s.time = k * 147;
    o.follow(s);
    o.root.updateMatrixWorld();
    const a = new Box3().setFromObject(
      o.root.getObjectByName("West dial"),
      true,
    );
    const b = new Box3().setFromObject(
      o.root.getObjectByName("East dial"),
      true,
    );
    assert.ok(a.max.x < -3 && b.min.x > 3);
    assert.ok(a.max.y - sand(0, 58, k) > 15);
    assert.ok(b.max.y - sand(0, 58, k) > 15);
    assert.ok(a.min.z > -72 && a.max.z < -45);
    // Test whole triangles against a conservative box, not just vertices
    // at the two ends of a slanted face. Pad the half-metre sand grid.
    const box = new Box3().setFromObject(o.root, true);
    let high = -Infinity;
    for (let x = -12.5; x <= 12.5; x += 0.5)
      for (let z = Math.floor(-box.max.z); z <= Math.ceil(-box.min.z); z += 0.5)
        high = Math.max(high, sand(x, z, k));
    box.min.x = -12.5;
    box.max.x = 12.5;
    box.max.y = high + 11;
    const tri = new Triangle();
    o.root.traverse((m) => {
      if (!m.isMesh) return;
      const p = m.geometry.attributes.position;
      for (let i = 0; i < p.count; i += 3) {
        tri.a.fromBufferAttribute(p, i).applyMatrix4(m.matrixWorld);
        tri.b.fromBufferAttribute(p, i + 1).applyMatrix4(m.matrixWorld);
        tri.c.fromBufferAttribute(p, i + 2).applyMatrix4(m.matrixWorld);
        assert.ok(
          !box.intersectsTriangle(tri),
          `lane intrusion in realm ${k}, face ${i / 3}`,
        );
      }
    });
    assert.ok(
      a.max.x > -12.5 && b.min.x < 12.5,
      "keep both tips over the lane",
    );
  }
  disposeTree(o.root);
});

test("both flanks carry stone from below the local slope to the dial", () => {
  const o = makeObservatory(),
    s = create(),
    ray = new Raycaster();
  for (let k = 0; k < 9; k++) {
    s.level = k;
    o.follow(s);
    o.root.updateMatrixWorld();
    for (const pier of o.root.children) {
      const sign = pier.scale.x;
      const foot = pier.getObjectByName("Meridian footing");
      const p = foot.geometry.attributes.position,
        v = new Vector3();
      // Check the whole bottom perimeter, not just its deepest vertex.
      foot.geometry.computeBoundingBox();
      const low = foot.geometry.boundingBox.min.y;
      for (let i = 0; i < p.count; i++) {
        if (p.getY(i) > low + 2) continue;
        v.fromBufferAttribute(p, i).applyMatrix4(foot.matrixWorld);
        assert.ok(v.y < sand(v.x, -v.z, k) - 1, `exposed toe in realm ${k}`);
      }
      for (const z of [58, 60, 61.5]) {
        const ground = sand(19 * sign, z, k);
        for (let y = ground - 1; y <= o.root.position.y; y += 0.5) {
          ray.set(new Vector3(0, y, -z), new Vector3(sign, 0, 0));
          ray.far = 20;
          assert.ok(
            ray.intersectObject(foot).length,
            `gap: ${k}, side ${sign}, y ${y}, z ${z}`,
          );
        }
      }
    }
  }
  disposeTree(o.root);
});

test("the stone stays fixed and the moving graduations stay seated", () => {
  const o = makeObservatory(),
    s = create();
  o.follow(s);
  o.root.updateMatrixWorld();
  const ray = new Raycaster(),
    center = new Vector3(),
    vertex = new Vector3();
  for (const pier of o.root.children) {
    const foot = pier.getObjectByName("Meridian footing"),
      rim = pier.getObjectByName("Carved scale bed"),
      brass = pier.getObjectByName("Brass and turquoise");
    const base = foot.matrixWorld.clone(),
      bed = rim.matrixWorld.clone();
    // Sample the outer seat of every carved sector, including the two ends.
    ray.ray.direction.set(0, 0, -1);
    ray.far = 4.5;
    for (let j = 0; j < 24; j++) {
      const angle = (j - 8.5) * 0.07;
      ray.ray.origin
        .set(19.35 * Math.cos(angle), 19.35 * Math.sin(angle), 1.6)
        .applyMatrix4(bed);
      assert.ok(ray.intersectObject(foot).length, `unsupported sector ${j}`);
    }
    for (const time of [0, 3.4, 6.8, 10.2]) {
      s.time = time;
      o.follow(s);
      o.root.updateMatrixWorld();
      assert.ok(base.equals(foot.matrixWorld) && bed.equals(rim.matrixWorld));
      const p = brass.geometry.attributes.position;
      for (let i = 0; i < p.count; i += 60) {
        // Front centre to rear face of the actual relief, not an infinite ray.
        center.set(0, 0, 0);
        for (let j = 0; j < 6; j++)
          center.add(vertex.fromBufferAttribute(p, i + j));
        ray.ray.origin
          .copy(center)
          .divideScalar(6)
          .applyMatrix4(brass.matrixWorld);
        ray.far = p.getZ(i) - p.getZ(i + 6);
        assert.ok(
          ray.intersectObject(rim).length,
          `floating graduation ${i / 60}`,
        );
      }
    }
  }
  disposeTree(o.root);
});

for (const [label, segments] of [
  [
    "W → Shift",
    [
      { ticks: 152, keys: ["KeyW"] },
      { ticks: 400, keys: ["ShiftLeft"] },
    ],
  ],
  ["Lab demo", motion.dune.demo],
])
  test(`${label}: the sliding camera clears the stone and sees feet and shoulders`, () => {
    const o = makeObservatory(),
      s = create(),
      tracks = new DuneTracks(s, null),
      tape = new Tape(segments);
    const camera = new PerspectiveCamera(55, 1366 / 768, 0.06, 900),
      lens = new DuneCamera(camera),
      ray = new Raycaster(),
      direction = new Vector3();
    let crossing = 0,
      sweep = 0;
    for (let j = 0; j < tape.length; j++) {
      const i = tape.next();
      if (i.tap("KeyC")) lens.next();
      tracks.step(1 / 60, i);
      lens.follow(s, 1 / 60);
      if (s.z < 47 || s.z > 76) continue;
      crossing++;
      sweep = Math.max(sweep, camera.position.x);
      o.follow(s);
      o.root.updateMatrixWorld();
      // The old east wall could graze the boom from above without ever
      // blocking the direct sightline to the player.
      ray.set(camera.position, direction.set(0, 1, 0));
      ray.far = 4;
      assert.equal(
        ray.intersectObject(o.root).length,
        0,
        `overhead at tick ${j}`,
      );
      ray.set(camera.position, direction.set(1, 0, 0));
      ray.far = 3;
      assert.equal(
        ray.intersectObject(o.root).length,
        0,
        `east wall at tick ${j}`,
      );
      for (const height of [0.1, 1.55]) {
        direction.set(s.x, s.y + height, -s.z).sub(camera.position);
        ray.far = direction.length();
        ray.set(camera.position, direction.normalize());
        assert.equal(
          ray.intersectObject(o.root).length,
          0,
          `height ${height}, tick ${j}`,
        );
      }
    }
    assert.ok(crossing > 100 && sweep > 7 && s.z > 76);
    disposeTree(o.root);
  });

test("stone faces, brass and markings have finite geometry, no degenerate triangles or per-draw copies", () => {
  const o = makeObservatory(),
    s = create();
  o.follow(s);
  const a = new Vector3(),
    b = new Vector3(),
    c = new Vector3();
  let count = 0,
    triangles = 0,
    disposed = 0;
  const geos = new Set();
  o.root.traverse((m) => {
    if (!m.isMesh) return;
    assert.ok(m.material.isMeshStandardMaterial);
    count++;
    if (geos.has(m.geometry)) return;
    geos.add(m.geometry);
    m.geometry.addEventListener("dispose", () => disposed++);
    const { position: p, normal: n } = m.geometry.attributes;
    assert.equal(p.count, n.count);
    assert.equal(p.count % 3, 0);
    triangles += p.count / 3;
    // Each relief solid has 10 quads: its two gallery-facing triangles
    // must not be culled when looking at the dial from the approach.
    if (m.name !== "Meridian footing")
      for (let i = 0; i < p.count; i += 60) {
        assert.ok(
          n.getZ(i) > 0.99 && n.getZ(i + 3) > 0.99,
          `reversed relief ${i}`,
        );
      }
    for (let i = 0; i < p.count; i += 3) {
      a.fromBufferAttribute(p, i);
      b.fromBufferAttribute(p, i + 1);
      c.fromBufferAttribute(p, i + 2);
      assert.ok(b.sub(a).cross(c.sub(a)).lengthSq() > 1e-14);
      assert.ok(Math.abs(a.fromBufferAttribute(n, i).length() - 1) < 1e-5);
    }
  });
  assert.ok(
    count >= 4 && count <= 6 && triangles > 2000 && triangles < 8000,
    `${count}/${triangles}`,
  );
  const old = o.root.getObjectByName("East dial").position.clone();
  s.time += 1;
  o.follow(s);
  assert.ok(
    o.root.getObjectByName("East dial").position.distanceTo(old) > 0.001,
  );
  disposeTree(o.root);
  assert.equal(disposed, geos.size);
});
