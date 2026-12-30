// Record the actual scalar ABI at the DuneTracks boundary. Only numeric
// fixtures and the local package enter the isolated native Blood project.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { descentJS, makeDescent } from "../engine/descent/kernel.js";
import { Tape } from "../engine/lab/session.js";
import { makeSand } from "../engine/sand/kernel.js";
import { create } from "../src/games/dune/sim.js";
import { DuneTracks } from "../src/games/dune/tracks.js";
import { motion } from "../src/lab/trials/motion.js";

const root = join(import.meta.dirname, "..");
const dir = join(root, "engine/descent");
const descent = new WebAssembly.Module(
  readFileSync(process.env.ROINA_DESCENT ?? join(dir, "descent.wasm")),
);
const sand = new WebAssembly.Module(
  readFileSync(process.env.ROINA_SAND ?? join(root, "engine/sand/sand.wasm")),
);
const dt = 1 / 60;

function capture(name, segments, straight) {
  const tape = new Tape(segments);
  const samples = [];
  const tracks = new DuneTracks(
    create(),
    () => makeSand(sand),
    null,
    () => {
      const run = makeDescent(descent);
      return (...args) => {
        const speed = run(...args);
        samples.push({ args, speed });
        return speed;
      };
    },
  );
  const ref = new DuneTracks(create(), null);
  const observe = motion.dune.track(tracks.s);
  let passedAt,
    left = 0,
    right = 0;
  // Play the entire input, including the tail after the first Lab pass.
  for (let tick = 1; tick <= tape.length; tick++) {
    const input = tape.next();
    const before = samples.length;
    const { speed, yaw } = tracks.s;
    const at = `${name} tick ${tick}`;
    tracks.step(dt, input);
    ref.step(dt, input);
    // Descent catches exceptions and retries in JS. Assert outside the factory.
    assert.equal(tracks.descent.backend, "Blood", `${at}: descent backend`);
    assert.equal(tracks.surface.backend, "Blood", `${at}: sand backend`);
    const s = tracks.s;
    assert.deepEqual(s, ref.s, at);
    assert.equal(samples.length - before, Number(s.surfing), at);
    if (straight) assert.equal(s.surfing, input.down("ShiftLeft"), at);
    if (s.surfing) {
      const sample = samples[before];
      assert.deepEqual(sample.args, [speed, s.grade, s.steer, dt], at);
      sample.expected = descentJS(...sample.args);
      assert.equal(sample.speed, sample.expected, at);
      assert.equal(s.speed, sample.speed, at);
      if (straight) assert.equal(s.steer, 0, at);
      // Drag is symmetric, so speed parity alone cannot detect swapped A/D.
      const turn = Math.sin(s.yaw - yaw);
      if (input.down("KeyA") && s.steer < -0.5 && turn < 0) left++;
      if (input.down("KeyD") && s.steer > 0.5 && turn > 0) right++;
    }
    if (observe(s, input, { tracks }).passed) passedAt ??= tick;
  }
  assert.ok(passedAt, `${name}: Lab goal not reached`);
  if (!straight) assert.ok(left && right, `${name}: missing signed turns`);
  const { steps, bloodSteps, bloodStamps, marks, slide } = tracks.reading();
  assert.ok(steps > 0 && bloodStamps >= marks && marks > 0);
  assert.equal(steps, bloodSteps);
  assert.ok(samples.length > 0);
  assert.equal(slide.solverSteps, samples.length);
  assert.equal(slide.bloodSteps, samples.length);
  return {
    name,
    samples,
    summary: {
      name,
      ticks: tape.length,
      passedAt,
      slideTicks: samples.length,
      leftTicks: left,
      rightTicks: right,
      sandSteps: bloodSteps,
      peakMps: slide.peak,
      distanceM: slide.distance,
    },
  };
}

// Steering relaxes almost to zero after a turn. Expand negative exponents
// rather than rounding away the tail or relying on Blood exponent syntax.
function scalar(x) {
  assert.ok(Number.isFinite(x));
  if (Object.is(x, -0)) return "-0.0";
  if (Number.isInteger(x)) return `${x}.0`;
  const [digits, exponent] = Math.abs(x).toString().split("e-");
  if (!exponent) return String(x);
  const zeros = "0".repeat(Number(exponent) - 1);
  const literal = `${x < 0 ? "-" : ""}0.${zeros}${digits.replace(".", "")}`;
  assert.equal(Number(literal), x);
  return literal;
}

function fixture({ name, samples }) {
  const column = (get) => `[${samples.map((s) => scalar(get(s))).join(", ")}]`;
  return `
test "${name} scalar replay" {
    let speeds: [f64] = ${column((s) => s.args[0])}
    let grades: [f64] = ${column((s) => s.args[1])}
    let steering: [f64] = ${column((s) => s.args[2])}
    let expected: [f64] = ${column((s) => s.expected)}
    assert expected.len() == ${samples.length}
    for i in 0u64..expected.len() {
        assert step(speeds[i], grades[i], steering[i], ${scalar(dt)}) == expected[i]
    }
}
`;
}

const runs = [
  capture("Dune Lab", motion.dune.demo, false),
  capture(
    "W to Shift",
    [
      { ticks: 152, keys: ["KeyW"] },
      { ticks: 400, keys: ["ShiftLeft"] },
    ],
    true,
  ),
];
const source = readFileSync(join(dir, "descent.blood"), "utf8");
const checks = join(root, "checks");
mkdirSync(checks, { recursive: true });
const cwd = mkdtempSync(join(checks, "descent-native-"));
copyFileSync(join(dir, "package.blood"), join(cwd, "package.blood"));
writeFileSync(join(cwd, "descent.blood"), source + runs.map(fixture).join(""));
const run = (args) =>
  execFileSync("blood", args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
  }).trim();
assert.match(run(["--version"]), /^blood 0\.0\.28(?:\s|$)/);
const result = run(["test", "--engine", "native"]);
const total = source.match(/^test "/gm).length + runs.length;
assert.equal(
  result,
  `ok listed=0 picked=${total} executed=${total} passed=${total} failed=0 skipped=0 refused=0`,
);
console.log(
  "Native, WASM and JS descent samples:",
  runs.reduce((n, r) => n + r.samples.length, 0),
  runs.map((r) => r.summary),
);
console.log(result);
