import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { descentJS, makeDescent } from "../engine/descent/kernel.js";
import { makeSand } from "../engine/sand/kernel.js";
import { Tape } from "../engine/lab/session.js";
import { motion } from "../src/lab/trials/motion.js";
import { DuneTracks } from "../src/games/dune/tracks.js";
import { create } from "../src/games/dune/sim.js";
const dir = "engine/descent/";
const module = new WebAssembly.Module(
  readFileSync(process.env.ROINA_DESCENT ?? dir + "descent.wasm"),
);
const ground = new WebAssembly.Module(
  readFileSync(process.env.ROINA_SAND ?? "engine/sand/sand.wasm"),
);

test("descent: source pin, no imports, one guarded scalar contract, failed calls cannot enter play", () => {
  const lock = JSON.parse(readFileSync(dir + "build.json", "utf8"));
  assert.equal(lock.abi, 1);
  assert.equal(lock.blood, "0.0.28");
  for (const name of ["package.blood", "descent.blood", "descent.wasm"])
    assert.equal(
      createHash("sha256")
        .update(readFileSync(dir + name))
        .digest("hex"),
      lock.sha256[name],
      name,
    );
  assert.deepEqual(WebAssembly.Module.imports(module), []);
  const api = new WebAssembly.Instance(module).exports;
  const fn = makeDescent(module);
  assert.equal(api.roina_descent.length, 4);
  assert.throws(() => makeDescent(ground), TypeError);
  const invalid = [
    [-60.1, 60.1],
    [-2.001, 2.01],
    [-1.001, 1.001],
    [0, -0.00001, 0.121],
  ];
  for (const [axis, values] of invalid.entries())
    for (const v of [...values, NaN, Infinity, -Infinity]) {
      const args = [7, -0.12, 0.85, 1 / 60];
      args[axis] = v;
      assert.equal(api.roina_descent(...args), -999);
      assert.throws(() => fn(...args), RangeError);
    }
  assert.equal(fn(7, -0.12, 0.85, 1 / 60), descentJS(7, -0.12, 0.85, 1 / 60));
});
test("descent: f64 output equals JS at saturation, zero input, tapers, signs and seeded sub-steps", () => {
  const fn = makeDescent(module);
  let n = 0,
    seed = 1923;
  const r = () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  function check(v, g, s, dt) {
    assert.equal(fn(v, g, s, dt), descentJS(v, g, s, dt), `mismatch at ${n}`);
    n++;
  }
  for (const v of [-60, -6, -1, 0, 1e-8, 5, 8.999, 9, 10, 23, 60])
    for (const g of [-2, -1, -0.5, -0.001, 0, 0.001, 0.5, 1, 2])
      for (const s of [-1, -0.3, 0, 0.3, 1])
        for (const dt of [1 / 240, 1 / 60, 1 / 50, 0.12]) check(v, g, s, dt);
  for (let k = 0; k < 20000; k++)
    check(r() * 120 - 60, r() * 4 - 2, r() * 2 - 1, 0.12 * (1 - r()));
  console.log("Blood and JS descent samples:", n);
});

test("descent: the actual Lab tape matches JS on each tick with sand, during turns and on a late trap", () => {
  const tape = new Tape(motion.dune.demo);
  const blood = new DuneTracks(
    create(),
    () => makeSand(ground),
    null,
    () => makeDescent(module),
  );
  const ref = new DuneTracks(create(), null);
  let n = 0;
  const trapped = new DuneTracks(
    create(),
    () => makeSand(ground),
    null,
    () => {
      const run = makeDescent(module);
      return (...args) => {
        if (++n === 140) throw new WebAssembly.RuntimeError("late fault");
        return run(...args);
      };
    },
  );
  let right = false,
    left = false;
  for (let j = 0; j < tape.length; j++) {
    const input = tape.next();
    for (const t of [blood, ref, trapped]) t.step(1 / 60, input);
    for (const t of [blood, trapped]) {
      assert.deepEqual(t.s, ref.s);
      assert.deepEqual(t.frame, ref.frame);
      assert.equal(t.surface.store.negative, ref.surface.store.negative);
      assert.equal(t.surface.store.positive, ref.surface.store.positive);
      assert.equal(t.surface.store.sum, 0);
      assert.equal(t.slide.distance, ref.slide.distance);
    }
    if (blood.s.surfing) {
      right ||= blood.s.steer > 0.5;
      left ||= blood.s.steer < -0.5;
    }
  }
  const a = blood.reading(),
    b = trapped.reading();
  assert.ok(
    right &&
      left &&
      a.slide.drop >= 16 &&
      a.slide.distance >= 70 &&
      a.slide.rutMM >= 5,
  );
  assert.equal(a.backend, "Blood");
  assert.equal(a.steps, a.bloodSteps);
  assert.ok(a.bloodStamps >= a.marks && a.marks > 240);
  assert.equal(a.slide.backend, "Blood");
  assert.equal(a.slide.bloodSteps, a.slide.solverSteps);
  assert.ok(a.slide.solverSteps > 300);
  assert.equal(b.slide.solverSteps, a.slide.solverSteps);
  assert.equal(b.slide.backend, "JS fallback");
  assert.equal(b.slide.bloodSteps, 139);
  assert.equal(n, 140);
  assert.equal(b.backend, "Blood");
  assert.equal(b.steps, b.bloodSteps);
  assert.equal(b.slide.rutMM, a.slide.rutMM);
  console.log(
    "Complete tape (including input buffer after pass)",
    tape.length,
    a.slide,
  );
});
