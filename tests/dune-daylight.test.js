import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { BaseGame } from "../src/core/BaseGame.js";
import { daylight } from "../src/games/dune/daylight.js";
import { sand } from "../src/games/dune/sim.js";

// Run the actual BaseGame sky and world setup, without a DOM or a renderer.
function fixture() {
  const game = Object.assign(Object.create(BaseGame.prototype), {
    scene: new T.Scene(),
    engine: { pipeline: { set() {} } },
    meta: { style: "pbr" },
    setup() {},
  });
  game.init();
  const dome = game.sky.clone();
  const rig = daylight(game);
  return { game, rig, dome };
}

test("the original dome and its environment clone share the filtered sky shader", () => {
  const { game, rig, dome } = fixture();
  const { material } = dome;
  assert.equal(material.depthWrite, false);
  assert.equal(material.side, T.BackSide);
  assert.equal(material.fog, false);
  assert.match(material.vertexShader, /position\s*\+\s*cameraPosition/);
  const source = material.fragmentShader;
  assert.match(source, /length\(ray\s*-\s*sunDir\)/);
  assert.match(source, /fwidth\(/);
  assert.doesNotMatch(source, /sampler|atan\(/);
  const chunks = [...source.matchAll(/#include <(\w+)>/g)].map((m) => m[1]);
  assert.deepEqual(chunks, ["tonemapping_fragment", "colorspace_fragment"]);
  for (const name of chunks) assert.ok(T.ShaderChunk[name]);
  const version = material.version;
  const colors = new Set();
  for (const i of [1, 2, 0]) {
    rig.set(i);
    colors.add(material.uniforms.veil.value.getHex());
    assert.equal(game.sky.material.version, version);
  }
  assert.equal(colors.size, 3);
});

function project(game, point) {
  game.scene.updateMatrixWorld(true);
  game.sun.shadow.updateMatrices(game.sun);
  return point.clone().applyMatrix4(game.sun.shadow.matrix);
}

test("single solar direction survives movement and in-place preset changes", () => {
  const { game, rig, dome } = fixture();
  const { sun, sky, scene, hemi } = game;
  assert.equal(rig.index, 0);
  assert.deepEqual(scene.children, [sky, sun, sun.target, hemi]);
  assert.equal(dome.material, sky.material);
  const u = sky.material.uniforms;
  const player = new T.Vector3(-134.3, -38, -1390.2);
  rig.follow(...player.toArray());
  const palettes = new Set();
  for (const index of [0, 1, 2, 0]) {
    rig.set(index);
    assert.equal(rig.index, index);
    const dir = rig.direction;
    assert.ok(Math.abs(dir.length() - 1) < 1e-12);
    assert.ok(dir.distanceTo(u.sunDir.value) < 1e-12);
    assert.ok(
      dir.distanceTo(
        sun.position.clone().sub(sun.target.position).normalize(),
      ) < 1e-12,
    );
    assert.ok(sun.target.position.distanceTo(player) < 0.02);
    assert.ok(scene.fog.isFogExp2 && scene.fog.density > 0);
    assert.ok(scene.fog.color.equals(u.horizon.value));
    assert.ok(sun.intensity > 0 && hemi.intensity > 0);
    assert.ok(
      u.light.value.equals(
        sun.color.clone().multiplyScalar(sun.intensity / 2.4),
      ),
    );
    palettes.add(
      [
        u.zenith.value.getHex(),
        u.horizon.value.getHex(),
        hemi.color.getHex(),
      ].join(),
    );
    if (index === 0)
      assert.ok(dir.x > 0 && dir.z < 0 && dir.y > 0.19 && dir.y < 0.25);
    if (index === 1) assert.ok(dir.x < 0 && dir.y > 0.7);
    if (index === 2)
      assert.ok(dir.x < 0 && dir.z < 0 && dir.y > 0 && dir.y < 0.18);
  }
  assert.equal(palettes.size, 3);
});

test("inspection: hour and atmospheric haze use the same light, even far from spawn and after preset changes", () => {
  const { game, rig } = fixture();
  const p = new T.Vector3(-56, 16, -1800);
  const bearings = new Set();
  for (const hour of [3, 7, 9, 13, 16, 20, 23]) {
    rig.skyTime(hour, 0.2);
    rig.follow(...p.toArray());
    const dir = game.sun.position
      .clone()
      .sub(game.sun.target.position)
      .normalize();
    assert.ok(dir.distanceTo(game.sky.material.uniforms.sunDir.value) < 1e-10);
    assert.ok(dir.y > 0 && Number.isFinite(game.sun.intensity));
    assert.ok(game.sun.target.position.distanceTo(p) < 0.02);
    bearings.add(dir.x.toFixed(5));
  }
  assert.ok(bearings.size >= 4);
  rig.skyTime(16, 0.92);
  assert.ok(game.scene.fog.density > 0.03);
  const fog = game.scene.fog;
  rig.skyTime(16, 0.92);
  assert.equal(game.scene.fog, fog);
  rig.set(0);
  assert.ok(game.scene.fog.density < 0.01);
  rig.skyTime(16, 0.92);
  assert.ok(game.scene.fog.density > 0.03);
  rig.skyTime(0, 0);
  const atMidnight = game.sun.intensity;
  rig.skyTime(12, 0);
  assert.ok(atMidnight < 0.2 * game.sun.intensity);
});

test("the first dune catches low light at the glyph and dusk grazes the spawn slope", () => {
  const { rig } = fixture();
  function incidence(z) {
    const normal = new T.Vector3(
      sand(-0.02, z, 0) - sand(0.02, z, 0),
      0.04,
      sand(0, z + 0.02, 0) - sand(0, z - 0.02, 0),
    ).normalize();
    return normal.dot(rig.direction);
  }
  assert.ok(incidence(17) > 0 && incidence(17) < 0.3);
  rig.set(1);
  assert.ok(incidence(0) > 0.7);
  rig.set(2);
  assert.ok(incidence(0) > 0 && incidence(0) < 0.2);
});

test("r187 shadow matrix keeps heel, head and cast tip in the fitted light volume", () => {
  const { game, rig } = fixture();
  const { shadow } = game.sun;
  const cam = shadow.camera;
  assert.ok(game.sun.castShadow);
  assert.ok((cam.right - cam.left) / shadow.mapSize.x <= 0.02);
  for (const index of [0, 1, 2]) {
    rig.set(index);
    const sunDir = game.sky.material.uniforms.sunDir.value;
    for (const heel of [new T.Vector3(), new T.Vector3(180, -41, -1528)]) {
      rig.follow(...heel.toArray());
      const head = heel.clone();
      head.y += 1.95;
      for (const drop of [1.95, 18.95]) {
        const tip = head.clone().addScaledVector(sunDir, -drop / sunDir.y);
        const a = project(game, head),
          b = project(game, tip);
        for (const p of [a, b, project(game, heel)]) {
          assert.ok(p.toArray().every((v) => v > 0 && v < 1));
        }
        assert.ok(Math.hypot(a.x - b.x, a.y - b.y) < 1e-10);
        assert.ok(a.z < b.z);
      }
    }
  }
});

test("a fixed point moves only by integer shadow texels as the traveller climbs and turns", () => {
  const { game, rig } = fixture();
  const mark = new T.Vector3(-62, 4, -1273);
  const size = game.sun.shadow.mapSize;
  for (const index of [0, 1, 2]) {
    rig.set(index);
    rig.follow(...mark.toArray());
    const start = project(game, mark);
    for (let i = 1; i <= 160; i++) {
      const p = mark
        .clone()
        .add(new T.Vector3(0.01 * i, Math.sin(i / 31), -0.035 * i));
      rig.follow(...p.toArray());
      assert.ok(game.sun.target.position.distanceTo(p) < 0.02);
      const delta = project(game, mark).sub(start);
      for (const v of [delta.x * size.x, delta.y * size.y]) {
        assert.ok(Math.abs(v - Math.round(v)) < 1e-7, `fractional texel: ${v}`);
      }
    }
  }
});
