import test from "node:test";
import assert from "node:assert/strict";
import {
  modesFor,
  checkSchedule,
  scheduleTable,
} from "../tools/stream/schedule.mjs";
const query = "jobs=4&refill=1";
const mode = { width: 4, kernel: "Blood", query };
function trace() {
  return {
    before: { policy: "refill" },
    after: { policy: "refill" },
    lanes: { accepted: 18, stale: 0 },
    workersBefore: { submitted: 12 },
    workersAfter: { submitted: 30 },
    crossings: [
      { frame: 5, doneFrame: 7, settleMs: 16, emptyMs: 6 },
      { frame: 28, doneFrame: 30, settleMs: 17, emptyMs: 4 },
    ],
    incompleteFrames: 4,
    missingTileFrames: 20,
    peakMissing: 9,
    schedule: { issued: 18, refilled: 8, fromReply: 8, highWater: 8 },
  };
}
test("seven matched configurations, or only the four controls; each call is independent", () => {
  const controls = modesFor(false),
    all = modesFor(true);
  assert.equal(controls.length, 4);
  assert.equal(all.length, 7);
  assert.deepEqual(
    all.filter((m) => !m.query.includes("refill")),
    controls,
  );
  assert.deepEqual(
    all.filter((m) => m.query.includes("refill")).map((m) => m.query),
    ["jobs=1&refill=1", query, "jobs=4&kernel=js&refill=1"],
  );
  all.reverse();
  controls[0].query = "mutated";
  assert.equal(modesFor(true)[0].query, "jobs=0");
});
test("per-route idle milliseconds and crossing spans stay distinct from latency", () => {
  const t = trace();
  checkSchedule(mode, t);
  const samples = [t, trace(), trace()];
  samples[1].crossings[1].emptyMs = 0;
  const md = scheduleTable(new Map([[query, samples]])).join("\n");
  assert.match(
    md,
    /\| `jobs=4&refill=1` \| 2 \| 4 \| 20 \| 10\.00 \| 8 \| 8 \|/,
  );
});
test("refuse substituted controls, missing credits, invented wait and exposure, stale jobs or activity outside a reply", () => {
  for (const breakIt of [
    (t) => (t.before.policy = "draw"),
    (t) => (t.after.policy = "sync"),
    (t) => (t.schedule.refilled = 0),
    (t) => t.schedule.fromReply++,
    (t) => t.schedule.issued--,
    (t) => (t.schedule.highWater = 9),
    (t) => (t.schedule.highWater = 0),
    (t) => (t.lanes.stale = 1),
    (t) => (t.crossings[0].emptyMs = -1),
    (t) => (t.crossings[1].emptyMs = 18),
    (t) => (t.crossings[0].emptyMs = NaN),
    (t) => (t.missingTileFrames = 2),
    (t) => (t.missingTileFrames = 4), // peak nine + three other incomplete draws: at least twelve
    (t) => (t.missingTileFrames = 11),
    (t) => (t.missingTileFrames = 99),
    (t) => t.incompleteFrames++,
    (t) => (t.incompleteFrames = NaN),
    (t) => t.workersAfter.submitted++,
  ]) {
    const t = trace();
    breakIt(t);
    assert.throws(() => checkSchedule(mode, t), String(breakIt));
  }
});
test("a sync or draw control never reports a refill and sync cannot wait for workers", () => {
  for (const m of modesFor(false)) {
    const t = trace();
    t.before.policy = t.after.policy = m.width ? "draw" : "sync";
    t.schedule = { issued: 0, refilled: 0, fromReply: 0, highWater: 0 };
    if (!m.width) {
      t.lanes.accepted = 0;
      t.workersBefore.submitted = t.workersAfter.submitted = 0;
      assert.throws(() => checkSchedule(m, t));
      t.crossings.forEach((c) => (c.emptyMs = 0));
    }
    checkSchedule(m, t);
    t.schedule.fromReply = 1;
    assert.throws(() => checkSchedule(m, t));
  }
});
