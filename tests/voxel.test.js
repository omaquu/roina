import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { mesh } from "../src/games/block/terrain.js";
import { create } from "../src/games/block/sim.js";
const bytes = readFileSync(process.env.ROINA_WASM || "engine/voxel/faces.wasm");
const mod = new WebAssembly.Module(bytes);
const digest = (g) => {
  const h = createHash("sha256");
  for (const a of [...Object.values(g.attributes), g.index]) h.update(a.array);
  return h.digest("hex");
};
test("BlockCraft baseline from main 12b03ef: all attributes and indices", () => {
  for (const [x, z, id] of [
    [0, 0, "512d5cd2481b356c660a8149a0a305338913f3e64d437e44f9cbe3ba73322375"],
    [-2, 1, "c5f8eb35db6b87ca269b54bceee99c047dee6f83c647b8725dc44e9a310a9e5a"],
    [3, -4, "00844921f6359491e1b15c41aca734ff097bbeb38a6657c8e2180e547595495e"],
  ])
    assert.equal(digest(mesh(create(), x, z)), id);
});
test("Blood ABI matches all six neighbor tests on dense, empty and random halos", async () => {
  assert.deepEqual(WebAssembly.Module.imports(mod), []);
  const { makeFaces } = await import("../engine/voxel/kernel.js");
  const faces = makeFaces(mod);
  const field = new Uint8Array(10976);
  let seed = 99;
  assert.throws(() => faces(field.subarray(1)), RangeError);
  for (let t = 0; t < 33; t++) {
    for (let i = 0; i < field.length; i++)
      field[i] =
        t === 0
          ? 1
          : t === 1
            ? 0
            : ((seed = (Math.imul(seed, 1664525) + 0x3c6ef35f) >>> 0) >>> 29) %
              3;
    const out = faces(field);
    const expected = new Uint8Array(field.length);
    for (let y = 1; y <= 54; y++)
      for (let z = 1; z <= 12; z++)
        for (let x = 1; x <= 12; x++) {
          const i = x + z * 14 + y * 196;
          if (field[i])
            [-1, 1, -196, 196, -14, 14].forEach((d, b) => {
              if (!field[i + d]) expected[i] |= 1 << b;
            });
        }
    assert.deepEqual(out, expected);
  }
});
test("worker packet rebuilds byte-identical greedy meshes after border edits", async () => {
  const { makeFaces } = await import("../engine/voxel/kernel.js");
  const { meshPacket, geometry, chunkEdits } = await import(
    "../src/games/block/terrain.js"
  );
  const faces = makeFaces(mod);
  const s = create();
  s.edits = {
    "-1,2": { 17: 9 },
    "12,2": { 18: 0 },
    "99,90": { 21: 5 },
    "0,1": { 20: 12 },
  };
  for (const a of [-1, 0, 1]) {
    const edits = chunkEdits(s, a, 0);
    assert.ok(!edits["99,90"]);
    let calls = 0;
    const packet = meshPacket({ edits }, a, 0, (field) => {
      calls++;
      return faces(field);
    });
    assert.equal(calls, 1);
    assert.equal(
      digest(geometry(structuredClone(packet))),
      digest(mesh(s, a, 0)),
    );
  }
});
