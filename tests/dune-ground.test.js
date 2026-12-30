import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { SandStore, PITCH } from "../engine/sand/store.js";
import { sand } from "../src/games/dune/sim.js";
import { DuneGround } from "../src/games/dune/ground.js";

const view = () => {
  const surface = new SandStore();
  const g = new DuneGround(surface, new T.MeshStandardMaterial());
  g.follow(0, 0, 0);
  const mesh = g.mesh;
  const { position, normal, displacementMM } = mesh.geometry.attributes;
  return { surface, g, mesh, position, normal, displacementMM };
};
test("near-field triangle hit agrees with the actual ground sample even on a steep distorted sole", () => {
  const { surface, g, mesh, position, normal, displacementMM } = view();
  const hill = Int32Array.from(
    { length: 33 * 33 },
    (_, i) => ((i * 31) % 221) - 110,
  );
  surface.write(-18, -31, 33, hill);
  g.follow(0, 0, 0);
  assert.equal(surface.dirty, null);
  assert.ok(position.count < 200000);
  assert.equal(displacementMM.count, position.count);
  assert.ok(mesh.receiveShadow && mesh.castShadow && mesh.visible);
  const ray = new T.Raycaster();
  for (const [x, z] of [
    [-0.27, -0.955],
    [0.16, -0.71],
    [0.14, -0.522],
    [-0.045, 0.013],
  ]) {
    ray.set(new T.Vector3(x, 50, -z), new T.Vector3(0, -1, 0));
    const hits = ray.intersectObject(mesh);
    assert.ok(hits.length > 0, `${x},${z}`);
    assert.ok(
      Math.abs(hits[0].point.y - sand(x, z, 0) - surface.offset(x, z)) < 0.0002,
    );
  }
  assert.equal(g.follow(0, 0, 0), false);
  assert.ok(normal.array.every(Number.isFinite));
  assert.ok(
    displacementMM.array.some((x) => x < 0) &&
      displacementMM.array.some((x) => x > 0),
  );
});
test("persistent world grid never swims across a viewport snap, level change clears visible history", () => {
  const { surface, g, mesh, position, normal, displacementMM } = view();
  const geo = mesh.geometry;
  const oldVersion = position.version;
  surface.write(-1, 4, 1, Int32Array.of(-58));
  g.follow(0, 0, 0);
  assert.ok(position.version > oldVersion);
  const under = () => {
    const i = displacementMM.array.indexOf(-58);
    assert.ok(i >= 0);
    assert.ok(
      Math.abs(position.getX(i) + PITCH) < 1e-6 &&
        Math.abs(position.getZ(i) + 4 * PITCH) < 1e-6,
    );
    assert.ok(
      Math.abs(position.getY(i) - sand(-PITCH, 4 * PITCH, 0) + 0.058) < 0.00001,
    );
  };
  under();
  g.follow(0, 0, 0, false);
  assert.ok(!displacementMM.array.some(Boolean));
  assert.equal(surface.mm(-1, 4), -58);
  g.follow(0, 0, 0, true);
  under();
  g.follow(1.35, -1, 0);
  under();
  g.follow(180, 1723, 0);
  assert.ok(!displacementMM.array.some(Boolean));
  g.follow(-1, 1.3, 0);
  under();
  // Beyond the resolvable range a single displaced texel must not become an
  // enormous triangle stretching over metres of distant sand. Retain the data.
  surface.write(0, 0, 1, Int32Array.of(89));
  g.follow(0, 51.2, 0);
  assert.ok(!displacementMM.array.some(Boolean));
  g.follow(0, 0, 0);
  assert.ok(displacementMM.array.includes(89));
  surface.reset();
  g.follow(0, 0, 6);
  assert.ok(!displacementMM.array.some(Boolean));
  assert.equal(mesh.geometry, geo);
  assert.equal(position, geo.attributes.position);
  for (let k = 0; k < position.count; k += 11) {
    const x = position.getX(k),
      z = -position.getZ(k);
    assert.ok(Math.abs(position.getY(k) - sand(x, z, 6)) < 0.001);
    const v = new T.Vector3().fromBufferAttribute(normal, k);
    assert.ok(v.y > 0.7 && Math.abs(v.length() - 1) < 1e-5);
  }
  assert.ok(geo.boundingSphere.radius > 240);
});
test("optimized mesh agrees with the scalar simulation in all nine realms", () => {
  const { g, position } = view();
  for (let level = 0; level < 9; level++) {
    g.follow(-128 + 21 * level, level * 202.37, level);
    for (let i = 0; i < position.count; i += 113) {
      const expected = sand(position.getX(i), -position.getZ(i), level);
      assert.ok(Math.abs(expected - position.getY(i)) < 0.00012);
    }
  }
});
test("no inverted or degenerate sheets or seams; complete visible area under negative-world travel", () => {
  const { g, mesh, position: p } = view(),
    index = mesh.geometry.index.array;
  for (const [x, z] of [
    [0, 0],
    [-162.24, 1829.8],
    [190, -38.9],
  ]) {
    g.follow(x, z, 2);
    let area = 0;
    for (let n = 0; n < index.length; n += 3) {
      const a = index[n],
        b = index[n + 1],
        c = index[n + 2];
      const y =
        (p.getZ(b) - p.getZ(a)) * (p.getX(c) - p.getX(a)) -
        (p.getX(b) - p.getX(a)) * (p.getZ(c) - p.getZ(a));
      if (!(y > 0)) assert.fail(`bad face ${n / 3}`);
      area += y / 2;
    }
    const last = p.count - 1,
      span = (p.getX(last) - p.getX(0)) * (p.getZ(0) - p.getZ(last));
    assert.ok(Math.abs(area / span - 1) < 1e-6 && area > 400 * 400);
  }
});
