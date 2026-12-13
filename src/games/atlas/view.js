import * as T from "three";
import { hash, clamp, tau } from "./math.js";

const geometry = {
  box: () => new T.BoxGeometry(),
  cyl: () => new T.CylinderGeometry(1, 1, 1, 24),
  cone: () => new T.ConeGeometry(1, 1, 8),
  sphere: () => new T.IcosahedronGeometry(1, 1),
  rock: () => new T.DodecahedronGeometry(1),
  gem: () => new T.OctahedronGeometry(1),
  ring: () => new T.TorusGeometry(1, 0.052, 5, 32),
  tri: () => new T.ConeGeometry(1, 1, 3),
};
// One growing pool per shape and surface. Positions and instance colours share a single upload per frame.
export class Batch {
  constructor(scene) {
    this.scene = scene;
    this.pools = {};
    this.d = new T.Object3D();
    this.col = new T.Color();
    this.stack = [];
    this.depth = 0;
  }
  begin() {
    for (const p of Object.values(this.pools)) p.count = 0;
    this.depth = 0;
  }
  end() {
    for (const p of Object.values(this.pools)) {
      p.visible = !!p.count;
      if (!p.visible) continue;
      for (const [a, n] of [
        [p.instanceColor, 3],
        [p.instanceMatrix, 16],
      ]) {
        a.clearUpdateRanges();
        a.addUpdateRange(0, p.count * n);
        a.needsUpdate = true;
      }
    }
  }
  matrix(x, y, z, a, b, c, ry, rz, rx) {
    const d = this.d;
    d.position.set(x, y, z);
    d.rotation.set(rx, ry, rz, "YXZ");
    d.scale.set(a, b, c);
    d.updateMatrix();
    if (this.depth) d.matrix.premultiply(this.stack[this.depth - 1]);
    return d.matrix;
  }
  push(x, y, z, ry = 0, rz = 0, rx = 0, k = 1) {
    const m = this.matrix(x, y, z, k, k, k, ry, rz, rx);
    (this.stack[this.depth] ??= new T.Matrix4()).copy(m);
    this.depth++;
  }
  pop() {
    this.depth--;
  }
  put(shape, x, y, z, w, h, d, c, ry = 0, rz = 0, rx = 0, finish = "") {
    const key = shape + finish;
    let pool = this.pools[key];
    if (!pool || pool.count === pool.instanceMatrix.count) {
      const mat =
        pool?.material ??
        (finish === "lit"
          ? new T.MeshBasicMaterial({ toneMapped: false })
          : finish === "metal"
            ? new T.MeshStandardMaterial({ roughness: 0.36, metalness: 0.28 })
            : new T.MeshLambertMaterial({ flatShading: true }));
      const p = new T.InstancedMesh(
        pool?.geometry ?? geometry[shape](),
        mat,
        pool ? pool.count * 2 : 128,
      );
      p.frustumCulled = false;
      p.instanceMatrix.setUsage(T.DynamicDrawUsage);
      p.count = pool?.count ?? 0;
      p.setColorAt(0, this.col);
      p.instanceColor.setUsage(T.DynamicDrawUsage);
      if (pool) {
        p.instanceMatrix.array.set(pool.instanceMatrix.array);
        p.instanceColor.array.set(pool.instanceColor.array);
        pool.removeFromParent();
        pool.dispose();
      }
      this.scene.add(p);
      pool = this.pools[key] = p;
    }
    pool.setMatrixAt(pool.count, this.matrix(x, y, z, w, h, d, ry, rz, rx));
    pool.setColorAt(pool.count++, this.col.set(c));
  }
  box(...args) {
    this.put("box", ...args);
  }
  cyl(x, y, z, r, h, c, finish = "") {
    this.put("cyl", x, y, z, r, h, r, c, 0, 0, 0, finish);
  }
  orb(x, y, z, r, c) {
    this.put("sphere", x, y, z, r, r, r, c);
  }
  jewel(x, y, z, k, t, col = 0xffc33e) {
    this.put(
      "gem",
      x,
      y,
      z,
      0.32 * k,
      0.55 * k,
      0.32 * k,
      col,
      t,
      0,
      0,
      "metal",
    );
    this.put(
      "ring",
      x,
      y,
      z,
      0.42 * k,
      0.42 * k,
      0.42 * k,
      0xfff493,
      t,
      0.55,
      0,
      "lit",
    );
    this.put(
      "gem",
      x + 0.27 * k,
      y + 0.34 * k,
      z,
      0.06 * k,
      0.14 * k,
      0.06 * k,
      0xfffddc,
      t,
      0,
      0,
      "lit",
    );
  }
}
export function walker(b, s, style) {
  const sky = style === "sky",
    mine = style === "mine",
    hat = sky ? 0x0cc1d1 : mine ? 0xffab29 : 0x492c30,
    shoe = 0x342339,
    scarf = 0xe43032;
  const bob = s.walking ? Math.sin(s.pace) : 0,
    t = s.t,
    flying = s.glide || (sky && s.on < 0);
  b.push(s.x, s.y + Math.abs(bob) * 0.07, s.z, s.face, 0, 0, mine ? 0.86 : 1);
  for (const a of [-1, 1]) {
    b.push(0.16 * a, 0.57, 0, 0, 0, a * bob * 0.74 + (flying ? 0.48 * a : 0));
    b.box(0, -0.21, 0, 0.2, 0.39, 0.2, 0x243b51);
    b.box(0, -0.44, -0.055, 0.23, 0.22, 0.33, shoe);
    b.box(0, -0.33, 0, 0.23, 0.065, 0.23, 0xcb7941);
    b.pop();
    b.push(0.315 * a, 1.04, 0, 0, a * (flying ? 1.38 : 0.16), -a * bob * 0.77);
    b.box(0, -0.18, 0, 0.19, 0.39, 0.21, sky ? 0xeee1c6 : hat);
    b.orb(0, -0.4, 0, 0.125, shoe);
    b.pop();
  }
  b.cyl(0, 0.82, 0, 0.31, 0.57, mine ? 0x416677 : sky ? 0xf9eed1 : 0x9d3540);
  b.cyl(0, 0.68, 0, 0.32, 0.1, shoe);
  b.orb(0, 1.38, 0, 0.358, sky ? 0x183458 : 0xf2aa6b);
  b.cyl(0, 1.16, 0, 0.355, 0.17, scarf);
  b.put("sphere", 0, 1.55, 0, 0.405, 0.316, 0.399, hat);
  b.cyl(0, 1.51, -0.08, 0.42, 0.074, hat);
  for (const a of [-1, 1])
    b.put(
      "sphere",
      a * 0.13,
      1.36,
      -0.334,
      0.049,
      0.075,
      0.035,
      sky ? 0x89ffff : shoe,
      0,
      0,
      0,
      "lit",
    );
  if (mine || sky) {
    b.orb(0, 1.54, -0.424, 0.134, shoe);
    b.put(
      "sphere",
      0,
      1.54,
      -0.507,
      0.103,
      0.105,
      0.07,
      0xfffa99,
      0,
      0,
      0,
      "lit",
    );
  }
  if (sky) {
    b.orb(0, 1.88, 0, 0.08, 0xffcc34);
    b.cyl(0, 1.94, 0, 0.025, 0.17, shoe);
    b.box(0, 2.035, 0, 0.56, 0.035, 0.075, 0xffd854, t * 10);
  }
  if (!sky) {
    b.box(0, 0.95, 0.32, 0.57, 0.63, 0.3, mine ? 0x9d4f2e : 0xf2c488);
    b.box(0, 1.21, 0.36, 0.61, 0.17, 0.32, 0xffdb9c);
    for (const a of [-1, 1]) {
      b.box(0.18 * a, 0.94, 0.49, 0.063, 0.62, 0.053, 0x63322c);
      b.box(0.18 * a, 1.08, 0.53, 0.085, 0.09, 0.033, 0xffc14c);
    }
  }
  if (!mine)
    for (let j = 0; j < 10; j++) {
      const q = j * 0.1,
        flap = Math.sin(t * 7 - j * 0.6) * q;
      b.box(
        sky ? -0.92 * q - 0.23 : -0.24 * q,
        1.15 - (sky ? 0.12 : 0.64) * q + flap * 0.09,
        0.24 + q * (flying ? 1.35 : sky ? 0.68 : 0.48),
        sky ? 0.35 : 0.69 + q * 0.24,
        sky ? 0.245 : 0.14,
        0.16,
        j === 8 ? 0xffad39 : scarf,
        sky ? 0.47 : flap * 0.2,
        0.2 * flap,
        sky ? 0 : -0.54,
      );
    }
  b.pop();
}
export function audio(g) {
  for (const e of g.s.events) g.audio.sfx(e);
  g.s.events.length = 0;
}
export const bar = (n, max, color = "#ff785f") =>
  `<span style="display:inline-block;width:90px;background:#121826;border:1px solid #fff4;vertical-align:middle"><i style="display:block;width:${clamp(Math.round((100 * n) / max), 0, 100)}%;height:7px;background:${color}"></i></span>`;
export const btn = (id, label) =>
  `<button data-action="${id}" style="background:#152239e8;color:ivory;border:1px solid #ffdc8a80;padding:7px 10px;font:inherit;border-radius:4px;cursor:pointer;pointer-events:auto">${label}</button>`;
export function hud(
  g,
  title,
  stats,
  hint,
  bottom = "",
  overlay = "",
  color = "#ffe78b",
) {
  const s = g.s;
  g.ui(`<div style="position:absolute;inset:0;font:600 clamp(12px,1.12vw,16px)/1.44 system-ui;color:#fff9e9;text-shadow:0 1px 3px #10162c;${s.inv > 0.7 ? "box-shadow:inset 0 0 65px #ff5f4677" : ""}">
 <div style="position:absolute;top:2.5%;left:2%;max-width:calc(97% - 194px);padding:8px 18px 9px 13px;background:linear-gradient(95deg,#0f1b30df,#101b31a6);border-left:3px solid ${color};border-radius:1px 8px 8px 1px"><div style="letter-spacing:.11em;text-transform:uppercase;font-size:.86em;color:${color}">${title}</div>${stats}</div>
 ${overlay}
 <div style="position:absolute;bottom:2.6%;left:2%;right:2%;text-align:center">
 ${s.notice > 0 ? `<div style="margin-bottom:14px"><span style="padding:7px 16px;border-radius:20px;background:#121c33db;color:${color}">${s.msg}</span></div>` : ""}
 ${bottom}<div style="margin-top:7px;display:inline-block;padding:6px 15px;background:#0f172dd9;border-radius:5px;font-size:.88em">${hint}</div></div></div>`);
}
export function cloudBank(b, t, base = 0) {
  for (let j = 0; j < 96; j++) {
    const a = j * 2.4,
      r = 22 + hash(j) * 100,
      x = Math.sin(a) * r + Math.sin(0.034 * t + j) * 4,
      y = base - 18 + hash(j, 3) * 13,
      z = Math.cos(a) * r;
    for (let k = 0; k < 5; k++) {
      const h = hash(j, k) * 6 + 2;
      b.put(
        "sphere",
        x + (k - 2) * 4,
        y + Math.sin(k * 0.8) * 3,
        z,
        7,
        h,
        7,
        k === 0 ? 0xc1def6 : 0xfff9ec,
      );
    }
  }
}
