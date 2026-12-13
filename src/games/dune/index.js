import * as T from "three";
import { BaseGame } from "../../core/BaseGame.js";
import { create, simulate, sand, target, lands } from "./sim.js";
import {
  kit,
  group,
  hud,
  bar,
  dust,
  sound,
  compass,
  panel,
} from "../expedition/view.js";
import { rand, clamp } from "../expedition/math.js";
const palettes = [
  [0xc74354, 0xffbb75, 0x9e3848, 0xffb958],
  [0x6559a4, 0xff9a6f, 0x854561, 0xe58756],
  [0xf86541, 0xffde9b, 0xb5492c, 0xfaae50],
  [0x748abd, 0xffdbc6, 0xb26b6b, 0xffd798],
  [0x6f2548, 0xfa8063, 0x6e2040, 0xf78245],
  [0x275774, 0xc0ebe4, 0x386f89, 0xe5c1a0],
  [0x251e52, 0xc97fbb, 0x523359, 0xad6d8b],
  [0x1f6184, 0xff9f83, 0x473056, 0xe99688],
  [0xd0473c, 0xffda84, 0xeb7345, 0xffcf6c],
];
export default class extends BaseGame {
  setup() {
    this.s = create();
    const { add, batch, flush, shadow, glow } = (this.kit = kit(this.scene)),
      p = (this.body = group(this.scene)),
      r = rand(481);
    this.sun.position.set(6.96, 5.88, -24.24);
    this.hemi.groundColor.set(0xd76d6c);
    this.shade = shadow(this.scene, 1.52);
    add(p, "robe", 0xf3daaa, 0, 0.72, 0, 0.56, 1.17, 0.43);
    add(p, "robe", 0xac5534, 0, 0.21, 0, 0.56, 0.14, 0.44);
    add(p, "robe", 0xf5ab46, 0, 0.29, 0, 0.55, 0.045, 0.434);
    add(p, "rock", 0x542639, 0, 1.59, 0, 0.34, 0.37, 0.31);
    add(p, "rock", 0x422838, 0, 1.83, 0.08, 0.28, 0.16, 0.28);
    for (let j = 0; j < 7; j++)
      add(
        p,
        "spire",
        0x53263a,
        0.19 * Math.cos(j),
        1.85,
        0.19 * Math.sin(j),
        0.105,
        0.32 + r() * 0.2,
        0.12,
      ).rotation.z = Math.cos(j) * -0.69;
    add(p, "robe", 0x037879, 0, 1.29, 0, 0.51, 0.36, 0.4);
    add(p, "post", 0xffb946, 0, 1.12, 0, 0.5, 0.049, 0.4);
    add(p, "box", 0x743534, 0, 0.88, 0.12, 0.08, 1.03, 0.39).rotation.z = -0.49;
    this.hands = [-1, 1].map((a) => {
      let arm = group(p, a * 0.34, 1.21, 0);
      add(arm, "robe", 0xfce6b9, 0, -0.23, 0, 0.136, 0.48, 0.13);
      add(arm, "rock", 0x7d3528, 0, -0.49, 0, 0.085, 0.155, 0.095);
      return arm;
    });
    this.tails = [0, 1].map(() => {
      let geo = new T.PlaneGeometry(1, 1, 1, 38),
        colors = [];
      for (let j = 0; j < 78; j++)
        colors.push(
          ...new T.Color(
            [5, 6, 30, 34, 35].includes(j >> 1) ? 0xffc44a : 0x00b7af,
          ).toArray(),
        );
      geo.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
      let m = new T.Mesh(
        geo,
        new T.MeshStandardMaterial({ vertexColors: true, side: T.DoubleSide }),
      );
      m.frustumCulled = false;
      p.add(m);
      return geo;
    });
    this.skyOrb = group(this.scene);
    const sun = new T.Mesh(
      new T.SphereGeometry(21, 48, 32),
      new T.MeshBasicMaterial({
        fog: false,
        color: 0xfff1b3,
        toneMapped: false,
      }),
    );
    this.skyOrb.add(sun);
    glow(this.skyOrb, 0xffad48, 0, 0, 17, 101, 0.97).material.fog = false;
    let geo = new T.PlaneGeometry(530, 2080, 196, 720);
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, 0, -850);
    geo.setAttribute(
      "color",
      new T.BufferAttribute(
        new Float32Array(geo.attributes.position.count * 3),
        3,
      ),
    );
    const sandMat = new T.MeshBasicMaterial({ vertexColors: true });
    // Wind ripples in world metres, faded at grazing angles and in the distance.
    sandMat.onBeforeCompile = (shader) => {
      shader.vertexShader =
        "varying vec3 dunePoint;\n" +
        shader.vertexShader.replace(
          "#include <begin_vertex>",
          "#include <begin_vertex>\n dunePoint = position;",
        );
      shader.fragmentShader =
        "varying vec3 dunePoint;\n" +
        shader.fragmentShader.replace(
          "#include <color_fragment>",
          `#include <color_fragment>
        vec2 st = dunePoint.xz;
        float phase = st.y*21. + st.x*8. + 2.4*sin(st.x*1.6+st.y*.62) + .4*sin(st.y*5.);
        float mask = (1.-smoothstep(.4,2.4,fwidth(phase)))*(1.-smoothstep(6.,33.,distance(cameraPosition,dunePoint)));
        float ripple = sin(phase)+.36*sin(phase*2.);
        float grain = fract(sin(dot(floor(st*140.),vec2(13.13,71.77)))*31514.31)-.5;
        diffuseColor.rgb *= 1.+mask*(.078*ripple+.11*grain);`,
        );
    };
    this.sand = new T.Mesh(geo, sandMat);
    this.scene.add(this.sand);
    this.ruins = group(this.scene);
    for (let j = 0; j < 100; j++) {
      let x = (r() < 0.5 ? 1 : -1) * (104 + 100 * r()),
        z = -r() * 1830,
        h = 13 + 64 * r(),
        a = r() * 0.29 - 0.14;
      batch("box", 0x723641, x, h * 0.22 + 0.026 * z, z, 6, h, 8, 0, 0, a);
      batch(
        "box",
        0x873936,
        x + 1,
        h * 0.14 + 0.026 * z,
        z + 6,
        3,
        h * 0.8,
        4,
        0,
        0,
        a,
      );
      if (j % 3 === 0) {
        batch("box", 0x7f4147, x + 25, h * 0.22 + 0.026 * z, z, 6, h, 8);
        batch("box", 0x7f4147, x + 12, 0.64 * h + 0.026 * z, z, 33, 5, 8);
      }
    }
    // Break the first skyline with a ruin whose foot is buried in the dune.
    for (const [x, z, height] of [
      [-25, 58, 21],
      [-39, 58, 22],
      [31, 85, 32],
      [37, 83, 18],
    ]) {
      const base = z === 58 ? -6 : -8;
      batch(
        "box",
        0x79394a,
        x,
        base + height * 0.5,
        -z,
        3.8,
        height,
        4.2,
        0,
        0.1,
        0.036,
      );
      batch("box", 0x8c4a49, x - 0.33, base + height, -z, 4.6, 1.7, 5.1);
      for (let j = 0; j < 4; j++)
        batch(
          "box",
          0xffb965,
          x - 0.15,
          base + height - 2 - j * 1.25,
          -z + 2.35,
          0.76,
          0.76,
          0.32,
          0,
          0,
          0.785,
        );
    }
    batch("box", 0x824047, -32, 13, -58, 18, 3, 4.2, 0, 0, 0.028);
    flush(this.ruins);
    this.shrine = group(this.scene);
    for (let a of [-1, 1]) {
      add(this.shrine, "box", 0x67364a, 8 * a, 4, 0, 4, 38, 5).rotation.z =
        -a * 0.066;
      add(
        this.shrine,
        "box",
        0xffdd85,
        8 * a,
        5,
        2.54,
        0.21,
        33,
        0.12,
        true,
      ).rotation.z = -a * 0.066;
    }
    add(this.shrine, "ring", 0xffec8d, 0, 8, 0, 6, 6, 5, true);
    this.beacon = group(this.scene);
    let b = this.beacon;
    add(b, "gem", 0xffffbb, 0, 0, 0, 0.68, 1.7, 0.68, true);
    glow(b, 0xffb642, 0, 0, 0, 9);
    for (let a of [-1, 1])
      add(b, "ring", 0xffec8b, 0, 0, 0, 2.3, 0.96, 1, true).rotation.set(
        0.23,
        a * 0.23,
        a * 0.51,
      );
    for (let j = 0; j < 4; j++)
      add(
        b,
        "box",
        0xffef99,
        1.2 * Math.cos(j * 1.57 + 0.785),
        1.2 * Math.sin(j * 1.57 + 0.785),
        0,
        0.068,
        2.41,
        0.07,
        true,
      ).rotation.z = j * 1.57 + 0.785;
    this.kite = group(this.scene);
    for (let a of [-1, 1])
      add(
        this.kite,
        "gem",
        0x9affec,
        a * 0.44,
        0,
        0,
        0.61,
        0.082,
        0.39,
        true,
      ).rotation.z = 0.34 * a;
    glow(this.kite, 0x55ffee, 0, 0, 0, 2.8);
    this.pulse = add(this.scene, "ring", 0xffe185, 0, 0, 0, 1, 1, 1, true);
    this.pulse.rotation.x = Math.PI / 2;
    this.air = dust(this.scene, 660, 0xffecb6, 83, 18, 0.055);
    this.storms = Array.from({ length: 20 }, (_, j) => {
      let g = group(this.scene);
      for (let u = 0; u < 43; u++) {
        let h = r() * 12;
        batch(
          "rock",
          j % 2 ? 0x5b2645 : 0x812d45,
          Math.sin(u) * (3 + h * 0.4),
          h,
          Math.cos(u) * (3 + h * 0.4),
          1.7,
          0.51,
          0.7,
          u * 0.1,
          u,
        );
      }
      flush(g);
      return g;
    });
    this.change();
  }
  change() {
    let k = (this.level = this.s.level),
      [sky, horizon, dark, light] = palettes[k];
    this.world({
      sky,
      horizon,
      sun: 0xffde98,
      fog: horizon,
      density: 0.0077,
      power: 2.7,
      fill: 1.75,
    });
    let geo = this.sand.geometry,
      { position, color } = geo.attributes,
      lo = new T.Color(dark),
      hi = new T.Color(light),
      c = new T.Color();
    for (let j = 0; j < position.count; j++) {
      let x = position.getX(j),
        z = -position.getZ(j),
        h = sand(x, z, k),
        slope = sand(x + 0.4, z + 1, k) - h;
      position.setY(j, h);
      c.copy(lo).lerp(
        hi,
        clamp(
          0.53 - 0.91 * slope + 0.035 * Math.sin(z * 0.78 + x * 0.42),
          0.04,
          1,
        ),
      );
      color.setXYZ(j, c.r, c.g, c.b);
    }
    position.needsUpdate = color.needsUpdate = true;
    geo.computeBoundingSphere();
    this.shrine.position.set(0, sand(0, this.s.gate.z, k), -this.s.gate.z);
  }
  step(dt, i) {
    simulate(this.s, dt, i);
    sound(this);
  }
  draw() {
    const s = this.s,
      t = s.time,
      k = s.level,
      { x, y, z, yaw } = s,
      g = target(s),
      floor = sand(x, z, k),
      air = y - floor > 0.25;
    if (this.level !== k) this.change();
    this.body.position.set(x, y + 0.07 + 0.04 * Math.sin(t * 5), -z);
    this.body.rotation.y = -yaw;
    this.body.rotation.z = Math.sin(t * 3) * 0.046;
    this.shade.position.set(x, floor + 0.12, -z);
    this.shade.rotation.set(
      -1.57 - (sand(x, z + 1, k) - floor),
      0,
      sand(x + 1, z, k) - floor,
      "ZXY",
    );
    this.hands.forEach(
      (v, j) =>
        (v.rotation.z = (j ? 1 : -1) * (air ? 1.39 : 0.22 + 0.016 * s.speed)),
    );
    this.tails.forEach((geo, n) => {
      let a = geo.attributes.position;
      for (let j = 0; j < a.count; j++) {
        let f = (j >> 1) / 38,
          side = ((j % 2) - 0.5) * (1 - 0.32 * f),
          l = f * (2 + s.capacity * 0.6 - n * 0.86),
          v = t * 3 - l * 1.66 + n * 0.84;
        a.setXYZ(
          j,
          -0.13 - l * 0.72 + f * Math.sin(v) * 0.46 + side * 0.24,
          1.38 +
            f * (0.65 * Math.cos(v) + 0.23 - n * 0.66) +
            side * (n ? 0.22 : 0.4),
          0.28 + l * 0.43 + Math.sin(v) * f * 0.52 + side * 0.22,
        );
      }
      a.needsUpdate = true;
      geo.computeVertexNormals();
    });
    this.beacon.position.set(
      g.x,
      sand(g.x, g.z, k) + 3 + g.alt + 0.35 * Math.sin(t * 2),
      -g.z,
    );
    this.beacon.rotation.y = t * 0.66;
    this.beacon.scale.setScalar(
      clamp(Math.hypot(g.x - x, g.z - z) / 33, 1, 3.8),
    );
    this.kite.position.set(
      s.guide.x + Math.sin(t * 2),
      sand(s.guide.x, s.guide.z, k) + 2.4 + 0.49 * Math.cos(t * 4),
      -s.guide.z,
    );
    this.kite.rotation.set(
      0.16 * Math.sin(t * 6),
      -yaw,
      Math.sin(t * 3) * 0.32,
    );
    this.pulse.visible = s.pulse > 1.45;
    this.pulse.position.set(x, y + 1, -z);
    this.pulse.scale.setScalar(Math.max(0.02, (2.4 - s.pulse) * 12));
    this.air.position.set(x + 4 * Math.sin(t), y - 6, -z);
    this.storms.forEach((v, j) => {
      let a = s.storms[j];
      v.visible = !!a;
      if (a) {
        v.position.set(a.x, sand(a.x, a.z, k) - 1, -a.z);
        v.rotation.y = t * 2;
      }
    });
    let d = 5.65 + Math.abs(s.speed) * 0.067,
      X = x - d * Math.sin(yaw),
      Z = z - d * Math.cos(yaw),
      cam = this.camera;
    cam.position.set(X, Math.max(y + 3.15, sand(X, Z, k) + 1.4), -Z);
    cam.lookAt(x + Math.sin(yaw) * 4, y + 1.16, -z - 4 * Math.cos(yaw));
    this.skyOrb.position.set(x + 58, y + 49, -z - 202);
    let echo =
      s.echo >= 0
        ? panel(
            `THE GATE SONG<br><b style="font:30px Georgia">${s.song.map((n, j) => `<span style="color:${j < s.echo ? "#72f5e1" : "#ffd993"}">${n + 1}</span>`).join(" · ")}</b><br>Play in order with keys 1–4<br>${[1, 2, 3, 4].map((n) => `<button data-action="tone${n - 1}">${n}</button>`).join(" ")}`,
          )
        : "";
    hud(
      this,
      "#ffecaa",
      "♢",
      `${k + 1} / ${lands.length}　${lands[k]}`,
      `<span style="color:#ffdc84">${"◆".repeat(s.hp)}</span>　${s.index} / ${s.glyphs.length} glyphs${bar(s.charge / s.capacity, "#49e1ce")}Scarf ${s.charge.toFixed(1)} s　·　${Math.abs(s.speed).toFixed(0)} m/s`,
      `${compass(s, g, yaw)}　${g === s.gate ? "Sing at the arch" : g.alt ? "Flight glyph · rise " + g.alt + " m" : "Follow the gold resonance"}`,
      "W/S Travel|A/D Turn|Shift Surf|Space Fly|Q Face glyph|E Chime & repel",
      echo,
    );
  }
}
