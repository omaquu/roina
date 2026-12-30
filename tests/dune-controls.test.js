import test from "node:test";
import assert from "node:assert/strict";
import { DuneControls } from "../src/games/dune/controls.js";
import { DuneTracks } from "../src/games/dune/tracks.js";
import { create } from "../src/games/dune/sim.js";
function game(options = "") {
  const s = create();
  const g = {
    s,
    engine: { options: new URLSearchParams(options) },
    tracks: new DuneTracks(s),
    lightingRig: {
      set(n) {
        this.index = n;
      },
    },
    lens: {
      index: 0,
      next() {
        this.index = (this.index + 1) % 4;
      },
      set(n) {
        this.index = n;
      },
    },
    materialRig: {
      setRelief(m) {
        this.m = m;
      },
      setParallax(active) {
        this.p = active;
      },
    },
  };
  g.controls = new DuneControls(g);
  return g;
}
test("dune controls: camera, light, parallax, normal relief and physical tracks are independent", () => {
  const g = game(),
    c = g.controls;
  assert.equal(c.detail, 0);
  assert.equal(g.materialRig.p, true);
  const key = (code) => c.sample({ tap: (k) => k === code });
  const action = (action) => c.sample({ action, tap: () => false });
  for (const a of ["KeyC", "KeyL"]) key(a);
  assert.equal(g.lens.index, 1);
  assert.equal(g.lightingRig.index, 1);
  key("KeyV");
  assert.equal(g.materialRig.p, false);
  assert.equal(g.materialRig.m, 0.028);
  assert.equal(c.detail, 1);
  action("sand-detail");
  assert.equal(g.materialRig.p, false);
  assert.equal(g.materialRig.m, 0);
  action("sand-physical");
  assert.equal(g.tracks.enabled, false);
  key("KeyV");
  assert.equal(g.materialRig.p, true);
  assert.equal(g.materialRig.m, 0.028);
  assert.equal(g.tracks.enabled, false);
  key("KeyG");
  assert.equal(g.tracks.enabled, true);
  assert.equal(g.tracks.surface.marks, 0);
  action("sand-view");
  action("sand-light");
  assert.equal(g.lens.index, 2);
  assert.equal(g.lightingRig.index, 2);
  action("sand-light");
  assert.equal(g.lightingRig.index, 0);
});
test("dune controls: bounded deep links start in comparison mode without forging marks", () => {
  const g = game("sand=0&pom=0&light=2&view=1");
  assert.ok(
    !g.tracks.enabled &&
      !g.materialRig.p &&
      g.lightingRig.index === 2 &&
      g.lens.index === 1,
  );
  const b = game("sand=zzz&pom=12&light=-1&view=4");
  assert.ok(
    b.tracks.enabled &&
      b.materialRig.p &&
      b.lightingRig.index === 0 &&
      b.lens.index === 0,
  );
});
