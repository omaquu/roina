import test from "node:test";
import assert from "node:assert/strict";
import { measureJS } from "../engine/pacing/kernel.js";
import { FrameWindow } from "../engine/pacing/window.js";

test("JS measures consecutive submitted frames starting at timestamp zero", () => {
  const samples = new FrameWindow();
  assert.equal(samples.backend, "JS");
  assert.equal(samples.snapshot(), null);
  samples.push(0);
  assert.equal(samples.snapshot(), null);
  for (const now of [34, 67, 117, 168, 170, 180]) samples.push(now);
  assert.deepEqual(samples.snapshot(), {
    backend: "JS",
    frames: 6,
    elapsedMs: 180,
    fps: 6000 / 180,
    p50Ms: 33,
    p95Ms: 51,
    p99Ms: 51,
    maxMs: 51,
    over33: 3,
    over50: 1,
  });
});

test("only snapshot calls Blood, with the newest 240 gaps in chronological order", () => {
  const calls = [];
  const samples = new FrameWindow(() => (gaps) => {
    calls.push(gaps);
    return { frames: gaps.length };
  });
  assert.equal(samples.backend, "Blood");
  assert.equal(samples.snapshot(), null);
  let now = 0;
  samples.push(now);
  const history = [];
  for (const end of [1, 240, 241, 487]) {
    while (history.length < end) {
      const gap = ((history.length * 17) % 61) + 0.25;
      history.push(gap);
      now += gap;
      samples.push(now);
    }
    assert.equal(calls.length, 0);
    const expected = new Float64Array(history.slice(-240));
    const result = samples.snapshot();
    assert.equal(result.backend, "Blood");
    assert.equal(result.frames, expected.length);
    assert.equal(calls.length, 1);
    assert.deepEqual(calls.pop(), expected);
  }
});

test("snapshots do not alias kernel results or later writes to the ring", () => {
  const result = Object.freeze({ frames: 1, elapsedMs: 16 });
  let input;
  const samples = new FrameWindow(() => (gaps) => {
    input = gaps;
    return result;
  });
  samples.push(0);
  samples.push(16);
  const first = samples.snapshot();
  first.elapsedMs = 0;
  input[0] = 900;
  const second = samples.snapshot();
  assert.notEqual(first, second);
  assert.equal(second.elapsedMs, 16);
  assert.equal(input[0], 16);
  for (let i = 1; i <= 240; i++) samples.push(16 + i);
  assert.equal(input[0], 16);
});

test("reversed and repeated timestamps rebase without recording a gap", () => {
  const samples = new FrameWindow();
  for (const now of [100, 100, 98, 98]) samples.push(now);
  assert.equal(samples.snapshot(), null);
  samples.push(104.5);
  assert.equal(samples.snapshot().elapsedMs, 6.5);
});

test("invalid timestamps break consecutive sampling without losing history", () => {
  for (const invalid of [-1, NaN, Infinity, -Infinity, "60", null, undefined]) {
    const samples = new FrameWindow();
    for (const now of [5, 15, invalid, 100, 120]) samples.push(now);
    const result = samples.snapshot();
    assert.equal(result.frames, 2);
    assert.equal(result.elapsedMs, 30);
  }
});

test("an unrepresentable frame rate cannot poison the window", () => {
  const samples = new FrameWindow();
  samples.push(0);
  samples.push(Number.MIN_VALUE);
  assert.equal(samples.snapshot(), null);
  samples.push(16);
  assert.equal(samples.snapshot().frames, 1);
});

test("gaps above the ABI limit are skipped, not clamped", () => {
  const samples = new FrameWindow();
  samples.push(0);
  samples.push(86_400_001);
  assert.equal(samples.snapshot(), null);
  samples.push(172_800_001);
  assert.equal(samples.snapshot().elapsedMs, 86_400_000);
});

test("pause drops only the reference; reset drops all history but keeps the backend", () => {
  let opens = 0;
  const samples = new FrameWindow(() => {
    opens++;
    return (gaps) => ({ intervals: [...gaps] });
  });
  samples.push(0);
  samples.push(16);
  samples.pause();
  samples.pause();
  samples.push(50_000);
  assert.deepEqual(samples.snapshot().intervals, [16]);
  samples.push(50_012);
  assert.deepEqual(samples.snapshot().intervals, [16, 12]);
  samples.reset();
  assert.equal(samples.snapshot(), null);
  samples.push(60_000);
  assert.equal(samples.snapshot(), null);
  samples.push(60_025);
  assert.deepEqual(samples.snapshot().intervals, [25]);
  assert.equal(samples.backend, "Blood");
  assert.equal(opens, 1);
});

test("failed or unusable open selects JS fallback immediately", () => {
  for (const open of [
    () => {
      throw new Error("Unavailable");
    },
    () => null,
  ]) {
    const samples = new FrameWindow(open);
    assert.equal(samples.backend, "JS fallback");
    samples.push(10);
    samples.push(26);
    assert.deepEqual(samples.snapshot(), {
      ...measureJS(Float64Array.of(16)),
      backend: "JS fallback",
    });
  }
});

test("a trap retries the original snapshot in JS and retires only that session's kernel", () => {
  let calls = 0;
  const samples = new FrameWindow(() => (gaps) => {
    if (++calls === 1) return measureJS(gaps);
    gaps.fill(0);
    throw new WebAssembly.RuntimeError("trap");
  });
  const other = new FrameWindow(() => measureJS);
  other.push(1);
  samples.push(0);
  samples.push(34);
  assert.equal(samples.snapshot().backend, "Blood");
  samples.push(50);
  const expected = {
    ...measureJS(Float64Array.of(34, 16)),
    backend: "JS fallback",
  };
  assert.deepEqual(samples.snapshot(), expected);
  assert.equal(samples.backend, "JS fallback");
  assert.deepEqual(samples.snapshot(), expected);
  samples.reset();
  samples.push(100);
  samples.push(113);
  assert.equal(samples.snapshot().backend, "JS fallback");
  assert.equal(calls, 2);
  other.push(11);
  assert.deepEqual(other.snapshot(), {
    ...measureJS(Float64Array.of(10)),
    backend: "Blood",
  });
});
