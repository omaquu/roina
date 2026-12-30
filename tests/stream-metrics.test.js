import test from "node:test";
import assert from "node:assert/strict";
import { frameMetrics, summarize } from "../tools/stream/metrics.mjs";

test("frame cadence uses elapsed time, strict stall thresholds and nearest ranks", () => {
  const intervals = Object.freeze([50, 2.125, 33.25, 33, 50.125, 8]);
  assert.deepEqual(frameMetrics(intervals), {
    frames: 6,
    elapsedMs: 176.5,
    fps: 6000 / 176.5,
    p50Ms: 33,
    p95Ms: 50.125,
    p99Ms: 50.125,
    maxMs: 50.125,
    over33: 3,
    over50: 1,
  });
});

test("nearest rank rounds up and keeps p95, p99 and the worst frame distinct", () => {
  const intervals = Array.from({ length: 101 }, (_, i) => 101 - i);
  const { p50Ms, p95Ms, p99Ms, maxMs } = frameMetrics(intervals);
  assert.deepEqual([p50Ms, p95Ms, p99Ms, maxMs], [51, 96, 100, 101]);
});

test("invalid intervals fail rather than disappearing from the sample", () => {
  for (const invalid of [[], null, 2, "10", new Array(2)]) {
    assert.throws(() => frameMetrics(invalid), /intervals/);
  }
  for (const ms of [0, -1, NaN, Infinity, -Infinity, "16", null, undefined]) {
    assert.throws(() => frameMetrics([8, ms, 9]), /intervals\[1\]/);
  }
  assert.throws(
    () => frameMetrics([Number.MAX_VALUE, Number.MAX_VALUE]),
    /intervals/,
  );
  assert.throws(() => frameMetrics([Number.MIN_VALUE]), /fps/);
});

test("warm medians give each run equal weight without hiding the worst stall", () => {
  const runs = [
    { intervals: [100, 10, 10], settleMs: [20, 0], totalMs: 121.0125 },
    { intervals: [1500], settleMs: [1450], totalMs: 1600 },
    { intervals: [35, 35], settleMs: [6, 17, 9], totalMs: 77 },
  ];
  const before = structuredClone(runs);
  assert.deepEqual(summarize(runs), {
    runs: 3,
    median: {
      frames: 2,
      elapsedMs: 120,
      fps: 25,
      p50Ms: 35,
      p95Ms: 100,
      p99Ms: 100,
      maxMs: 100,
      over33: 1,
      over50: 1,
      totalMs: 121.0125,
      meanSettleMs: 32 / 3,
      maxSettleMs: 20,
    },
    worstMs: 1500,
  });
  assert.deepEqual(runs, before);
});

test("even run counts average both middle values, including counts and rates", () => {
  const runs = [80, 5, 40, 20].map((ms) => ({
    intervals: [ms],
    settleMs: [0],
    totalMs: ms,
  }));
  const { runs: count, median } = summarize(runs);
  assert.equal(count, 4);
  assert.equal(median.p50Ms, 30);
  assert.equal(median.fps, 37.5);
  assert.equal(median.over33, 0.5);
  assert.equal(median.meanSettleMs, 0);
});

const warm = { intervals: [8], settleMs: [0], totalMs: 8 };

test("summary requires at least three warm samples", () => {
  for (const runs of [undefined, {}, [], [warm], [warm, warm]]) {
    assert.throws(() => summarize(runs), /at least three warm runs/);
  }
  assert.throws(() => summarize([warm, , warm]), /runs\[1\]/);
  assert.throws(() => summarize([warm, null, warm]), /runs\[1\]/);
});

test("a corrupt run fails with its index and field even if the median could mask it", () => {
  const check = (fields, message) => {
    assert.throws(
      () => summarize([warm, { ...warm, ...fields }, warm]),
      message,
    );
  };
  for (const intervals of [undefined, [], [9, 0], [NaN]]) {
    check({ intervals }, /runs\[1\]\.intervals/);
  }
  for (const settleMs of [
    undefined,
    [],
    0,
    [0, -1],
    [NaN],
    [Infinity],
    ["1"],
    new Array(1),
  ]) {
    check({ settleMs }, /runs\[1\]\.settleMs/);
  }
  for (const totalMs of [undefined, "10", 0, -1, NaN, Infinity]) {
    check({ totalMs }, /runs\[1\]\.totalMs/);
  }
});

test("averaging finite middle values cannot overflow a report field", () => {
  const runs = Array.from({ length: 4 }, () => ({
    ...warm,
    totalMs: Number.MAX_VALUE,
  }));
  assert.equal(summarize(runs).median.totalMs, Number.MAX_VALUE);
});
