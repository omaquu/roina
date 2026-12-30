import assert from "node:assert/strict";

// Keep paired policies adjacent, then reverse the entire sequence for pass two.
export function modesFor(compare) {
  const controls = [
    { query: "jobs=0", width: 0, kernel: "JS sync" },
    { query: "jobs=1", width: 1, kernel: "Blood" },
    { query: "jobs=4", width: 4, kernel: "Blood" },
    { query: "jobs=4&kernel=js", width: 4, kernel: "JS" },
  ];
  return controls.flatMap((m) =>
    compare && m.width ? [m, { ...m, query: m.query + "&refill=1" }] : [m],
  );
}

// Run after checkTrace and checkLanes. No timing threshold here. A comparison
// is meaningful only if we actually observed the claimed dispatch policy.
export function checkSchedule({ query, width }, r) {
  const candidate = query.endsWith("&refill=1");
  const policy = candidate ? "refill" : width ? "draw" : "sync";
  assert.equal(r.before.policy, policy);
  assert.equal(r.after.policy, policy);
  const { issued, refilled, highWater, fromReply } = r.schedule;
  for (const c of [
    issued,
    refilled,
    highWater,
    fromReply,
    r.incompleteFrames,
    r.missingTileFrames,
    r.peakMissing,
  ])
    assert.ok(Number.isSafeInteger(c) && c >= 0, "Invalid scheduler counter");
  assert.equal(r.lanes.stale, 0, "Unexpected stale reply on the clean tape");
  const sent = r.workersAfter.submitted - r.workersBefore.submitted;
  assert.equal(r.lanes.accepted, sent);
  assert.equal(issued, candidate ? sent : 0);
  assert.equal(
    refilled,
    fromReply,
    "Refills do not match actual sends from message handlers",
  );
  assert.ok(refilled <= issued);
  if (candidate) {
    assert.ok(refilled > 0, "Candidate never used a free lane between draws");
    assert.ok(
      highWater >= width && highWater <= 2 * width,
      "Refill credit limit",
    );
  } else assert.equal(highWater, 0);
  let span = 0;
  for (const c of r.crossings) {
    assert.ok(
      Number.isFinite(c.emptyMs) &&
        c.emptyMs >= 0 &&
        c.emptyMs <= c.settleMs + 0.0001,
      "Invalid empty-pool wait",
    );
    if (!width) assert.equal(c.emptyMs, 0);
    span += c.doneFrame - c.frame;
  }
  assert.equal(
    r.incompleteFrames,
    span,
    "Missing terrain outside crossing windows",
  );
  assert.ok(
    r.peakMissing <= 9 &&
      (span ? r.peakMissing > 0 : r.peakMissing === 0) &&
      r.missingTileFrames >= (span ? span - 1 + r.peakMissing : 0) &&
      r.missingTileFrames <= span * r.peakMissing,
    "Invalid tile exposure",
  );
}

function median(values) {
  const v = values.toSorted((a, b) => a - b),
    mid = v.length >> 1;
  return v.length % 2 ? v[mid] : (v[mid - 1] + v[mid]) / 2;
}
export function scheduleTable(warm) {
  const rows = [];
  for (const [query, samples] of warm) {
    const mid = (fn) => median(samples.map(fn));
    const spans = mid((r) =>
      median(r.crossings.map((c) => c.doneFrame - c.frame)),
    );
    const incomplete = mid((r) => r.incompleteFrames),
      exposure = mid((r) => r.missingTileFrames);
    const wait = mid((r) => r.crossings.reduce((sum, c) => sum + c.emptyMs, 0));
    const refills = mid((r) => r.schedule.fromReply),
      peak = Math.max(...samples.map((r) => r.schedule.highWater));
    rows.push(
      `| \`${query}\` | ${spans} | ${incomplete} | ${exposure} | ${wait.toFixed(2)} | ${refills} | ${peak} |`,
    );
  }
  return [
    "### Scheduling",
    "",
    "Medians per warm route; span is the median crossing span. Credit peak is the maximum over warmed pools. Empty-pool wait is a subset of settlement, not CPU time.",
    "",
    "| Query | Span (frames) | Incomplete frames | Missing tile-frames | Empty pool (ms) | Sends from replies | Credit peak |",
    "|---|---:|---:|---:|---:|---:|---:|",
    ...rows,
    "",
  ];
}
