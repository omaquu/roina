import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { formatComparison } from "../tools/stream/report.mjs";

const conditions = {
  schema: 1,
  passed: true,
  browser: "chromium",
  platform: "linux",
  cpu: "Test CPU",
  node: "v24.14.0",
  viewport: { width: 1280, height: 720 },
  sha256: "a".repeat(64),
  route: {
    id: "test-route",
    seed: "fixed world",
    tapeSha256: "b".repeat(64),
    crossings: [{ tick: 2 }, { tick: 4 }],
  },
};

function report(offset = 0, count = 3) {
  const modes = ["jobs=0", "jobs=1", "jobs=4", "jobs=4&kernel=js"].map(
    (query, i) => {
      const width = [0, 1, 4, 4][i];
      const run = (n) => {
        const t = 5 + i + offset + n;
        const intervals = [...Array(18).fill(t), t + 1, t + 2];
        intervals[0] -= i / 10;
        if (n === 0) intervals.push(33, 50, 70 + offset);
        return {
          intervals,
          totalMs: intervals.reduce((a, b) => a + b),
          settleMs: [t, t + 4],
          lanes: { used: width },
          metrics: { over33: 999 },
          spawnDigest: "c".repeat(64),
          digest: "d".repeat(64),
        };
      };
      return {
        query,
        width,
        kernel: ["JS sync", "Blood", "Blood", "JS"][i],
        device: {
          browserVersion: "123.4",
          renderer: "Test GPU",
          adapter: "hardware-reported",
          ...conditions.viewport,
          hardwareConcurrency: 8,
          api: "WebGL 2",
          style: "voxel",
          dpr: 1,
        },
        errors: [],
        cold: {
          firstDrawMs: 100 + i,
          completeMs: 200 + offset + i,
          digest: "c".repeat(64),
        },
        prime: run(100),
        warm: Array.from({ length: count }, (_, n) => run(n)),
        summary: { worstMs: 999 },
        shutdown: { live: 0, failed: 0, terminated: width },
      };
    },
  );
  const created = new Date(Date.UTC(2026, 0, 1, 0, offset)).toISOString();
  return { ...structuredClone(conditions), created, count, modes };
}

test("recompute warm metrics by query across unequal, reversed batches; keep cold draws separate", () => {
  const a = report(),
    b = report(10, 4);
  b.modes.reverse();
  const before = structuredClone([a, b]);
  const md = formatComparison([a, b]);
  assert.deepEqual([a, b], before);
  assert.match(md, /chromium 123\.4.*1280.*720/);
  assert.ok(md.includes(a.sha256) && md.includes(a.route.tapeSha256));
  assert.match(md, /hardware-reported.*Test GPU/);
  assert.match(md, /p50.*p95.*p99.*>33 ms.*>50 ms.*Worst.*Mean settle/);
  // Seven runs, two with stalls. Taking the median of two report medians
  // or pooling intervals would give the wrong percentiles.
  assert.ok(
    md.includes(
      "| `jobs=0` | 7 | 0 | 15.00 | 18.00 | 19.00 | 4 | 2 | 80.00 | 17.00 |",
    ),
  );
  assert.ok(
    md.includes(
      "| `jobs=4&kernel=js` | 7 | 4 | 18.00 | 21.00 | 22.00 | 4 | 2 | 80.00 | 20.00 |",
    ),
  );
  assert.ok(md.includes(`| ${a.created} | \`jobs=0\` | 100.00 | 200.00 |`));
  assert.ok(md.includes(`| ${b.created} | \`jobs=0\` | 100.00 | 210.00 |`));
  assert.ok(!md.includes("999"));
});

test("reject incompatible builds, routes and machines, including a change within one batch", () => {
  const a = report();
  for (const change of [
    { browser: "firefox" },
    { cpu: "Other CPU" },
    { platform: "win32" },
    { node: "v24.15.0" },
    { viewport: { width: 720, height: 450 } },
    { sha256: "e".repeat(64) },
    { route: { ...a.route, tapeSha256: "f".repeat(64) } },
    { route: { ...a.route, seed: "different" } },
  ]) {
    assert.throws(
      () => formatComparison([a, { ...report(10), ...change }]),
      /incompatible/i,
    );
  }
  for (const change of [
    { browserVersion: "123.5" },
    { renderer: "Another GPU" },
    { adapter: "software" },
    { dpr: 2 },
  ]) {
    const b = report(10);
    Object.assign(b.modes[2].device, change);
    assert.throws(() => formatComparison([b]), /device/i);
    for (const mode of b.modes) Object.assign(mode.device, change);
    assert.throws(() => formatComparison([a, b]), /device/i);
  }
});

test("reject repeated reports, copied raw samples and duplicate or missing queries", () => {
  const a = report(),
    b = report(10);
  assert.throws(
    () => formatComparison([a, structuredClone(a)]),
    /duplicate report/i,
  );
  b.modes[0].warm[1] = structuredClone(a.modes[0].warm[0]);
  assert.throws(() => formatComparison([a, b]), /duplicate warm/i);
  const c = report(20);
  c.modes[1].query = c.modes[0].query;
  assert.throws(() => formatComparison([a, c]), /mode|query/i);
  c.modes.pop();
  assert.throws(() => formatComparison([a, c]), /mode|query/i);
});

test("reject failed and incomplete reports even alongside a complete batch", () => {
  assert.throws(() => formatComparison([]), /report/i);
  for (const change of [
    (r) => (r.passed = false),
    (r) => (r.schema = 2),
    (r) => (r.count = 4),
    (r) => r.modes[1].warm.pop(),
    (r) => r.modes[0].errors.push("Network"),
    (r) => (r.modes[2].shutdown.live = 1),
    (r) => (r.modes[2].kernel = "JS"),
    (r) => (r.modes[3].cold.completeMs = -1),
    (r) => (r.modes[2].warm[0].lanes.used = 0),
    (r) => (r.modes[2].warm[2].digest = "e".repeat(64)),
    (r) => r.modes[1].warm[0].settleMs.pop(),
    (r) => (r.modes[0].warm[0].intervals[0] = 0),
  ]) {
    const b = report(10);
    change(b);
    assert.throws(
      () => formatComparison([report(), b]),
      undefined,
      String(change),
    );
  }
  const a = report();
  delete a.route.tapeSha256;
  assert.throws(() => formatComparison([a]), /tape/i);
  assert.throws(
    () => formatComparison([report(0, 2), report(10)]),
    /count|warm/i,
  );
});

test("CLI requires explicit files instead of discovering local reports", () => {
  const tool = fileURLToPath(
    new URL("../tools/stream/report.mjs", import.meta.url),
  );
  const result = spawnSync(process.execPath, [tool], { encoding: "utf8" });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /usage:.*FILE/i);
  assert.equal(result.stdout, "");
});
