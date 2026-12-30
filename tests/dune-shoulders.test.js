import test from "node:test";
import assert from "node:assert/strict";
import {
  shoulderHeight as height,
  shoulderX,
  shoulderZ,
  shoulderDot,
} from "../src/games/dune/shoulders.js";

test("row and column samples only replace their six packed doubles", () => {
  const buf = new Float64Array(21);
  for (const write of [shoulderX, shoulderZ]) {
    for (const coordinate of [-159, -55, 0, 35, 83, 145, 230, NaN, Infinity]) {
      buf.fill(NaN);
      write(buf, 7, coordinate);
      for (let i = 0; i < buf.length; i++)
        assert.ok(
          i >= 7 && i < 13 ? Number.isFinite(buf[i]) : Number.isNaN(buf[i]),
        );
    }
  }
  buf.set([1, 2, 3, 4, 5, 6], 1);
  buf.set([6, 5, 4, 3, 2, 1], 12);
  assert.equal(shoulderDot(buf, 1, buf, 12), 56);
});

test("both samplers leave the traveller lane, outer sand and end caps untouched", () => {
  const a = new Float64Array(9),
    b = new Float64Array(11);
  for (const x of [
    -Infinity,
    -165,
    -154,
    -97,
    -35,
    -16.3,
    0,
    20,
    35,
    83,
    154,
    200,
    NaN,
  ]) {
    shoulderX(a, 2, x);
    for (const z of [
      -60,
      -55,
      -28,
      0,
      78,
      100,
      152,
      229,
      230,
      260,
      Infinity,
      NaN,
    ]) {
      shoulderZ(b, 4, z);
      if (Math.abs(x) > 35 && Math.abs(x) < 154 && z > -55 && z < 230) continue;
      assert.equal(height(x, z), 0);
      assert.equal(shoulderDot(a, 2, b, 4), 0);
    }
  }
});

test("the side view sees staggered crests separated by a low saddle", () => {
  // Looking west from the east boom, past the slip face towards the next valley.
  const near = height(-60, 90);
  const far = height(-103, 116);
  assert.ok(near > 6 && far > 8);
  assert.ok(height(-60, 119) < near - 4);
  assert.ok(height(-60, 152) > 5);
  assert.ok(Math.abs(near - height(60, 90)) > 2);
});

test("packed and scalar relief agree across both banks, with bounded height and grade", () => {
  const step = 0.25,
    columns = 1 + (154 - 35) / step;
  const weights = new Float64Array(6 * columns),
    profiles = new Float64Array(6);
  const row = new Float64Array(columns);
  let peak = 0,
    trough = 0,
    grade = 0;
  for (const sign of [-1, 1]) {
    for (let i = 0; i < columns; i++)
      shoulderX(weights, 6 * i, sign * (35 + i * step));
    row.fill(0);
    for (let z = -55; z <= 230; z += step) {
      shoulderZ(profiles, 0, z);
      let left = 0,
        upperLeft = 0;
      for (let i = 0; i < columns; i++) {
        const y = shoulderDot(weights, 6 * i, profiles, 0),
          above = row[i];
        if (height(sign * (35 + i * step), z) !== y)
          assert.fail(`sampler mismatch: ${sign},${i},${z}`);
        peak = Math.max(peak, y);
        trough = Math.min(trough, y);
        // Bound each component by the steeper of the two opposite edges.
        const dx =
          Math.max(Math.abs(y - left), Math.abs(above - upperLeft)) / step;
        const dz =
          Math.max(Math.abs(y - above), Math.abs(left - upperLeft)) / step;
        grade = Math.max(grade, Math.hypot(dx, dz));
        upperLeft = above;
        row[i] = left = y;
      }
    }
  }
  // Between samples: spline spacing 119/8, section values [-2.5,11.6],
  // shortest smoothstep run 19 m. Hence |hxx| <= 2*14.1/(119/8)^2,
  // |hzz| <= 6*11.6/19^2 and |hxz| <= 3*11.6/(19*119/8).
  // To the nearest parallel edge then its mean slope costs at most half
  // a step times each derivative bound, including across C1 joins.
  const margin = (step / 2) * Math.hypot(0.128 + 0.124, 0.193 + 0.124);
  assert.ok(grade + margin <= 0.8, `grade ${grade} + ${margin}`);
  const drift = (step / Math.SQRT2) * 0.8;
  assert.ok(peak > 10 && peak + drift <= 12 && trough - drift >= -5);
});

test("first derivatives join at spline knots, drift tips and support boundaries", () => {
  const e = 0.001;
  const check = (a, b, c) =>
    assert.ok(Math.abs((c - b) / e - (b - a) / e) < 0.0002);
  for (const sign of [-1, 1]) {
    for (let i = 0; i <= 16; i++) {
      const x = sign * (35 + (119 * i) / 16);
      for (let z = -55; z <= 230; z++) {
        check(height(x - e, z), height(x, z), height(x + e, z));
        check(height(x, z - e), height(x, z), height(x, z + e));
      }
    }
  }
});
