import * as T from "three";
import { BaseGame, disposeTree } from "../../core/BaseGame.js";
import { create, simulate, slope, track, hills } from "./sim.js";
import {
  kit,
  group,
  hud,
  bar,
  dust,
  sound,
  segment,
} from "../expedition/view.js";
import { rand, clamp } from "../expedition/math.js";
const red = 0xe11c3a,
  ink = 0x172b4c,
  snow = 0xe9f8ff;
export default class extends BaseGame {
  setup() {
    this.s = create();
    this.sun.position.set(-15, 30, -15);
    this.hemi.groundColor.set(0xa6ccec);
    const { add, batch, flush, shadow } = kit(this.scene),
      p = (this.body = group(this.scene));
    this.hill = group(this.scene);
    this.change();
    this.shadow = shadow(this.scene, 1.14);
    const r = rand(7);
    for (let j = 0; j < 175; j++) {
      let x = r() * 950 - 345,
        y = -120 - r() * 56,
        z = -135 - r() * 200,
        h = 110 + r() * 193;
      batch(
        "spire",
        0x476c9c,
        x,
        y + h * 0.32,
        z,
        h * 0.64,
        h,
        h * 0.49,
        0,
        j,
        0.25 - r() * 0.5,
      );
      batch(
        "spire",
        0xe8f6ff,
        x,
        y + h * 0.697,
        z,
        h * 0.21,
        h * 0.28,
        h * 0.18,
        0.1,
        j,
        0.31 - r() * 0.55,
      );
    }
    // A continuous glacial valley under the outrun, plus two distant ridgelines.
    // Vary the snow line with aspect and elevation, not separate floating caps.
    const valley = new T.PlaneGeometry(620, 560, 116, 124).rotateX(
      -Math.PI / 2,
    );
    valley.translate(263, 0, 0);
    const points = valley.attributes.position,
      tints = [],
      shade = new T.Color();
    for (let i = 0; i < points.count; i++) {
      const x = points.getX(i),
        z = points.getZ(i),
        ridge =
          Math.sin(z * 0.038 + Math.sin(z * 0.069)) * 29 +
          Math.cos(x * 0.076 + z * 0.042) * 17 +
          Math.sin(z * 0.12 - x * 0.11) * 6,
        climb = T.MathUtils.smoothstep(x, 235, 425),
        wall = T.MathUtils.smoothstep(Math.abs(z), 35, 140),
        h =
          -126 +
          climb * (209 + ridge) +
          wall * (1 - climb) * (96 + ridge * 0.8) +
          r() * 5;
      points.setY(i, h);
      shade
        .set(0x466998)
        .lerp(
          new T.Color(0xe4f6ff),
          T.MathUtils.smoothstep(
            h + 12 * Math.sin(z * 0.11 + x * 0.15) + r() * 14,
            8,
            50,
          ),
        );
      tints.push(shade.r, shade.g, shade.b);
    }
    valley.setAttribute("color", new T.Float32BufferAttribute(tints, 3));
    valley.computeVertexNormals();
    this.valley = new T.Mesh(
      valley,
      new T.MeshStandardMaterial({ vertexColors: true, flatShading: true }),
    );
    this.scene.add(this.valley);
    flush();
    this.flakes = dust(this.scene, 480, 0xf5ffff, 51, 28, 0.044);
    this.head = group(p);
    add(this.head, "ball", red, 0, 0, 0, 0.197, 0.193, 0.18);
    add(this.head, "ball", ink, 0.072, -0.02, 0, 0.17, 0.125, 0.186);
    add(this.head, "ball", 0x67dfea, 0.119, 0.009, 0, 0.132, 0.066, 0.186);
    add(this.head, "box", snow, -0.146, -0.015, 0, 0.078, 0.073, 0.22);
    this.suit = group(p);
    add(this.suit, "robe", red, 0, 0, 0, 0.213, 0.64, 0.192).rotation.z =
      Math.PI;
    add(this.suit, "post", snow, 0, 0.096, 0, 0.183, 0.284, 0.196);
    add(this.suit, "box", ink, -0.183, 0.09, 0, 0.017, 0.19, 0.042);
    this.limbs = [-1, 1].map((a) => {
      let ski = group(p);
      add(ski, "box", red, 0.18, 0.013, 0, 2.52, 0.045, 0.112);
      add(ski, "box", ink, 0.18, 0.04, 0, 2.32, 0.014, 0.086);
      add(ski, "box", red, 1.49, 0.062, 0, 0.24, 0.048, 0.12).rotation.z = 0.34;
      add(ski, "box", 0x202242, 0, 0.123, 0, 0.37, 0.16, 0.148);
      return {
        a,
        ski,
        lower: add(p, "post", red, 0, 0, 0, 0.084, 0.5, 0.093),
        upper: add(p, "post", 0xb31338, 0, 0, 0, 0.105, 0.48, 0.105),
        arm: add(p, "post", red, 0, 0, 0, 0.069, 0.51, 0.07),
        glove: add(p, "ball", ink, 0, 0, 0, 0.088, 0.083, 0.087),
        stripe: add(p, "post", snow, 0, 0, 0, 0.09, 0.085, 0.097),
      };
    });
  }
  change() {
    const s = this.s,
      k = s.k,
      r = rand(321 + s.hill),
      h = this.hill;
    disposeTree(h);
    this.course = s.hill;
    let [sky, horizon, fog] = [
      [0x1767b8, 0xc1e4ff, 0xa0c9ec],
      [0x2d437e, 0xffbb95, 0xe4bfc6],
      [0x0d2757, 0x5384bd, 0x4777b7],
      [0x315e89, 0xe4efff, 0xafcce6],
    ][s.hill % 4];
    this.world({
      sky,
      horizon,
      fog,
      density: 0.00265,
      sun: 0xfff3e7,
      power: s.hill % 4 === 2 ? 1.06 : 2.1,
      fill: 1.75,
    });
    if (this.valley) this.valley.position.x = Math.max(0, 2 * k - 165);
    const { add, batch, flush, glow } = kit(h),
      ground = (x) => track(x, k);
    // Segmented snow deck with inlaid tracks, coloured edge ribbons and distance markings.
    for (let j = -Math.ceil(k * 1.05 + 9); j < 2 * k + 55; j++) {
      const x = j + 0.5,
        y = ground(x),
        m = slope(x, k),
        a = Math.atan(m),
        length = Math.hypot(m, 1) + 0.025,
        inrun = j < 0;
      batch(
        "box",
        inrun ? 0xeaf7ff : 0xd9ecff,
        x,
        y - 0.22,
        0,
        length,
        0.4,
        inrun ? 4.7 : 32,
        0,
        0,
        a,
      );
      if (inrun) {
        batch("box", ink, x, y - 1.2, 0, length, 1.6, 4.3, 0, 0, a);
        if (j % 8 === 0) batch("box", 0x517092, x, y - 33, 0, 1.6, 64, 3.8);
        for (let d of [-1, 1]) {
          batch(
            "box",
            0x8cb5d6,
            x,
            y - 0.013,
            0.19 * d,
            length,
            0.038,
            0.11,
            0,
            0,
            a,
          );
          batch(
            "box",
            j > -7 ? red : 0x376eb2,
            x,
            y + 0.31,
            d * 2.15,
            length,
            0.69,
            0.14,
            0,
            0,
            a,
          );
          batch(
            "box",
            snow,
            x,
            y + 0.65,
            d * 2.15,
            length,
            0.07,
            0.17,
            0,
            0,
            a,
          );
        }
      } else {
        if (j % 5 === 0 || j === k)
          batch(
            "box",
            j === k ? red : 0x6bb2cd,
            x,
            y + 0.022,
            0,
            j === k ? 0.76 : 0.19,
            0.04,
            27,
            0,
            0,
            a,
          );
        for (let d of [-1, 1])
          batch(
            "box",
            j % 20 < 10 ? red : 0x2a5592,
            x,
            y + 0.48,
            15 * d,
            length,
            1,
            0.17,
            0,
            0,
            a,
          );
        batch("box", 0x86b9dd, x, y - 10, 0, length, 19.5, 31, 0, 0, a);
      }
    }
    for (let j = 0; j < 510; j++) {
      let x = (r() * 3.5 - 1.27) * k,
        z = (r() - 0.47) * 240;
      if (Math.abs(z) < 21) continue;
      let y = ground(x) - 10 - r() * 6,
        size = 2 + r() * 13;
      batch("rock", 0xc7e4f7, x, y - 8, z, 13, 9, 13);
      for (let q = 0; q < 3; q++) {
        let hh = size * (1 - q * 0.21);
        batch(
          "spire",
          0x1e5266,
          x,
          y + size * q * 0.29,
          z,
          hh * 0.31,
          hh,
          hh * 0.31,
        );
        batch(
          "spire",
          0xddf4ff,
          x,
          y + size * q * 0.29 + hh * 0.122,
          z,
          hh * 0.278,
          hh * 0.84,
          hh * 0.278,
        );
      }
    }
    for (let j = 0; j < 12; j++) {
      let x = k * (j * 0.16 - 0.12),
        y = ground(x),
        z = x < 0 ? -2.4 : -15;
      batch("post", ink, x, y + 3, z, 0.065, 6, 0.065);
      batch("box", red, x + 1, y + 5, z, 2, 1.25, 0.04, 0, 0, -0.09);
      batch("box", snow, x + 0.8, y + 5, z, 0.34, 1.26, 0.05, 0, 0, -0.09);
      batch("box", snow, x + 1, y + 5, z, 2, 0.29, 0.06, 0, 0, -0.09);
      if (j % 3 === 0) {
        batch("box", ink, x, y + 10, -19, 0.51, 27, 0.51);
        batch("box", ink, x, y + 23, -19, 4, 2.6, 0.6);
        for (let q = 0; q < 12; q++)
          add(
            h,
            "box",
            0xf3ffff,
            x + (q % 4) - 1.5,
            y + 22 + (q >> 2),
            -18.66,
            0.84,
            0.83,
            0.2,
            true,
          );
        glow(h, 0xcff9ff, x, y + 23, -18, 11);
      }
    }
    for (let j = 0; j < 95; j++)
      for (let q = 0; q < 8; q++) {
        let x = k * 0.82 + j * 1.16,
          y = ground(x) + q * 0.77,
          z = -17 - 1.3 * q;
        batch("box", 0x34446a, x, y - 2, z, 1.3, 4, 1.34);
        batch(
          "box",
          [red, ink, 0xffba24, 0x3e9db5, snow][Math.floor(r() * 5)],
          x,
          y + 0.56,
          z,
          0.59,
          1.15,
          0.59,
        );
        batch("rock", 0x282c4c, x, y + 1.23, z, 0.24);
      }
    flush();
  }
  step(dt, i) {
    simulate(this.s, dt, i);
    sound(this);
  }
  draw() {
    const s = this.s,
      { x, y, k, pitch, roll, mode } = s,
      flying = mode === "fly",
      land = mode === "score",
      t = s.time,
      p = this.body;
    if (s.hill !== this.course) this.change();
    const split = s.mark >= 0 && (!land || s.landing !== "Fall"),
      theta = flying
        ? Math.atan2(s.vy, s.speed) * 0.74 + pitch * 0.28
        : Math.atan(slope(x, k));
    p.position.set(x, y + 0.046, 0);
    p.rotation.set(
      roll * 0.45,
      0,
      theta + (land && s.landing === "Fall" ? 0.97 : 0),
      "ZXY",
    );
    this.shadow.position.set(x, track(x, k) + 0.09, 0);
    this.shadow.rotation.set(-1.57, 0, Math.atan(slope(x, k)), "ZXY");
    this.shadow.visible = s.clearance < 2;
    const pose = flying && !split ? 1 : 0,
      crouch = mode === "run" ? 0.35 : land ? 0.31 : 0.1,
      hip = [pose ? 0.68 : -0.23, pose ? 0.54 : 1 - crouch],
      lean = pose
        ? 1.31 + pitch * 0.22
        : split
          ? 0.31
          : mode === "run"
            ? 1.24
            : 0.64,
      dx = Math.sin(lean),
      dy = Math.cos(lean),
      sx = hip[0] + dx * 0.56,
      sy = hip[1] + dy * 0.56;
    this.suit.position.set(hip[0] + dx * 0.28, hip[1] + dy * 0.28, 0);
    this.suit.rotation.z = -lean;
    this.head.position.set(sx + dx * 0.17, sy + dy * 0.17 + 0.106, 0);
    for (let { a, ski, lower, upper, arm, glove, stripe } of this.limbs) {
      let z = 0.155 * a,
        bx = split ? 0.27 * a : 0,
        kn = pose ? 0.36 : 0.2 + bx * 0.6,
        ky = pose ? 0.37 : 0.55;
      ski.position.set(bx, 0, z);
      ski.rotation.y = -a * 0.16 * pose;
      segment(lower, bx, 0.17, z, kn, ky, z);
      segment(upper, kn, ky, z, ...hip, z * 0.69);
      stripe.position.copy(lower.position);
      stripe.quaternion.copy(lower.quaternion);
      let hand = [
        sx - (split ? 0.09 : 0.58),
        sy - (pose ? 0.13 : 0.24),
        split ? a * 0.84 : z * 1.76,
      ];
      segment(arm, sx, sy, z * 1.18, ...hand);
      glove.position.set(...hand);
    }
    let blend = land ? 1 : clamp((x + 12) / 35, 0, 1);
    blend = blend * blend * (3 - 2 * blend);
    this.camera.position.set(
      x - 4.9 + blend * 3.1,
      y + 3.8 - 2.7 * blend,
      1.12 + blend * 6.6,
    );
    this.camera.lookAt(x + 3.4 - 2.4 * blend, y + (1 - blend) * 0.28, 0);
    this.flakes.position.set(x, y - 14 - (t % 2), 0);
    const lateral = `${roll > 0.21 ? "A ←" : roll < -0.21 ? "→ D" : "Balanced"}`,
      speed = (s.speed * 3.6).toFixed(1),
      title = `${hills[s.hill]}　K${k}　·　${s.hill + 1}/${hills.length}`;
    let goal =
      mode === "ready"
        ? `Space · Start　 /　Gate ${s.gate > 0 ? "+" : ""}${s.gate}　 /　${["Race wax", "Stable fins", "Lift suit"][s.gear]}`
        : mode === "run"
          ? `${lateral}　·　${s.jump >= 0 ? "Takeoff " + Math.round(s.quality * 100) + "%" : x > -7 ? "SPACE NOW" : "Hold W to tuck　·　Lip in " + Math.ceil(-x) + " m"}`
          : flying
            ? `${s.mark >= 0 ? "Split set" : s.clearance < 9 && s.vy < 0 ? "SPACE · TELEMARK" : pitch > s.target + 0.14 ? "W · Pitch down" : pitch < s.target - 0.14 ? "S · Pitch up" : "Hold trim"}　·　${Math.round(s.clearance)} m above snow　·　${lateral}`
            : `Space · ${s.round === 2 ? (s.hill === hills.length - 1 ? "Cup results" : "Next hill") : "Next jump"}`;
    let board = land
      ? `<div style="position:absolute;right:3%;top:19%;background:#102849e8;padding:14px 22px;border-top:4px solid #90e7ff;line-height:1.75"><b>${s.distance} m　/　${s.landing}</b><br>Style　${s.style} × 3　·　${s.score} pts<hr>${[
          { name: "YOU", total: s.total },
          ...s.rivals,
        ]
          .sort((a, b) => b.total - a.total)
          .map(
            (a, j) =>
              `<div style="display:flex;gap:30px;justify-content:space-between;color:${a.name === "YOU" ? "#ffeb89" : "white"}"><span>${j + 1}　${a.name}</span>${a.total.toFixed(1)}</div>`,
          )
          .join("")}</div>`
      : "";
    let meter = (f) =>
      `<div style="height:6px;width:100%;margin:7px 0;background:linear-gradient(90deg,#abc6df55 38%,#46cd9b 38% 62%,#abc6df55 62%);position:relative"><i style="position:absolute;top:-3px;left:${clamp(50 + f * 46, 0, 100)}%;height:12px;width:4px;background:white"></i></div>`;
    hud(
      this,
      "#a9eeff",
      "➶",
      title,
      `<b style="font-size:1.55em;font-style:italic">${speed} km/h</b>　Heat ${s.round + 1}/3<br>Wind ${s.wind.toFixed(1)} m/s　${s.cross > 0 ? "→" : "←"} ${Math.abs(s.cross).toFixed(2)}　·　Cup #${s.rank}<br>Balance ${meter(s.roll)}${flying ? "Pitch " + meter(s.pitch - s.target) : ""}`,
      goal,
      mode === "ready"
        ? "A/D Gate|G Equipment|Space Push off|W Tuck"
        : "A/D Balance|W/S Pitch|Space Takeoff at 3 m / land below 8 m",
      board,
    );
  }
}
