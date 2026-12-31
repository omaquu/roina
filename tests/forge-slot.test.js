import { test } from "node:test";
import assert from "node:assert/strict";
import { Group } from "three";
import { presets } from "../engine/anime/recipe.js";
import { CourierSlot } from "../src/forge/slot.js";

function fixture() {
  const traveller = {
    root: new Group(),
    pose(frame) {
      this.last = frame;
    },
  };
  const slot = new CourierSlot(traveller);
  const feet = [-1, 1].map((side) => ({
    side,
    planted: true,
    x: side * 0.1,
    y: 0,
    z: 0,
    pitch: 0,
    roll: 0,
  }));
  const frame = {
    time: 12,
    speed: 0,
    phase: 0,
    steer: 0,
    grounded: true,
    surfing: false,
    glide: 0,
    grade: 0,
    feet,
  };
  slot.pose(frame);
  return { traveller, frame, slot };
}

test("Forge replaces only the view, keeps the last pose on pause and releases each owned resource once", () => {
  const { traveller, frame, slot } = fixture();
  const resources = new Set(),
    disposed = new Map();
  for (const raw of presets) {
    slot.replace(raw);
    assert.equal(traveller.root.visible, false);
    assert.equal(slot.root.children.length, 2);
    assert.equal(slot.actor.root.parent, slot.root);
    assert.equal(slot.actor.recipe.name, raw.name);
    assert.notEqual(
      slot.actor.root.getObjectByName("Head socket").rotation.y,
      0,
    );
    slot.actor.root.traverse((o) => {
      if (!o.isMesh) return;
      for (const item of [o.geometry, o.material].flat()) {
        if (resources.has(item)) continue;
        resources.add(item);
        item.addEventListener("dispose", () =>
          disposed.set(item, (disposed.get(item) ?? 0) + 1),
        );
      }
    });
  }
  slot.pose({ ...frame, time: 13 });
  slot.restore();
  assert.equal(traveller.last.time, 13);
  assert.deepEqual(slot.root.children, [traveller.root]);
  assert.ok(traveller.root.visible);
  assert.ok(resources.size > 100);
  slot.dispose();
  slot.dispose();
  for (const item of resources) assert.equal(disposed.get(item), 1);
});

test("Forge rejects malformed or oversized recipes without disturbing the current actor", async () => {
  const { slot } = fixture();
  await slot.importFile(new Blob([JSON.stringify(presets[1])]));
  const before = slot.actor;
  for (const value of [
    "{",
    "null",
    '{"schema":1}',
    JSON.stringify({ ...presets[0], schema: 2 }),
    JSON.stringify({ ...presets[2], iris: "blue" }),
  ]) {
    await assert.rejects(slot.importFile(new Blob([value])));
    assert.equal(slot.actor, before);
  }
  let read = false;
  await assert.rejects(
    slot.importFile({
      size: 8193,
      text() {
        read = true;
      },
    }),
    RangeError,
  );
  assert.equal(read, false);
  assert.equal(slot.actor, before);
  slot.dispose();
  assert.equal(before.root.parent, null);
});

test("Late file reads cannot replace a newer choice, undo restore or resurrect a disposed game", async () => {
  const { slot, traveller } = fixture();
  for (const action of ["replace", "restore", "dispose"]) {
    const { resolve, promise } = Promise.withResolvers();
    const pending = slot.importFile({ size: 300, text: () => promise });
    slot[action](presets[1]);
    const current = slot.actor;
    resolve(JSON.stringify(presets[2]));
    assert.equal(await pending, false);
    assert.equal(slot.actor, current);
  }
  assert.ok(traveller.root.visible);
  assert.equal(slot.root.children.length, 1);
});
