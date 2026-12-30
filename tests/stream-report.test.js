import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { formatComparison } from "../tools/stream/report.mjs";

const conditions = {
  schema: 2,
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
    ticks: 10,
    streamed: 4,
    finish: { x: 0.5, y: 19, z: 0.5 },
    edit: { tick: 3 },
    crossings: [
      { tick: 2, cx: 0, cz: -1 },
      { tick: 4, cx: 0, cz: 0 },
    ],
  },
};

function report(offset = 0, count = 3) {
  const modes = ["jobs=0", "jobs=1", "jobs=4", "jobs=4&kernel=js"].map(
    (query, i) => {
      const width = [0, 1, 4, 4][i];
      const kernel = ["JS sync", "Blood", "Blood", "JS"][i];
      const stats = (jobs) => ({
        workers: width,
        kernel,
        failed: false,
        accepted: width ? jobs : 0,
        stale: 0,
      });
      const ledger = (jobs) => ({
        created: width,
        terminated: 0,
        live: width,
        failed: 0,
        submitted: width ? jobs : 0,
        replied: width ? jobs : 0,
        kernels: {
          Blood: kernel === "Blood" ? jobs : 0,
          JS: kernel === "JS" ? jobs : 0,
        },
        lanes: Array.from({ length: width }, (_, j) => ({
          id: j + 1,
          submitted: jobs / width,
          replied: jobs / width,
          failed: 0,
        })),
      });
      const run = (n) => {
        const t = 5 + i + offset + n;
        const intervals = [...Array(18).fill(t), t + 1, t + 2];
        intervals[0] -= i / 10;
        if (n === 0) intervals.push(33, 50, 70 + offset);
        const sumTo = (index) =>
          intervals.slice(0, index + 1).reduce((a, b) => a + b, 0);
        return {
          ticks: 10,
          simSeconds: 10 / 60,
          finish: { ...conditions.route.finish },
          edit: { tick: 3, frame: 4 },
          draw: { ...conditions.viewport, triangles: 42, calls: 6 },
          minTerrainDraws: 1,
          glError: 0,
          lost: false,
          evicted: true,
          reloaded: true,
          before: stats(52),
          after: stats(56),
          workersBefore: ledger(52),
          workersAfter: ledger(56),
          crossings: [
            {
              ...conditions.route.crossings[0],
              frame: 1,
              doneFrame: 1,
              enteredMs: sumTo(0),
              settleMs: t,
            },
            {
              ...conditions.route.crossings[1],
              frame: 6,
              doneFrame: 7,
              enteredMs: sumTo(7) - t - 4,
              settleMs: t + 4,
            },
          ],
          peakMissing: 2,
          incompleteFrames: 1,
          missingTileFrames: 2,
          intervals,
          totalMs: intervals.reduce((a, b) => a + b),
          settleMs: [t, t + 4],
          lanes: {
            used: width,
            accepted: width ? 4 : 0,
            stale: 0,
            replies: Array(width).fill(4 / width),
          },
          metrics: { over33: 999 },
          spawnDigest: "c".repeat(64),
          digest: "d".repeat(64),
        };
      };
      return {
        query,
        width,
        kernel,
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
          workers: ledger(52),
          jobs: stats(52),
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
    (r) => (r.schema = 1),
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
    (r) => (r.modes[3].warm[0].workersAfter.kernels = { Blood: 56, JS: 0 }),
    (r) => (r.modes[2].warm[2].minTerrainDraws = 0),
    (r) => (r.modes[2].prime.reloaded = false),
    (r) => (r.modes[0].warm[2].settleMs[0] += 5),
    (r) => (r.modes[1].warm[0].totalMs += 1),
    (r) => (r.modes[1].warm[0].crossings[1].frame = 1),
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

test("a scheduler report requires paired modes, actual refills and compatible schema", () => {
  const make = (offset) => {
    const r = report(offset),
      extra = report(offset + 50);
    r.schema = 3;
    r.compareRefill = true;
    for (const candidate of extra.modes.slice(1)) {
      candidate.query += "&refill=1";
      r.modes.push(candidate);
    }
    for (const m of r.modes)
      for (const run of [m.prime, ...m.warm]) {
        const refill = m.query.includes("refill=1");
        run.before.policy = run.after.policy = refill
          ? "refill"
          : m.width
            ? "draw"
            : "sync";
        run.schedule = refill
          ? { issued: 4, refilled: 1, fromReply: 1, highWater: m.width * 2 }
          : { issued: 0, refilled: 0, fromReply: 0, highWater: 0 };
        for (const c of run.crossings) c.emptyMs = 0;
      }
    return r;
  };
  const a = make(0),
    b = make(10);
  b.modes.reverse();
  const md = formatComparison([a, b]);
  assert.match(md, /Scheduling/);
  assert.match(md, /jobs=4&kernel=js&refill=1/);
  assert.throws(() => formatComparison([a, report(11)]), /incompatible/);
  b.modes[0].warm[0].schedule.fromReply = 0;
  assert.throws(() => formatComparison([b]), /actual sends/);
  a.modes.pop();
  assert.throws(() => formatComparison([a]), /missing/);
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
