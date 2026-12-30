import test from "node:test";
import assert from "node:assert/strict";
import { Matrix4, Raycaster, Vector3 } from "three";
import { sand } from "../src/games/dune/sim.js";
import { makeSunfins } from "../src/games/dune/sunfins.js";

const turn = (z) => (z - 15) * 0.188;

test("sunfins: shaded stone and brass are solid, finite and within the static budget", () => {
  const { children } = makeSunfins();
  assert.ok(children.length <= 3);
  assert.ok(
    children.some((m) => m.material.metalness > 0.4),
    "missing brass",
  );
  assert.ok(
    children.some((m) => m.material.metalness === 0),
    "missing stone",
  );
  let triangles = 0;
  const a = new Vector3(),
    b = new Vector3(),
    c = new Vector3();
  for (const mesh of children) {
    assert.ok(
      mesh.castShadow && mesh.receiveShadow && mesh.material.vertexColors,
    );
    const {
      attributes: { position, normal, color },
      index,
      boundingSphere,
    } = mesh.geometry;
    assert.ok(
      Number.isFinite(boundingSphere.radius) && boundingSphere.radius > 0,
    );
    assert.equal(normal.count, position.count);
    assert.equal(color.count, position.count);
    assert.ok(
      color.array.every(Number.isFinite) && new Set(color.array).size > 12,
    );
    for (let i = 0; i < normal.count; i++) {
      assert.ok(Math.abs(a.fromBufferAttribute(normal, i).length() - 1) < 1e-5);
    }
    assert.equal(index.count % 3, 0);
    triangles += index.count / 3;
    for (let i = 0; i < index.count; i += 3) {
      a.fromBufferAttribute(position, index.getX(i));
      b.fromBufferAttribute(position, index.getX(i + 1));
      c.fromBufferAttribute(position, index.getX(i + 2));
      assert.ok(b.sub(a).cross(c.sub(a)).lengthSq() > 1e-14);
    }
  }
  assert.ok(triangles > 0 && triangles < 20000, `${triangles} triangles`);
});

test("sunfins: two separated dawn shadows cross the turn diagonally", () => {
  const root = makeSunfins();
  root.updateMatrixWorld();
  const ray = new Raycaster();
  ray.ray.direction.set(0.5, 0.24, -1).normalize();
  // Probe the geometry, independently of the renderer's shadow frustum.
  function blocked(z, offset, range) {
    const x = turn(z) + offset;
    ray.ray.origin.set(x, sand(x, z, 0) + 0.03, -z);
    ray.far = range;
    return ray.intersectObject(root).length > 0;
  }
  for (const [offset, start, gap, end, range] of [
    [0, 39, 47, 59, 55],
    [5, 51, 61, 73, 35],
  ]) {
    assert.ok(blocked(start, offset, range));
    assert.ok(!blocked(gap, offset, range));
    assert.ok(blocked(end, offset, range));
  }
});

test("sunfins: grounded on alternating banks, clear of the straight, turn and meridian", () => {
  const root = makeSunfins();
  root.updateMatrixWorld();
  assert.ok(root.isGroup && root.matrixWorld.equals(new Matrix4()));
  const p = new Vector3();
  const banks = new Map();
  for (const mesh of root.children) {
    const { position } = mesh.geometry.attributes;
    const index = mesh.geometry.index;
    let side;
    for (let i = 0; i < (index?.count ?? position.count); i++) {
      p.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(
        mesh.matrixWorld,
      );
      const x = p.x,
        z = -p.z;
      if (i % 3 === 0) side = Math.sign(x);
      // All three corners must be in the same exterior half-plane.
      assert.ok(
        x * side >= 10 && (x - turn(z)) * side >= 11 * Math.hypot(1, 0.188),
        `lane intrusion at ${x}, ${z}`,
      );
      assert.ok(z >= 28 && z <= 105 && Math.abs(z - 58) > 7);
      const key = side * (z < 58 ? 1 : 2);
      const range = banks.get(key) ?? [Infinity, -Infinity];
      const height = p.y - sand(x, z, 0);
      range[0] = Math.min(range[0], height);
      range[1] = Math.max(range[1], height);
      banks.set(key, range);
    }
  }
  assert.equal(banks.size, 4);
  for (const [low, high] of banks.values()) {
    assert.ok(low < 0 && high > 5 && high < 40, `elevation ${low}..${high}`);
  }
});
