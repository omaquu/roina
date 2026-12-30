import test from "node:test";
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import * as THREE from "three";
import { create } from "../src/games/block/sim.js";
import { mesh, surface } from "../src/games/block/terrain.js";
import {
  expectedKeys,
  readTerrain,
  verifyTerrain,
} from "../tools/stream/terrain.mjs";

test("cold and edited views match JS regardless of arrival order; stale halo fails", async (t) => {
  const { s, tiles } = fixture(t, expectedKeys(0, 0).reverse());
  const cold = await readTerrain();
  const digest = verifyTerrain(cold, {});
  assert.match(digest, /^[a-f0-9]{64}$/);
  const reordered = Object.fromEntries(Object.entries(cold.tiles).reverse());
  assert.equal(verifyTerrain({ ...cold, tiles: reordered }, {}), digest);

  // Remove surface turf at the seam; the neighboring chunk gains a face.
  const edits = { "-1,2": { 19: 0 } };
  s.edits = structuredClone(edits);
  s.revision++;
  for (const a of [-1, 0]) tiles.get(`${a},0`).obj.geometry = mesh(s, a, 0);
  const warm = await readTerrain();
  s.edits["-1,2"][19] = 9;
  assert.notEqual(verifyTerrain(warm, edits), digest);
  assert.throws(
    () => verifyTerrain({ ...warm, revision: 2 }, edits),
    /revision/,
  );
  assert.throws(
    () => verifyTerrain({ ...warm, edits: s.edits }, edits),
    /edit/,
  );
  for (const key of ["-1,0", "0,0"]) {
    const stale = { ...warm.tiles, [key]: cold.tiles[key] };
    assert.throws(
      () => verifyTerrain({ ...warm, tiles: stale }, edits),
      new RegExp(key),
    );
  }
});

test("missing, extra, noncanonical and swapped tiles all fail", async (t) => {
  const game = fixture(t, expectedKeys(0, 0));
  const cold = await readTerrain();
  const { "0,0": origin, ...rest } = cold.tiles;
  for (const tiles of [
    { ...cold.tiles, "8,0": origin },
    rest,
    { ...rest, "-0,0": origin },
    { ...rest, "0,0": rest["1,0"], "1,0": origin },
  ])
    assert.throws(() => verifyTerrain({ ...cold, tiles }, {}), /tile/);
  assert.throws(() => verifyTerrain({ ...cold, x: -0.01 }, {}), /tile/);
  game.tiles.get("0,0").b = 1;
  await assert.rejects(readTerrain(), /tile key 0,0/);
});

test("revision counts real voxel changes, not columns or no-ops", async (t) => {
  fixture(t, expectedKeys(0, 0));
  const cold = await readTerrain();
  assert.throws(() => verifyTerrain({ ...cold, revision: 1 }, {}), /revision/);
  assert.throws(
    () => verifyTerrain({ ...cold, edits: { "99,0": { 37: 2 } } }, {}),
    /edit/,
  );
  for (const edits of [
    { "-1,2": {} },
    { "-1,2": { 19: 1 } },
    { "-01,2": { 19: 0 } },
    { "-1,2": { 54: 2 } },
    { "-1,2": { 19: 0, 20: 2 } },
    { "-1,2": { 19: 0 }, "0,2": { 19: 0 } },
  ])
    assert.throws(
      () => verifyTerrain({ ...cold, edits, revision: 1 }, edits),
      /edit/,
    );
});

function fixture(t, keys) {
  const s = create();
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(73, 16 / 9, 0.06, 900);
  scene.add(camera);
  const mat = surface();
  const tiles = new Map();
  for (const key of keys) {
    const [a, b] = key.split(",").map(Number);
    const obj = new THREE.Mesh(mesh(s, a, b), mat);
    scene.add(obj);
    tiles.set(key, { a, b, obj });
  }
  const game = { s, tiles, scene, camera, mat };
  const previous = globalThis.roina;
  globalThis.roina = { game };
  t.after(() => {
    if (previous === undefined) delete globalThis.roina;
    else globalThis.roina = previous;
  });
  return game;
}

test("serialized page reader hashes only the typed views, not backing storage", async (t) => {
  const game = fixture(t, ["0,0"]);
  const read = runInNewContext(`(${readTerrain})`, {
    roina: { game },
    crypto,
    Blob,
    structuredClone,
  });
  const { tiles } = await read();
  assert.equal(
    tiles["0,0"],
    "c7bb046e3debdd73ec74c769ddf7e0e07c515aa68cc9d2cfa23116ffeb5da797",
  );
  const g = game.tiles.get("0,0").obj.geometry;
  for (const attr of [...Object.values(g.attributes), g.index]) {
    const original = attr.array;
    const padded = new original.constructor(original.length + 2).fill(42);
    padded.set(original, 1);
    attr.array = padded.subarray(1, -1);
    assert.equal((await readTerrain()).tiles["0,0"], tiles["0,0"]);
    attr.array[attr.array.length - 1]++;
    assert.notEqual((await readTerrain()).tiles["0,0"], tiles["0,0"]);
    const Other = attr === g.index ? Int16Array : Uint32Array;
    attr.array = new Other(original.buffer);
    assert.notEqual((await readTerrain()).tiles["0,0"], tiles["0,0"]);
    attr.array = original;
  }
});

test("terrain must use the visible shared material", async (t) => {
  const { mat, tiles } = fixture(t, ["0,0", "1,0"]);
  mat.visible = false;
  await assert.rejects(readTerrain(), /material/);
  mat.visible = true;
  tiles.get("1,0").obj.material = mat.clone();
  await assert.rejects(readTerrain(), /material.*1,0/);
});

test("the shared terrain material must contribute color", async (t) => {
  const { mat } = fixture(t, ["0,0"]);
  mat.colorWrite = false;
  await assert.rejects(readTerrain(), /material/);
  mat.colorWrite = true;
  mat.transparent = true;
  mat.opacity = 0;
  await assert.rejects(readTerrain(), /material/);
});

test("a hidden tile or scene cannot pass with intact geometry", async (t) => {
  const { scene, tiles } = fixture(t, ["0,0"]);
  const { obj } = tiles.get("0,0");
  obj.visible = false;
  await assert.rejects(readTerrain(), /hidden.*0,0/);
  obj.visible = true;
  scene.visible = false;
  await assert.rejects(readTerrain(), /hidden.*scene/);
});

test("terrain layers must overlap the game camera's layers", async (t) => {
  const { camera, tiles } = fixture(t, ["0,0"]);
  const { obj } = tiles.get("0,0");
  obj.layers.set(3);
  await assert.rejects(readTerrain(), /layer.*0,0/);
  camera.layers.enable(3);
  await readTerrain();
  camera.layers.disableAll();
  await assert.rejects(readTerrain(), /layer.*0,0/);
});

test("a terrain mesh must be a direct child of the game scene", async (t) => {
  const { scene, tiles } = fixture(t, ["0,0"]);
  const { obj } = tiles.get("0,0");
  obj.removeFromParent();
  await assert.rejects(readTerrain(), /detached.*0,0/);
  obj.parent = scene; // A stale parent pointer does not put it back in traversal.
  await assert.rejects(readTerrain(), /detached.*0,0/);
  const group = new THREE.Group();
  scene.add(group);
  group.add(obj);
  await assert.rejects(readTerrain(), /detached.*0,0/);
});

test("a non-mesh carrying the same terrain geometry cannot pass", async (t) => {
  const { scene, tiles, mat } = fixture(t, ["0,0"]);
  const tile = tiles.get("0,0");
  tile.obj.removeFromParent();
  tile.obj = new THREE.Points(tile.obj.geometry, mat);
  scene.add(tile.obj);
  await assert.rejects(readTerrain(), /mesh.*0,0/);
});

test("terrain must have finite, nonempty culling bounds", async (t) => {
  const { tiles } = fixture(t, ["0,0"]);
  const g = tiles.get("0,0").obj.geometry;
  const sphere = g.boundingSphere;
  for (const radius of [0, -1, Infinity, NaN]) {
    g.boundingSphere = sphere.clone();
    g.boundingSphere.radius = radius;
    await assert.rejects(readTerrain(), /bounds.*0,0/);
  }
  g.boundingSphere = sphere;
  sphere.center.z = NaN;
  await assert.rejects(readTerrain(), /bounds.*0,0/);
  g.boundingSphere = null;
  await assert.rejects(readTerrain(), /bounds.*0,0/);
});

test("the draw range must cover every terrain index", async (t) => {
  const { tiles } = fixture(t, ["0,0"]);
  const g = tiles.get("0,0").obj.geometry;
  const full = await readTerrain();
  g.setDrawRange(0, g.index.count);
  assert.deepEqual(await readTerrain(), full);
  for (const [start, count] of [
    [0, 0],
    [0, g.index.count - 3],
    [3, Infinity],
    [0, NaN],
  ]) {
    g.setDrawRange(start, count);
    await assert.rejects(readTerrain(), /draw range.*0,0/);
  }
});

test("terrain cannot have empty index or position buffers", async (t) => {
  const { tiles } = fixture(t, ["0,0"]);
  const g = tiles.get("0,0").obj.geometry;
  const index = g.index;
  g.setIndex([]);
  await assert.rejects(readTerrain(), /indices.*0,0/);
  g.setIndex(index);
  g.setAttribute("position", new THREE.Float32BufferAttribute([], 3));
  await assert.rejects(readTerrain(), /position.*0,0/);
});

test("invalid vertex layout or missing indices cannot pass with identical bytes", async (t) => {
  const game = fixture(t, ["0,0"]);
  const g = game.tiles.get("0,0").obj.geometry;
  g.attributes.uv.itemSize = 1;
  await assert.rejects(readTerrain(), /uv.*0,0/);
  g.attributes.uv.itemSize = 2;
  g.index = null;
  await assert.rejects(readTerrain(), /indices.*0,0/);
});

test("visible disk follows floored 12-unit coordinates across negative seams", () => {
  // Half-widths of the nine rows of the 4.4-tile disk.
  const disk = (a, b) => {
    const keys = [];
    [1, 3, 3, 4, 4, 4, 3, 3, 1].forEach((width, row) => {
      for (let i = -width; i <= width; i++)
        keys.push(`${a + i},${b + row - 4}`);
    });
    return keys.sort();
  };
  assert.deepEqual(expectedKeys(0, 0), disk(0, 0));
  assert.deepEqual(expectedKeys(-0.001, -12), disk(-1, -1));
  assert.deepEqual(expectedKeys(-12, -12.001), disk(-1, -2));
  assert.deepEqual(expectedKeys(-12.001, 12), disk(-2, 1));
  assert.throws(() => expectedKeys(NaN, 0));
  assert.throws(() => expectedKeys(0, Infinity));
});
