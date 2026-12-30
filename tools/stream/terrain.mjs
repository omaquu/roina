import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { meshPacket } from "../../src/games/block/packet.js";
import { ceil, column, palette } from "../../src/games/block/sim.js";

// Leave room for the visible disk and the procedural column halo.
const inWorld = (n) =>
  Number.isFinite(n) && Math.abs(n) < Number.MAX_SAFE_INTEGER - 72;

export function expectedKeys(x, z) {
  assert(inWorld(x) && inWorld(z), "invalid terrain position");
  const a = Math.floor(x / 12),
    b = Math.floor(z / 12);
  const keys = [];
  for (let dx = -4; dx <= 4; dx++)
    for (let dz = -4; dz <= 4; dz++)
      if (dx * dx + dz * dz <= 4.4 ** 2) keys.push(`${a + dx},${b + dz}`);
  return keys.sort();
}

// Passed directly to page.evaluate after settlement. Capture all views and state
// before yielding so later draw calls cannot change any part of the snapshot.
export async function readTerrain() {
  const { s, tiles, mat, scene, camera } = globalThis.roina.game;
  if (!scene?.isScene || !scene.visible)
    throw Error("missing or hidden terrain scene");
  if (!camera?.isCamera) throw Error("missing terrain camera");
  if (
    !mat?.isMaterial ||
    !mat.visible ||
    !mat.colorWrite ||
    (mat.transparent && !(mat.opacity > 0))
  )
    throw Error("missing or hidden terrain material");
  const children = new Set(scene.children);
  const { x, z, revision } = s;
  const edits = structuredClone(s.edits);
  const jobs = Array.from(tiles, async ([key, { a, b, obj }]) => {
    if (key !== `${a},${b}`) throw Error(`wrong terrain tile key ${key}`);
    if (!obj?.isMesh || !obj.geometry?.isBufferGeometry)
      throw Error(`invalid terrain mesh in tile ${key}`);
    if (obj.parent !== scene || !children.has(obj))
      throw Error(`detached terrain mesh in tile ${key}`);
    if (!obj.visible) throw Error(`hidden terrain tile ${key}`);
    if (!obj.layers.test(camera.layers))
      throw Error(`wrong camera layer in tile ${key}`);
    if (obj.material !== mat) throw Error(`wrong material in tile ${key}`);
    const {
      attributes,
      index,
      drawRange,
      boundingSphere: sphere,
    } = obj.geometry;
    if (
      !sphere?.isSphere ||
      !Number.isFinite(sphere.radius) ||
      sphere.radius <= 0 ||
      !sphere.center.toArray().every(Number.isFinite)
    )
      throw Error(`invalid terrain bounds in tile ${key}`);
    const layout = {
      color: 3,
      normal: 3,
      position: 3,
      tile: 1,
      uv: 2,
      indices: 1,
    };
    if (Object.keys(attributes).length !== 5)
      throw Error(`wrong attributes in tile ${key}`);
    const parts = [];
    for (const [name, size] of Object.entries(layout)) {
      const attr = name === "indices" ? index : attributes[name];
      const view = attr?.array;
      if (
        !ArrayBuffer.isView(view) ||
        attr.itemSize !== size ||
        attr.normalized ||
        !Number.isInteger(attr.count) ||
        attr.count <= 0 ||
        attr.count !== view.length / size
      )
        throw Error(`invalid ${name} in tile ${key}`);
      parts.push(`${name}:${view.constructor.name}:${view.byteLength}\n`, view);
    }
    if (
      drawRange?.start !== 0 ||
      (drawRange.count !== Infinity && !Number.isInteger(drawRange.count)) ||
      drawRange.count < index.count
    )
      throw Error(`invalid terrain draw range in tile ${key}`);
    const bytes = await new Blob(parts).arrayBuffer();
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    const hex = Array.from(new Uint8Array(digest), (n) =>
      n.toString(16).padStart(2, "0"),
    ).join("");
    return [key, hex];
  });
  return {
    x,
    z,
    edits,
    revision,
    tiles: Object.fromEntries(await Promise.all(jobs)),
  };
}

function editCount(edits) {
  assert(edits?.constructor === Object, "expected sparse terrain edits");
  const columns = Object.entries(edits);
  assert(columns.length <= 1, "expected at most one terrain edit");
  if (!columns.length) return 0;
  const [[key, changes]] = columns;
  const [x, z] = key.split(",").map(Number);
  assert(
    [x, z].every((n) => inWorld(n) && Number.isInteger(n)) &&
      key === `${x},${z}`,
    "invalid edit column",
  );
  assert(
    changes?.constructor === Object && Object.keys(changes).length === 1,
    "expected one voxel edit",
  );
  const [[layer, value]] = Object.entries(changes);
  const y = Number(layer);
  assert(
    Number.isInteger(y) && String(y) === layer && y >= 0 && y < ceil,
    "invalid edit height",
  );
  assert(
    Number.isInteger(value) && value >= 0 && value < palette.length,
    "invalid edit value",
  );
  assert.notEqual(
    column({ edits: {} }, x, z)[y],
    value,
    "terrain edit changed nothing",
  );
  return 1;
}

export function verifyTerrain({ x, z, tiles, edits, revision }, expectedEdits) {
  assert.deepEqual(edits, expectedEdits, "wrong terrain edits");
  assert.equal(revision, editCount(expectedEdits), "wrong terrain revision");
  const keys = expectedKeys(x, z);
  assert.deepEqual(
    Object.keys(tiles).sort(),
    keys,
    `wrong visible tiles at ${x},${z}`,
  );
  const aggregate = createHash("sha256");
  for (const key of keys) {
    const [a, b] = key.split(",").map(Number);
    const packet = meshPacket({ edits: expectedEdits }, a, b);
    const hash = createHash("sha256");
    for (const name of [
      "color",
      "normal",
      "position",
      "tile",
      "uv",
      "indices",
    ]) {
      const view = packet[name];
      hash
        .update(`${name}:${view.constructor.name}:${view.byteLength}\n`)
        .update(view);
    }
    assert.equal(
      tiles[key],
      hash.digest("hex"),
      `terrain mismatch in tile ${key}`,
    );
    aggregate.update(`${key}:${tiles[key]}\n`);
  }
  return aggregate.digest("hex");
}
