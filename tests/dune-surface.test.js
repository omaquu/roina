import test from "node:test";
import assert from "node:assert/strict";
import { create, simulate, sand } from "../src/games/dune/sim.js";
const input = (...keys) => ({
  down: (k) => keys.includes(k),
  tap: () => false,
  dx: 0,
});
const dt = 1 / 60;

test("the physical surface under the traveller is authoritative for gravity and landing", () => {
  const s = create();
  const floor = (x, z) => sand(x, z, s.level) - 0.061;
  for (let tick = 0; tick < 36; tick++) simulate(s, dt, input(), floor);
  assert.equal(s.y, floor(s.x, s.z));
  assert.equal(s.vy, 0);
  for (let tick = 0; tick < 40; tick++) simulate(s, dt, input("Space"), floor);
  assert.ok(s.y > floor(s.x, s.z) + 1.4);
  for (let tick = 0; tick < 360; tick++) simulate(s, dt, input(), floor);
  assert.equal(s.y, floor(s.x, s.z));
  assert.equal(s.vy, 0);
});
test("no false airborne entries on walkable downslope edges while grounded", () => {
  const s = create();
  const floor = (x, z) => sand(0, 0, 0) - z * 0.49;
  for (let tick = 0; tick < 120; tick++) {
    simulate(s, dt, input("KeyW"), floor);
    assert.equal(s.y, floor(s.x, s.z));
    assert.equal(s.vy, 0);
  }
  assert.ok(s.z > 10);
});
test("a charged traveller can take off while running up the first ridge", () => {
  const s = create();
  for (let tick = 0; tick < 95; tick++) simulate(s, dt, input("KeyW"));
  assert.equal(s.vy, 0);
  const start = s.charge;
  for (let j = 0; j < 20; j++) {
    simulate(s, dt, input("KeyW", "Space"));
    assert.ok(
      s.vy > 0 && s.vy <= 6,
      `launch at tick ${j}, vertical speed ${s.vy}`,
    );
    assert.ok(s.y > sand(s.x, s.z, s.level));
    // Crossing the first glyph replenishes charge during this very flight.
    if (!s.index) assert.ok(s.charge < start);
  }
  assert.equal(s.index, 1);
  assert.equal(s.charge, s.capacity);
  assert.ok(s.y - sand(s.x, s.z, s.level) > 0.5);
});
test("using the analytic base through the contact hook stays identical through a run and a flight", () => {
  const a = create(),
    b = create();
  for (let j = 0; j < 620; j++) {
    const i =
      j < 160
        ? input("KeyW", "KeyA")
        : j < 247
          ? input("Space")
          : j < 450
            ? input("KeyW")
            : input();
    simulate(a, dt, i);
    simulate(b, dt, i, sand);
    assert.deepEqual(a, b);
  }
});
