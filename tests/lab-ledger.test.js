import test from "node:test";
import assert from "node:assert/strict";
import { Trial } from "../engine/lab/session.js";
import { Ledger } from "../engine/lab/ledger.js";

test("pause and retry while showing a batch result re-opens only that game", () => {
  const log = new Ledger(["one", "two"]);
  log.begin();
  log.record("one", result(2));
  log.repeat("one");
  assert.equal(log.next, "one");
  assert.equal(log.size, 0);
  log.record("one", result(1));
  log.record("two", result(2));
  assert.equal(log.status, "complete");
  assert.throws(() => log.repeat("one"));
  log.repeat("two");
  assert.equal(log.next, "two");
  log.record("two", result(2));
  assert.equal(log.report().failed, 1);
  assert.equal(log.report().rows.length, 2);
});
const spec = {
  demo: [{ ticks: 1 }],
  track: () => (v) => ({ passed: v === 2, value: `${v}/2`, progress: v / 2 }),
};
function result(v, example = true) {
  const t = new Trial(spec, 0, example);
  t.observe(v);
  return t;
}
test("no stale pass across repeated batches, no pass from a cancelled or unfinished trial", () => {
  const log = new Ledger(["one", "two"]);
  log.record("two", result(2, false));
  assert.equal(log.passed, 1);
  assert.equal(log.next, null);
  log.begin();
  assert.equal(log.next, "one");
  assert.equal(log.passed, 0);
  const t = result(0, false);
  assert.throws(() => log.record("one", t));
  t.cancel();
  assert.throws(() => log.record("one", t));
  assert.throws(() => log.record("two", result(2)));
  assert.throws(() => log.record("one", result(2, false)));
  log.record("one", result(1));
  assert.equal(log.next, "two");
  assert.throws(() => log.record("one", result(2)));
  log.record("two", result(2));
  assert.equal(log.next, null);
  assert.equal(log.passed, 1);
  assert.equal(log.report().status, "complete");
  assert.equal(log.report().failed, 1);
  const list = log.report().rows;
  assert.deepEqual(
    list.map((r) => r.status),
    ["failed", "passed"],
  );
  assert.equal(list[0].reason.en, "The example did not meet its goal.");
  log.begin();
  assert.equal(log.passed, 0);
  assert.equal(log.report().rows.length, 0);
});
test("cancelled batch preserves only finished readings, manual retries replace a reading, export is isolated", () => {
  const log = new Ledger(["east", "west"]);
  log.begin();
  const metadata = { pacing: { frames: 80, fps: 90 }, renderer: "cel" };
  log.record("east", result(2), metadata);
  log.stop();
  metadata.pacing.fps = 1;
  assert.equal(log.next, null);
  const report = log.report();
  assert.equal(report.status, "stopped");
  assert.equal(report.total, 2);
  assert.equal(report.rows.length, 1);
  assert.equal(report.rows[0].pacing.fps, 90);
  report.rows[0].pacing.fps = 2;
  assert.equal(log.report().rows[0].pacing.fps, 90);
  log.record("east", result(2, false));
  assert.equal(log.report().status, "manual");
  assert.equal(log.report().rows[0].example, false);
  assert.equal(log.report().rows.length, 1);
  assert.equal(log.passed, 1);
  assert.equal(log.report().rows[0].ticks, 1);
  assert.throws(() => log.record("unknown", result(2)));
});
test("the order is owned, unique and stable and stale metadata cannot override evidence", () => {
  const ids = ["a", "b"];
  const log = new Ledger(ids);
  ids.reverse();
  log.begin();
  assert.equal(log.next, "a");
  log.record("a", result(1), {
    id: "b",
    status: "passed",
    example: false,
    value: "2/2",
  });
  const row = log.report().rows[0];
  assert.equal(row.id, "a");
  assert.equal(row.value, "1/2");
  assert.equal(row.status, "failed");
  assert.equal(row.example, true);
  assert.throws(() => new Ledger([]));
  assert.throws(() => new Ledger(["a", "a"]));
});
