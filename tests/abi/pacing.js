// Numeric reference and WASM test adapter. Never bundled in games.
const CAPACITY = 240;
const MAX_MS = 86_400_000;

function validate(intervals) {
  if (
    !(intervals instanceof Float64Array) ||
    !ArrayBuffer.isView(intervals) ||
    !intervals.length ||
    intervals.length > CAPACITY
  )
    throw new RangeError("Expected 1–240 Float64 frame intervals");
  let elapsedMs = 0;
  for (let i = 0; i < intervals.length; i++) {
    const ms = intervals[i];
    if (!(ms > 0 && ms <= MAX_MS))
      throw new RangeError("Invalid frame interval");
    elapsedMs += ms;
  }
  if (!Number.isFinite((1000 * intervals.length) / elapsedMs))
    throw new RangeError("Non-finite frame rate");
  return elapsedMs;
}

export function measureJS(intervals) {
  const elapsedMs = validate(intervals);
  const frames = intervals.length;
  const sorted = new Float64Array(intervals);
  let over33 = 0;
  let over50 = 0;
  for (const ms of sorted) {
    if (ms > 33) over33++;
    if (ms > 50) over50++;
  }
  sorted.sort();
  const rank = (percent) => sorted[Math.ceil((frames * percent) / 100) - 1];
  return {
    frames,
    elapsedMs,
    fps: (1000 * frames) / elapsedMs,
    p50Ms: rank(50),
    p95Ms: rank(95),
    p99Ms: rank(99),
    maxMs: sorted[frames - 1],
    over33,
    over50,
  };
}

// Check the returned order statistics without sorting the caller's samples a
// second time. A nearest rank can fall anywhere inside a block of equal gaps.
function hasRank(intervals, value, percent) {
  const rank = Math.ceil((percent * intervals.length) / 100);
  let below = 0;
  let tied = 0;
  for (const ms of intervals) {
    if (ms < value) below++;
    if (ms === value) tied++;
  }
  return below < rank && rank <= below + tied;
}

const OUTPUT = 8;
const BYTES = Float64Array.BYTES_PER_ELEMENT;

export function makePacing(module) {
  const api = new WebAssembly.Instance(module).exports;
  if (typeof api.roina_pacing !== "function")
    throw new TypeError("Missing roina_pacing export");
  api.__wasm_call_ctors?.();
  const address = api.blood_alloc((CAPACITY + OUTPUT) * BYTES, 16);
  const p = address >>> 0;
  const q = p + CAPACITY * BYTES;
  if (
    (address !== p && address !== (p | 0)) ||
    !p ||
    p % 16 ||
    q + OUTPUT * BYTES > api.memory.buffer.byteLength
  )
    throw new Error("Pacing scratch allocation failed");

  return function measure(intervals) {
    const elapsed = validate(intervals);
    if (intervals.buffer === api.memory.buffer)
      throw new RangeError("Pacing input aliases kernel memory");
    const frames = intervals.length;
    new Float64Array(api.memory.buffer, p, frames).set(intervals);
    // A partial write must not inherit valid statistics from a previous call.
    new Float64Array(api.memory.buffer, q, OUTPUT).fill(NaN);
    if (api.roina_pacing(p, frames, q, OUTPUT) !== frames)
      throw new Error("Incomplete pacing result");
    // Blood may sort its copy and grow memory. Read scalars from the current buffer.
    const [elapsedMs, fps, p50Ms, p95Ms, p99Ms, maxMs, over33, over50] =
      new Float64Array(api.memory.buffer, q, OUTPUT);
    let peak = 0,
      stalls = 0,
      severe = 0;
    for (const ms of intervals) {
      peak = Math.max(peak, ms);
      if (ms > 33) stalls++;
      if (ms > 50) severe++;
    }
    if (
      elapsedMs !== elapsed ||
      fps !== (1000 * frames) / elapsed ||
      maxMs !== peak ||
      over33 !== stalls ||
      over50 !== severe ||
      !hasRank(intervals, p50Ms, 50) ||
      !hasRank(intervals, p95Ms, 95) ||
      !hasRank(intervals, p99Ms, 99)
    )
      throw new Error("Invalid pacing result");
    return {
      frames,
      elapsedMs,
      fps,
      p50Ms,
      p95Ms,
      p99Ms,
      maxMs,
      over33,
      over50,
    };
  };
}
