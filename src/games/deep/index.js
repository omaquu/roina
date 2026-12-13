import * as T from "three";
import { BaseGame } from "../../core/BaseGame.js";
import { Batch, walker, audio, hud, bar, btn } from "../atlas/view.js";
import { hash, mix, price, tau } from "../atlas/math.js";
import {
  create,
  simulate,
  objective,
  ward,
  tile,
  tier,
  colors,
  ridge,
  ores,
  siege,
} from "./sim.js";

const wood = 0x9e593d,
  trim = 0xffad5e,
  shade = 0x512b37,
  torch = 0xffeb89;
function lantern(b, x, y, z, t) {
  b.box(x, y, z, 0.3, 0.49, 0.25, shade);
  b.box(
    x,
    y,
    z + 0.13,
    0.21,
    0.33 + Math.sin(t * 8 + x) * 0.06,
    0.14,
    torch,
    0,
    0,
    0,
    "lit",
  );
  b.put("cone", x, y + 0.32, z, 0.29, 0.26, 0.29, wood);
}
function pine(b, x, y, z, h, c) {
  b.box(x, y + h * 0.34, z, 0.31, h * 0.68, 0.32, 0x563444);
  for (let k = 0; k < 4; k++) {
    const r = h * (0.26 - k * 0.04);
    b.put("cone", x, y + h * (0.43 + 0.164 * k), z, r, h * 0.4, r, c, k * 0.34);
  }
}
function cabin(b, s) {
  const t = s.t;
  b.push(4.5, 0, -1.37);
  for (let j = 0; j < 14; j++)
    b.box(
      0,
      0.15 + j * 0.284,
      -0.43,
      6.6,
      0.27,
      0.25,
      j % 2 ? 0x70383b : 0x8c4a3e,
    );
  for (const a of [-1, 1]) {
    b.box(a * 3.1, 2, 0.19, 0.3, 4, 0.34, trim);
    b.box(a * 1.95, 2, -0.18, 1.14, 1.48, 0.21, 0xffac52, 0, 0, 0, "lit");
    b.box(a * 1.95, 2, 0, 0.13, 1.57, 0.14, shade);
    b.box(a * 1.95, 2, 0, 1.24, 0.14, 0.12, shade);
    b.box(a * 1.83, 5.08, 0, 4.55, 0.47, 2.38, 0x8e2640, 0, -a * 0.52);
    b.box(a * 1.83, 4.97, 1.18, 4.58, 0.22, 0.21, trim, 0, -a * 0.52);
    for (let n = 0; n < 10; n++)
      b.box(
        a * (0.22 + n * 0.36),
        6.23 - n * 0.207,
        0.02,
        0.22,
        0.21,
        2.38,
        0xc34049,
      );
    lantern(b, a * 3.11, 2.63, 0.43, t);
    if (s.guard) {
      b.cyl(a * 3.34, 4.4, 0, 0.32, 0.5, shade);
      b.jewel(a * 3.34, 4.98, 0, 0.68, t, 0x6dffff);
    }
  }
  for (let n = 0; n < 7; n++)
    b.box(
      0,
      4.14 + n * 0.286,
      -0.5,
      6.52 - 0.93 * n,
      0.293,
      0.48,
      n % 2 ? 0x9b4838 : 0x7d372e,
    );
  for (const a of [-1, 1]) {
    b.box(a * 2.39, 3.33, 0.08, 2.1, 0.16, 0.19, trim, 0, a * 0.62);
    b.box(a * 0.9, 1.52, 0, 0.19, 3.03, 0.18, wood);
    for (let n = 0; n < 5; n++)
      b.box(a * 1.94, 0.26 + n * 0.17, 0.12, 1.42, 0.09, 0.16, wood);
    b.box(a * 1.94, 0.96, 0.08, 1.5, 0.1, 0.23, trim);
  }
  b.box(0, 4, 0, 7, 0.35, 0.48, trim);
  b.box(0, 1.4, -0.17, 1.68, 2.8, 0.26, shade);
  b.put("ring", 0, 4.85, 0.21, 0.55, 0.55, 0.55, trim);
  b.box(2.4, 5.94, -0.4, 0.74, 2.5, 0.65, 0x663444);
  for (let j = 0; j < 6; j++) {
    const v = (j + t) % 6;
    b.orb(
      2.4 + 0.12 * v + Math.sin(t + v) * 0.18,
      7.23 + v,
      -0.42,
      0.19 + v * 0.097,
      0xd5a2ac,
    );
  }
  for (let j = 0; j < s.bench; j++) {
    const x = -2 + j * 1.9;
    b.box(x, 0.45, 1.11, 1.52, 0.81, 0.65, wood);
    b.box(x, 0.88, 1.11, 1.67, 0.16, 0.85, trim);
    b.jewel(x, 1.48, 1.11, 0.61, t, colors[j]);
  }
  b.pop();
}
function backdrop(b, s) {
  b.put("sphere", s.x * 0.47 + 10, 9, -21, 2, 2, 0.3, 0xffedac, 0, 0, 0, "lit");
  for (let j = 0; j < 3; j++)
    for (let k = -15; k <= 15; k++) {
      const h = 7 + hash(k, j) * 8 - j * 2,
        x = s.x * 0.54 + k * 4,
        z = -18 + j * 4;
      b.put("cone", x, -3, z, 9, h * 2, 4, [0xad719b, 0x79578a, 0x443867][j]);
      if (j === 2)
        for (let i = 0; i < 4; i++)
          pine(b, x + i, -2, -7, 3.5 + hash(k, i + 6) * 3.1, 0x323061);
    }
  for (let j = 0; j < 28; j++)
    b.box(
      s.x * 0.6 + hash(j, 3) * 57 - 27,
      7 + hash(j) * 7,
      -19,
      hash(j) * 9,
      0.19,
      0.4,
      0xffb392,
    );
  cabin(b, s);
  for (const a of s.trees)
    if (Math.abs(a.x - s.x) < 27) {
      if (a.cut) b.box(a.x, a.y + 0.17, -0.55, 0.48, 0.34, 0.48, wood);
      else pine(b, a.x, a.y, -0.59, 4.3 + hash(a.x) * 3, 0x14505a);
    }
}
const stone = [
  [0x623760, 0x512d55, 0x6d4066],
  [0x254556, 0x2d5366, 0x26475c],
  [0x722d48, 0x672642, 0x5e263d],
  [0x423574, 0x37295c, 0x453261],
  [0x6c382d, 0x764337, 0x69352d],
];
function field(b, s, cx, cy, span) {
  for (let x = Math.floor(cx) - span; x <= cx + span; x++)
    for (let y = Math.floor(cy) - 11; y <= Math.min(7, cy + 11); y++) {
      const v = tile(s, x, y),
        layer = tier(y),
        n = hash(x, y),
        u = x + 0.5,
        w = y + 0.5;
      if (!v) {
        if (y < ridge(x)) {
          b.box(
            u,
            w,
            -1.12,
            1.03,
            1.04,
            0.41,
            layer === 0 ? 0x251936 : 0x1d172b,
          );
          if (n < 0.18)
            b.put("rock", u, w, -0.79, 0.53, 0.42, 0.24, 0x372342, x);
          if (tile(s, x, y + 1) && n > 0.54)
            b.put(
              "cone",
              u,
              y + 0.83,
              -0.35,
              0.24,
              0.64,
              0.31,
              0x493053,
              x,
              Math.PI,
            );
        }
        continue;
      }
      const z = 0.03 + n * 0.11,
        top = !tile(s, x, y + 1);
      b.box(
        u,
        w,
        z,
        0.998,
        0.998,
        1,
        v === 8 ? 0x343448 : stone[layer][Math.floor(n * 3)],
      );
      b.box(
        u,
        w,
        z + 0.494,
        0.944,
        0.924,
        0.073,
        v === 8 ? 0x515062 : stone[layer][Math.floor(hash(y, x) * 3)],
        0,
        (n - 0.5) * 0.064,
      );
      if (v >= 2 && v <= 7) {
        for (let j = 0; j < 6; j++) {
          const r = hash(x + j, y * 9),
            xx = u + hash(x, y, j) * 0.71 - 0.35,
            yy = w + hash(y, x, j) * 0.68 - 0.34;
          const color = v === 7 ? 0xff492b : colors[v - 2];
          b.put(
            "gem",
            xx,
            yy,
            z + 0.59,
            0.08 + r * 0.09,
            0.11 + r * 0.13,
            0.115,
            color,
            n,
            -0.71 + r * 1.41,
            0,
            j === 2 ? "lit" : "",
          );
        }
      } else if (n > 0.12) {
        for (let j = 0; j < 5; j++)
          b.box(
            x + 0.2 + hash(x, y, j) * 0.59,
            y + 0.15 + hash(y, x, j) * 0.74,
            z + 0.542,
            0.119 + n * 0.084,
            0.069 + n * 0.059,
            0.018,
            j === 0 ? 0x916076 : 0x302038,
            0,
            n - 0.5,
          );
      }
      if (top && y >= -1) {
        b.box(u, y + 1, z, 1.01, 0.14, 1.1, 0x85a854);
        for (let j = 0; j < 5; j++)
          b.box(
            x + j * 0.2,
            y + 1.12,
            0.41,
            0.068,
            0.17 + hash(x, j) * 0.21,
            0.082,
            j === 3 && n < 0.5 ? 0xffce73 : 0xafd553,
            0,
            n - 0.5,
          );
      }
      if (top && y < -1) b.box(u, y + 1, z, 1, 0.083, 1.06, 0x916078);
    }
}
export default class Deep extends BaseGame {
  setup() {
    this.s = create();
    this.b = new Batch(this.scene);
    this.cy = -0.39;
    this.cx = 0.5;
    this.rayAim = new T.Vector3();
    this.world({
      sky: 0x6a2f9f,
      horizon: 0xffad83,
      fog: 0xc36aaa,
      density: 0.011,
      sun: 0xffdec6,
      power: 2.33,
      fill: 1.55,
    });
    this.lamp = new T.PointLight(0xffcc79, 7, 6);
    this.fire = new T.PointLight(0xffaf58, 29, 8);
    this.fire.position.set(3.55, 1.65, 1.9);
    this.scene.add(this.lamp, this.fire);
    this.cursor = new T.LineSegments(
      new T.EdgesGeometry(new T.BoxGeometry(1.02, 1.02, 0.02)),
      new T.LineBasicMaterial({ color: 0xffe68d }),
    );
    this.scene.add(this.cursor);
    this.camera.fov = 27;
    this.camera.updateProjectionMatrix();
    this.camera.position.set(this.cx, this.cy, 35);
  }
  step(dt, i) {
    const p = this.rayAim.set(i.x, i.y, 0.5).unproject(this.camera);
    p.sub(this.camera.position).multiplyScalar(
      (0.75 - this.camera.position.z) / p.z,
    );
    p.add(this.camera.position);
    simulate(this.s, dt, {
      down: (k) => i.down(k),
      tap: (k) => i.tap(k),
      action: i.action,
      mx: p.x,
      my: p.y,
    });
    audio(this);
  }
  draw(dt) {
    const b = this.b,
      s = this.s,
      t = s.t,
      follow = 1 - Math.exp(-11 * (dt || 0.016));
    this.cx = Math.abs(s.x - this.cx) > 9 ? s.x : mix(this.cx, s.x, follow);
    this.cy =
      Math.abs(s.y - this.cy) > 7
        ? s.y - 0.39
        : mix(this.cy, s.y - 0.39, follow);
    this.camera.position.set(this.cx, this.cy, 35);
    this.camera.updateMatrixWorld();
    this.lamp.position.set(s.x + s.sign * 0.65, s.y + 1.44, 2.1);
    this.lamp.intensity = 16 + Math.sin(t * 8);
    this.scene.fog.density = this.cy < -6 ? 0.002 : 0.008;
    this.cursor.visible = !!s.hit && s.hit.ok;
    if (this.cursor.visible)
      this.cursor.position.set(s.hit.x + 0.5, s.hit.y + 0.5, 0.89);
    b.begin();
    if (this.cy > -10) backdrop(b, s);
    field(
      b,
      s,
      this.cx,
      this.cy,
      Math.min(49, Math.ceil(this.camera.aspect * 9 + 2)),
    );
    if (this.cy > -13 && Math.abs(this.cx) < 27) {
      for (const x of [-4.84, -2.14]) b.box(x, -2.5, -0.51, 0.19, 5, 0.3, wood);
      b.box(-3.48, -1.3, -0.48, 3.8, 0.19, 0.33, trim);
      lantern(b, -3, -1.91, -0.16, t);
      for (let j = 0; j < 14; j++)
        b.box(-3.5, -0.21 - j * 0.36, -0.18, 0.81, 0.104, 0.18, wood);
    }
    for (const [j, a] of s.vaults.entries())
      if (Math.abs(a.y - s.y) < 15 && Math.abs(a.x - s.x) < 30) {
        b.push(a.x, a.y, -0.64);
        for (let n = -2; n <= 2; n++) {
          b.box(n * 4, 4, 0, 0.42, 8, 0.35, shade);
          b.box(n * 4, 7.7, 0, 4, 0.39, 0.39, trim);
          lantern(b, n * 4, 6.6, 0.21, t);
        }
        b.put("ring", 0, 3.2, 0.09, 2.77, 2.77, 2.77, colors[j]);
        if (j >= s.stage && !s.boss) b.jewel(0, 2, 0.5, 1.8, t, colors[j]);
        b.pop();
      }
    for (const m of s.mobs) {
      b.push(m.x, m.y + 0.42 + Math.sin(t * 8) * 0.16, 0.85);
      b.orb(0, 0, 0, 0.49, 0x952454);
      for (const d of [-1, 1]) {
        b.orb(d * 0.18, 0.085, 0.45, 0.095, torch);
        b.put(
          "gem",
          d * 0.56,
          0.16,
          0,
          0.38,
          0.16,
          0.11,
          0xf25678,
          0,
          Math.sin(t * 16) * d,
        );
      }
      b.pop();
    }
    if (s.boss) {
      const q = s.boss,
        col = colors[s.stage];
      b.push(q.x, q.y, 0.73);
      b.orb(0, 0, 0, 1.19, 0x352440);
      b.orb(0, 0, 0.86, 0.61, q.mode === "tell" ? 0xff4036 : col);
      b.orb(0, 0, 1.38, 0.22, 0x311728);
      for (const a of [-1, 1]) {
        if (s.stage === 0)
          for (let k = 0; k < 4; k++)
            b.box(
              a * 1.6,
              -0.6 + k * 0.4,
              0,
              1.67,
              0.17,
              0.18,
              col,
              0,
              a * (k * 0.34 - 0.61),
            );
        if (s.stage === 1)
          b.put(
            "gem",
            a * 0.78,
            1.42,
            0.3,
            0.38,
            0.77,
            0.24,
            col,
            0,
            -a * 0.45,
          );
        if (s.stage === 2)
          b.put(
            "rock",
            a * 1.75,
            0.41,
            -0.49,
            1.22,
            1.98,
            0.3,
            col,
            0,
            -a * (0.88 + 0.34 * Math.sin(t * 7)),
          );
        if (s.stage === 3)
          b.put("ring", 0, 0, 0.2, 2.4, 1.4, 0.51, col, 0, t * a);
        if (s.stage === 4)
          b.box(0, 0, -0.3, 5, 0.45, 0.37, col, 0, t + a * Math.PI * 0.25);
      }
      for (let j = 0; j < 8 + s.stage * 2; j++) {
        b.push(0, 0, 0, 0, t * 1.5 + (j * tau) / (8 + s.stage * 2));
        b.put("gem", 0, 1.31, 0, 0.28, 0.69, 0.34, col);
        b.pop();
      }
      b.pop();
      if (q.mode === "tell") {
        const a = s.vaults[s.stage];
        if (q.pattern === "Floor wave")
          for (const dir of [-1, 1])
            b.box(
              a.x + 8 * dir,
              a.y + 0.6,
              1.3,
              1.9,
              0.12,
              0.12,
              0xff4c35,
              0,
              0,
              0,
              "lit",
            );
        else if (q.pattern === "Shard rain")
          for (let j = -3; j <= 3; j++)
            b.put(
              "gem",
              q.tx + j * 2.7,
              a.y + 7,
              1.3,
              0.19,
              0.61,
              0.12,
              col,
              0,
              0,
              0,
              "lit",
            );
        else if (q.pattern === "Inward spiral")
          b.put("ring", q.tx, q.ty, 1.5, 2, 2, 0.3, col, 0, 0, 0, "lit");
        else if (q.pattern === "Rush")
          for (let j = 0; j <= 10; j++)
            b.orb(
              mix(q.x, q.tx, j / 10),
              mix(q.y, q.ty, j / 10),
              1.6,
              0.086,
              0xff4c35,
            );
      }
    }
    for (const q of s.bolts) b.orb(q.x, q.y, 1, 0.22, 0xff5836);
    if (s.auto > 0.62)
      b.box(
        (s.alarm + 4) / 2,
        1.5,
        1,
        Math.abs(s.alarm - 4),
        0.075,
        0.1,
        0x7affff,
        0,
        0,
        0,
        "lit",
      );
    if (s.cool > 0.18) {
      const r = (0.47 - s.cool) * 19;
      b.put("ring", s.x, s.y + 0.75, 1, r, r, 0.5, 0xffd770, 0, 0, 0, "lit");
    }
    walker(b, s, "mine");
    b.push(
      s.x + s.sign * 0.4,
      s.y + 1,
      0.49,
      0,
      -s.sign * (0.6 + (s.load ? Math.sin(s.load * 12) * 0.88 : 0)),
    );
    b.box(0, 0.34, 0, 0.116, 0.95, 0.1, wood);
    b.box(0, 0.8, 0, 0.63, 0.24, 0.19, colors[s.pick - 1] || 0xb6adc7);
    b.pop();
    b.end();
    const boss = s.boss
      ? `<br>${s.vaults[s.stage].name} ${bar(s.boss.hp, s.boss.max)} ${s.boss.mode === "tell" ? s.boss.pattern + " !" : ""}`
      : "";
    const kit = s.guide
      ? `<div>${["Workshop", "Drill", "Watch lamp", "Braces", "Tonics"].map((a, j) => btn("forge" + (j + 1), j + 1 + " · " + a)).join("")}<br>Lamp: ${price(ward(s))} · Braces: 2 wood + 6 stone · Tonics: 1 copper + 1 wood<br>Red gas hurts · Aim within 4 tiles · R recalls or returns to your shaft</div>`
      : "";
    hud(
      this,
      `⛏ ${Math.max(0, -Math.floor(s.y))} m　 ♥ ${s.hp}　 Workshop ${s.base}%　 ${s.stage}/5 cores`,
      `${objective(s)}${boss}<br>Wood ${s.bag.wood}　Stone ${s.bag.stone}　${ores.map((k, j) => `<span style="color:#${colors[j].toString(16)}">◆ ${k} ${s.bag[k]}</span>`).join("　")}`,
      "A D move · W jump twice · E chop / awaken · LMB or F mine (S down) · RMB place · Space pulse · H heal ×" +
        s.bag.tonic +
        " · R lift · G crafting",
      kit + (s.load ? `<div>${bar(s.load, 1, "#52ffed")}</div>` : ""),
      "",
      "#8ffbe8",
    );
  }
}
