import test from "node:test";
import assert from "node:assert/strict";
import { create, simulate } from "../src/games/block/sim.js";
import { meshPacket, size } from "../src/games/block/packet.js";
import { makeRoute } from "../tools/stream/route.mjs";

const chunk = ({ x, z }) => [Math.floor(x / size), Math.floor(z / size)];

function replay(tape, observe) {
  const s = create();
  for (const [index, input] of tape.entries()) {
    simulate(s, 1 / 60, {
      ...input,
      down: (code) => input.down.includes(code),
      tap: (code) => input.tap.includes(code),
    });
    observe(s, index + 1, input);
  }
  return s;
}

test("stream route replays from spawn across two boundaries, edits once and returns", () => {
  const route = makeRoute();
  assert.deepEqual(JSON.parse(JSON.stringify(route)), makeRoute());
  const { tape, edit, finish } = route;
  const spawn = chunk(create());
  const crossings = [];
  let previous = spawn.join();
  const s = replay(tape, (state, tick, input) => {
    const current = chunk(state).join();
    if (previous !== current) crossings.push(tick);
    previous = current;
    assert.equal(input.locked, true);
    assert.equal(input.wheel, 0);
    assert.ok(Number.isFinite(input.dx) && Number.isFinite(input.dy));
    assert.equal(state.revision, Number(tick >= edit.tick), `tick ${tick}`);
    if (tick === edit.tick) {
      const [x, z] = chunk(state);
      assert.ok(Math.abs(x - spawn[0]) + Math.abs(z - spawn[1]) >= 2);
      assert.ok(input.tap.includes("KeyQ"));
      assert.equal(state.bag.soil, create().bag.soil - 1);
    }
  });
  // Keep the benchmark workload comparable across revisions.
  assert.equal(route.id, "corner-return-v1");
  assert.equal(tape.length, 853);
  assert.deepEqual(
    crossings,
    [5, 31, 136, 289, 374, 413, 465, 505, 602, 716, 830, 849],
  );
  assert.deepEqual(s.edits, {
    [`${edit.x},${edit.z}`]: { [edit.y]: edit.value },
  });
  assert.deepEqual({ x: s.x, y: s.y, z: s.z }, finish);
  assert.deepEqual(chunk(s), spawn);
  assert.deepEqual(
    [Math.floor(s.x), s.y - 1, Math.floor(s.z)],
    [edit.x, edit.y, edit.z],
  );
});

test("the edit changes a neighboring mesh and leaves then re-enters streaming range", () => {
  const { tape, edit } = makeRoute();
  assert.deepEqual(edit, { x: 0, y: 19, z: 0, value: 2, tick: 44 });
  const visibility = [];
  const s = replay(tape, (state, tick) => {
    if (tick < edit.tick) return;
    const visible = Math.hypot(...chunk(state)) <= 4.4;
    if (visible !== visibility.at(-1)) visibility.push(visible);
  });
  assert.deepEqual(visibility, [true, false, true]);
  // Soil at x=0 conceals an exposed face across the seam at x=-1.
  const before = meshPacket(create(), -1, 0);
  const after = meshPacket(s, -1, 0);
  assert.ok(after.indices.length < before.indices.length);
});
