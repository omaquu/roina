// Verify the 96-frame native Prism benchmark. Readback is restricted to QA.
// Normal game traces do not transfer the compacted index buffer back to Blood.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";

async function trace(filename, stderr = false) {
  const lines = (await readFile("checks/" + filename, "utf8")).split(/\r?\n/);
  return lines
    .map((line) => line.trim())
    .filter((line) => line && (!stderr || line.startsWith("{")))
    .map(JSON.parse);
}

const cpu = await trace("prism.jsonl");
const gpu = await trace("compute.jsonl");
const log = await trace("compute.log", true);
function rows(data, type, count) {
  const found = data.filter((row) => row.type === type);
  assert.equal(found.length, count, "Unexpected " + type + " count");
  return found;
}

const cuts = rows(cpu, "asset", 96);
const meshes = rows(gpu, "asset_gpu", 96);
const commands = rows(log, "compute", 96);
rows(gpu, "asset", 0);
assert.deepEqual(rows(gpu, "result", 1), rows(cpu, "result", 1));
const frames = (data) =>
  rows(data, "frame", 96).map(({ frame, ticks, steps, draws }, i) => {
    assert.equal(frame, i + 1);
    assert.equal(draws, 3, "Expected sky, model and HUD on frame " + frame);
    return [frame, ticks, steps, draws];
  });
assert.deepEqual(frames(gpu), frames(cpu));

// Pin one ALL frame to the actual packed little-endian u16 source bank.
// Otherwise a consistently broken copy (e.g. all zero indices) would pass.
// Regenerate the digest from the cooker's decoded index_data() only when
// the Prism sculpture, partition or welding contract changes.
const all = cuts.findIndex((r) => r.all);
assert.ok(all >= 0 && cuts.some((r) => !r.all && r.triangles < 764));
const source = commands[all].indices;
assert.equal(source.length, 764 * 3);
const packed = Buffer.alloc(source.length * 2);
for (const [i, id] of source.entries()) {
  assert.ok(Number.isInteger(id) && id >= 0 && id < 2095);
  packed.writeUInt16LE(id, 2 * i);
}
assert.equal(
  createHash("sha256").update(packed).digest("hex"),
  "e83fe7d09124a8f1fcc779b65db0b051dc973c73580c9fe493b23af3ac7409aa",
  "ALL indices differ from the cooked Prism asset",
);

// The cooker partitions 764 triangles into 48 balanced leaves. Rebuild the
// expected prefix sums and element order using only the CPU's selected IDs.
const offset = (leaf) => 3 * Math.floor((leaf * 764) / 48);
for (const [i, cut] of cuts.entries()) {
  const label = "Frame " + (i + 1);
  assert.equal(cut.total, 48, label);
  assert.equal(cut.full, 764, label);
  assert.equal(meshes[i].all, cut.all, label);
  assert.equal(meshes[i].total, cut.total, label);
  assert.equal(meshes[i].first, 8, label);
  const { args, ends, indices } = commands[i];
  assert.deepEqual(args, [cut.triangles * 3, 1, 0, 0, 0], label + " arguments");
  assert.equal(ends.length, 48, label);
  assert.equal(indices.length, args[0], label);
  const visible = [];
  let count = 0;
  for (let j = 0; j < 48; j++) {
    if (ends[j] > count) visible.push(j + 8);
    if (cut.ids.includes(j + 8)) {
      for (let k = offset(j); k < offset(j + 1); k++) {
        assert.equal(indices[count], source[k], label + " index " + count);
        count++;
      }
    }
    assert.equal(ends[j], count, label + " prefix at cluster " + j);
  }
  assert.equal(count, args[0], label + " drawn index count");
  assert.deepEqual(visible, cut.ids, label + " visible cluster IDs");
}
console.log(
  "Native compute matched 96 Prism frames, indirect arguments, visible IDs, compacted indices and final state.",
);
