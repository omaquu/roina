import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { disposeTree } from "../src/core/BaseGame.js";
import { RenderPipeline, styles } from "../src/core/RenderPipeline.js";
import { makeSandMaterial } from "../engine/sand/material.js";

test("packed slopes follow the relief across both repeat seams", () => {
  const {
    data,
    width: n,
    height,
  } = makeSandMaterial().material.sandField.image;
  assert.equal(height, n);
  assert.equal(data.length, n * n * 4);
  const h = (x, z) => data[4 * (((z + n) % n) * n + ((x + n) % n))] / 255;
  const metres = 2.56 / n;
  let across = 0,
    along = 0,
    flecks = 0,
    worst = 0;
  for (let z = 0; z < n; z++)
    for (let x = 0; x < n; x++) {
      const i = 4 * (z * n + x);
      const dx = (data[i + 1] - 128) / 8;
      const dz = (data[i + 2] - 128) / 8;
      worst = Math.max(
        worst,
        Math.abs(dx - (h(x + 1, z) - h(x - 1, z)) / (2 * metres)),
        Math.abs(dz - (h(x, z + 1) - h(x, z - 1)) / (2 * metres)),
      );
      across += dz * dz;
      along += dx * dx;
      if (data[i + 3] === 255) flecks++;
    }
  // One code of R uncertainty between neighbours plus half a slope code.
  assert.ok(worst <= 1 / (255 * 2 * metres) + 1 / 16, `slope error ${worst}`);
  const rms = 0.028 * Math.sqrt(across / (n * n));
  assert.ok(rms > 0.1 && rms < 0.12 && across > 4 * along, `wind slope ${rms}`);
  assert.ok(flecks > n * n * 0.005 && flecks < n * n * 0.02);
});

function patchStandard(material) {
  const source = T.ShaderLib.standard;
  const shader = {
    ...source,
    uniforms: T.UniformsUtils.clone(source.uniforms),
  };
  material.onBeforeCompile(shader);
  return shader;
}

test("sand snapshots the sun in world space and updates live uniforms in place", () => {
  const { material, setLight, setGlints } = makeSandMaterial();
  const version = material.version;
  const dir = new T.Vector3(2, 1, -2);
  const color = new T.Color(0xffd18d);
  const expected = color.clone().multiplyScalar(4.35);
  setLight(dir, color, 4.35);
  const { uSandSunDir, uSandRadiance, uSandGlints } =
    patchStandard(material).uniforms;
  const bearing = uSandSunDir.value;
  const radiance = uSandRadiance.value;
  assert.equal(dir.length(), 3);
  assert.equal(color.getHex(), 0xffd18d);
  dir.set(0, 1, 0);
  color.set(0xffffff);
  assert.ok(bearing.distanceTo(new T.Vector3(2, 1, -2).normalize()) < 1e-6);
  assert.ok(radiance.equals(expected));
  assert.equal(uSandGlints.value, true);
  setGlints(false);
  setLight(dir, color, 0);
  assert.equal(uSandGlints.value, false);
  assert.equal(bearing, uSandSunDir.value);
  assert.equal(radiance, uSandRadiance.value);
  assert.ok(bearing.equals(dir));
  assert.ok(radiance.equals(new T.Color(0)));
  setGlints(true);
  assert.equal(uSandGlints.value, true);
  assert.equal(material.version, version);
});

test("crystals use the parallax hit and the sun's existing shadow sample", () => {
  // The single directional light is the LAST writer of directLight in r187.
  const { lights_fragment_begin: lights, lights_pars_begin: pars } =
    T.ShaderChunk;
  assert.match(pars, /uniform DirectionalLight directionalLights\[/);
  assert.match(lights, /IncidentLight directLight;/);
  const lastLight = lights.slice(
    lights.lastIndexOf("getDirectionalLightInfo("),
  );
  assert.match(
    lastLight,
    /directLight\.color \*= [^;]*getShadow\( directionalShadowMap/,
  );
  assert.doesNotMatch(
    lastLight.slice(lastLight.indexOf("getShadow(")),
    /get\w+LightInfo\(/,
  );

  const { fragmentShader: f } = patchStandard(makeSandMaterial().material);
  assert.doesNotMatch(f, /gl_FragCoord|\btime\b|getShadow\(|getShadowMask\(/);
  const samplers = (source) => source.match(/uniform sampler2D /g).length;
  assert.equal(samplers(f), samplers(T.ShaderLib.standard.fragmentShader) + 1);
  assert.match(f, /uniform vec3 uSandSunDir;/);
  assert.match(f, /uniform vec3 uSandRadiance;/);
  assert.match(f, /uniform bool uSandGlints;/);
  const steps = [
    "dFdx(uv)",
    "uv = sandHit(",
    "if (uSandGlints",
    "sandCrystals(uv",
    "#include <lights_fragment_begin>",
    "#if NUM_DIR_LIGHTS == 1",
    "directLight.color",
    "reflectedLight.directSpecular +=",
    "vec3 totalSpecular =",
    "#include <fog_fragment>",
  ];
  let prev = -1;
  for (const step of steps) {
    const index = f.indexOf(step);
    assert.ok(index > prev, `missing or out of order: ${step}`);
    prev = index;
  }
});

test("standard sand hooks survive Roina style changes and reuse live controls", () => {
  const { material, setParallax, setRelief, setTint } = makeSandMaterial();
  const scene = new T.Scene();
  scene.environment = new T.Texture();
  scene.add(new T.Mesh(new T.BufferGeometry(), material));
  // Exercise the real material-hook chain without creating a graphics context.
  const pipeline = new RenderPipeline({
    info: {},
    shadowMap: {},
    extensions: new Set(),
    capabilities: { maxSamples: 4 },
    getDrawingBufferSize: (s) => s.set(640, 360),
  });
  const base = patchStandard(material);
  assert.equal(base.uniforms.uSandField.value, material.sandField);
  assert.equal(base.uniforms.uSandRelief.value, 0.028);
  assert.equal(base.uniforms.uSandPOM.value, true);
  for (const helper of [
    "transformNormalByInverseViewMatrix",
    "transformDirectionByInverseViewMatrix",
    "transformDirection",
  ]) {
    assert.ok(T.ShaderChunk.common.includes(`vec3 ${helper}(`));
  }
  assert.match(
    base.fragmentShader,
    /if \(gap <= 0\.0\)[^}]*mix\(lastDepth, depth, weight\)/,
  );
  assert.match(
    base.fragmentShader,
    /uv = sandHit\([^;]+;\s*}\s*vec4 field = textureGrad\(uSandField, uv,/,
  );
  const keys = new Set();
  for (const style of styles) {
    pipeline.set(style, { scene });
    keys.add(material.customProgramCacheKey());
    const {
      vertexShader: v,
      fragmentShader: f,
      uniforms,
    } = patchStandard(material);
    for (const name of [
      "uSandField",
      "uSandPOM",
      "uSandRelief",
      "uSandSunDir",
      "uSandRadiance",
      "uSandGlints",
    ])
      assert.equal(uniforms[name], base.uniforms[name]);
    assert.match(v, /attribute float displacementMM;/);
    assert.match(v, /vec3\(position.xz, displacementMM\)/);
    assert.match(f, /varying vec3 vSandBed;/);
    assert.match(f, /textureGrad\(uSandField/);
    assert.match(f, /mix\(20\.0, 8\.0,/);
    assert.match(f, /if \(uSandPOM/);
    assert.match(f, /normal = transformDirection\(/);
    assert.match(f, /roughnessFactor = clamp\(/);
    assert.ok(
      f.indexOf("#include <normal_fragment_maps>") < f.indexOf("uv = sandHit("),
    );
    assert.ok(
      f.indexOf("normal = transformDirection(") <
        f.indexOf("#include <lights_physical_fragment>"),
    );
    for (const chunk of [
      "shadowmap_pars_fragment",
      "lights_fragment_begin",
      "opaque_fragment",
      "fog_fragment",
    ])
      assert.ok(f.includes(`#include <${chunk}>`));
    if (style === "analog") assert.match(v, /gl_Position.xy=floor/);
    if (style === "cel") assert.match(f, /outgoingLight\+=/);
  }
  assert.equal(keys.size, styles.length);
  const version = material.version;
  setParallax(false);
  assert.equal(base.uniforms.uSandPOM.value, false);
  assert.equal(base.uniforms.uSandRelief.value, 0.028);
  setRelief(0.04);
  for (const value of [-1, NaN, Infinity])
    assert.throws(() => setRelief(value), RangeError);
  setTint(0xacedeb);
  assert.equal(base.uniforms.uSandRelief.value, 0.04);
  assert.equal(material.color.getHex(), 0xacedeb);
  setRelief(0);
  setParallax(true);
  assert.equal(base.uniforms.uSandRelief.value, 0);
  assert.equal(base.uniforms.uSandPOM.value, true);
  assert.equal(material.version, version);
  pipeline.dispose();
  disposeTree(scene);
});

test("sand: both boot contacts use the actual stance, fade with lift, and release completely in flight", () => {
  const { material, setContacts } = makeSandMaterial();
  const { uSandFeet: feet, uSandWeight: weights } =
    patchStandard(material).uniforms;
  assert.deepEqual(weights.value.toArray(), [0, 0]);
  const samples = [
    { x: 3, z: -5, lift: 0, yaw: 0 },
    { x: 4, z: 6, lift: 0.065, yaw: Math.PI * 0.5 },
  ];
  setContacts({ grounded: true, feet: samples });
  assert.equal(weights.value.x, 1);
  assert.ok(weights.value.y > 0 && weights.value.y < 1);
  const [a, b] = feet.value;
  assert.deepEqual(a.toArray(), [3, 5, 0, -1]);
  assert.ok(
    Math.abs(b.x - 4) + Math.abs(b.y + 6) + Math.abs(b.z - 1) + Math.abs(b.w) <
      1e-8,
  );
  samples[1].lift = 0.19;
  setContacts({ grounded: true, feet: samples });
  assert.equal(weights.value.y, 0);
  setContacts({ grounded: false, feet: samples });
  assert.deepEqual(weights.value.toArray(), [0, 0]);
  assert.equal(feet.value[0], a);
});
test("sand: directional fade occurs before the shadow boundary without resampling the map", () => {
  const src = patchStandard(makeSandMaterial().material).fragmentShader;
  assert.ok(src.includes("vDirectionalShadowCoord[0]"));
  assert.ok(
    src.includes("sandBorder") &&
      src.indexOf("sandBorder") <
        src.indexOf("reflectedLight.directSpecular +="),
  );
});
test("sand owns one repeatable, mip-filtered data tile per world", () => {
  const { material } = makeSandMaterial();
  assert.ok(material.isMeshStandardMaterial);
  assert.equal(material.color.getHex(), 0xe9a963);
  assert.ok(material.roughness > 0.8 && material.metalness === 0);
  const map = material.sandField;
  assert.ok(map.isDataTexture && map.version > 0);
  assert.equal(map.colorSpace, T.NoColorSpace);
  assert.equal(map.wrapS, T.RepeatWrapping);
  assert.equal(map.wrapT, T.RepeatWrapping);
  assert.equal(map.magFilter, T.LinearFilter);
  assert.equal(map.minFilter, T.LinearMipmapLinearFilter);
  assert.ok(map.generateMipmaps && !map.flipY);
  const second = makeSandMaterial().material;
  assert.notEqual(map, second.sandField);
  assert.deepEqual(map.image.data, second.sandField.image.data);

  const scene = new T.Scene();
  const geometry = new T.BufferGeometry();
  scene.add(new T.Mesh(geometry, material), new T.Mesh(geometry, material));
  let released = 0;
  map.addEventListener("dispose", () => released++);
  disposeTree(scene);
  assert.equal(released, 1);
});
