import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { summarize } from "./metrics.mjs";
import { checkLanes, checkTrace } from "./integrity.mjs";

import { modesFor, checkSchedule, scheduleTable } from "./schedule.mjs";
const expected = new Map(modesFor(true).map((m) => [m.query, m]));
const ms = (value) => value.toFixed(2);
const digest = /^[a-f0-9]{64}$/;

function checkReport(report, first, seen) {
  const { created, count, modes } = report;
  assert.ok(
    report.schema === 2 || report.schema === 3,
    "Unsupported stream report schema",
  );
  if (report.schema === 3) assert.equal(typeof report.compareRefill, "boolean");
  else assert.equal(report.compareRefill, undefined);
  assert.equal(report.passed, true, `${created}: failed or incomplete report`);
  assert.ok(Number.isFinite(Date.parse(created)), "Missing report timestamp");
  assert.ok(!seen.has(created), `Duplicate report: ${created}`);
  seen.add(created);
  assert.ok(
    Number.isInteger(count) && count >= 3 && count <= 30,
    `${created}: invalid warm count`,
  );
  assert.deepEqual(
    modes.map((mode) => mode.query).sort(),
    modesFor(report.compareRefill)
      .map((m) => m.query)
      .sort(),
    `${created}: missing, duplicate or unexpected mode`,
  );
  for (const key of [
    "browser",
    "schema",
    "compareRefill",
    "viewport",
    "cpu",
    "platform",
    "node",
    "sha256",
    "route",
  ]) {
    assert.deepEqual(
      report[key],
      first[key],
      `${created}: incompatible ${key}`,
    );
  }
}

function checkMode(mode, report, reference, traces) {
  const { query, cold, warm, shutdown } = mode;
  const label = `${report.created} ${query}`;
  const { width, kernel } = expected.get(query);
  assert.equal(mode.width, width, `${label}: unexpected width`);
  assert.equal(mode.kernel, kernel, `${label}: unexpected kernel`);
  assert.deepEqual(
    mode.device,
    reference.device,
    `${label}: incompatible device or browser version`,
  );
  assert.deepEqual(mode.errors, [], `${label}: recorded errors`);
  assert.ok(
    shutdown.live === 0 &&
      shutdown.failed === 0 &&
      shutdown.terminated === width,
    `${label}: invalid shutdown`,
  );
  assert.ok(
    Number.isFinite(cold.firstDrawMs) &&
      cold.firstDrawMs > 0 &&
      Number.isFinite(cold.completeMs) &&
      cold.completeMs >= cold.firstDrawMs,
    `${label}: invalid cold startup`,
  );
  assert.equal(
    cold.digest,
    reference.cold.digest,
    `${label}: different spawn mesh`,
  );
  assert.equal(
    mode.prime.digest,
    reference.prime.digest,
    `${label}: different final mesh`,
  );
  assert.equal(warm.length, report.count, `${label}: incomplete warm runs`);
  for (const run of [mode.prime, ...warm]) {
    // Validate the ledger independently, including priming. Do not trust a
    // saved aggregate or a nominal mode label in a subsequently edited file.
    assert.ok(run.evicted && run.reloaded, `${label}: incomplete return`);
    assert.ok(
      Number.isInteger(run.minTerrainDraws) && run.minTerrainDraws > 0,
      `${label}: missing terrain submission`,
    );
    assert.deepEqual(
      run.settleMs,
      checkTrace(run, report.route, report.viewport),
      `${label}: invalid settlement`,
    );
    assert.deepEqual(
      run.lanes,
      checkLanes(
        mode,
        run.workersBefore,
        run.workersAfter,
        run.before,
        run.after,
      ),
      `${label}: wrong lane totals`,
    );
    assert.equal(
      run.lanes.accepted,
      width ? report.route.streamed : 0,
      `${label}: incomplete worker jobs`,
    );
    assert.equal(
      run.spawnDigest,
      cold.digest,
      `${label}: different spawn mesh`,
    );
    assert.equal(
      run.digest,
      mode.prime.digest,
      `${label}: different final mesh`,
    );
    assert.equal(run.lanes.used, width, `${label}: unexpected worker usage`);
    if (report.schema === 3) checkSchedule(mode, run);
    assert.equal(
      run.settleMs.length,
      report.route.crossings.length,
      `${label}: missing crossings`,
    );
    const key = JSON.stringify([run.intervals, run.settleMs]);
    assert.ok(!traces.has(key), `${label}: duplicate warm trace`);
    traces.add(key);
  }
}

function warmRow(query, samples) {
  const { runs, median: m, worstMs } = summarize(samples);
  let over33 = 0,
    over50 = 0;
  for (const { intervals } of samples) {
    for (const gap of intervals) {
      if (gap > 33) over33++;
      if (gap > 50) over50++;
    }
  }
  const workers = samples[0].lanes.used;
  return `| \`${query}\` | ${runs} | ${workers} | ${ms(m.p50Ms)} | ${ms(m.p95Ms)} | ${ms(m.p99Ms)} | ${over33} | ${over50} | ${ms(worstMs)} | ${ms(m.meanSettleMs)} |`;
}

export function formatComparison(reports) {
  assert.ok(
    Array.isArray(reports) && reports.length,
    "Expected one or more reports",
  );
  const seen = new Set(),
    traces = new Set();
  for (const report of reports) checkReport(report, reports[0], seen);
  const { browser, viewport, cpu, platform, node, sha256, route, modes } =
    reports[0];
  const device = modes[0].device;
  assert.match(sha256, digest, "Invalid HTML SHA-256");
  assert.match(route.tapeSha256, digest, "Invalid tape SHA-256");
  assert.match(modes[0].cold.digest, digest, "Invalid spawn digest");
  assert.match(modes[0].prime.digest, digest, "Invalid final digest");
  assert.notEqual(
    modes[0].cold.digest,
    modes[0].prime.digest,
    "Unchanged mesh",
  );
  for (const field of [
    browser,
    cpu,
    platform,
    node,
    route.id,
    route.seed,
    device.adapter,
    device.renderer,
    device.browserVersion,
  ]) {
    assert.ok(
      typeof field === "string" && field.trim(),
      "Missing report conditions",
    );
  }
  assert.ok(viewport.width > 0 && viewport.height > 0, "Invalid viewport");
  const queries = modesFor(reports[0].compareRefill).map((m) => m.query);
  const warm = new Map(queries.map((query) => [query, []]));
  const cold = [];
  for (const report of reports) {
    for (const mode of report.modes) {
      const { query, warm: samples, cold: start } = mode;
      checkMode(mode, report, modes[0], traces);
      warm.get(query).push(...samples);
      cold.push(
        `| ${report.created} | \`${query}\` | ${ms(start.firstDrawMs)} | ${ms(start.completeMs)} |`,
      );
    }
  }
  return [
    reports[0].schema === 3
      ? "## R-003: BlockCraft scheduling"
      : "## R-002: BlockCraft browser streaming",
    "",
    `- ${browser} ${device.browserVersion}, ${viewport.width}×${viewport.height}; ${cpu}, ${platform}, Node ${node}`,
    `- Adapter: ${device.adapter} — ${device.renderer}`,
    `- HTML SHA-256: \`${sha256}\``,
    `- Route: ${route.id} (${route.seed}); tape SHA-256: \`${route.tapeSha256}\``,
    "",
    "### Warm routes",
    "",
    "Frame percentiles and mean crossing settlement are medians across runs. Stall counts are totals; the worst gap is a single frame interval. Times in ms.",
    "",
    "| Query | Runs | Workers used | p50 | p95 | p99 | >33 ms | >50 ms | Worst gap | Mean settle |",
    "|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|",
    ...queries.map((query) => warmRow(query, warm.get(query))),
    "",
    ...(reports[0].schema === 3 ? scheduleTable(warm) : []),
    "### Cold startup",
    "",
    "| Report (UTC) | Query | First draw (ms) | Complete spawn (ms) |",
    "|---|---|---:|---:|",
    ...cold,
    "",
  ].join("\n");
}

if (import.meta.main) {
  try {
    const files = process.argv.slice(2);
    if (!files.length)
      throw Error("Usage: node tools/stream/report.mjs FILE...");
    const reports = files.map((file) => JSON.parse(readFileSync(file, "utf8")));
    process.stdout.write(formatComparison(reports));
  } catch (error) {
    console.error(error.message);
    process.exitCode = 1;
  }
}
