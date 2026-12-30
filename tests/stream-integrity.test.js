import test from "node:test";
import assert from "node:assert/strict";

// Deliberate invalid ledger fixtures, not timing samples. A frame budget must
// never hide a disabled worker or stale output behind a lower latency.
function audit(jobs) {
  const total = jobs.reduce((a, b) => a + b, 0);
  return {
    created: jobs.length,
    terminated: 0,
    live: jobs.length,
    submitted: total,
    replied: total,
    failed: 0,
    lanes: jobs.map((n, id) => ({ id, submitted: n, replied: n, failed: 0 })),
  };
}
const state = (accepted, stale = 0) => ({
  workers: 2,
  kernel: "Blood",
  failed: false,
  accepted,
  stale,
});
const mode = { width: 2, kernel: "Blood" };
test("count matched replies from distinct lanes in the measured window, not seats in the pool", async () => {
  const { checkLanes } = await import("../tools/stream/integrity.mjs");
  const active = checkLanes(
    mode,
    audit([12, 11]),
    audit([15, 12]),
    state(23),
    state(26, 1),
  );
  assert.deepEqual(active, { used: 2, accepted: 3, stale: 1, replies: [3, 1] });
  assert.throws(
    () =>
      checkLanes(mode, audit([12, 11]), audit([15, 11]), state(23), state(26)),
    /idle/,
  );
  assert.throws(
    () =>
      checkLanes(mode, audit([12, 11]), audit([15, 12]), state(23), state(26)),
    /account/,
  );
  assert.throws(
    () =>
      checkLanes(mode, audit([12, 11]), audit([15, 12]), state(23), {
        ...state(27),
        failed: true,
      }),
    /fallback/,
  );
  const missing = audit([15, 12]);
  missing.lanes[1].replied--;
  assert.throws(() =>
    checkLanes(mode, audit([12, 11]), missing, state(23), state(27)),
  );
  assert.throws(() =>
    checkLanes(
      { ...mode, kernel: "JS" },
      audit([12, 11]),
      audit([15, 12]),
      state(23),
      state(27),
    ),
  );
  const reset = audit([15, 12]);
  reset.lanes[1].id = 3;
  assert.throws(() =>
    checkLanes(mode, audit([12, 11]), reset, state(23), state(27)),
  );
});
test("sync baseline must not create workers", async () => {
  const { checkLanes } = await import("../tools/stream/integrity.mjs");
  const sync = { ...state(0), workers: 0, kernel: "JS sync" };
  const config = { width: 0, kernel: "JS sync" };
  assert.deepEqual(checkLanes(config, audit([]), audit([]), sync, sync), {
    used: 0,
    accepted: 0,
    stale: 0,
    replies: [],
  });
  assert.throws(() => checkLanes(config, audit([]), audit([1]), sync, sync));
});
test("do not publish substitute runs, missing boundaries or mismatched output as comparable", async () => {
  const { checkTrace } = await import("../tools/stream/integrity.mjs");
  const plan = {
    ticks: 100,
    finish: { x: 1, y: 5, z: 2 },
    edit: { tick: 4 },
    crossings: [
      { tick: 12, cx: 1, cz: 0 },
      { tick: 80, cx: 0, cz: 0 },
    ],
  };
  const trace = {
    ticks: 100,
    simSeconds: 100 / 60,
    finish: plan.finish,
    edit: { tick: 4, frame: 3 },
    intervals: Array(100).fill(17),
    totalMs: 1700,
    glError: 0,
    lost: false,
    draw: { width: 800, height: 450, calls: 9, triangles: 90 },
    crossings: plan.crossings.map((c) => ({
      ...c,
      frame: c.tick - 1,
      doneFrame: c.tick,
      enteredMs: (c.tick - 1) * 17 + 2,
      settleMs: 32,
    })),
  };
  const view = { width: 800, height: 450 };
  assert.deepEqual(checkTrace(trace, plan, view), [32, 32]);
  for (const bad of [
    { ticks: 99 },
    { finish: { ...plan.finish, x: 0 } },
    { edit: null },
    { crossings: trace.crossings.slice(1) },
    { crossings: [{ ...trace.crossings[0], tick: 11 }, trace.crossings[1]] },
    { lost: true },
    { glError: 1 },
    { draw: { ...trace.draw, width: 700 } },
    { totalMs: 1600 },
  ])
    assert.throws(() => checkTrace({ ...trace, ...bad }, plan, view));
});
