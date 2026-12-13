import test from "node:test";
import assert from "node:assert/strict";
import { FixedClock } from "../src/core/Clock.js";
import {
  ProceduralFactory as F,
  perlin,
} from "../src/core/ProceduralFactory.js";
import { disposeTree } from "../src/core/BaseGame.js";
import * as T from "three";
test("simulation is independent of render cadence", () => {
  for (const fps of [20, 30, 50, 59, 60, 90, 120, 165]) {
    const clock = new FixedClock();
    let p = 0;
    for (let i = 0; i < fps * 10; i++)
      clock.advance(1 / fps, (dt) => {
        p += dt;
      });
    assert.equal(clock.ticks, 600);
    assert.ok(Math.abs(p - 10) < 1e-8);
  }
});
test("stall budget, stop and reset", () => {
  let clock = new FixedClock();
  clock.advance(5, () => {});
  assert.equal(clock.ticks, 9);
  clock.reset();
  clock.advance(1, () => false);
  assert.equal(clock.ticks, 1);
});
test("shared geometry, map, material, instances released once", () => {
  const g = new T.BoxGeometry(),
    m = new T.MeshBasicMaterial({ map: new T.Texture() }),
    o = new T.Group(),
    a = new T.InstancedMesh(g, m, 5);
  o.add(a, new T.Mesh(g, m));
  let n = 0;
  for (const r of [g, m, m.map, a]) r.addEventListener("dispose", () => n++);
  disposeTree(o);
  assert.equal(n, 4);
});
test("noise repeatability and voxel run merging", () => {
  assert.equal(perlin(1.23, 4.56), perlin(1.23, 4.56));
  assert.notEqual(perlin(2.23, 4.56), perlin(1.23, 4.56));
  let v = F.voxels([
    { x: 0, y: 0, z: 0, color: 0xff7733 },
    { x: 1, y: 0, z: 0, color: 0xff7733 },
    { x: 3, y: 0, z: 0, color: 0xff7733 },
  ]);
  assert.equal(v.count, 2);
  assert.ok(v.geometry.attributes.color);
  disposeTree(v);
});
