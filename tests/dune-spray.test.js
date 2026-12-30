import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { disposeTree } from "../src/core/BaseGame.js";
import { sand } from "../src/games/dune/sim.js";
import { makeSpray } from "../src/games/dune/spray.js";

const dt = 1 / 60;
const flat = () => 0;

// Read the actual world-space pose submitted to Three, not a parallel debug state.
function grains(spray) {
  const mesh = spray.root.children.find((o) => o.isInstancedMesh);
  return Array.from({ length: mesh.count }, (_, i) => {
    const matrix = new T.Matrix4();
    mesh.getMatrixAt(i, matrix);
    assert.ok(matrix.elements.every(Number.isFinite));
    return new T.Vector3().setFromMatrixPosition(matrix);
  });
}

function mean(points, key) {
  return points.reduce((sum, p) => sum + p[key], 0) / points.length;
}

test("boot contact emits at world x,y,-z and kicks opposite signed travel", () => {
  const spray = makeSpray();
  assert.ok(spray.root.isGroup);
  spray.root.updateMatrix();
  assert.ok(spray.root.matrix.equals(new T.Matrix4()));
  for (const [yaw, speed, axis, sign] of [
    [0, 7, "z", 1],
    [Math.PI / 2, 7, "x", -1],
    [0, -4, "z", -1],
  ]) {
    spray.clear();
    assert.equal(spray.count, 0);
    spray.emit(16, 2, 191, yaw, speed, "step");
    const birth = grains(spray);
    assert.ok(birth.length > 0);
    for (const p of birth)
      assert.ok(p.distanceTo(new T.Vector3(16, 2, -191)) < 0.18);
    for (let i = 0; i < 6; i++)
      spray.advance(dt, (x, z) => {
        assert.ok(Math.abs(x - 16) < 1 && Math.abs(z - 191) < 1);
        return 2;
      });
    const moved = grains(spray);
    assert.ok(sign * (mean(moved, axis) - mean(birth, axis)) > 0.035);
    assert.ok(mean(moved, "y") > mean(birth, "y"));
  }
});

test("close grains stay pale, varied and under 15 mm across their longest facet", () => {
  for (const reduced of [false, true]) {
    const spray = makeSpray(reduced);
    const [bits] = spray.root.children;
    const matrix = new T.Matrix4(),
      tint = new T.Color();
    bits.geometry.computeBoundingSphere();
    for (const kind of ["step", "land", "surf"]) {
      spray.clear();
      for (let i = 0; i < 6; i++) spray.emit(0, 0, i * 0.25, 0, 12, kind);
      const sizes = [];
      for (let i = 0; i < bits.count; i++) {
        bits.getMatrixAt(i, matrix);
        bits.getColorAt(i, tint);
        const mm =
          2000 *
          bits.geometry.boundingSphere.radius *
          matrix.getMaxScaleOnAxis();
        assert.ok(mm >= 3 && mm < 15, `${kind}: ${mm} mm`);
        assert.ok(tint.r > 0.8 && tint.g > 0.54 && tint.b > 0.2);
        sizes.push(mm);
      }
      assert.ok(Math.max(...sizes) - Math.min(...sizes) > 3);
    }
  }
});

test("only grounded grains pick up downhill motion, on both simulation axes", () => {
  function launch(height, y) {
    const spray = makeSpray();
    spray.emit(0, y, 0, 0, 0, "land");
    for (let i = 0; i < 40; i++) spray.advance(dt, height);
    return grains(spray);
  }
  const slope = (x, z) => 0.4 * x - 0.35 * z;
  assert.deepEqual(launch(slope, 5), launch(flat, 5));
  const level = launch(flat, 0);
  const hillside = launch(slope, 0);
  assert.ok(mean(hillside, "x") < mean(level, "x") - 0.1);
  assert.ok(mean(hillside, "z") < mean(level, "z") - 0.1);
  assert.ok(hillside.every((p) => Math.abs(p.y - slope(p.x, -p.z)) < 0.025));
});

test("land grains hop, settle, and fall free again when the bed drops", () => {
  const spray = makeSpray();
  spray.emit(0, 0, 0, 0, 5, "land");
  const birth = grains(spray);
  let prev = birth,
    hopped = false;
  for (let i = 0; i < 40; i++) {
    spray.advance(dt, flat);
    const current = grains(spray);
    for (let j = 0; j < birth.length; j++) {
      const p = current[j];
      assert.ok(p.y >= birth[j].y && p.y < 0.3);
      if (i > 0 && prev[j].y === birth[j].y && p.y > prev[j].y + 0.001)
        hopped = true;
    }
    prev = current;
  }
  assert.ok(hopped);
  spray.advance(dt, flat);
  assert.ok(grains(spray).every((p, j) => p.distanceTo(prev[j]) < 0.001));
  for (let i = 0; i < 4; i++) spray.advance(dt, () => -1);
  assert.ok(grains(spray).every((p) => p.y < 0 && p.y > -0.05));
});

test("grains never penetrate the actual Dune surface and eventually retire", () => {
  const spray = makeSpray();
  const floor = (x, z) => sand(x, z, 3);
  spray.emit(8, floor(8, 640), 640, 0.5, 13, "surf");
  let arc = 0;
  for (let i = 0; i < 90; i++) {
    spray.advance(dt, floor);
    for (const p of grains(spray)) {
      const h = p.y - floor(p.x, -p.z);
      assert.ok(h >= 0);
      arc = Math.max(arc, h);
    }
  }
  assert.ok(arc > 0.04 && arc < 0.7);
  assert.equal(spray.count, 0);
});

test("carve grains clear the uphill edge as well as the downhill one", () => {
  const spray = makeSpray();
  const slope = (x, z) => 0.3 * x - 0.5 * z;
  for (let i = 0; i < 10; i++) spray.emit(0, 0, 0, 0, 12, "surf");
  for (let i = 0; i < 9; i++) spray.advance(dt, slope);
  for (const sign of [-1, 1]) {
    const heights = grains(spray)
      .filter((p) => p.x * sign > 0.15)
      .map((p) => (p.y - slope(p.x, -p.z)) / Math.hypot(1, 0.3, 0.5));
    assert.ok(
      heights.filter((h) => h > 0.08).length > 10,
      `side ${sign}: ${heights.length} beyond the groove`,
    );
    assert.ok(Math.max(...heights) < 0.4);
  }
});

test("sunlit transparent wisps peel off the heel, spread and fade in place", () => {
  const spray = makeSpray();
  spray.emit(0, 0, 10, 0, 7, "step");
  const wisp = spray.root.children.find((o) => o.material.transparent);
  assert.ok(wisp?.material.isMeshLambertMaterial);
  assert.ok(wisp.receiveShadow && !wisp.material.depthWrite);
  const { position, color } = wisp.geometry.attributes;
  assert.equal(color.itemSize, 4);
  const size = () =>
    Math.hypot(
      position.getX(1) - position.getX(0),
      position.getZ(1) - position.getZ(0),
    );
  const width = size(),
    z = position.getZ(0);
  assert.ok(wisp.geometry.drawRange.count >= 12);
  assert.equal(
    spray.count,
    grains(spray).length + wisp.geometry.drawRange.count / 6,
  );
  for (let i = 0; i < 8; i++) spray.advance(dt, flat);
  const peak = color.getW(0);
  assert.ok(peak > 0.06 && peak < 0.6);
  assert.ok(size() > width && position.getZ(0) > z);
  spray.emit(100, 0, 100, Math.PI, 0, "land");
  for (let i = 0; i < 13; i++) spray.advance(dt, flat);
  assert.ok(Math.abs(position.getX(0)) < 2);
  assert.ok(color.getW(0) < peak);
  const mask = wisp.material.map.image.data;
  assert.ok(mask[3] === 0 && mask.some((v, i) => i % 4 === 3 && v > 150));
  for (let i = 0; i < 90; i++) spray.advance(dt, flat);
  assert.equal(wisp.geometry.drawRange.count, 0);
  assert.ok(!wisp.visible);
});

test("downhill fines rise clear of both ruts, sift back and never skate up a new bed", () => {
  const spray = makeSpray(),
    [, veil] = spray.root.children;
  const bed = (x, z) => 0.3 * x - 0.5 * z;
  const { position, color } = veil.geometry.attributes;
  const wisps = () =>
    Array.from({ length: veil.geometry.drawRange.count / 6 }, (_, i) => {
      const a = i * 4,
        b = a + 3;
      const x = (position.getX(a) + position.getX(b)) / 2;
      const y = (position.getY(a) + position.getY(b)) / 2;
      const z = -(position.getZ(a) + position.getZ(b)) / 2;
      return {
        x,
        h: (y - bed(x, z)) / Math.hypot(1, 0.3, 0.5),
        alpha: color.getW(a),
      };
    });
  spray.emit(0, 0, 0, 0, 12, "surf");
  spray.advance(dt, bed);
  assert.ok(wisps().every((p) => p.alpha < 0.08));
  for (let i = 1; i < 13; i++) spray.advance(dt, bed);
  const crest = wisps();
  for (const sign of [-1, 1])
    assert.ok(
      crest.some(
        (p) => p.x * sign > 0.22 && p.h > 0.14 && p.h < 0.5 && p.alpha > 0.1,
      ),
      JSON.stringify(crest),
    );
  for (let i = 13; i < 30; i++) spray.advance(dt, bed);
  const falling = wisps();
  assert.equal(falling.length, 2);
  for (const p of falling)
    assert.ok(p.h < crest.find((q) => q.x * p.x > 0).h && p.h > 0);
  spray.advance(dt, () => 2);
  assert.equal(veil.geometry.drawRange.count, 0);
  spray.advance(dt, bed);
  assert.ok(!veil.visible);
});

test("bursts reuse fixed buffers, cap both tiers, and clear reproduces the first spray", () => {
  for (const reduced of [false, true]) {
    const spray = makeSpray(reduced);
    const [bits, veil] = spray.root.children;
    const matrix = bits.instanceMatrix.array;
    const position = veil.geometry.attributes.position.array;
    const color = veil.geometry.attributes.color.array;
    const capacity = bits.instanceMatrix.count + position.length / 12;
    assert.ok(capacity <= (reduced ? 96 : 320));
    const snapshot = () => {
      spray.emit(3, 0, 20, 1, 7, "step");
      for (let j = 0; j < 4; j++) spray.advance(dt, flat);
      return [
        spray.count,
        matrix.slice(),
        position.slice(),
        color.slice(),
        bits.instanceColor.array.slice(),
      ];
    };
    const first = snapshot();
    assert.ok(first[0] > 0);
    spray.clear();
    spray.emit(0, 0, 0, 1, 7, "land");
    assert.ok(spray.count > first[0]);
    for (let i = 0; i < 180; i++) {
      spray.emit(i, 0, i, 0, 13, "surf");
      if (i % 2 === 0) spray.advance(dt, flat);
      assert.ok(spray.count <= capacity);
    }
    assert.equal(spray.count, capacity);
    assert.equal(bits.instanceMatrix.array, matrix);
    assert.equal(veil.geometry.attributes.position.array, position);
    assert.ok(grains(spray).some((p) => p.x > 178));
    assert.ok(position.every(Number.isFinite) && color.every(Number.isFinite));
    spray.clear();
    spray.clear();
    assert.ok(!bits.visible && !veil.visible && !spray.count);
    spray.advance(dt, () => assert.fail("empty spray sampled the terrain"));
    assert.deepEqual(snapshot(), first);
  }
});

test("non-contact signals do not synthesize footsteps", () => {
  const spray = makeSpray();
  for (const kind of ["idle", "flight", undefined])
    spray.emit(1, 2, 3, 0, 7, kind);
  assert.equal(spray.count, 0);
});

test("both lit batches and their shared mask are owned by the scene", () => {
  const spray = makeSpray();
  spray.emit(0, 0, 0, 0, 7, "step");
  const assets = new Set();
  let draws = 0;
  spray.root.traverse((o) => {
    if (!o.isMesh) return;
    draws +=
      o.material.transparent &&
      o.material.side === T.DoubleSide &&
      !o.material.forceSinglePass
        ? 2
        : 1;
    assets.add(o.geometry);
    assets.add(o.material);
    if (o.isInstancedMesh) assets.add(o);
    if (o.material.map) assets.add(o.material.map);
  });
  assert.ok(draws > 0 && draws <= 4);
  const released = new Set();
  for (const a of assets) a.addEventListener("dispose", () => released.add(a));
  disposeTree(spray.root);
  assert.equal(released.size, assets.size);
});

test("settled grains start rolling if the local sand tilts beneath them", () => {
  const spray = makeSpray();
  spray.emit(0, 0, 0, 0, 4, "step");
  for (let i = 0; i < 32; i++) spray.advance(dt, flat);
  const resting = grains(spray);
  const slope = (x) => 0.2 - 0.12 * x;
  for (let i = 0; i < 12; i++) spray.advance(dt, slope);
  const rolling = grains(spray);
  assert.equal(rolling.length, resting.length);
  assert.ok(mean(rolling, "x") > mean(resting, "x") + 0.01);
  assert.ok(rolling.every((p) => Math.abs(p.y - slope(p.x)) < 0.02));
});
