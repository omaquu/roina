import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { createLoft } from "../engine/anime/loft.js";
import { presets, recipe } from "../engine/anime/recipe.js";
import { createCourier } from "../engine/anime/index.js";
const bytes = readFileSync("engine/anime/anime.wasm");
const module = new WebAssembly.Module(bytes);
const open = () => module;
test("Atelier: pinned binary and section data match; numeric construction is identical across engines", () => {
  const lock = JSON.parse(readFileSync("engine/anime/build.json"));
  for (const name of ["anime.blood", "package.blood", "anime.wasm"])
    assert.equal(
      createHash("sha256")
        .update(readFileSync("engine/anime/" + name))
        .digest("hex"),
      lock.sha256[name],
      name,
    );
  const loft = createLoft(open),
    ref = createLoft();
  const curves = Array.from({ length: 128 }, (_, j) => [
    j * 0.03,
    0.25 + j * 0.002,
    0.2 + 0.1 * Math.sin(j),
    0.1 * Math.sin(j / 9),
    0.121,
  ]);
  for (const n of [2, 3, 7, 17, 64, 128])
    for (const resolution of [8, 13, 39, 40, 128]) {
      const a = loft(curves.slice(0, n), resolution),
        b = ref(curves.slice(0, n), resolution);
      assert.equal(a.attributes.position.count, n * (resolution + 1));
      for (const k of ["position", "normal", "uv"])
        assert.deepEqual(a.attributes[k].array, b.attributes[k].array);
      assert.deepEqual(a.index.array, b.index.array);
      a.dispose();
      b.dispose();
    }
  assert.equal(loft.backend, "Blood");
  assert.equal(loft.bloodCalls, 30);
});
test("Atelier exposes a validated full recipe and builds with live Blood", () => {
  for (const p of presets) {
    const actor = createCourier(p, open);
    assert.deepEqual(
      recipe(JSON.parse(JSON.stringify(actor.recipe))),
      recipe(p),
    );
    assert.ok(actor.root.getObjectByName("Head socket"));
    assert.ok(
      actor.loft.calls >= 3 && actor.loft.bloodCalls === actor.loft.calls,
    );
    for (const speed of [0, 0.5, 1]) {
      actor.pose(1.7, speed);
      actor.root.updateMatrixWorld(true);
      actor.root.traverse((o) => {
        assert.ok(o.matrixWorld.elements.every(Number.isFinite));
        if (o.isMesh)
          assert.ok(
            o.geometry.attributes.position.array.every(Number.isFinite),
          );
      });
    }
    actor.dispose();
  }
});
