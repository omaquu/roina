import assert from "node:assert/strict";

// Endpoints are taken after a complete draw and a drained pool. A worker that
// only warmed up the scene does not count towards route parallelism.
export function checkLanes(mode, start, end, before, after) {
  for (const [audit, stats] of [
    [start, before],
    [end, after],
  ]) {
    assert.equal(stats.failed, false, "Unexpected sync fallback");
    assert.equal(stats.kernel, mode.kernel);
    assert.equal(stats.workers, mode.width);
    assert.equal(audit.failed, 0);
    assert.equal(audit.terminated, 0);
    assert.equal(audit.live, mode.width);
    assert.equal(audit.created, mode.width);
    assert.equal(audit.lanes.length, mode.width);
    assert.equal(new Set(audit.lanes.map((lane) => lane.id)).size, mode.width);
    assert.equal(audit.submitted, audit.replied);
    const { Blood, JS } = audit.kernels ?? {};
    for (const n of [Blood, JS])
      assert.ok(Number.isSafeInteger(n) && n >= 0, "Invalid kernel count");
    assert.equal(Blood + JS, audit.submitted, "Unaccounted kernel dispatches");
    if (mode.width === 0) assert.equal(audit.submitted, 0);
    else
      assert.equal(
        audit.kernels[mode.kernel],
        audit.submitted,
        "Unexpected worker kernel",
      );
    assert.equal(
      audit.replied,
      stats.accepted + stats.stale,
      "Unaccounted worker replies",
    );
    let total = 0;
    for (const lane of audit.lanes) {
      assert.equal(lane.failed, 0);
      assert.equal(lane.submitted, lane.replied);
      total += lane.replied;
    }
    assert.equal(total, audit.replied);
  }
  const replies = end.lanes.map((lane) => {
    const previous = start.lanes.find((l) => l.id === lane.id);
    assert.ok(previous, "Worker replaced during replay");
    const n = lane.replied - previous.replied;
    assert.ok(n > 0, "An expected worker was idle throughout the route");
    return n;
  });
  const accepted = after.accepted - before.accepted,
    stale = after.stale - before.stale;
  assert.ok(accepted >= mode.width && stale >= 0, "Invalid worker counters");
  return { used: replies.length, accepted, stale, replies };
}

export function checkTrace(trace, plan, viewport) {
  assert.equal(trace.ticks, plan.ticks);
  assert.ok(
    Math.abs(trace.simSeconds - plan.ticks / 60) < 1e-8,
    "Simulation time drift",
  );
  for (const axis of ["x", "y", "z"])
    assert.ok(
      Math.abs(trace.finish[axis] - plan.finish[axis]) < 1e-7,
      `Final ${axis} drift`,
    );
  assert.equal(trace.edit?.tick, plan.edit.tick, "Edit tick changed");
  assert.equal(trace.lost, false);
  assert.equal(trace.glError, 0);
  assert.ok(trace.draw.calls > 1 && trace.draw.triangles > 10);
  for (const dim of ["width", "height"])
    assert.equal(trace.draw[dim], viewport[dim]);
  const ends = [];
  let elapsed = 0;
  for (const gap of trace.intervals) {
    assert.ok(Number.isFinite(gap) && gap > 0, "Invalid frame interval");
    elapsed += gap;
    ends.push(elapsed);
  }
  assert.ok(Math.abs(elapsed - trace.totalMs) < 1e-4, "Unaccounted frame time");
  const validFrame = (i) => Number.isInteger(i) && i >= 0 && i < ends.length;
  assert.ok(validFrame(trace.edit.frame), "Invalid edit frame");
  assert.deepEqual(
    trace.crossings.map(({ tick, cx, cz }) => ({ tick, cx, cz })),
    plan.crossings,
    "Different chunk crossing sequence",
  );
  let previousDone = -1;
  for (const c of trace.crossings) {
    assert.ok(
      !c.superseded,
      `Unfinished set at ${c.cx},${c.cz} before next crossing`,
    );
    assert.ok(
      validFrame(c.frame) && validFrame(c.doneFrame) && c.doneFrame >= c.frame,
      "Invalid crossing frame range",
    );
    assert.ok(c.frame > previousDone, "Overlapping or reversed crossings");
    assert.ok(
      Number.isFinite(c.enteredMs) &&
        c.enteredMs >= (ends[c.frame - 1] ?? 0) &&
        c.enteredMs <= ends[c.frame],
      "Crossing entry outside its frame",
    );
    assert.ok(
      Number.isFinite(c.settleMs) &&
        c.settleMs >= 0 &&
        Math.abs(ends[c.doneFrame] - c.enteredMs - c.settleMs) < 1e-4,
      "Crossing latency does not match the completion frame",
    );
    previousDone = c.doneFrame;
  }
  return trace.crossings.map((c) => c.settleMs);
}
