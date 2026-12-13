import * as T from "three";
import { BaseGame } from "../../core/BaseGame.js";
import { Batch, walker, audio, hud, btn, cloudBank } from "../atlas/view.js";
import { hash, tau, mix } from "../atlas/math.js";
import { create, simulate, area, hours, local, quota, intact } from "./sim.js";

const brass = 0xed9c36,
  gold = 0xffd375,
  ink = 0x20385d,
  red = 0xe23a45,
  teal = 0x0fbfc4;
function dial(b, r, t, teeth = 16, col = brass) {
  b.cyl(0, -0.42, 0, r, 0.63, col, "metal");
  b.cyl(0, -0.08, 0, r * 0.98, 0.145, gold, "metal");
  b.cyl(0, -0.02, 0, r * 0.87, 0.07, ink);
  b.cyl(0, 0.026, 0, r * 0.56, 0.038, col, "metal");
  b.cyl(0, 0.05, 0, r * 0.49, 0.04, 0x405278);
  for (let k = 0; k < teeth; k++) {
    const a = (k * tau) / teeth;
    b.push(0, 0, 0, a);
    b.box(0, -0.38, r, r * 0.23, 0.56, 0.27 * r, col, 0, 0, 0, "metal");
    b.box(
      0,
      0.036,
      0.741 * r,
      k % 2 ? 0.048 : 0.09,
      0.038,
      r * (k % 2 ? 0.1 : 0.194),
      gold,
    );
    b.cyl(0, 0.028, r * 0.93, 0.053, 0.074, ink);
    b.pop();
  }
  for (const a of [t * 0.3, -t * 0.07]) {
    b.push(0, 0, 0, a);
    b.box(0, 0.08, r * 0.254, 0.095, 0.028, r * 0.63, gold);
    b.pop();
  }
  for (let j = 0; j < 4; j++) {
    b.push(0, 0, 0, (j * Math.PI) / 2 + 0.24);
    b.box(0, 0.083, r * 0.28, 0.14, 0.037, r * 0.42, 0xa77b44);
    b.cyl(0, 0.095, r * 0.45, 0.072, 0.054, gold, "metal");
    b.pop();
  }
  b.cyl(0, 0.095, 0, r * 0.106, 0.085, gold, "metal");
}
function tower(b, x, y, z, k, t) {
  b.push(x, y, z, 0, 0, 0, k);
  b.box(0, -18, 0, 6, 36, 6, 0xe5ca9e);
  b.box(0, -2, 0, 7, 9, 7, 0xf5dfb6);
  for (const d of [-1, 1]) {
    b.box(3 * d, -13, 3, 1, 31, 1, 0xc3a57d);
    b.box(3 * d, -8, 3.54, 0.9, 13, 0.48, ink);
    b.put("cone", 3 * d, 4, 3, 1, 3, 1, red);
  }
  for (const h of [-14, -7, 2.4]) b.box(0, h, 0, 8, 0.52, 8, ink);
  b.put("cone", 0, 6, 0, 5.1, 7, 5.1, red, Math.PI / 8);
  b.cyl(0, 10, 0, 0.09, 3, brass);
  b.orb(0, 9.33, 0, 0.35, gold);
  b.box(1.3, 11, 0, 2.55, 1.4, 0.12, red, Math.sin(t * 5 + x) * 0.27);
  b.push(0, -1.7, 3.59, 0, 0, Math.PI / 2);
  dial(b, 2.6, t, 12);
  b.pop();
  b.pop();
}
export default class Skybound extends BaseGame {
  setup() {
    this.s = create();
    this.b = new Batch(this.scene);
    this.follow = 0;
    this.tint = -1;
    this.camera.fov = 61;
    this.camera.updateProjectionMatrix();
    this.target = new T.Vector3();
  }
  step(dt, i) {
    simulate(this.s, dt, i);
    audio(this);
  }
  draw(dt) {
    const b = this.b,
      s = this.s,
      t = s.t,
      h = Math.floor(s.check / 24),
      p = s.track[s.check],
      gate = s.track[s.check + 6];
    if (this.tint !== h) {
      this.tint = h;
      const c = [0x009dff, 0x3866d8, 0xe67660, 0x403582][
        Math.min(3, Math.floor(h / 3))
      ];
      this.world({
        sky: c,
        horizon: h >= 9 ? 0xf6a8bb : 0x77ddff,
        fog: h >= 9 ? 0xf3bacc : 0xbce4ff,
        density: 0.0095,
        sun: 0xffedc4,
        power: 2.7,
        fill: 1.75,
      });
    }
    b.begin();
    b.push(0, p.y, s.z);
    cloudBank(b, t, -3);
    b.pop();
    for (
      let n = Math.floor(-s.z / 25) - 1;
      n < Math.floor(-s.z / 25) + 6;
      n++
    ) {
      for (const a of [-1, 1]) {
        const x = a * (17 + hash(n, a) * 22),
          z = -25 * n,
          y =
            s.track[
              Math.min(s.track.length - 1, Math.max(0, Math.round(n * 3.1)))
            ].y +
            hash(a, n) * 21 -
            7;
        tower(b, x, y, z, 0.74 + hash(a, n), t);
        if (n % 2 === 0) {
          b.box(x * 1.52, y - 8, z, Math.abs(x), 1.3, 4, 0xffe6c1);
          b.push(x - a * 5, y - 6, z + 5, 0, t * 0.32, Math.PI / 2);
          dial(b, 3.5, t);
          b.pop();
        }
      }
    }
    for (const q of area(s)) {
      if (!intact(q, t) || q.z > s.z + 10) continue;
      const { x, y, z, side, r, id, kind } = q;
      const col =
        kind === "s"
          ? teal
          : kind === "c"
            ? 0xfd7956
            : kind === "m" || kind === "l"
              ? 0x71b9d1
              : brass;
      b.push(x, y, z, (id % 2 ? 1 : -1) * t * 0.22);
      dial(b, r, t, 16, q.fuse > 0 && Math.sin(t * 28) > 0 ? red : col);
      b.cyl(0, -0.85, 0, r * 0.72, 0.41, ink);
      b.cyl(0, -1.17, 0, r * 0.51, 0.32, col);
      b.put("cone", 0, -1.8, 0, r * 0.36, 1, r * 0.36, ink, 0, Math.PI);
      b.pop();
      if (!q.got && kind !== "post")
        b.jewel(x, y + 1.24 + 0.18 * Math.sin(t * 3 + id), z, 1.23, t * 2);
      if (kind === "post" && id) {
        const c = id <= s.check ? teal : red;
        for (const a of [-1, 1]) {
          b.cyl(x + a * 2.85, y + 2, z, 0.085, 4, brass);
          b.orb(x + a * 2.85, y + 4, z, 0.18, gold);
          b.box(x + a * 2.85, y + 2.96, z, 0.85, 1.67, 0.11, c);
          b.box(x + a * 2.85, y + 2.96, z, 0.42, 0.42, 0.14, gold, 0, 0.785);
        }
        if (id === s.check + 6)
          b.put(
            "ring",
            x,
            y + 2.1,
            z - 1.6,
            2.3,
            2.3,
            2.3,
            local(s) >= quota(s) ? 0x63ffe1 : gold,
            0,
            0,
            0,
            "lit",
          );
      }
      if (kind === "s")
        for (let j = 0; j < 3; j++)
          b.cyl(x, y + 0.13 + j * 0.135, z, 1.13, 0.061, teal);
      if (kind === "w") {
        b.box(x + side * 2, y + 2, z, 0.44, 6.6, 5.6, ink);
        for (let k = 0; k < 8; k++)
          b.box(
            x + side * 1.74,
            y + k * 0.68,
            z,
            0.14,
            0.21,
            5.5,
            k % 2 ? teal : gold,
          );
      }
      if (kind === "b" && t >= q.stun) {
        b.push(q.botX, y + 0.89 + Math.sin(t * 6) * 0.18, q.botZ);
        b.orb(0, 0, 0, 0.6, red);
        b.box(0, 0, 0.53, 0.73, 0.19, 0.15, ink);
        b.box(0, 0.61, 0, 1.68, 0.06, 0.24, ink, t * 15);
        b.orb(0, 0, 0.65, 0.108, gold);
        b.pop();
      }
    }
    const under = area(s).find(
      (q) =>
        intact(q, t) &&
        q.y <= s.y + 0.1 &&
        Math.hypot(s.x - q.x, s.z - q.z) < q.r,
    );
    if (under) b.cyl(s.x, under.y + 0.15, s.z, 0.39, 0.025, 0x141c39);
    walker(b, s, "sky");
    if (s.dash > 0)
      for (let k = 0; k < 9; k++)
        b.orb(
          s.x - s.vx * 0.016 * k,
          s.y + 0.75,
          s.z - s.vz * 0.016 * k,
          0.24 - k * 0.02,
          teal,
        );
    b.end();
    this.follow = mix(
      this.follow,
      s.on >= 0 ? s.y : Math.max(p.y - 2, s.y - 1.4),
      1 - Math.exp(-9 * (dt || 0.016)),
    );
    this.camera.position.set(s.x, this.follow + 4.74, s.z + 7.35);
    this.camera.lookAt(this.target.set(s.x, this.follow + 0.51, s.z - 4.1));
    const near = area(s).find((q) => q.z < s.z - 1),
      tip = s.wall
        ? "SPACE · Kick away from the wall"
        : gate && s.z < gate.z + 3 && local(s) < quota(s)
          ? "R · Rewind for missed jewels"
          : {
              w: "Striped wall · jump against it, then jump again",
              c: "Coral gear · leap before it breaks",
              s: "Spring pad · keep moving",
              b: "Dash through the red sentry",
            }[near?.kind] || "Reach the next winding post";
    hud(
      this,
      `◷ ${String(h + 1).padStart(2, "0")} · ${hours[h] || "Midnight"}  /  ${1 + ((s.check / 6) % 4)} of 4`,
      `<span style="color:#ff998b">♥ ${s.hp}/${s.max}</span> 　<span style="color:#ffe28c">◆ ${local(s)} / ${quota(s)}</span> 　${s.gems} total<br>${tip}`,
      "WASD move　 SPACE jump twice / wall kick　 SHIFT dash　 R rewind",
      `<div>${s.wind ? btn("magnet", "1 · Magnet") + btn("spring", "2 · Spring") + btn("max", "3 · Heart") : `<span style="background:#19243dda;padding:5px 16px;border-radius:20px;color:#ffdd91">${s.air ? "▲ Jump" : "△ Spent"}　${s.charges ? "➤ Dash" : "▷ Spent"}</span>`}</div>`,
    );
  }
}
