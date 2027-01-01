// Numeric reference and WASM test adapter. Never bundled in games.
// Sand ABI v1. Signed millimetres, row-major x + z * width.
import { PITCH, WIDTH, RADIUS } from "./brush.js";
const LIMIT = 120;
const MAX_SIDE = 65;

function isSlice(view) {
  return (
    ArrayBuffer.isView(view) &&
    Object.getPrototypeOf(view) === Int32Array.prototype &&
    view[Symbol.toStringTag] === "Int32Array"
  );
}

function overlaps(a, b) {
  return (
    a.buffer === b.buffer &&
    a.byteOffset < b.byteOffset + b.byteLength &&
    b.byteOffset < a.byteOffset + a.byteLength
  );
}

function validate(bed, delta, brush, report, width, talus, phase) {
  if (!isSlice(bed) || !isSlice(delta) || !isSlice(brush) || !isSlice(report))
    throw new TypeError("Expected Int32Array sand slices");
  const n = bed.length;
  if (
    !Number.isInteger(width) ||
    width < 3 ||
    width > MAX_SIDE ||
    n % width !== 0 ||
    n / width < 3 ||
    n / width > MAX_SIDE ||
    delta.length !== n ||
    brush.length !== n ||
    report.length !== 3
  )
    throw new RangeError("Invalid sand patch dimensions");
  if (
    !Number.isInteger(talus) ||
    talus < 1 ||
    talus > 100 ||
    (phase !== 0 && phase !== 1)
  )
    throw new RangeError("Invalid sand talus or phase");
  if (
    overlaps(bed, delta) ||
    overlaps(bed, brush) ||
    overlaps(bed, report) ||
    overlaps(delta, brush) ||
    overlaps(delta, report) ||
    overlaps(brush, report)
  )
    throw new RangeError("Sand slices overlap");
  for (let i = 0; i < n; i++) {
    if (
      Math.abs(bed[i]) > 1_000_000 ||
      Math.abs(delta[i]) > LIMIT ||
      Math.abs(brush[i]) > LIMIT
    )
      throw new RangeError("Invalid sand cell");
  }
  return n;
}

function cut(depth, pressure) {
  return Math.max(0, depth + pressure);
}

function rim(depth, pressure) {
  return Math.min(-pressure, LIMIT - depth);
}

// The host also needs the exact transferable volume, without applying the brush.
function compress(delta, brush, apply) {
  let cuts = 0;
  let rims = 0;
  for (let i = 0; i < delta.length; i++) {
    if (brush[i] > 0) cuts += cut(delta[i], brush[i]);
    if (brush[i] < 0) rims += rim(delta[i], brush[i]);
  }
  const volume = Math.min(cuts, rims);
  if (!apply || !volume) return volume;

  // Each cell belongs to at most one set and is read before its first write.
  // Use Number, not 32-bit multiplication, for cumulative shares.
  let cutCap = 0,
    rimCap = 0,
    removed = 0,
    deposited = 0;
  for (let i = 0; i < delta.length; i++) {
    if (brush[i] > 0) {
      cutCap += cut(delta[i], brush[i]);
      const target = Math.floor((cutCap * volume) / cuts);
      delta[i] -= target - removed;
      removed = target;
    } else if (brush[i] < 0) {
      rimCap += rim(delta[i], brush[i]);
      const target = Math.floor((rimCap * volume) / rims);
      delta[i] += target - deposited;
      deposited = target;
    }
  }
  return volume;
}

function relax(bed, delta, report, talus, a, b) {
  const difference = bed[a] + delta[a] - bed[b] - delta[b];
  const hi = difference > 0 ? a : b;
  const lo = difference > 0 ? b : a;
  // Don't erode the underlying dune, even when steeper than repose.
  const drop = bed[hi] - bed[lo];
  const excess = Math.abs(difference) - Math.max(talus, drop);
  if (excess <= 0) return;
  const q = Math.min(
    3,
    Math.floor((excess + 3) / 4),
    delta[hi] + LIMIT,
    LIMIT - delta[lo],
  );
  delta[hi] -= q;
  delta[lo] += q;
  report[1] += q;
  if (drop > 0) report[2] += q;
}

export function stepSandJS(bed, delta, brush, report, width, talus, phase) {
  const n = validate(bed, delta, brush, report, width, talus, phase);
  report[0] = compress(delta, brush, true);
  report[1] = 0;
  report[2] = 0;
  const step = phase ? -1 : 1;
  const edge = phase ? 0 : width - 1;
  for (let i = phase ? n - 1 : 0; i >= 0 && i < n; i += step) {
    if (i % width !== edge) relax(bed, delta, report, talus, i, i + step);
    const next = i + step * width;
    if (next >= 0 && next < n) relax(bed, delta, report, talus, i, next);
  }
  return n;
}

// Offsets in i32 words; all four slices start on 16-byte boundaries.
const DELTA = Math.ceil((MAX_SIDE * MAX_SIDE) / 4) * 4;
const BRUSH = 2 * DELTA;
const REPORT = 3 * DELTA;
const WORDS = REPORT + 4;

// This is an ABI sanity check, not a second simulation. Each visited edge
// moves at most 3 mm and only non-level edges can contribute to downhill.
function checkResult(output, bed, delta, brush, width) {
  const n = bed.length;
  const volume = output[REPORT];
  const flow = output[REPORT + 1];
  const downhill = output[REPORT + 2];
  const edges = 2 * n - width - n / width;
  if (
    volume !== compress(delta, brush, false) ||
    flow < 0 ||
    flow > 3 * edges ||
    downhill < 0 ||
    downhill > flow
  )
    throw new Error("Invalid sand result report");

  let balance = 0,
    moved = 0,
    slopes = 0;
  for (let i = 0; i < n; i++) {
    const value = output[DELTA + i];
    if (
      Math.abs(value) > LIMIT ||
      output[i] !== bed[i] ||
      output[BRUSH + i] !== brush[i]
    )
      throw new Error("Invalid sand result cell");
    const change = value - delta[i];
    balance += change;
    if (change > 0) moved += change;
    if (downhill) {
      if (i % width && bed[i] !== bed[i - 1]) slopes++;
      if (i >= width && bed[i] !== bed[i - width]) slopes++;
    }
  }
  // Immediately after the brush, total positive change is exactly volume.
  // A transfer of q in either direction can alter that sum by at most q.
  if (
    balance !== 0 ||
    Math.abs(moved - volume) > flow ||
    downhill > 3 * slopes ||
    (flow && !volume && !moved)
  )
    throw new Error("Inconsistent sand result");
}

export function makeSand(module) {
  const api = new WebAssembly.Instance(module).exports;
  if (typeof api.roina_sand !== "function" || api.roina_sand.length !== 11)
    throw new TypeError("Expected roina_sand ABI v1");
  if (
    !(api.memory instanceof WebAssembly.Memory) ||
    typeof api.blood_alloc !== "function"
  )
    throw new TypeError("Missing sand memory or blood_alloc");
  api.__wasm_call_ctors?.();
  const address = api.blood_alloc(WORDS * 4, 16);
  const p = address >>> 0;
  if (
    (address !== p && address !== (p | 0)) ||
    !p ||
    p % 16 ||
    p + WORDS * 4 > api.memory.buffer.byteLength
  )
    throw new Error("Sand scratch allocation failed");

  // Keep the arena private and renew its view if WASM grew linear memory.
  let arena;
  function scratch() {
    const buffer = api.memory.buffer;
    if (arena?.buffer !== buffer) arena = new Int32Array(buffer, p, WORDS);
    return arena;
  }
  function step(bed, delta, brush, report, width, talus, phase) {
    const n = validate(bed, delta, brush, report, width, talus, phase);
    const input = scratch();
    if (
      bed.buffer === input.buffer ||
      delta.buffer === input.buffer ||
      brush.buffer === input.buffer ||
      report.buffer === input.buffer
    )
      throw new RangeError("Sand slices overlap WASM memory");
    input.set(bed);
    input.set(delta, DELTA);
    input.set(brush, BRUSH);
    input.fill(-1, REPORT, REPORT + 3); // Require all counters, including zeros.
    const count = api.roina_sand(
      p,
      n,
      p + 4 * DELTA,
      n,
      p + 4 * BRUSH,
      n,
      p + 4 * REPORT,
      3,
      width,
      talus,
      phase,
    );
    if (count !== n) throw new Error("Incomplete sand result");
    const output = scratch();
    checkResult(output, bed, delta, brush, width);
    for (let i = 0; i < n; i++) delta[i] = output[DELTA + i];
    for (let i = 0; i < 3; i++) report[i] = output[REPORT + i];
    return count;
  }
  // The generic flow API can also be used with caller-authored pressure
  // fields. Sole ABI 1, when present, shares that same private scratch space.
  if (typeof api.roina_sole === "function" && api.roina_sole.length === 7)
    step.stamp = (out, ox, oz, x, z, yaw, kind) => {
      const n = WIDTH * WIDTH;
      const mode =
        kind === "step" ? 0 : kind === "land" ? 1 : kind === "surf" ? 2 : -1;
      const input = scratch();
      if (
        !isSlice(out) ||
        out.length !== n ||
        out.buffer === input.buffer ||
        !Number.isSafeInteger(ox) ||
        !Number.isSafeInteger(oz) ||
        !Number.isFinite(x) ||
        !Number.isFinite(z) ||
        !Number.isFinite(yaw) ||
        mode < 0
      )
        throw new TypeError("Invalid sole stencil");
      input.fill(999, BRUSH, BRUSH + n);
      const count = api.roina_sole(
        p + 4 * BRUSH,
        n,
        x - (ox + RADIUS) * PITCH,
        z - (oz + RADIUS) * PITCH,
        Math.sin(yaw),
        Math.cos(yaw),
        mode,
      );
      if (count !== n) throw Error("Rejected sole stencil");
      const words = scratch();
      let cut = 0,
        bank = 0;
      for (let j = BRUSH; j < BRUSH + n; j++) {
        const v = words[j];
        if (v > 88 || v < -LIMIT) throw Error("Invalid sole pressure");
        if (v > 0) cut += v;
        else bank -= v;
      }
      if (!cut || bank < cut) throw Error("Missing sole or bank");
      for (let j = 0; j < n; j++) out[j] = words[BRUSH + j];
    };
  return step;
}
