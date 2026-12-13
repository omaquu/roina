import * as T from "three";
import { BaseGame } from "../../core/BaseGame.js";
import {
  create,
  simulate,
  goal,
  clue,
  names,
  active,
  sigils,
  floor,
  directions,
} from "./sim.js";
import {
  kit,
  group,
  hud,
  dust,
  sound,
  compass,
  label,
  panel,
  segment,
  bar,
} from "../expedition/view.js";
import { dist, rand, clamp } from "../expedition/math.js";
import { figure } from "../expedition/figures.js";
const stone = 0x5c6958,
  gold = 0xe6a447,
  jade = 0x326657,
  lit = 0x69ffdf;
export default class extends BaseGame {
  setup() {
    this.s = create();
    this.sun.position.set(-11, 25, -12);
    this.hemi.groundColor.set(0x73987d);
    const k = kit(this.scene),
      { add, batch, flush, glow, flame } = k,
      r = rand(547),
      p = this.scene;
    this.hero = figure(p, k, "explorer");
    this.wardens = Array.from({ length: 6 }, () => figure(p, k, "warden"));
    for (const [a, b, y] of [
      [-6, 17, 0],
      [17, 39, 2.45],
      [50, 66, 2.45],
      [66, 89, 5],
    ]) {
      batch("box", 0x2d443c, 0, y - 3.74, -(a + b) / 2, 23, 7, b - a);
      for (let z = a; z < b; z += 2)
        for (let x = -10; x <= 10; x += 2) {
          batch(
            "box",
            [0x637664, 0x596854, 0x74806b, 0x46685b][Math.floor(r() * 4)],
            x,
            y - 0.134 - r() * 0.027,
            -z - 0.99,
            1.98,
            0.27,
            1.98,
          );
          if (r() < 0.37) {
            let count = x * x > 64 ? 12 : 2;
            for (let j = 0; j < count; j++)
              batch(
                "rock",
                j % 3 ? 0x568338 : 0x9eba43,
                x + r() - 0.5,
                y + 0.021,
                -z - 1 + r(),
                0.17 + r() * 0.3,
                0.058,
                0.23,
              );
          }
        }
      for (let d of [-1, 1]) {
        for (let z = a; z < b; z += 4) {
          let h = r() * 3 + 1;
          batch("box", stone, d * 11.8, y + h / 2 - 1, -z, 2, h + 2, 3.8);
          batch("box", 0x79a839, d * 11.8, y + h, -z, 2.15, 0.22, 4);
        }
      }
      if (a === 17 || a === 66) {
        for (let x = -10; x <= 10; x += 2) {
          batch("box", stone, x, y - 1.42, -a, 1.98, 2.43, 0.57);
          batch("box", gold, x, y - 0.22, -a + 0.36, 1.97, 0.23, 0.17);
          batch(
            "box",
            jade,
            x,
            y - 1.3,
            -a + 0.35,
            0.65,
            0.65,
            0.13,
            0,
            0,
            0.785,
          );
        }
        for (let d of [-1, 1]) {
          let f = flame(p, d * 8.6, y + 1, -a - 0.66, 1.4);
          batch("post", stone, d * 8.6, y + 0.43, -a - 0.66, 0.49, 1, 0.49);
        }
      }
    }
    // Tall kapok trunks, buttress roots, canopy masses, drooping lianas and understory.
    for (let j = 0; j < 125; j++) {
      let d = j % 2 ? 1 : -1,
        z = r() * 128 - 8,
        x = d * (12 + r() * 16),
        h = r() * 18 + 12,
        y = floor(z);
      batch(
        "post",
        0x503e2c,
        x,
        h * 0.4,
        -z,
        0.58,
        h * 1.6,
        0.69,
        0.08,
        0,
        r() * 0.31 - 0.12,
      );
      for (let u = 0; u < 7; u++)
        batch(
          "rock",
          [0x135542, 0x237643, 0x459738, 0x75b13b][u % 4],
          x + (r() - 0.5) * 11 - 4.5 * d,
          h + r() * 7 - 3,
          -z + r() * 8,
          3 + r() * 5,
          3.2,
          5,
          j,
          u,
        );
      for (let u = 0; u < 6; u++) {
        let vx = d * (7 + r() * 8),
          l = 2 + r() * 8;
        batch(
          "post",
          0x376f36,
          vx,
          y + 8 + l * 0.4,
          -z,
          0.038,
          l,
          0.042,
          0,
          0,
          0.045,
        );
        for (let q = 0; q < 7; q++)
          batch(
            "gem",
            0x46952e,
            vx + Math.sin(q) * 0.17,
            y + 8 + l * 0.2 - q * 0.41,
            -z,
            0.14,
            0.41,
            0.057,
            q * 0.39,
            0,
            Math.sin(q) * 0.85,
          );
      }
    }
    for (let j = 0; j < 525; j++) {
      let z = r() * 97 - 3,
        x = (j % 2 ? 1 : -1) * (8 + r() * 5),
        y = floor(z);
      for (let u = 0; u < 6; u++)
        batch(
          "gem",
          [0x4e9a34, 0x136b48, 0xb0cb45, 0x1d8453][u % 4],
          x + 0.41 * Math.sin(u),
          y + 0.34,
          -z + Math.cos(u) * 0.5,
          0.19,
          0.52 + r() * 0.73,
          0.065,
          Math.cos(u),
          u,
          Math.sin(u),
        );
    }
    for (let a of [-1, 1])
      for (let q = 0; q < 12; q++) {
        let z = q * 8 - 1,
          x = 13 * a,
          h = 6 + r() * 8,
          y = Math.max(0, floor(z));
        batch("box", jade, x, y + h * 0.45, -z, 2.7, h, 3.1);
        for (let j = 0; j < 4; j++)
          batch(
            "box",
            j === 3 ? 0x7f9d32 : stone,
            x,
            y + h * (0.12 + j * 0.29),
            -z,
            3.46,
            0.52,
            3.46,
          );
        batch(
          "box",
          gold,
          x - a * 1.39,
          y + h * 0.49,
          -z,
          0.1,
          1.14,
          1.14,
          0.785,
        );
      }
    for (let q = 0; q < 9; q++) {
      batch("box", stone, 0, 5 + q * 1.9, -93, 31 - q * 2.7, 1.85, 10);
      batch("box", 0x83a841, 0, 6 + q * 1.9, -93, 31.2 - q * 2.7, 0.16, 10.22);
    }
    add(p, "box", 0x142c27, 0, 9, -87.5, 6.6, 8, 1.18);
    for (let a of [-1, 1]) {
      add(p, "box", gold, 3.3 * a, 9, -86.8, 0.21, 8, 0.23, true);
      add(
        p,
        "box",
        gold,
        1.66 * a,
        14.4,
        -86.84,
        0.23,
        4.67,
        0.24,
        true,
      ).rotation.z = a * 0.79;
    }
    add(p, "ring", gold, 0, 9, -86.75, 2, 2, 1, true);
    add(p, "gem", lit, 0, 9, -86.48, 0.76, 1.67, 0.31, true);
    batch("box", stone, 0, 12, -44.5, 33, 0.88, 1);
    batch("box", 0x67812c, 0, 12.41, -44.5, 33, 0.31, 1.19);
    flush(p, true);
    this.water = add(
      p,
      "box",
      new T.MeshStandardMaterial({
        color: 0x1cb6a4,
        roughness: 0.19,
        transparent: true,
        opacity: 0.54,
      }),
      0,
      -0.045,
      -5,
      24,
      0.24,
      24,
    );
    this.water.castShadow = false;
    this.waterTime = { value: 0 };
    this.water.material.onBeforeCompile = (shader) => {
      shader.uniforms.waterTime = this.waterTime;
      shader.fragmentShader =
        "uniform float waterTime;\n" +
        shader.fragmentShader.replace(
          "#include <normal_fragment_maps>",
          `#include <normal_fragment_maps>
        vec2 st = vViewPosition.xy;
        vec2 uv0 = (inverseTransformDirection(normalize(vViewPosition),viewMatrix)*length(vViewPosition)-cameraPosition).xz;
        float wave = sin(uv0.y*12.+waterTime+sin(uv0.x*4.+waterTime*.6)*1.1);
        float crossWave = sin(uv0.x*6.-waterTime*1.6+uv0.y*3.);
        normal=normalize(normal+vec3(.09*crossWave,.06*wave,.075*wave));
        diffuseColor.rgb+=vec3(.18,.34,.29)*smoothstep(1.59,2.,wave+crossWave);
      `,
        );
    };
    add(p, "box", 0x0d908b, 0, -3.6, -44, 50, 0.46, 13);
    this.ripples = group(p);
    for (let j = 0; j < 260; j++)
      batch(
        "box",
        0x7fe3ce,
        r() * 22 - 11,
        0.086,
        -r() * 20 + 3,
        0.13 + r() * 0.77,
        0.012,
        0.027,
      );
    flush(this.ripples);
    this.motes = dust(p, 880, 0xffdd85, 39, 14, 0.054);
    this.torches = [0, 1].map(() => {
      let g = group(p);
      add(g, "robe", stone, 0, 0.62, 0, 0.58, 1.31, 0.51);
      add(g, "robe", gold, 0, 1.41, 0, 0.57, 0.33, 0.57).rotation.z = Math.PI;
      add(g, "post", 0x372b27, 0, 1.56, 0, 0.49, 0.108, 0.49);
      let f = flame(g, 0, 1.6, 0);
      let l = new T.PointLight(0xff9d28, 9, 5);
      l.position.y = 2;
      g.add(l);
      return { g, f, l };
    });
    this.plates = Array.from({ length: 5 }, () => {
      let g = group(p);
      add(g, "post", 0xb47c33, 0, 0.073, 0, 1.4, 0.15, 1.4);
      let ring = add(
        g,
        "ring",
        new T.MeshBasicMaterial({ color: gold }),
        0,
        0.18,
        0,
        1.18,
        1.18,
        1.18,
        true,
      );
      ring.rotation.x = 1.57;
      return { g, ring };
    });
    this.mirrors = Array.from({ length: 4 }, () => {
      let g = group(p);
      add(g, "post", gold, 0, 0.6, 0, 0.12, 1.24, 0.12);
      add(g, "ring", gold, 0, 1.8, 0, 0.88, 0.88, 0.88);
      let disc = add(g, "post", 0x9be8f9, 0, 1.8, 0, 0.82, 0.16, 0.82);
      disc.rotation.x = 1.57;
      let beam = add(
        g,
        "box",
        new T.MeshBasicMaterial({ color: gold }),
        0,
        1.8,
        -2.8,
        0.055,
        0.055,
        5.6,
        true,
      );
      return { g, beam };
    });
    this.traps = Array.from({ length: 8 }, (_, j) => {
      let g = group(p),
        sp = group(g),
        warning = add(
          g,
          "box",
          new T.MeshBasicMaterial({ color: 0xff9337 }),
          0,
          0.047,
          0,
          j % 2 ? 22 : 10.8,
          0.043,
          0.1,
          true,
        );
      if (j % 2) add(g, "box", stone, -11, 0.69, 0, 1.18, 1.6, 1.6);
      else
        for (let u = -9; u <= 9; u++)
          batch("spire", 0xcecac1, u * 0.56, 0.6, 0, 0.216, 1.2, 0.216);
      flush(sp);
      return { g, sp, warning };
    });
    this.shots = Array.from({ length: 32 }, (_, j) =>
      add(p, "gem", j < 24 ? 0xff4821 : lit, 0, 0, 0, 0.186, 0.19, 0.28, true),
    );
    this.ring = add(p, "ring", lit, 0, 0, 0, 0.59, 0.65, 0.5, true);
    this.rope = add(p, "post", 0xefbc68, 0, 0, 0, 0.042, 1, 0.042);
    this.marker = group(p);
    add(this.marker, "gem", 0xffe784, 0, 0, 0, 0.22, 0.46, 0.23, true);
    glow(this.marker, 0xffbd36, 0, 0, 0, 2);
  }
  step(dt, i) {
    simulate(this.s, dt, i);
    sound(this);
  }
  draw() {
    const s = this.s,
      t = s.time,
      { x, z, y } = s,
      a = this.hero,
      objective = goal(s);
    if (this.level !== s.level) {
      this.level = s.level;
      this.world({
        sky: 0x1a827f,
        horizon: 0xfffbd0,
        fog: [0x9edbc3, 0x83b0ae, 0xe4c89e][s.level % 3],
        sun: 0xffecba,
        power: 2.73,
        fill: 1.75,
        density: 0.013 + (s.level % 3) * 0.003,
      });
    }
    this.sun.position.set(-11, 26, -z - 10);
    this.sun.target.position.set(x, 0, -z);
    a.pose(x, y, z, s.yaw, t, s.move);
    a.bow.visible = !s.weapon;
    a.twins.forEach((v) => (v.visible = !!s.weapon));
    a.shade.visible = Math.abs(y - floor(z)) < 0.2;
    if (s.rope || s.climb || s.fire > 0)
      a.arms.forEach(
        (v) => (v.rotation.x = s.rope ? 3 : s.climb ? 2.45 : 1.42),
      );
    const held = s.rope && !s.rope.release;
    this.ring.position.set(s.anchor, 11.4, -44.5);
    segment(
      this.rope,
      s.anchor,
      11.4,
      -44.5,
      held ? x : s.anchor,
      held ? y + 1.9 : 4.15,
      held ? -z : -38,
    );
    this.waterTime.value = t;
    this.water.position.y = -0.054 + Math.sin(t) * 0.015;
    this.ripples.position.x = 0.35 * Math.sin(t);
    this.motes.position.set(Math.sin(t), 0.45 * Math.sin(t * 1.7), -z);
    this.camera.position.set(
      x * 0.89 + 0.35,
      y + (s.rope ? 4.7 : 3.64),
      -z + 5,
    );
    this.camera.lookAt(x, y + 0.9, -z - 3.36);
    this.camera.updateMatrixWorld();
    let tags = "";
    this.torches.forEach(({ g, f, l }, j) => {
      let o = s.torches[j];
      g.position.set(o.x, 0, -o.z);
      l.visible = f.visible = o.lit;
      f.scale.y = 1 + 0.22 * Math.sin(t * 9 + j);
    });
    this.plates.forEach(({ g, ring }, j) => {
      let o = s.plates[j];
      g.visible = !!o;
      if (!o) return;
      g.position.set(o.x, 2.45, -o.z);
      ring.material.color.set(o.lit ? lit : gold);
      if (dist(o, s) < 19)
        tags += label(
          this,
          [o.x, 2.98, -o.z],
          sigils[j] + " " + ["Sun", "Reed", "Eye", "Wave", "Moon"][j],
        );
    });
    this.mirrors.forEach(({ g, beam }, j) => {
      let o = s.mirrors[j];
      g.visible = !!o;
      if (!o) return;
      g.position.set(o.x, 5, -o.z);
      g.rotation.y = -o.dir * 1.57;
      beam.material.color.set(o.dir === o.goal ? lit : gold);
      if (dist(o, s) < 16)
        tags += label(this, [o.x, 8, -o.z], `${j + 1} · ${directions[o.dir]}`);
    });
    this.traps.forEach(({ g, sp, warning }, j) => {
      let o = s.traps[j];
      g.visible = !!o;
      if (!o) return;
      g.position.set(o.dart ? 0 : o.x, floor(o.z), -o.z);
      let f = active(s, o);
      sp.scale.y = f > 0.63 ? 1 : 0.066;
      warning.material.color.set(
        f > (o.dart ? 0.74 : 0.43) ? 0xff401e : 0x533321,
      );
    });
    this.wardens.forEach((v, j) => {
      let o = s.guards[j];
      v.g.visible = !!o && o.life > 0;
      if (!v.g.visible) return;
      v.pose(o.x, floor(o.z), o.z, o.heading, t, o.cast > 0 ? 0 : 0.46);
      v.g.scale.setScalar(o.flash > 0 ? 1.13 : o.cast > 0 ? 1.46 : 1.3);
      v.arms.forEach((a) => (a.rotation.x = o.cast > 0 ? 1.48 : 0.39));
      if (dist(o, s) < 17)
        tags += label(
          this,
          [o.x, floor(o.z) + 3.6, -o.z],
          o.cast > 0 ? "!" : o.life + " ◆",
          "#ffb29c",
        );
    });
    this.shots.forEach((v, j) => {
      let b = j < 24 ? s.darts[j] : s.bolts[j - 24];
      v.visible = !!b;
      if (b) v.position.set(b.x, b.y, -b.z);
    });
    this.marker.position.set(
      objective.x,
      floor(objective.z) + 2.64 + 0.29 * Math.sin(t * 3),
      -objective.z,
    );
    if (s.book)
      tags = panel(
        `<small>ARCHIVE　/　${s.level + 1}</small><br><b style="font:24px Georgia">${names[s.level]}</b><br>${clue(s)}<br><small>J · Close journal</small>`,
      );
    hud(
      this,
      "#ffde91",
      "☀",
      `${s.level + 1}/${names.length}　${names[s.level]}`,
      `${bar(s.hp / s.maxHp, "#e55244")}${s.hp} HP　·　${s.lives} lives　·　${s.weapon ? "Twin pistols" : "Bow"}<br>${s.torches.filter((o) => o.lit).length}/2 flames　${s.count}/${s.plates.length} seals`,
      `${compass(s, objective)}　${objective.text}`,
      "WASD Move|Shift Sprint|Space Jump/climb|E Use/swing|F Fire|Q Swap|J Journal",
      tags,
    );
  }
}
