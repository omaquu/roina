import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

test("Blood loft preserves ordered rings, offsets and seams through the largest mesh", () => {
  const wasm = new WebAssembly.Module(readFileSync("engine/anime/anime.wasm"));
  const api = new WebAssembly.Instance(wasm).exports;
  api.__wasm_call_ctors?.();
  const maxRows = 128;
  const maxSegments = 128;
  const rows = maxRows * 5;
  const circle = (maxSegments + 1) * 2;
  const vertices = maxRows * (maxSegments + 1) * 3;
  const base = api.blood_alloc((rows + circle + vertices) * 8, 16) >>> 0;
  assert.ok(base);
  const a = base + rows * 8;
  const b = a + circle * 8;
  const sections = new Float64Array(api.memory.buffer, base, rows);
  const pairs = new Float64Array(api.memory.buffer, a, circle);
  const positions = new Float64Array(api.memory.buffer, b, vertices);
  for (let i = 0; i < maxRows; i++) {
    sections.set(
      [
        i * 0.03,
        0.25 + i * 0.002,
        0.2 + 0.1 * Math.sin(i),
        0.1 * Math.sin(i / 9),
        0.121,
      ],
      i * 5,
    );
  }
  for (const count of [2, 3, 7, 17, 64, 128]) {
    for (const segments of [8, 13, 39, 40, 128]) {
      for (let i = 0; i < segments; i++) {
        const angle = (2 * Math.PI * i) / segments;
        pairs.set([Math.sin(angle), Math.cos(angle)], 2 * i);
      }
      pairs.copyWithin(2 * segments, 0, 2);
      const n = count * (segments + 1);
      const run = () =>
        api.roina_loft(base, count * 5, a, (segments + 1) * 2, b, n * 3);
      positions.fill(99);
      const last = sections[(count - 1) * 5 + 2];
      sections[(count - 1) * 5 + 2] = NaN;
      assert.equal(run(), 0);
      assert.ok(positions.every((v) => v === 99));
      sections[(count - 1) * 5 + 2] = last;
      assert.equal(run(), n);
      for (let i = 0; i < count; i++) {
        const [y, rx, rz, cx, cz] = sections.subarray(i * 5, i * 5 + 5);
        for (let j = 0; j <= segments; j++) {
          const offset = (i * (segments + 1) + j) * 3;
          assert.equal(positions[offset], cx + rx * pairs[j * 2]);
          assert.equal(positions[offset + 1], y);
          assert.equal(positions[offset + 2], cz + rz * pairs[j * 2 + 1]);
        }
      }
      assert.ok(positions.subarray(n * 3).every((v) => v === 99));
    }
  }
});
