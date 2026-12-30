import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { makeSight, stepSightJS } from "../engine/sight/kernel.js";
import { createVision } from "../src/games/iron/vision.js";
import { create, simulate, seen } from "../src/games/iron/sim.js";
import { seeds, ticks, input, destination } from "../tools/sight-replay.mjs";
const bytes = readFileSync(
  process.env.ROINA_SIGHT || "engine/sight/sight.wasm",
);
const mod = new WebAssembly.Module(bytes);
const oracle = (s) =>
  s.history.map((old, j) =>
    seen(s, { x: (j % 48) * 2 - 47, z: Math.floor(j / 48) * 2 - 33 })
      ? 2
      : old
        ? 1
        : 0,
  );

test("pinned Blood visibility sources and binary match the recorded ABI", () => {
  const lock = JSON.parse(readFileSync("engine/sight/build.json", "utf8"));
  assert.equal(lock.abi, 1);
  assert.equal(lock.blood, "0.0.28");
  for (const file of ["package.blood", "sight.blood", "sight.wasm"])
    assert.equal(
      createHash("sha256")
        .update(readFileSync("engine/sight/" + file))
        .digest("hex"),
      lock.sha256[file],
    );
  assert.deepEqual(WebAssembly.Module.imports(mod), []);
});
test("Blood and JS agree for moving, overlapping, removed and edge-boundary observers", () => {
  const step = makeSight(mod);
  let seed = 8235;
  const random = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (const [w, h] of [
    [48, 34],
    [15, 15],
    [1, 1],
    [9, 44],
  ]) {
    const settings = { width: w, originX: -w + 1, originZ: -h + 1, spacing: 2 };
    const a = new Uint8Array(w * h),
      b = a.slice();
    for (let n = 0; n < 90; n++) {
      const sensors = Float64Array.from({ length: 3 * (n % 29) }, (_, i) =>
        i % 3 === 2 ? random() * 17 - 1 : (random() - 0.5) * 95,
      );
      assert.equal(step(a, sensors, settings), a.length);
      stepSightJS(b, sensors, settings);
      assert.deepEqual(a, b);
    }
  }
  const g = new Uint8Array(3);
  step(g, new Float64Array([0, 0, 5]), {
    width: 3,
    originX: 2,
    originZ: 4,
    spacing: 1,
  });
  assert.deepEqual([...g], [2, 0, 0]);
});
test("authoritative sight follows a real seeded Iron replay in lockstep across native grid semantics, JS and WASM", () => {
  const results = new Set();
  for (const seed of seeds) {
    const js = createVision(),
      wasm = createVision(() => makeSight(mod));
    const a = create(seed, js.update),
      b = create(seed, wasm.update);
    assert.equal(wasm.backend, "Blood");
    assert.equal(js.backend, "JS");
    assert.deepEqual(a.history, oracle(a));
    assert.deepEqual(b.history, a.history);
    let previous = b.history.slice(),
      updates = 0,
      remembered = 0;
    for (let n = 0; n < ticks; n++) {
      const p = destination(n, seed);
      simulate(a, 1 / 60, input(n), p, null, js.update);
      simulate(b, 1 / 60, input(n), p, null, wasm.update);
      assert.deepEqual(b.history, a.history);
      assert.equal(b.ore, a.ore);
      assert.equal(b.seed, a.seed);
      if (updates !== wasm.steps) {
        updates = wasm.steps;
        assert.deepEqual(b.history, oracle({ ...b, history: previous }));
        previous = b.history.slice();
        remembered = Math.max(
          remembered,
          b.history.filter((v) => v === 1).length,
        );
      }
    }
    assert.ok(remembered > 20);
    assert.ok(wasm.steps >= 72);
    assert.equal(wasm.bloodSteps, wasm.steps);
    assert.deepEqual(b, a);
    results.add(a.history.join(""));
  }
  assert.equal(results.size, seeds.length);
});
// Same four states as the native 'scout turns across rows' test in sight.blood.
test("native scout fixture matches the complete JS and WASM histories", () => {
  const layout = { width: 3, originX: -3, originZ: 1, spacing: 2 };
  for (const step of [stepSightJS, makeSight(mod)]) {
    const grid = new Uint8Array(6);
    for (const [x, z, expected] of [
      [-3, 1, [2, 0, 0, 0, 0, 0]],
      [-1, 1, [1, 2, 0, 0, 0, 0]],
      [-1, 3, [1, 1, 0, 0, 2, 0]],
      [-1, 1, [1, 2, 0, 0, 1, 0]],
    ]) {
      assert.equal(step(grid, new Float64Array([x, z, 1]), layout), 6);
      assert.deepEqual([...grid], expected);
    }
  }
});
test("defeat recomputes the last visibility state even between normal 6 Hz samples", () => {
  for (const seed of [946, 13, 4559]) {
    const vision = createVision(() => makeSight(mod));
    const s = create(seed, vision.update),
      idle = { down: () => false, tap: () => false, up: () => false, wheel: 0 };
    for (let n = 0; n < 60 * 600 && !s.result; n++)
      simulate(s, 1 / 60, idle, null, null, vision.update);
    assert.equal(s.result, "loss");
    assert.equal(s.units.filter((a) => a.side < 0 && a.hp > 0).length, 0);
    assert.equal(vision.visible, 0);
    assert.ok(vision.explored > 0);
    assert.equal(vision.steps, vision.bloodSteps);
    assert.ok(s.history.every((c) => c === 0 || c === 1));
  }
});
test("a late trap preserves prior exploration and retires only that instance", () => {
  const step = makeSight(mod);
  let calls = 0;
  const sight = createVision(() => (...args) => {
    if (++calls === 5) {
      args[0].fill(0);
      throw Error("interrupted write");
    }
    return step(...args);
  });
  const untouched = createVision(() => makeSight(mod));
  const a = create(946, sight.update),
    b = create(946, untouched.update);
  for (let n = 0; n < 240; n++) {
    for (const [s, v] of [
      [a, sight],
      [b, untouched],
    ])
      simulate(s, 1 / 60, input(n), destination(n, 946), null, v.update);
    assert.deepEqual(a.history, b.history);
  }
  assert.equal(calls, 5);
  assert.equal(sight.bloodSteps, 4);
  assert.equal(sight.backend, "JS fallback");
  assert.equal(untouched.bloodSteps, untouched.steps);
  assert.ok(a.history.includes(1));
});

test("a sector change reveals the new base without inheriting the explored frontier", () => {
  const v = createVision(() => makeSight(mod));
  const s = create(946, v.update);
  for (let n = 0; n < 240; n++)
    simulate(s, 1 / 60, input(n), destination(n, 946), null, v.update);
  const prior = s.history.slice();
  // Isolate the existing sector transition; this is not the measured route.
  s.units.find((a) => a.side > 0 && a.kind === "hq").hp = 0;
  simulate(s, 1 / 60, input(240), null, null, v.update);
  assert.ok(s.transition);
  const before = v.steps;
  simulate(s, 1 / 60, { ...input(241), action: "tech0" }, null, null, v.update);
  assert.equal(s.stage, 1);
  assert.equal(v.steps, before + 1);
  assert.equal(v.bloodSteps, v.steps);
  assert.deepEqual(s.history, oracle({ ...s, history: Array(1632).fill(0) }));
  assert.ok(s.history.some((c, j) => c === 0 && prior[j] !== 0));
});

test("a failed instance is discarded; JS retries the same step from the original history", () => {
  let calls = 0;
  const trial = createVision(() => (grid) => {
    grid.fill(2);
    calls++;
    throw Error("test trap");
  });
  const s = create(946, trial.update);
  assert.equal(trial.backend, "JS fallback");
  assert.equal(trial.bloodSteps, 0);
  assert.deepEqual(s.history, oracle({ ...s, history: Array(1632).fill(0) }));
  trial.update(s);
  assert.equal(calls, 1);
  const blocked = createVision(() => {
    throw Error("blocked WASM");
  });
  const t = create(946, blocked.update);
  assert.equal(blocked.backend, "JS fallback");
  assert.deepEqual(t.history, s.history);
});
