import * as T from "three";

const size = 512;
const tileMetres = 2.56;
const slopeScale = 8; // codes per unit of normalized height / metre
const byte = (x) => Math.min(255, Math.max(0, Math.round(x)));

// A narrow lip and a long, shallow slip face. Blend two trains with different
// crest counts so some ridges fork or taper into still patches of sand.
function crest(phase) {
  return Math.cos(phase + 0.38 * Math.sin(phase - 0.85));
}

function sandField() {
  const data = new Uint8Array(size * size * 4);
  const heights = new Float32Array(size * size);
  const step = (2 * Math.PI) / size;
  // Integer harmonics wrap on the same power-of-two grid. Evaluate one
  // period once instead of eight extra trigonometric calls per texel.
  const sine = Float64Array.from({ length: size }, (_, i) =>
    Math.sin(step * i),
  );
  const wave = (phase) => sine[phase & (size - 1)];
  let seed = 0x5aff20;
  for (let y = 0; y < size; y++) {
    const v = step * y;
    for (let x = 0; x < size; x++) {
      const u = step * x;
      const i = y * size + x;
      const bend =
        0.86 * wave(2 * x + y) +
        0.46 * wave(3 * x - 2 * y) +
        0.15 * wave(7 * x + y);
      const a = 9 * v + bend;
      const b = 8 * v + u - 0.87 * wave(x + y) + 0.49 * wave(3 * x + y);
      const split = 0.43 + 0.32 * wave(x - y) + 0.18 * wave(2 * x + 2 * y);
      const ridge = crest(a) * (1 - split) + crest(b) * split;
      const strata = Math.cos(3 * a + wave(2 * x - y));
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const grain = seed / 4294967296 - 0.5;
      const fleck = grain > 0.487 ? 0.34 : grain < -0.49 ? -0.32 : 0;
      const mineral = grain * 0.53 + fleck;
      heights[i] = 0.52 + 0.31 * ridge + 0.012 * strata + 0.019 * mineral;
      data[4 * i] = byte(255 * heights[i]);
      data[4 * i + 3] = byte(255 * (0.5 + mineral + 0.054 * strata));
    }
  }
  // Centered differences on the unquantized periodic field. Keep slopes, not
  // unit normals: mip filtering can average them and relief stays adjustable.
  const factor = (size * slopeScale) / (2 * tileMetres);
  for (let y = 0; y < size; y++) {
    const prev = ((y + size - 1) % size) * size;
    const next = ((y + 1) % size) * size;
    for (let x = 0; x < size; x++) {
      const row = y * size;
      const dx =
        heights[row + ((x + 1) % size)] -
        heights[row + ((x + size - 1) % size)];
      const dz = heights[next + x] - heights[prev + x];
      data[4 * (row + x) + 1] = byte(128 + factor * dx);
      data[4 * (row + x) + 2] = byte(128 + factor * dz);
    }
  }
  const map = new T.DataTexture(data, size, size);
  map.name = "Sand: height, dH/dx, dH/dz, mineral";
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.magFilter = T.LinearFilter;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

const declarations = /* glsl */ `
varying vec3 vSandBed;
uniform sampler2D uSandField;
uniform bool uSandPOM;
uniform float uSandRelief;
uniform vec3 uSandSunDir;
uniform vec3 uSandRadiance;
uniform bool uSandGlints;
uniform vec4 uSandFeet[2];
uniform vec2 uSandWeight;
const float sandTile = ${tileMetres};

// Small, directional gaps around each sole catch less skylight, even in
// terrain shade. This is a local ambient approximation, not the cast shadow.
float sandOcclusion(vec2 p, vec4 shoe) {
  vec2 d = p - shoe.xy;
  vec2 q = vec2(dot(d,shoe.wz * vec2(-1.,1.)), dot(d,shoe.zw));
  float heel = length(vec2(q.x*1.12,q.y+.075));
  float toe = length(vec2(q.x*0.94,max(abs(q.y-.095)-.061,0.)));
  float edge = min(heel,toe);
  float contact = exp2(-95. * edge*edge);
  float scatter = exp2(-12.0 * dot(d,d));
  return 0.72 * contact + 0.24 * scatter;
}

// Position and tilt belong to a grain, never to the pixel visiting it. Mix
// signed cell indices as integers so the field also holds up far from spawn.
vec4 sandSeed(vec2 cell) {
  uvec2 id = uvec2(ivec2(cell));
  uvec2 h = id * uvec2(1863319289u, 3423717241u) + id.yx * 2246822519u + 929u;
  h ^= h >> 16u;
  h *= 3266489917u;
  h ^= h >> 15u;
  return vec4(h & 65535u, h >> 16u) / 65536.0;
}

// Filter a small Gaussian facet with the projected pixel ellipse. Its long
// axis can span several times the short one at grazing angles. Taper at cell
// boundaries and retire the population before a pixel spans a whole cell.
float sandCrystals(vec2 metres, mat2 pixelCov, float footprint, vec2 tilt, float pitch) {
  float resolved = 1.0 - smoothstep(0.14, 0.55, footprint / pitch);
  if (resolved <= 0.0) return 0.0;
  vec2 grid = metres / pitch;
  vec4 seed = sandSeed(floor(grid));
  vec2 local = fract(grid) - 0.5;
  vec2 offset = local - (seed.xy - 0.5) * 0.60;
  vec2 miss = tilt - (seed.zw - 0.5) * 1.42;
  float edge = 0.5 - max(abs(local.x), abs(local.y));
  mat2 cov = pixelCov / (pitch * pitch) + mat2(0.0014);
  float radius2 = dot(offset, inverse(cov) * offset);
  float flash = exp2(-0.72 * radius2 - 45.0 * dot(miss, miss));
  return flash * smoothstep(0.0, 0.12, edge) * resolved;
}

// Trace down from the top of the local bed. Every sample uses the same
// pre-march pixel footprint, even where adjacent rays hit different crests.
vec2 sandHit(vec2 uv, vec2 ray, float facing, vec2 dx, vec2 dy) {
  float layers = mix(20.0, 8.0, facing);
  float previous = 1.0 - textureGrad(uSandField, uv, dx, dy).r;
  float lastDepth = 0.0;
  for (int i = 1; i <= 20; ++i) {
    float depth = min(float(i) / layers, 1.0);
    float gap = 1.0 - textureGrad(uSandField, uv - depth * ray, dx, dy).r - depth;
    if (gap <= 0.0) {
      float weight = previous / max(previous - gap, 1e-6);
      return uv - mix(lastDepth, depth, weight) * ray;
    }
    lastDepth = depth;
    previous = gap;
  }
  return uv - ray;
}
`;

const surface = /* glsl */ `
float sandShine = 0.0;
float sandExposure = 0.0;
float openSky = 1.0;
{
  vec2 p = vSandBed.xy;
  if(dot(p-uSandFeet[0].xy,p-uSandFeet[0].xy)<4.0) {
    openSky *= 1.0 - uSandWeight.x * sandOcclusion(p, uSandFeet[0]);
    openSky *= 1.0 - uSandWeight.y * sandOcclusion(p, uSandFeet[1]);
  }
  float pressed = smoothstep(0.0, 24.0, -vSandBed.z);
  float rim = smoothstep(0.0, 13.0, vSandBed.z);
  vec3 n = transformNormalByInverseViewMatrix(normal, viewMatrix);
  vec3 eye = transformDirectionByInverseViewMatrix(
    isOrthographic ? vec3(0.0, 0.0, 1.0) : vViewPosition, viewMatrix);
  float cosine = dot(eye, n);
  float facing = clamp(cosine, 0.0, 1.0);

  // The half vector picks the patch of dune reflecting the sun into the
  // eye. Use the broad dune normal for the lane, not the noisy grain slope.
  vec3 sum = eye + uSandSunDir;
  vec3 halfway = sum * inversesqrt(max(dot(sum, sum), 1e-6));
  float alignment = clamp(dot(halfway, n), 0.0, 1.0);
  float lane = exp2(-4.2 * (1.0 - alignment * alignment));
  float incidence = dot(n, uSandSunDir);
  sandExposure = smoothstep(-0.12, 0.44, incidence);
  float skim = 1.0 - facing;
  sandShine = skim * skim * (0.012 + 0.078 * lane);

  // Long sweeps of ochre and pale sediment survive beyond the relief band.
  float basin = sin(dot(p, vec2(0.076, -0.119)) + 1.8 * sin(dot(p, vec2(0.047, 0.035))));
  float drift = 0.62 * basin + 0.38 * sin(dot(p, vec2(0.183, 0.051)) + 2.2 * basin);
  diffuseColor.rgb *= vec3(1.02, 0.985, 0.94) + vec3(0.058, 0.118, 0.16) * drift;
  diffuseColor.rgb *= 1.0 - pressed * vec3(0.30, 0.39, 0.36) + rim * vec3(0.14, 0.20, 0.23);

  // Wind bends in world metres. Use the same Jacobian to push the view ray
  // into the field and pull the sampled height gradient back to the surface.
  vec2 crossWind = vec2(0.94, -0.342);
  vec2 wind = vec2(0.342, 0.94);
  vec2 a = vec2(0.561, -0.243);
  vec2 b = vec2(-1.217, -0.439);
  vec2 phases = vec2(dot(p, a), dot(p, b));
  mat2 weights = mat2(-0.19, 0.30, 0.094, 0.067);
  mat2 axes = transpose(mat2(crossWind, wind));
  mat2 jacobian = axes + weights * transpose(mat2(a * cos(phases.x), b * cos(phases.y)));
  vec2 uv = (axes * p + weights * sin(phases)) / sandTile;
  vec2 dx = dFdx(uv), dy = dFdy(uv);
  float footprint = max(length(dx), length(dy)) * sandTile;
  float fine = (1.0 - smoothstep(8.0, 20.0, length(vViewPosition)))
             * (1.0 - smoothstep(0.035, 0.115, footprint));
  float mineral = 0.0;
  vec3 bedNormal = n;
  if (fine > 0.0) {
    float intact = 1.0 - 0.90 * pressed - 0.48 * rim;
    float relief = uSandRelief * fine * intact * (0.90 + 0.10 * basin);
    if (uSandPOM && relief > 0.0) {
      vec2 tangent = (eye - n * cosine).xz;
      float travel = relief * smoothstep(0.0, 0.10, facing) / max(facing, 0.13);
      uv = sandHit(uv, jacobian * tangent * (travel / sandTile), facing, dx, dy);
    }
    vec4 field = textureGrad(uSandField, uv, dx, dy);
    vec2 grad = transpose(jacobian) * ((field.gb * 255.0 - 128.0) / ${slopeScale.toFixed(1)});
    vec3 slope = vec3(grad.x, 0.0, grad.y);
    slope -= n * dot(n, slope);
    bedNormal = normalize(n - relief * slope);
    normal = transformDirection(bedNormal, viewMatrix);

    mineral = (field.a - 0.5) * fine * (1.0 - 0.67 * pressed);
    float lip = (field.r - 0.48) * fine * intact * min(uSandRelief / .028,1.0);
    diffuseColor.rgb *= 1.0 + lip * vec3(0.15, 0.205, 0.25) + 0.78 * mineral;

    if (uSandGlints && incidence > 0.0) {
      mat2 pixel = mat2(dx, dy) * sandTile;
      mat2 pixelCov = 0.32 * pixel * transpose(pixel);
      vec2 tilt = (halfway - bedNormal * dot(halfway, bedNormal)).xz;
      float dust = sandCrystals(uv * sandTile, pixelCov, footprint, tilt, 0.016);
      float salt = sandCrystals(uv * sandTile, pixelCov, footprint, tilt, 0.034);
      float quartz = sandCrystals(uv * sandTile, pixelCov, footprint, tilt, 0.073);
      sandShine += lane * fine * (1.0 - 0.8 * pressed) * (0.67 * dust + 1.19 * salt + 1.20 * quartz);
    }
    // Broad reflection path broken up by the same wind-sculpted relief as
    // the parallax hit. An undisturbed crest catches more low-angle light.
    float sunPath = max(0.0, dot(bedNormal,halfway));
    float fresnel = 0.04 + 0.96 * pow(skim,5.0);
    sandShine += pow(sunPath,36.0) * (0.06 + 2.9 * fresnel) * fine * intact;
  }
  sandShine *= smoothstep(0.0, 0.09, incidence)
             * smoothstep(0.0, 0.15, dot(bedNormal, uSandSunDir));
  roughnessFactor = clamp(roughnessFactor - 0.14 * pressed + 0.055 * rim - 0.18 * mineral, 0.65, 1.0);
}
`;

// BaseGame has one DirectionalLight. In r187 the directional loop runs last,
// so directLight still carries its PCF attenuation. No extra shadow lookup;
// fall back to standard lighting if a different rig makes the key ambiguous.
const sunlight = /* glsl */ `
#if NUM_DIR_LIGHTS == 1
{
  float power = dot(directionalLights[0].color, vec3(1.0));
  float visibility = dot(directLight.color, vec3(1.0)) / max(power, 1e-5);
  #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS == 1
    // Keep both the cast light and the glints continuous at the moving
    // shadow extent, without another texture lookup or a second light.
    vec2 uvShadow = vDirectionalShadowCoord[0].xy / vDirectionalShadowCoord[0].w;
    float sandBorder = smoothstep(0.26, 0.49, length(uvShadow - 0.5));
    float omitted = (1.0 - visibility) * sandBorder;
    if (omitted > 0.0) {
      IncidentLight edgeLight = directLight;
      edgeLight.color = omitted * directionalLights[0].color;
      RE_Direct(edgeLight,geometryPosition,geometryNormal,geometryViewDir,geometryClearcoatNormal,material,reflectedLight);
      visibility += omitted;
    }
  #endif
  float shade = (1.0 - visibility * sandExposure) * smoothstep(0.0, 2.0, uSandRadiance.r);
  reflectedLight.indirectDiffuse *= mix(vec3(1.0), vec3(0.68, 0.58, 0.53), shade);
  reflectedLight.directSpecular += uSandRadiance * vec3(1.,.80,.55) * visibility * sandShine * openSky;
}
#endif
reflectedLight.indirectDiffuse *= openSky;
reflectedLight.indirectSpecular *= openSky;
reflectedLight.directDiffuse *= mix(0.36, 1.0, openSky);
`;

// Identity terrain, Three world XZ (not simulation Z), signed millimetres.
export function makeSandMaterial() {
  const material = new T.MeshStandardMaterial({
    color: 0xe9a963,
    roughness: 0.92,
    metalness: 0,
  });
  // An enumerable material property keeps ownership visible to disposeTree.
  material.sandField = sandField();
  const uniforms = {
    uSandField: { value: material.sandField },
    uSandPOM: { value: true },
    uSandRelief: { value: 0.028 },
    uSandSunDir: { value: new T.Vector3(0, 1, 0) },
    uSandRadiance: { value: new T.Color(0) },
    uSandGlints: { value: true },
    uSandFeet: { value: [new T.Vector4(), new T.Vector4()] },
    uSandWeight: { value: new T.Vector2() },
  };
  material.customProgramCacheKey = () => "roina-sand-v3";
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader =
      `attribute float displacementMM;\nvarying vec3 vSandBed;\n` +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        vSandBed = vec3(position.xz, displacementMM);`,
      );
    shader.fragmentShader =
      declarations +
      shader.fragmentShader
        .replace(
          "#include <normal_fragment_maps>",
          `#include <normal_fragment_maps>\n${surface}`,
        )
        .replace(
          "#include <lights_fragment_end>",
          `#include <lights_fragment_end>\n${sunlight}`,
        );
  };
  return {
    material,
    setContacts(frame) {
      for (let j = 0; j < 2; j++) {
        const f = frame.feet[j];
        uniforms.uSandFeet.value[j].set(
          f.x,
          -f.z,
          Math.sin(f.yaw),
          -Math.cos(f.yaw),
        );
        uniforms.uSandWeight.value.setComponent(
          j,
          frame.grounded ? 1 - T.MathUtils.smoothstep(f.lift, 0, 0.18) : 0,
        );
      }
    },
    setLight(direction, color, intensity) {
      uniforms.uSandSunDir.value.copy(direction).normalize();
      uniforms.uSandRadiance.value.copy(color).multiplyScalar(intensity);
    },
    setGlints(enabled) {
      uniforms.uSandGlints.value = Boolean(enabled);
    },
    setParallax(enabled) {
      uniforms.uSandPOM.value = Boolean(enabled);
    },
    setTint(hexColor) {
      material.color.setHex(hexColor);
    },
    setRelief(metres) {
      if (!Number.isFinite(metres) || metres < 0)
        throw new RangeError("Expected nonnegative sand relief in metres");
      uniforms.uSandRelief.value = metres;
    },
  };
}
