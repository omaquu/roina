import test from "node:test";
import assert from "node:assert/strict";
import { stamp, WIDTH, RADIUS } from "../engine/sand/brush.js";
import { PITCH } from "../engine/sand/store.js";
function probe(x, z, yaw, kind = "step") {
  const brush = new Int32Array(WIDTH * WIDTH).fill(2);
  const a = Math.round(x / PITCH) - RADIUS,
    b = Math.round(z / PITCH) - RADIUS;
  stamp(brush, a, b, x, z, yaw, kind);
  let pocket = 0,
    rim = 0,
    along = 0,
    across = 0,
    dx = 0,
    dz = 0,
    n = 0;
  for (let k = 0; k < brush.length; k++) {
    const i = k % WIDTH,
      j = Math.floor(k / WIDTH),
      d = brush[k];
    if (i < 2 || j < 2 || i >= WIDTH - 2 || j >= WIDTH - 2) assert.equal(d, 0);
    assert.ok(d >= -120 && d <= 120);
    if (d < 0) rim -= d;
    if (d <= 0) continue;
    const X = (i + a) * PITCH - x,
      Z = (j + b) * PITCH - z;
    const f = X * Math.sin(yaw) + Z * Math.cos(yaw),
      r = X * Math.cos(yaw) - Z * Math.sin(yaw);
    along += Math.abs(f);
    across += Math.abs(r);
    dx += X;
    dz += Z;
    n++;
    pocket += d;
  }
  assert.ok(
    pocket > 900 && rim >= pocket,
    "must have somewhere to put the displaced grains",
  );
  assert.ok(Math.hypot(dx, dz) / n < 0.04, "contact must stay centered");
  assert.ok(along > 1.45 * across, "a boot is longer than wide");
  return { pocket, rim, n, brush };
}
test("oriented sole brush separates the toe, arch and heel and leaves a ridge", () => {
  for (const a of [-2.1, 0, 0.351, Math.PI / 2, Math.PI, 4.412]) {
    for (const [x, z] of [
      [0, 0],
      [0.016, -0.067],
      [-193.09, 1089.519],
    ]) {
      const step = probe(x, z, a),
        land = probe(x, z, a, "land"),
        surf = probe(x, z, a, "surf");
      assert.ok(land.pocket > step.pocket);
      assert.ok(surf.n > step.n);
    }
  }
  const { brush } = probe(0, 0, 0);
  const at = (x, z) => brush[(z + RADIUS) * WIDTH + RADIUS + x];
  assert.ok(at(0, 2) > at(0, -1));
  assert.ok(at(0, -3) > at(0, -1));
  assert.ok(at(3, 0) < 0);
  assert.notDeepEqual(brush, probe(0, 0, Math.PI).brush);
});
test("world grid orientation and quarter-turn are identical at a centered boot", () => {
  const a = probe(0, 0, 0).brush,
    b = probe(0, 0, Math.PI / 2).brush;
  for (let j = 0; j < WIDTH; j++)
    for (let i = 0; i < WIDTH; i++)
      assert.equal(a[j * WIDTH + i], b[(WIDTH - 1 - i) * WIDTH + j]);
});
