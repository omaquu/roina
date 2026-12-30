// Optional local test with the pinned compiler. Capture the sensor stream
// from actual JS gameplay, then compare every native output byte, not a hash.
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
import { create, simulate } from "../src/games/iron/sim.js";
import { revealJS } from "../src/games/iron/vision.js";
import { seeds, ticks, input, destination } from "./sight-replay.mjs";

// Keep the generated test small. Each integer encodes count*3 + state.
function runs(grid) {
  const out = [];
  for (let i = 0; i < grid.length; ) {
    let end = i + 1;
    while (end < grid.length && grid[i] === grid[end]) end++;
    out.push((end - i) * 3 + grid[i]);
    i = end;
  }
  return out;
}
function scalar(x) {
  assert.ok(Number.isFinite(x));
  return Number.isInteger(x) ? `${x}.0` : String(x);
}
const code = [
  readFileSync("engine/sight/sight.blood", "utf8"),
  `
fn verifyGrid(grid: [u8], expected: [u32]) {
    let start = 0u64
    for n in 0u64..expected.len() {
        let item = expected[n]
        let stop = start + (item / 3).to_u64()
        for j in start..stop {
            assert grid[j].to_u32() == item % 3
        }
        start = stop
    }
    assert start == 1632
}
`,
];
let updates = 0,
  cells = 0;
for (const seed of seeds) {
  code.push(
    `test "Iron visibility for seed ${seed}" {`,
    "    let grid: Vec<u8> = Vec.filled(1632, 0)",
  );
  const capture = (s) => {
    const observers = s.units
      .filter((a) => a.side < 0 && a.hp > 0)
      .flatMap((a) => [a.x, a.z, a.fixed ? 15 : 12]);
    revealJS(s);
    // Blood 0.0.28 allows the package test to call the export directly,
    // but rejects that call in a generated helper. Only the comparison is shared.
    code.push(
      `    assert step([${observers.map(scalar).join(", ")}], mut grid, 48, -47.0, -33.0, 2.0) == 1632`,
      `    verifyGrid(grid, [${runs(s.history).join(", ")}])`,
    );
    updates++;
    cells += s.history.length;
  };
  const s = create(seed, capture);
  for (let n = 0; n < ticks; n++)
    simulate(s, 1 / 60, input(n), destination(n, seed), null, capture);
  assert.equal(s.result || false, false);
  code.push("}", "");
}
mkdirSync("checks", { recursive: true });
const cwd = mkdtempSync("checks/sight-native-");
copyFileSync("engine/sight/package.blood", join(cwd, "package.blood"));
writeFileSync(join(cwd, "sight.blood"), code.join("\n"));
console.log("Native visibility fixture:", {
  cwd,
  seeds,
  ticks,
  updates,
  cells,
});
// Never run arbitrary text received from a file URL or an external package.
const run = (args) =>
  execFileSync("blood", args, {
    cwd,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "inherit"],
  });
assert.match(run(["--version"]), /\b0\.0\.28\b/);
const result = run(["test", "--engine", "native"]);
console.log(result.trim());
assert.match(result, /passed=8\b/);
assert.match(result, /failed=0\b/);
