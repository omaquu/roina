// Long input-only acceptance route. No renderer, state injection or time skips.
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { create, target } from "../src/games/dune/sim.js";
import { DuneTracks } from "../src/games/dune/tracks.js";
import { makeSand } from "../engine/sand/kernel.js";
import { makeDescent } from "../engine/descent/kernel.js";
const module = new WebAssembly.Module(
  readFileSync(process.env.ROINA_SAND ?? "engine/sand/sand.wasm"),
);
const s = create();
const speed = new WebAssembly.Module(
  readFileSync(process.env.ROINA_DESCENT ?? "engine/descent/descent.wasm"),
);
const tracks = new DuneTracks(
  s,
  () => makeSand(module),
  null,
  () => makeDescent(speed),
);
const realms = [];
let peakPages = 0,
  slideSteps = 0,
  steps = 0,
  stencils = 0,
  ticks = 0,
  carves = 0;
for (; !s.result && ticks < 130000; ticks++) {
  const q = target(s),
    d = Math.hypot(s.x - q.x, s.z - q.z),
    alt = s.y - tracks.height(s.x, s.z);
  const keys = ["KeyQ", "ShiftLeft"],
    tap = [];
  if (q.alt && d < 47 && alt < q.alt + 0.5) keys.push("Space");
  if (s.echo >= 0) tap.push("Digit" + (s.song[s.echo] + 1));
  if (s.pulse < 0) tap.push("KeyE");
  const k = s.level,
    n = tracks.surface.steps,
    d0 = tracks.descent.bloodSteps,
    p = tracks.surface.bloodStamps,
    c = tracks.carves;
  tracks.step(1 / 60, {
    tap: (k) => tap.includes(k),
    down: (k) => keys.includes(k),
  });
  s.events.length = 0;
  const a = tracks.surface;
  if (s.level !== k || s.result) {
    realms.push({ realm: k + 1, total: s.total, tick: ticks + 1 });
    if (!s.result) {
      assert.equal(a.store.size, 0);
      assert.equal(a.steps, 0);
      assert.equal(tracks.descent.steps, 0);
      assert.equal(tracks.slide.distance, 0);
      assert.equal(tracks.witness, null);
    }
  }
  if (s.level === k) {
    slideSteps += tracks.descent.bloodSteps - d0;
    steps += a.steps - n;
    stencils += a.bloodStamps - p;
    carves += tracks.carves - c;
  }
  assert.equal(a.backend, "Blood");
  assert.equal(tracks.descent.backend, "Blood");
  assert.equal(tracks.descent.bloodSteps, tracks.descent.steps);
  assert.equal(a.steps, a.bloodSteps);
  assert.equal(a.store.sum + a.store.retired, 0);
  assert.ok(a.store.size <= 2048 && a.active <= 12);
  peakPages = Math.max(peakPages, a.store.size);
}
console.log({
  ticks,
  slideSteps,
  steps,
  stencils,
  carves,
  peakPages,
  realms,
  summary: s.summary,
});
assert.ok(stencils >= carves);
assert.equal(s.result, "win", s.summary);
assert.equal(s.total, 102);
assert.equal(realms.length, 9);
assert.ok(carves > 20000 && steps > carves);
assert.ok(slideSteps >= carves);
