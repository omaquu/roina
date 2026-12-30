function timeStats(values, label, allowZero = false) {
  if (!Array.isArray(values) || !values.length) {
    throw new TypeError(`${label} must be a nonempty array`);
  }
  let sum = 0;
  let max = 0;
  for (const [i, ms] of values.entries()) {
    if (!Number.isFinite(ms) || (allowZero ? ms < 0 : ms <= 0)) {
      const range = allowZero ? "nonnegative" : "positive";
      throw new RangeError(`${label}[${i}] must be finite and ${range}`);
    }
    sum += ms;
    max = Math.max(max, ms);
  }
  if (!Number.isFinite(sum)) throw new RangeError(`${label} sum overflow`);
  return { sum, max };
}

// Frame intervals measure page callback cadence, not display refresh or GPU time.
export function frameMetrics(intervals, label = "intervals") {
  const { sum: elapsedMs, max: maxMs } = timeStats(intervals, label);
  const frames = intervals.length;
  const fps = (1000 * frames) / elapsedMs;
  if (!Number.isFinite(fps))
    throw new RangeError(`${label} yield nonfinite fps`);
  const sorted = intervals.toSorted((a, b) => a - b);
  const rank = (percent) => sorted[Math.ceil((frames * percent) / 100) - 1];
  return {
    frames,
    elapsedMs,
    fps,
    p50Ms: rank(50),
    p95Ms: rank(95),
    p99Ms: rank(99),
    maxMs,
    over33: intervals.filter((ms) => ms > 33).length,
    over50: intervals.filter((ms) => ms > 50).length,
  };
}

export function summarize(runs) {
  if (!Array.isArray(runs) || runs.length < 3) {
    throw new RangeError("Expected at least three warm runs");
  }
  const rows = [];
  let worstMs = 0;
  for (const [i, run] of runs.entries()) {
    const label = `runs[${i}]`;
    if (!run || typeof run !== "object" || Array.isArray(run)) {
      throw new TypeError(`${label} must be a run record`);
    }
    const { intervals, settleMs, totalMs } = run;
    if (!Number.isFinite(totalMs) || totalMs <= 0) {
      throw new RangeError(`${label}.totalMs must be finite and positive`);
    }
    const frames = frameMetrics(intervals, `${label}.intervals`);
    const settle = timeStats(settleMs, `${label}.settleMs`, true);
    worstMs = Math.max(worstMs, frames.maxMs);
    rows.push({
      ...frames,
      totalMs,
      meanSettleMs: settle.sum / settleMs.length,
      maxSettleMs: settle.max,
    });
  }

  // Each run contributes one value per metric, regardless of frame count.
  const median = {};
  for (const key of Object.keys(rows[0])) {
    const values = rows.map((row) => row[key]).sort((a, b) => a - b);
    const low = values[Math.floor((values.length - 1) / 2)];
    const high = values[Math.floor(values.length / 2)];
    const sum = low + high;
    median[key] = Number.isFinite(sum) ? sum / 2 : low / 2 + high / 2;
  }
  return { runs: rows.length, median, worstMs };
}
