import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { disposeTree } from "../src/core/BaseGame.js";
import { create, simulate, lands, sand } from "../src/games/dune/sim.js";
import { makeBrushland } from "../src/games/dune/brushland.js";

function instances(root, visit) {
  root.updateMatrixWorld();
  const world = new T.Matrix4();
  root.traverse((mesh) => {
    if (!mesh.isMesh) return;
    assert.ok(mesh.isInstancedMesh);
    assert.ok(mesh.count > 0 && mesh.count <= mesh.instanceMatrix.count);
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, world);
      visit(mesh, world.premultiply(mesh.matrixWorld));
    }
  });
}

// Test each connected surface, not just the lowest point of a whole clump.
function parts(geometry) {
  const { position } = geometry.attributes;
  const groups = Array.from({ length: position.count }, (_, i) => new Set([i]));
  const faces = geometry.index.array;
  for (let i = 0; i < faces.length; i += 3) {
    const target = groups[faces[i]];
    for (let j = i + 1; j <= i + 2; j++) {
      const source = groups[faces[j]];
      if (source === target) continue;
      for (const vertex of source) {
        target.add(vertex);
        groups[vertex] = target;
      }
    }
  }
  return new Set(groups);
}

test("tufts frame the opening, stay buried on both kinds of slope and leave the trail clear", () => {
  const { root, place } = makeBrushland();
  assert.ok(root.isGroup);
  const point = new T.Vector3();
  const surfaces = new Map(
    root.children.map((mesh) => [mesh, parts(mesh.geometry)]),
  );
  for (const level of lands.keys()) {
    place(level);
    const near = [new Set(), new Set()];
    const reaches = new Set();
    instances(root, (mesh, matrix) => {
      const { x, y, z } = point.setFromMatrixPosition(matrix);
      assert.ok(Math.abs(y - sand(x, -z, level)) < 0.00006);
      const position = mesh.geometry.attributes.position;
      let high = -Infinity;
      for (const surface of surfaces.get(mesh)) {
        let low = Infinity,
          top = -Infinity;
        for (const j of surface) {
          point.fromBufferAttribute(position, j).applyMatrix4(matrix);
          assert.ok(Math.abs(point.x) > 2.25);
          const h = point.y - sand(point.x, -point.z, level);
          low = Math.min(low, h);
          top = Math.max(top, h);
        }
        assert.ok(
          low < 0 && top > 0 && top < 0.9,
          `${mesh.name}: ${low}..${top}`,
        );
        high = Math.max(high, top);
      }
      if (high > 0.22 && Math.abs(x) < 6.5 && -z >= 0.8 && -z <= 15)
        near[Number(x > 0)].add(Math.floor(-z / 3));
      if (high > 0.18) reaches.add(Math.floor(-z / 300));
    });
    assert.ok(near.every((side) => side.size >= 3));
    assert.equal(reaches.size, 6);
  }
  disposeTree(root);
});

test("oat heads have branching awns above the curved blades", () => {
  const { root, place } = makeBrushland();
  place(0);
  const oats = root.getObjectByName("Wind oats").geometry;
  const heads = [...parts(oats)].filter((surface) =>
    [...surface].some((i) => oats.attributes.position.getY(i) > 0.48),
  );
  assert.ok(heads.length >= 3);
  for (const head of heads) {
    const count = new Map();
    for (const i of oats.index.array)
      if (head.has(i)) count.set(i, (count.get(i) ?? 0) + 1);
    const tips = [...head].filter(
      (i) => count.get(i) === 1 && oats.attributes.position.getY(i) > 0.39,
    );
    assert.ok(tips.length >= 3);
  }
  disposeTree(root);
});

test("small polished stones and rare cool rosettes complement the straw within budget", () => {
  const { root, place } = makeBrushland();
  const normal = new T.Vector3();
  for (const level of lands.keys()) {
    place(level);
    let draws = 0,
      triangles = 0,
      foliage = 0,
      petrol = 0,
      stones = 0;
    root.traverse((mesh) => {
      if (!mesh.isMesh) return;
      const { geometry: g, material: m } = mesh;
      assert.ok(
        mesh.castShadow &&
          mesh.receiveShadow &&
          m.isMeshStandardMaterial &&
          m.vertexColors &&
          !m.transparent &&
          !m.map,
      );
      assert.ok(!Array.isArray(m));
      draws++;
      triangles +=
        ((g.index?.count ?? g.attributes.position.count) / 3) * mesh.count;
      const { color, position, normal: n } = g.attributes;
      assert.equal(n.count, position.count);
      assert.equal(color.count, n.count);
      let cool = false;
      for (let j = 0; j < n.count; j++) {
        assert.ok(
          Math.abs(normal.fromBufferAttribute(n, j).length() - 1) < 1e-5,
        );
        assert.ok(
          Number.isFinite(color.getX(j) + color.getY(j) + color.getZ(j)),
        );
        if (
          color.getZ(j) > color.getX(j) * 1.5 &&
          color.getY(j) > color.getX(j) * 1.5
        )
          cool = true;
      }
      if (m.roughness < 0.6) stones += mesh.count;
      else if (cool) petrol += mesh.count;
      else foliage += mesh.count;
    });
    assert.ok(
      draws <= 8 && triangles <= 40000,
      `${draws} draws / ${triangles} tris`,
    );
    assert.ok(stones > 0 && petrol > 0 && petrol < foliage * 0.2);
    const bounds = new T.Box3();
    instances(root, (mesh, matrix) => {
      if (mesh.material.roughness >= 0.6) return;
      bounds
        .setFromBufferAttribute(mesh.geometry.attributes.position)
        .applyMatrix4(matrix);
      assert.ok(bounds.max.y - bounds.min.y < 0.34);
      assert.ok(bounds.max.x - bounds.min.x < 0.55);
      assert.ok(bounds.max.z - bounds.min.z < 0.55);
    });
  }
  disposeTree(root);
});

test("islands follow actual glyph legs, including off-axis detours", () => {
  const s = create();
  const { root, place } = makeBrushland();
  for (const level of lands.keys()) {
    assert.equal(s.level, level);
    place(level);
    const path = [...s.glyphs, s.gate].map(
      ({ x, z }) => new T.Vector3(x, 0, z),
    );
    const legs = path.slice(1).map((end, i) => new T.Line3(path[i], end));
    const visited = new Set();
    const p = new T.Vector3(),
      foot = new T.Vector3();
    instances(root, (mesh, matrix) => {
      p.setFromMatrixPosition(matrix);
      p.set(p.x, 0, -p.z);
      if (p.z <= 16 || p.z > s.gate.z) return;
      for (const leg of legs) {
        const distance = p.distanceTo(leg.closestPointToPoint(p, true, foot));
        assert.ok(distance > 2.25);
        if (distance < 12) visited.add(leg);
      }
    });
    assert.equal(visited.size, legs.length);
    s.echo = s.song.length - 1;
    simulate(s, 1 / 60, { tap: () => false, action: `tone${s.song.at(-1)}` });
  }
  disposeTree(root);
});

test("realm changes refresh culling, reproduce the same seed and reuse disposable batches", () => {
  const a = makeBrushland(),
    b = makeBrushland();
  const snapshot = (root) =>
    root.children.map((m) => [
      m.geometry.attributes.position.array.slice(),
      m.geometry.attributes.color.array.slice(),
      m.instanceMatrix.array.slice(0, 16 * m.count),
      m.instanceColor.array.slice(0, 3 * m.count),
    ]);
  a.place(0);
  b.place(0);
  const first = snapshot(a.root);
  assert.deepEqual(snapshot(b.root), first);
  disposeTree(b.root);
  const assets = new Set(
    a.root.children.flatMap((m) => [m, m.geometry, m.material]),
  );
  for (const asset of assets)
    asset.addEventListener("dispose", () => assets.delete(asset));
  a.place(7);
  assert.notDeepEqual(snapshot(a.root), first);
  instances(a.root, (mesh, world) => {
    const sphere = mesh.geometry.boundingSphere.clone().applyMatrix4(world);
    assert.ok(
      mesh.boundingSphere.distanceToPoint(sphere.center) + sphere.radius < 1e-5,
    );
  });
  a.place(0);
  assert.deepEqual(snapshot(a.root), first);
  for (const m of a.root.children)
    assert.ok(
      assets.has(m) && assets.has(m.geometry) && assets.has(m.material),
    );
  disposeTree(a.root);
  assert.equal(assets.size, 0);
});
