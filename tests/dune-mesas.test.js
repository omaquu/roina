import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { disposeTree } from "../src/core/BaseGame.js";
import { makeMesas } from "../src/games/dune/mesas.js";

test("rough, opaque sandstone has distinct warm mineral beds without textures or shadow draws", () => {
  for (const mesh of makeMesas().children) {
    const m = mesh.material;
    assert.ok(m.isMeshStandardMaterial && m.vertexColors && m.fog);
    assert.ok(!m.transparent && m.opacity === 1 && !mesh.castShadow);
    assert.ok(m.roughness >= 0.85 && m.metalness === 0);
    assert.ok(!Object.values(m).some((v) => v?.isTexture));
    const { position, color } = mesh.geometry.attributes;
    assert.equal(position.count, color.count);
    const beds = new Set();
    for (let i = 0; i < color.count; i++) {
      const [r, g, b] = new T.Color().fromBufferAttribute(color, i).toArray();
      assert.ok(1 >= r && r > 0.32 && r > g && g > b && b > 0.03);
      beds.add(Math.round(r * 50));
    }
    assert.ok(beds.size >= 10);
  }
});

// Weld only for this check: hard edges in sandstone need split shading vertices.
test("mesa shells are closed, outward facing and have unit lighting normals", () => {
  const shapes = new Set(makeMesas().children.map((m) => m.geometry));
  assert.ok(shapes.size > 0);
  for (const shape of shapes) {
    const { position, normal } = shape.attributes;
    assert.equal(position.count, normal.count);
    const points = [],
      normals = [],
      edges = new Map();
    for (let i = 0; i < position.count; i++) {
      points.push(new T.Vector3().fromBufferAttribute(position, i));
      const n = new T.Vector3().fromBufferAttribute(normal, i);
      assert.ok(Math.abs(n.length() - 1) < 1e-5);
      normals.push(n);
    }
    let volume = 0;
    const indices = shape.index.array;
    for (let i = 0; i < indices.length; i += 3) {
      const ids = indices.slice(i, i + 3);
      const [a, b, c] = Array.from(ids, (j) => points[j]);
      const face = b.clone().sub(a).cross(c.clone().sub(a));
      assert.ok(face.length() > 1e-6);
      volume += a.dot(face) / 6;
      for (const j of ids) assert.ok(face.dot(normals[j]) > 0);
      for (const [u, v] of [
        [a, b],
        [b, c],
        [c, a],
      ]) {
        const key = `${u.toArray()}:${v.toArray()}`;
        assert.ok(!edges.has(key));
        edges.set(key, `${v.toArray()}:${u.toArray()}`);
      }
    }
    for (const reverse of edges.values()) assert.ok(edges.has(reverse));
    assert.ok(volume > 0);
  }
});
test("frustum-cullable banks stay within the full course draw and triangle budgets", () => {
  const root = makeMesas();
  assert.ok(root.isGroup && root.matrix.equals(new T.Matrix4()));
  assert.ok(root.children.length > 1 && root.children.length <= 12);
  let triangles = 0;
  for (const mesh of root.children) {
    assert.ok(mesh.isInstancedMesh && mesh.frustumCulled && mesh.count > 1);
    assert.ok(mesh.boundingSphere.radius < 250);
    assert.equal(mesh.geometry.groups.length, 0);
    triangles += (mesh.geometry.index.count / 3) * mesh.count;
  }
  assert.ok(triangles <= 65000);
});

test("buried feet, broken skylines and a clear central run in sim metres", () => {
  const root = makeMesas();
  root.updateMatrixWorld();
  const camera = new T.PerspectiveCamera(55, 16 / 9, 0.06, 900);
  camera.position.set(0, 6.75, 5.65);
  camera.lookAt(0, 4.76, -4);
  camera.updateMatrixWorld();
  const ranges = { left: [], right: [] };
  const matrix = new T.Matrix4(),
    p = new T.Vector3();
  for (const mesh of root.children) {
    const { position } = mesh.geometry.attributes;
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, matrix);
      matrix.premultiply(mesh.matrixWorld);
      const x = matrix.elements[12],
        z = -matrix.elements[14];
      assert.ok(Math.abs(x) >= 120 && Math.abs(x) <= 245);
      let foot = Infinity,
        top = -Infinity,
        start = false;
      for (let j = 0; j < position.count; j++) {
        p.fromBufferAttribute(position, j).applyMatrix4(matrix);
        assert.ok(
          p.x * Math.sign(x) >= 98 &&
            Math.abs(p.x) <= 245 &&
            p.z >= -1940 &&
            p.z <= 100,
        );
        assert.ok(mesh.boundingSphere.containsPoint(p));
        const elevation = p.y - 0.026 * p.z;
        foot = Math.min(foot, elevation);
        top = Math.max(top, elevation);
        if (elevation > 25 && -p.z < 210 && p.z < 0) {
          p.project(camera);
          if (
            Math.abs(p.x) < 0.95 &&
            Math.abs(p.x) > 0.42 &&
            p.y > 0 &&
            p.y < 0.92
          )
            start = true;
        }
      }
      assert.ok(foot < -12 && top >= 15 && top < 68);
      ranges[x < 0 ? "left" : "right"].push({ z, top, start });
    }
  }
  for (const bank of Object.values(ranges)) {
    assert.ok(bank.filter((m) => m.start).length >= 2);
    assert.ok(bank.some((m) => m.top > 55) && bank.some((m) => m.top < 24));
    assert.ok(bank.some((m) => m.z < 0) && bank.some((m) => m.z > 1800));
    for (let at = 0; at <= 1800; at += 50)
      assert.ok(bank.some((m) => Math.abs(m.z - at) < 130));
  }
});
test("rebuilding reproduces static geometry and placements without sharing disposable assets", () => {
  const first = makeMesas(),
    second = makeMesas();
  assert.equal(first.children.length, second.children.length);
  const disposals = new Map();
  for (const [i, mesh] of first.children.entries()) {
    const other = second.children[i];
    assert.equal(mesh.matrixAutoUpdate, false);
    for (const asset of [mesh, mesh.geometry, mesh.material]) {
      if (disposals.has(asset)) continue;
      disposals.set(asset, 0);
      asset.addEventListener("dispose", () =>
        disposals.set(asset, disposals.get(asset) + 1),
      );
    }
    assert.notEqual(mesh.geometry, other.geometry);
    assert.notEqual(mesh.material, other.material);
    for (const key of ["position", "normal", "color"])
      assert.deepEqual(
        mesh.geometry.attributes[key].array,
        other.geometry.attributes[key].array,
      );
    assert.deepEqual(mesh.geometry.index.array, other.geometry.index.array);
    assert.deepEqual(mesh.instanceMatrix.array, other.instanceMatrix.array);
    assert.deepEqual(mesh.instanceColor.array, other.instanceColor.array);
  }
  disposeTree(first);
  assert.equal(first.children.length, 0);
  assert.ok(second.children.length > 0);
  disposeTree(second);
  for (const count of disposals.values()) assert.equal(count, 1);
});
