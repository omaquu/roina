import * as T from "three";
import { BaseGame } from "../../core/BaseGame.js";
import {
  create,
  simulate,
  styles,
  fire,
  realms,
  bosses,
  living,
} from "./sim.js";
import {
  kit,
  group,
  hud,
  dust,
  sound,
  compass,
  label,
  bar,
} from "../expedition/view.js";
import { figure } from "../expedition/figures.js";
import { dist, rand, clamp } from "../expedition/math.js";
const gold = 0xc79552,
  slate = 0x343043,
  stone = 0x514b63,
  red = 0x73152c;
export default class extends BaseGame {
  setup() {
    this.s = create();
    this.sun.position.set(13, 25, -14);
    this.hemi.groundColor.set(0x736488);
    this.hemi.color.set(0xcfbdff);
    const p = this.scene,
      k = kit(p),
      { add, batch, flush, flame, glow } = k,
      r = rand(63);
    this.knight = figure(p, k, "knight");
    this.foes = Array.from({ length: 3 }, () => figure(p, k, "lord"));
    add(p, "post", slate, 0, -0.55, 0, 14.4, 1, 14.4);
    for (let x = -14; x <= 14; x++)
      for (let z = -14; z <= 14; z++)
        if (Math.hypot(x, z) < 13.4) {
          batch(
            "box",
            [0x575065, 0x423e53, 0x494352, 0x393543][Math.floor(r() * 4)],
            x,
            -0.127 - r() * 0.023,
            z,
            0.986,
            0.246,
            0.984,
          );
          if (r() < 0.33)
            for (let q = 0; q < 4; q++)
              batch(
                "gem",
                r() < 0.5 ? 0x9b1836 : 0x471735,
                x + r() - 0.5,
                0.015,
                z + r() - 0.5,
                0.041,
                0.018,
                0.137,
                0,
                r() * 5,
              );
        }
    for (let d of [4, 4.35, 11.98, 12.25])
      add(p, "ring", gold, 0, 0.026, 0, d, d, 0.57).rotation.x = 1.57;
    for (let j = 0; j < 52; j++) {
      let a = (j * Math.PI) / 26,
        x = Math.sin(a),
        z = Math.cos(a),
        d = 13.7;
      batch("box", slate, x * d, -0.18, z * d, 1.58, 0.81, 1.4, 0, a);
      batch(
        "box",
        gold,
        x * 11.92,
        0.025,
        z * 11.92,
        0.24,
        0.021,
        0.24,
        0,
        a + 0.785,
      );
      let h = r() * 4 + 1;
      for (let q = 0; q < 5; q++)
        batch(
          "rock",
          r() < 0.35 ? stone : slate,
          x * (14 + r() * 3),
          h * r() * 0.18,
          z * (14 + r() * 3),
          0.19 + r(),
          0.22 + r() * 0.48,
          0.6,
          r(),
          a,
        );
    }
    for (let n = 0; n < 2; n++)
      for (let j = 0; j < 26; j++) {
        let a = ((j + 0.5) * Math.PI) / 13,
          d = n ? 38 : 21,
          x = d * Math.sin(a),
          z = d * Math.cos(a),
          h = n ? 17 : 10;
        let broken = r() < 0.27;
        if (broken) h *= 0.36;
        batch("box", slate, x, h / 2, z, 1.64, h + 1, 2.1, 0, a);
        for (let q = 0; q < 4; q++)
          batch(
            "box",
            q === 3 ? 0x7d6680 : stone,
            x,
            q * h * 0.33,
            z,
            2.07,
            0.42,
            2.48,
            0,
            a,
          );
        batch("spire", slate, x, h + 2.19, z, 1.12, 4.69, 1.12, 0, a);
        if (!broken) {
          for (let u of [-1, 1])
            batch(
              "box",
              stone,
              x + Math.cos(a) * u * d * 0.062,
              h - 0.59,
              z - Math.sin(a) * u * d * 0.062,
              1.04,
              d * 0.218,
              1.22,
              0,
              a,
              -u * 0.72,
            );
          if (j % 3 === 0) {
            batch(
              "box",
              red,
              x * 0.939,
              h * 0.74,
              z * 0.939,
              1.16,
              4.78,
              0.086,
              0,
              a,
            );
            batch(
              "box",
              gold,
              x * 0.932,
              h * 0.76,
              z * 0.932,
              0.47,
              0.47,
              0.13,
              0,
              a,
              0.785,
            );
          }
        }
      }
    for (let j = 0; j < 220; j++) {
      let a = r() * 6.29,
        d = r() * 82 + 53,
        h = r() * 48 + 7,
        x = d * Math.sin(a),
        z = d * Math.cos(a);
      batch("box", slate, x, h * 0.26, z, 6, h, 6, 0.067, a);
      batch("spire", slate, x, h * 0.76 + 5, z, 4, 14, 4, 0, a);
    }
    flush(p, true);
    let eclipse = group(p, 0, 14, -75);
    let dark = new T.MeshBasicMaterial({ color: 0x3c2149, fog: false }),
      sun = new T.MeshBasicMaterial({
        color: 0xffdd85,
        fog: false,
        toneMapped: false,
      });
    add(eclipse, "coin", dark, 0, 0, 0, 7.36, 7.36, 1, true);
    add(eclipse, "ring", sun, 0, 0, -0.01, 7.42, 7.42, 1, true);
    glow(eclipse, 0xff8844, 0, 0, -0.6, 39).material.fog = false;
    this.embers = dust(p, 880, 0xff9f4b, 36, 13, 0.046);
    this.fires = [];
    for (let j = 0; j < 6; j++) {
      let x = Math.cos(j * 1.047 + 0.29) * 14.4,
        z = Math.sin(j * 1.047 + 0.29) * 14.4;
      add(p, "robe", slate, x, 0.85, z, 0.89, 2, 0.89);
      add(p, "robe", gold, x, 1.9, z, 1, 0.65, 1).rotation.z = 3.14;
      this.fires.push(flame(p, x, 2.23, z, 1.8));
    }
    for (let j = 0; j < 9; j++)
      add(
        p,
        "rock",
        slate,
        fire.x + Math.cos(j * 0.7) * 0.81,
        0.16,
        -fire.z + Math.sin(j * 0.7) * 0.81,
        0.33,
        0.278,
        0.34,
      );
    this.fires.push(flame(p, fire.x, 0.07, -fire.z, 1.52));
    let light = new T.PointLight(0xff7629, 23, 8);
    p.add(light);
    light.position.set(fire.x, 1.3, -fire.z);
    this.light = light;
    this.marks = this.foes.map(() => {
      let arc = group(p),
        ring = add(p, "ring", 0xff623e, 0, 0.062, 0, 1, 1, 0.9, true);
      ring.rotation.x = 1.57;
      for (let a of [-1, 1])
        add(
          arc,
          "box",
          0xffab5a,
          a * 0.35,
          0,
          -0.43,
          0.023,
          0.032,
          1.1,
          true,
        ).rotation.y = -a * 0.67;
      return { arc, ring };
    });
    this.lock = add(p, "ring", 0xffdf8b, 0, 0, 0, 0.19, 0.19, 0.19, true);
    this.trail = add(
      p,
      new T.TorusGeometry(1, 0.028, 5, 39, 2.6),
      0xffd26c,
      0,
      0,
      0,
      2.52,
      2.52,
      1,
      true,
    );
  }
  step(dt, i) {
    simulate(this.s, dt, i);
    sound(this);
  }
  draw() {
    const s = this.s,
      t = s.time,
      hero = this.knight,
      a = s.action,
      near = dist(s, fire) < 3.35,
      boss = s.wave === 2;
    if (this.level !== s.level) {
      this.level = s.level;
      this.world({
        sky: 0x1e1837,
        horizon: [0x9871b7, 0xae516c, 0x6a8bb0][s.level % 3],
        fog: [0x72568d, 0x894958, 0x465882][s.level % 3],
        density: 0.022,
        sun: 0xffdcc1,
        power: 1.75,
        fill: 1.32,
      });
    }
    this.embers.position.set(Math.sin(t), (t % 3) - 2, Math.cos(t));
    this.light.intensity = 25 + 4 * Math.sin(t * 13);
    this.fires.forEach((v, j) => {
      v.scale.y = 1.86 + 0.39 * Math.sin(t * 9 + j);
      v.rotation.y = t * 1.82 + j;
    });
    let swing = a ? Math.sin((a.t / a.len) * Math.PI) : 0;
    hero.pose(s.x, s.roll > 0 ? 0.25 : 0, s.z, s.yaw, t, s.motion, swing);
    hero.p.rotation.x =
      s.roll > 0 ? (6.283 * s.roll) / 0.51 : s.hit > 0 ? 0.31 : 0;
    hero.p.rotation.y = a ? (a.t / a.len - 0.5) * 3.15 : 0;
    this.trail.visible =
      !!a && a.t > a.contact - 0.09 && a.t < a.contact + 0.16;
    this.trail.position.set(s.x, 1.08, -s.z);
    this.trail.rotation.set(-1.57, -s.yaw, 0.26, "YXZ");
    let far = boss ? 5.39 : 4.71,
      focus = s.enemies[s.lock];
    this.camera.position.set(
      s.x - far * Math.sin(s.cam),
      boss ? 3.47 : 3.18,
      -s.z + far * Math.cos(s.cam),
    );
    this.camera.lookAt(
      s.x + 2.56 * Math.sin(s.cam),
      boss ? 1.87 : 1.24,
      -s.z - 2.56 * Math.cos(s.cam),
    );
    this.camera.updateMatrixWorld();
    this.lock.visible = !!focus && focus.hp > 0;
    if (focus) {
      this.lock.position.set(focus.x, focus.boss ? 2.45 : 1.47, -focus.z);
      this.lock.quaternion.copy(this.camera.quaternion);
    }
    let tags = "";
    this.foes.forEach((v, j) => {
      let e = s.enemies[j],
        { arc, ring } = this.marks[j];
      arc.visible = ring.visible = false;
      v.g.visible = !!e && e.hp > 0;
      if (!v.g.visible) return;
      const cast = e.mode === "cast",
        size = e.boss ? 2.02 : 1.21,
        skill = styles[e.skill];
      v.g.scale.setScalar(size);
      v.pose(
        e.x,
        0,
        e.z,
        e.heading,
        t,
        e.mode === "hunt" ? 1 : 0,
        cast ? 1 - e.timer / skill.wind : 0,
      );
      v.p.rotation.x = e.mode === "stagger" ? -0.66 : e.flash > 0 ? 0.24 : 0;
      if (cast) {
        let curse = e.skill === "curse";
        ring.visible = true;
        ring.position.set(curse ? e.tx : e.x, 0.075, curse ? -e.tz : -e.z);
        ring.scale.set(skill.reach, skill.reach, 0.66);
        arc.visible = e.skill === "lance";
        arc.position.set(e.x, 0.068, -e.z);
        arc.rotation.y = -e.heading;
        arc.scale.setScalar(skill.reach);
      }
      if (!boss || cast || e.mode === "stagger" || e.mode === "recover")
        tags += label(
          this,
          [e.x, size * 2.52, -e.z],
          cast
            ? `${e.skill.toUpperCase()}　${e.timer.toFixed(1)}`
            : e.mode === "stagger"
              ? "BROKEN"
              : boss
                ? "EXPOSED"
                : bar(e.hp / e.max, "#d7484d", "64px"),
          cast ? "#ffaf70" : "#fff0c7",
        );
    });
    if (boss) {
      let hp = s.enemies.reduce((v, e) => v + Math.max(0, e.hp), 0),
        max = s.enemies.reduce((v, e) => v + e.max, 0);
      tags += `<div style="position:absolute;bottom:15%;width:52%;left:24%;text-align:center;letter-spacing:.13em;font:18px Georgia">${bosses[s.level]}　·　${["", "I", "II", "III"][Math.max(...s.enemies.map((e) => e.phase))]}${bar(hp / max, "#ba283c")}</div>`;
    }
    if (s.hit > 0)
      tags +=
        '<div style="position:absolute;inset:0;box-shadow:inset 0 0 70px #ae0d2b88"></div>';
    const target = living(s).sort((a, b) => dist(a, s) - dist(b, s))[0],
      intent = s.cleared
        ? "Return to the fire"
        : target?.mode === "watch"
          ? "Advance into the court"
          : focus
            ? "Locked · evade the red warning"
            : "Defeat the wardens · Q to lock";
    let prompt =
      near && s.souls
        ? `Spend ${s.souls} ash　·　1 Edge　2 Vitality　3 Stamina　/　E ${s.cleared ? "Continue" : "Rest"}`
        : near && s.cleared
          ? "E · Bind fire and advance"
          : `${compass(s, s.cleared ? fire : focus || target || fire, s.cam)}　${intent}`;
    hud(
      this,
      "#eaca86",
      "♕",
      `${s.level + 1}/${realms.length}　${realms[s.level]}`,
      `${bar(s.hp / s.maxHp, "#cc3347")}${bar(s.st / s.maxSt, "#7bb766", "83%")}Flasks ${s.flasks}　·　Embers ${s.lives}　·　${s.wave + 1}/3`,
      prompt,
      "WASD Move|←/→ Orbit|J/K Light/heavy|Space Roll|Q Lock|R Cycle|F Heal|E Fire",
      tags,
    );
  }
}
