import test from "node:test";
import assert from "node:assert/strict";
import { Vector3 } from "three";
import { createCourier } from "../engine/anime/index.js";
import { presets } from "../engine/anime/recipe.js";
import { DuneTracks } from "../src/games/dune/tracks.js";
import { DuneContact } from "../src/games/dune/contact.js";
import { create } from "../src/games/dune/sim.js";
import { poseCourier } from "../src/forge/dune-pose.js";

const flat = {
  time: 1.25,
  speed: 0,
  phase: 0,
  grounded: true,
  surfing: false,
  steer: 0,
  grade: 0,
  feet: [
    { roll: 0, y: 0 },
    { roll: 0, y: 0 },
  ],
};

test("Forge matches Atelier's idle, walk and run on the same beat", () => {
  const dune = createCourier(presets[1]);
  const editor = createCourier(presets[1]);
  for (const [speed, pace] of [
    [0, 0],
    [1.85, 0.47],
    [7, 1],
  ]) {
    const phase = flat.time * (4 + 7 * pace) - Math.PI / 2;
    poseCourier(dune, { ...flat, speed, phase });
    editor.pose(flat.time, pace);
    assert.deepEqual(dune.root.scale, editor.root.scale);
    assert.ok(dune.root.getWorldDirection(new Vector3()).z < -0.999);
    // Compare every local joint, including the coat, hair and head.
    const joints = (actor) => {
      actor.root.updateMatrixWorld(true);
      const poses = [];
      actor.root.traverse((o) => {
        if (o !== actor.root && o.isGroup) poses.push(o.matrix.elements);
      });
      return poses;
    };
    assert.deepEqual(joints(dune), joints(editor));
    assert.deepEqual(dune.portrait.uniforms, editor.portrait.uniforms);
  }
  dune.dispose();
  editor.dispose();
});

test("Dune keeps the leading foot on beat across long runs and reversals", () => {
  const actor = createCourier(presets[0]);
  const ankle = (side) =>
    actor.root.getObjectByName("Ankle " + side).getWorldPosition(new Vector3());
  for (const time of [0, 3600.125]) {
    for (const speed of [7, -4]) {
      poseCourier(actor, { ...flat, time, speed });
      assert.equal(Math.sign(ankle("R").z - ankle("L").z), Math.sign(speed));
      poseCourier(actor, { ...flat, time, speed, phase: Math.PI });
      assert.equal(Math.sign(ankle("L").z - ankle("R").z), Math.sign(speed));
    }
  }
  actor.dispose();
});

test("Sliding and flight hold a staggered stance and leave no tilt after landing", () => {
  const actor = createCourier(presets[0]);
  const legs = () =>
    ["L", "R"].map((side) =>
      actor.root
        .getObjectByName("Ankle " + side)
        .localToWorld(new Vector3(0, -0.085, 0)),
    );
  for (const grounded of [true, false]) {
    const frame = { ...flat, speed: 15, grounded, surfing: grounded };
    poseCourier(actor, frame);
    const before = legs();
    assert.ok(before[0].z < before[1].z);
    if (grounded) {
      for (const foot of before) {
        assert.ok(Math.abs(foot.y) < 1e-6);
        assert.ok(Math.abs(Math.abs(foot.x) - 0.18) < 0.02);
        assert.ok(Math.abs(Math.abs(foot.z) - 0.2) < 0.02);
      }
    }
    poseCourier(actor, { ...frame, time: 4, phase: 6 });
    assert.deepEqual(legs(), before);
  }
  poseCourier(actor, flat);
  for (const foot of legs()) assert.ok(Math.abs(foot.y) < 1e-6);
  assert.ok(actor.root.getWorldDirection(new Vector3()).z < -0.999);
  actor.dispose();
});

test("Both courier boots follow the carved grooves below the central ridge", () => {
  const actor = createCourier(presets[0]);
  const s = create();
  const tracks = new DuneTracks(s);
  const contact = new DuneContact();
  const controls = { down: (key) => key === "ShiftLeft", tap: () => false };
  for (let i = 0; i < 180; i++) tracks.step(1 / 60, controls);
  poseCourier(actor, contact.pose(s, tracks.frame, tracks.height));
  assert.ok(actor.root.position.y < -0.06);
  for (const side of ["L", "R"]) {
    const sole = actor.root
      .getObjectByName("Ankle " + side)
      .localToWorld(new Vector3(0, -0.085, 0.056));
    const sand = tracks.height(s.x + sole.x, s.z - sole.z);
    assert.ok(Math.abs(s.y + sole.y - sand) < 0.04);
  }
  poseCourier(actor, flat);
  assert.equal(actor.root.position.y, 0);
  actor.dispose();
});
