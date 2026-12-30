import * as T from "three";

// Unitless bearings towards the sun in Three world space; colours in sRGB.
const presets = [
  {
    // Dawn: leave a gap between the disc and the eastern ruin.
    bearing: [0.408, 0.235, -1],
    sky: 0x516886,
    veil: 0xe9a868,
    horizon: 0xffc77d,
    density: 0.0092,
    sun: 0xffdc9e,
    power: 3.8,
    ambient: 0xbcb9d0,
    bounce: 0xd89356,
    fill: 1.42,
  },
  {
    // High sun from behind the camera.
    bearing: [-0.86, 1.48, 0.53],
    sky: 0x197cba,
    veil: 0x75d3e6,
    horizon: 0xffebce,
    density: 0.0061,
    sun: 0xfff0d7,
    power: 2.38,
    ambient: 0xbce7ff,
    bounce: 0xe7b989,
    fill: 1.38,
  },
  {
    // Dusk: cool fill against a thin peach rim.
    bearing: [-0.515, 0.184, -1],
    sky: 0x232453,
    veil: 0x745893,
    horizon: 0xf39683,
    density: 0.009,
    sun: 0xffa276,
    power: 3.86,
    ambient: 0x8394fc,
    bounce: 0xbb739e,
    fill: 1.31,
  },
];

// Keep the BaseGame camera-relative vertex stage for both the live dome and
// RenderPipeline's environment capture. Work in linear light until output.
const atmosphere = /* glsl */ `
varying vec3 dir;
uniform vec3 zenith, veil, horizon, sunDir, light;

float skyHash(vec2 cell) {
  vec3 p = fract(cell.xyx * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yzx + 33.33);
  return fract((p.x + p.y) * p.z);
}

float skyNoise(vec2 p) {
  vec2 i = floor(p), t = fract(p);
  t = t * t * (3.0 - 2.0 * t);
  float a = mix(skyHash(i), skyHash(i + vec2(1, 0)), t.x);
  float b = mix(skyHash(i + vec2(0, 1)), skyHash(i + 1.0), t.x);
  return mix(a, b, t.y);
}

void main() {
  vec3 ray = normalize(dir);
  float h = max(0.0, ray.y);
  float clearAir = 1.0 - exp2(-15.0 * h);
  vec3 air = mix(veil, zenith, smoothstep(0.04, 0.84, sqrt(h)));

  // Stretch across the wind on a shallow curved layer. No longitude seam;
  // fade the fine octave as it approaches the pixel footprint.
  vec2 wind = mat2(0.94, 0.34, -0.34, 0.94) * ray.xz / (0.22 + h);
  vec2 p = wind * vec2(1.05, 8.0);
  p.y += 1.4 * skyNoise(wind * 1.6);
  float fine = 1.0 - smoothstep(0.16, 0.45, length(fwidth(p)));
  float streak = skyNoise(p) + 0.38 * fine * (skyNoise(p * 2.4) - 0.5);
  float wisp = smoothstep(0.58, 0.91, streak) * (1.0 - smoothstep(0.4, 0.85, h));
  air = mix(air, mix(horizon, light, 0.28), 0.13 * wisp);

  // Chord length remains well conditioned at the centre of the solar disc.
  float d = length(ray - sunDir);
  float radius = mix(0.022, 0.012, smoothstep(0.22, 0.78, sunDir.y));
  float edge = max(0.0003, 0.6 * fwidth(d));
  float disc = 1.0 - smoothstep(radius - edge, radius + edge, d);
  float halo = 0.16 * exp2(-6.0*d*d) + 0.28 * exp2(-19.0*d) + 0.30 * exp2(-70.0*d);
  air += light * halo + (light + vec3(0.9, 0.76, 0.44) * smoothstep(0.06,0.6,light.r)) * disc;
  vec3 color = mix(horizon, air, clearAir);
  color *= 1.0 - 0.65 * smoothstep(0.0, 0.35, -ray.y);
  gl_FragColor = vec4(color, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  // Static sub-code-value dither for the long gradients.
  float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  gl_FragColor.rgb += (grain - 0.5) / 255.0;
}`;

export function daylight(game) {
  const { sun, hemi, sky } = game;
  const uniforms = sky.material.uniforms;
  uniforms.veil = { value: new T.Color() };
  sky.material.fragmentShader = atmosphere;
  sky.material.needsUpdate = true;
  const focus = new T.Vector3();
  const direction = new T.Vector3();
  const across = new T.Vector3(),
    up = new T.Vector3();
  const shadow = sun.shadow,
    camera = shadow.camera;
  // The key must start beyond the fins and the far side of the dial. A
  // nearer light plane slices their shadows across the moving hillside.
  const distance = 96;
  shadow.mapSize.set(2048, 2048);
  Object.assign(camera, {
    left: -16,
    right: 16,
    bottom: -16,
    top: 16,
    near: 1,
  });
  const pitch = (camera.right - camera.left) / shadow.mapSize.x;
  shadow.radius = 1.65;
  shadow.normalBias = 0.95 * pitch;
  let index, lastHour, lastHaze;

  function snapOffset(axis) {
    const projection = focus.dot(axis);
    return Math.round(projection / pitch) * pitch - projection;
  }

  function follow(x, y, z) {
    focus.set(x, y, z);
    // Snap only in the shadow camera's image plane, not along world X/Z.
    sun.target.position
      .copy(focus)
      .addScaledVector(across, snapOffset(across))
      .addScaledVector(up, snapOffset(up));
    sun.position.copy(sun.target.position).addScaledVector(direction, distance);
  }

  function apply({ bearing, ambient, bounce, veil, ...world }) {
    direction.fromArray(bearing).normalize();
    across.crossVectors(camera.up, direction).normalize();
    up.crossVectors(direction, across);
    // Include a 17 m flight plus headroom along the ray even at dusk. Keep
    // the constant bias at 3 mm in light space as the depth range changes.
    camera.far = distance + 20 / direction.y;
    camera.updateProjectionMatrix();
    shadow.bias = -0.003 / (camera.far - camera.near);
    follow(focus.x, focus.y, focus.z);
    hemi.color.set(ambient);
    hemi.groundColor.set(bounce);
    game.world({ ...world, fog: world.horizon });
    // BaseGame.world assumes an origin target. This target follows the player.
    uniforms.sunDir.value.copy(direction);
    uniforms.veil.value.set(veil);
    game.materialRig?.setLight(direction, sun.color, sun.intensity);
  }

  function set(next) {
    lastHour = undefined;
    index = next;
    apply(presets[index]);
    game.scene.environmentIntensity = 0.38;
  }

  // The inspector calls environment() on every draw. Recompute only when
  // its settings change, not every time the shadow map follows the camera.
  function skyTime(hour, haze) {
    if (hour === lastHour && haze === lastHaze) return;
    lastHour = hour;
    lastHaze = haze;
    const t = T.MathUtils.clamp((hour - 6) / 12, 0, 1);
    const a = presets[hour < 12 ? 0 : 2],
      b = presets[1];
    const mix = Math.sin(t * Math.PI);
    const daylight =
      T.MathUtils.smoothstep(hour, 4, 6) *
      (1 - T.MathUtils.smoothstep(hour, 18, 20));
    const night = new T.Color(0x101634);
    const sky = (k) =>
      new T.Color(a[k])
        .lerp(new T.Color(b[k]), mix)
        .lerp(night, 1 - daylight * (1 - haze * 0.48));
    const light = new T.Color(a.sun)
      .lerp(new T.Color(b.sun), mix)
      .lerp(new T.Color(0xb2c9ff), 1 - daylight);
    const fade = (k) => T.MathUtils.lerp(a[k], b[k], mix);
    apply({
      bearing: [(0.5 - t) * 1.6, 0.18 + mix * 1.6, -0.84],
      sky: sky("sky"),
      veil: sky("veil"),
      horizon: sky("horizon"),
      sun: light,
      power: T.MathUtils.lerp(0.09, fade("power"), daylight) * (1 - haze * 0.6),
      ambient: sky("ambient"),
      bounce: sky("bounce"),
      fill: fade("fill") * (0.3 + 0.7 * daylight),
      density: fade("density") + haze * 0.044,
    });
    game.scene.environmentIntensity =
      0.38 * (0.12 + 0.88 * daylight) * (1 - haze * 0.48);
  }

  set(0);
  return {
    set,
    skyTime,
    follow,
    get index() {
      return index;
    },
    get direction() {
      return direction;
    },
  };
}
