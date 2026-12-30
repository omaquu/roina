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
    kernels: { Blood: total, JS: 0 },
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
test("both audit endpoints must account for dispatches using the declared kernel", async () => {
  const { checkLanes } = await import("../tools/stream/integrity.mjs");
  const start = audit([1, 1]);
  const end = audit([2, 2]);
  for (const endpoint of [start, end]) {
    const n = endpoint.submitted;
    for (const kernels of [
      { Blood: n - 1, JS: 1 },
      { Blood: n, JS: 1 },
      { Blood: n - 1, JS: 0 },
      { Blood: n + 1, JS: -1 },
      { Blood: n - 0.5, JS: 0.5 },
      { Blood: n },
      undefined,
    ]) {
      const bad = { ...endpoint, kernels };
      assert.throws(() =>
        checkLanes(
          mode,
          endpoint === start ? bad : start,
          endpoint === end ? bad : end,
          state(2),
          state(4),
        ),
      );
    }
  }
  const js = { ...mode, kernel: "JS" };
  const before = { ...state(2), kernel: "JS" };
  const after = { ...state(4), kernel: "JS" };
  assert.throws(() => checkLanes(js, start, end, before, after));
  start.kernels = { Blood: 0, JS: 2 };
  end.kernels = { Blood: 0, JS: 4 };
  assert.deepEqual(checkLanes(js, start, end, before, after).replies, [1, 1]);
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
  for (const kernels of [{ Blood: 0, JS: 1 }, { Blood: 0 }, undefined]) {
    assert.throws(() =>
      checkLanes(config, audit([]), { ...audit([]), kernels }, sync, sync),
    );
  }
});
function replay() {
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
  return { trace, plan, view };
}
test("do not publish substitute runs, missing boundaries or mismatched output as comparable", async () => {
  const { checkTrace } = await import("../tools/stream/integrity.mjs");
  const { trace, plan, view } = replay();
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
test("crossing windows must finish strictly before the next entry even without a superseded flag", async () => {
  const { checkTrace } = await import("../tools/stream/integrity.mjs");
  const { trace, plan, view } = replay();
  const [first, second] = trace.crossings;
  const finishAt = (doneFrame) => ({
    ...first,
    doneFrame,
    settleMs: (doneFrame + 1) * 17 - first.enteredMs,
  });
  const check = (a, b = second) =>
    checkTrace({ ...trace, crossings: [a, b] }, plan, view);
  const adjacent = finishAt(second.frame - 1);
  assert.deepEqual(check(adjacent), [adjacent.settleMs, second.settleMs]);
  assert.throws(() => check(finishAt(90)));
  assert.throws(() => check({ ...finishAt(second.frame), superseded: false }));
  assert.throws(() => check({ ...first, superseded: true }));
  // Keep the planned ticks and coordinates, but swap the two timing windows.
  assert.throws(() =>
    check(
      { ...second, ...plan.crossings[0] },
      { ...first, ...plan.crossings[1] },
    ),
  );
});
test("edit and crossing indices must identify frames in this trace", async () => {
  const { checkTrace } = await import("../tools/stream/integrity.mjs");
  const { trace, plan, view } = replay();
  for (const event of [trace.edit, trace.crossings[0]]) {
    for (const key of event === trace.edit
      ? ["frame"]
      : ["frame", "doneFrame"]) {
      const original = event[key];
      for (const value of [String(original), -1, 0.5, 100, null, undefined]) {
        event[key] = value;
        assert.throws(() => checkTrace(trace, plan, view), `${key}: ${value}`);
      }
      event[key] = original;
    }
  }
});
test("frame times cannot run backwards between disjoint windows", async () => {
  const { checkTrace } = await import("../tools/stream/integrity.mjs");
  const { trace, plan, view } = replay();
  const second = trace.crossings[1];
  const shift = second.enteredMs - trace.crossings[0].enteredMs + 1;
  trace.intervals[50] -= shift;
  trace.intervals[99] += shift;
  second.enteredMs -= shift;
  assert.throws(() => checkTrace(trace, plan, view));
});
test("crossing times must be numeric, enter in-frame and settle at the completion draw", async () => {
  const { checkTrace } = await import("../tools/stream/integrity.mjs");
  const { trace, plan, view } = replay();
  const [first, second] = trace.crossings;
  for (const bad of [
    { enteredMs: String(first.enteredMs) },
    { settleMs: String(first.settleMs) },
    { enteredMs: first.enteredMs - 3, settleMs: first.settleMs + 3 },
    { enteredMs: first.enteredMs + 16, settleMs: first.settleMs - 16 },
    { settleMs: first.settleMs + 1 },
    { doneFrame: first.frame - 1, settleMs: -2 },
  ]) {
    const crossings = [{ ...first, ...bad }, second];
    assert.throws(() => checkTrace({ ...trace, crossings }, plan, view));
  }
});
