// Exercise the real swept contacts in native Blood, not a JS reproduction of
// its result. Only generated local numeric fixtures enter the temporary copy.
import {
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
import assert from "node:assert/strict";
import { stepSandJS, makeSand } from "../engine/sand/kernel.js";
import { stamp, WIDTH, RADIUS } from "../engine/sand/brush.js";
import { PITCH } from "../engine/sand/store.js";
import { DuneTracks } from "../src/games/dune/tracks.js";
import { create } from "../src/games/dune/sim.js";
const module = new WebAssembly.Module(
  readFileSync(process.env.ROINA_SAND ?? "engine/sand/sand.wasm"),
);
const wasm = makeSand(module);
const code = [
  readFileSync("engine/sand/sand.blood", "utf8"),
  `
fn unpackRun(mut output: [i32], runs: [u32]) {
    let i = 0u64
    for k in 0u64..runs.len() {
        let stop = i + (runs[k] / 256).to_u64()
        for j in i..stop { output[j] = (runs[k] % 256).to_i32() - 120 }
        i = stop
    }
    assert i == output.len()
}
fn verifyRun(output: [i32], runs: [u32]) {
    let expected: Vec<i32> = Vec.filled(1089, 0)
    unpackRun(mut expected, runs)
    for i in 0u64..1089 { assert output[i] == expected[i] }
}
`,
];
function packed(cells) {
  const runs = [];
  for (let k = 0; k < cells.length; ) {
    let end = k + 1;
    while (end < cells.length && cells[k] === cells[end]) end++;
    assert.ok(Number.isInteger(cells[k]) && Math.abs(cells[k]) <= 120);
    runs.push(256 * (end - k) + cells[k] + 120);
    k = end;
  }
  return `[${runs.join(", ")}]`;
}
const scalar = (x) => {
  assert.ok(Number.isFinite(x));
  return Number.isInteger(x) ? `${x}.0` : x.toString();
};
let count = 0,
  cells = 0,
  stencil = null;
const seen = { step: 0, land: 0, surf: 0 };
function capture(bed, delta, brush, report, width, talus, phase) {
  const params = stencil;
  stencil = null;
  if (
    params &&
    ++seen[params[5]] === { step: 5, land: 1, surf: 7 }[params[5]]
  ) {
    const [ox, oz, x, z, yaw, kind] = params;
    const heading = [
      x - (ox + RADIUS) * PITCH,
      z - (oz + RADIUS) * PITCH,
      Math.sin(yaw),
      Math.cos(yaw),
    ];
    const type = ["step", "land", "surf"].indexOf(kind);
    code.push(
      `test "real ${kind} and the first eight settling passes" {`,
      `    let bed: [i32] = [${bed.join(", ")}]`,
      `    let delta: Vec<i32> = Vec.filled(1089, 0)`,
      `    unpackRun(mut delta, ${packed(delta)})`,
      `    let brush: Vec<i32> = Vec.filled(1089, 0)`,
      `    let clear: Vec<i32> = Vec.filled(1089, 0)`,
      `    let report: Vec<i32> = Vec.filled(3, -1)`,
      `    assert imprint(mut brush, ${heading.map(scalar).join(", ")}, ${type}) == 1089`,
      `    verifyRun(brush, ${packed(brush)})`,
    );
    const a = delta.slice(),
      b = delta.slice(),
      mask = new Int32Array(brush.length),
      r = new Int32Array(3),
      t = new Int32Array(3);
    wasm.stamp(mask, ...params);
    assert.deepEqual(mask, brush);
    assert.equal(width, WIDTH);
    cells += brush.length;
    for (let n = 0; n < 9; n++) {
      if (n === 1) mask.fill(0);
      const parity = (phase + n) % 2;
      stepSandJS(bed, a, mask, r, width, talus, parity);
      wasm(bed, b, mask, t, width, talus, parity);
      assert.deepEqual(b, a);
      assert.deepEqual(t, r);
      cells += a.length;
      code.push(
        `    assert step(bed, mut delta, ${n ? "clear" : "brush"}, mut report, ${width}, ${talus}, ${parity}) == 1089`,
        `    assert report[0] == ${r[0]} && report[1] == ${r[1]} && report[2] == ${r[2]}`,
        `    verifyRun(delta, ${packed(a)})`,
      );
    }
    code.push("}", "");
    count++;
  }
  return stepSandJS(bed, delta, brush, report, width, talus, phase);
}
capture.stamp = (field, ...args) => {
  stencil = args;
  stamp(field, ...args);
};
const tracks = new DuneTracks(create(), () => capture);
for (const [n, held] of [
  [84, ["KeyW", "KeyA"]],
  [45, ["Space"]],
  [190, []],
  [68, ["ShiftLeft", "KeyD"]],
]) {
  for (let i = 0; i < n; i++)
    tracks.step(1 / 60, {
      down: (k) => held.includes(k),
      tap: () => false,
      dx: 0,
    });
}
assert.equal(count, 3);
assert.ok(tracks.surface.bloodSteps === tracks.surface.steps);
mkdirSync("checks", { recursive: true });
const cwd = mkdtempSync("checks/sand-native-");
copyFileSync("engine/sand/package.blood", join(cwd, "package.blood"));
writeFileSync(join(cwd, "sand.blood"), code.join("\n"));
const run = (args) =>
  execFileSync("blood", args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
  });
assert.match(run(["--version"]), /\b0\.0\.28\b/);
const result = run(["test", "--engine", "native"]);
console.log("Native, WASM and JS contact cells:", cells, cwd, result.trim());
const total = code[0].match(/^test "/gm).length + count;
for (const k of [
  "picked",
  "executed",
  "passed",
  "failed",
  "skipped",
  "refused",
])
  assert.match(
    result,
    new RegExp(
      `\\b${k}=${["picked", "executed", "passed"].includes(k) ? total : 0}\\b`,
    ),
  );
