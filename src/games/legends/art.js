import * as T from "three";
import { random, clamp } from "./math.js";

// A stamp holds world transforms and instance tints. Landscape stamps are
// baked once per district; moving actors rewrite only a small dynamic batch.
const pi = Math.PI,
  tau = 2 * pi;
function wash() {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const ctx = c.getContext("2d"),
    g = ctx.createRadialGradient(32, 32, 1, 32, 32, 32);
  g.addColorStop(0, "#ffffffff");
  g.addColorStop(0.52, "#ffffffaa");
  g.addColorStop(1, "#ffffff00");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  return new T.CanvasTexture(c);
}
export class Art {
  constructor(game) {
    this.g = game;
    this.tile = new Map();
    this.land = new Map();
    this.obj = new T.Object3D();
    this.tint = new T.Color();
    this.dynamic = false;
    const shade = wash(),
      flat = new T.MeshStandardMaterial({ flatShading: true, roughness: 0.82 }),
      light = new T.MeshBasicMaterial({ toneMapped: false }),
      shadow = new T.MeshBasicMaterial({
        map: shade,
        transparent: true,
        opacity: 0.63,
        depthWrite: false,
      }),
      glow = new T.MeshBasicMaterial({
        map: shade,
        transparent: true,
        blending: T.AdditiveBlending,
        opacity: 0.5,
        depthWrite: false,
        toneMapped: false,
      });
    this.material = { light, shadow, flat, glow };
    this.geo = {
      box: new T.BoxGeometry(),
      stone: new T.DodecahedronGeometry(1),
      cone: new T.ConeGeometry(1, 1, 8),
      cap: new T.CylinderGeometry(0.68, 1, 1, 8),
      disk: new T.CylinderGeometry(1, 1, 1, 12),
      gem: new T.OctahedronGeometry(1),
      plane: new T.PlaneGeometry(2, 2).rotateX(-pi / 2),
      ring: new T.RingGeometry(0.94, 1, 48).rotateX(-pi / 2),
    };
    this.origin();
    this.yaw = 0;
  }
  origin(x = 0, z = 0, a = 0, k = 1, y = 0) {
    this.ox = x;
    this.oz = z;
    this.oy = y;
    this.a = a;
    this.c = Math.cos(a) * k;
    this.s = Math.sin(a) * k;
    this.k = k;
  }
  clear() {
    for (const m of this.land.values()) {
      m.removeFromParent();
      m.dispose();
    }
    this.land.clear();
    this.dynamic = false;
    this.origin();
  }
  begin() {
    this.origin();
    this.dynamic = true;
    for (const m of this.tile.values()) m.count = 0;
  }
  end() {
    const set = this.dynamic ? this.tile : this.land;
    for (const m of set.values()) {
      m.visible = m.count > 0;
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
      if (!this.dynamic) m.computeBoundingSphere();
    }
  }
  add(g, color, x, y, z, w, h, d, ry = 0, rx = 0, rz = 0, mat = "flat") {
    const o = this.obj,
      X = this.ox + x * this.c + z * this.s,
      Z = this.oz + z * this.c - x * this.s,
      k = this.k;
    const key =
        g +
        mat +
        (this.dynamic ? "" : `${Math.floor(X / 24)},${Math.floor(Z / 24)}`),
      set = this.dynamic ? this.tile : this.land;
    let m = set.get(key);
    if (!m || m.count === m.instanceMatrix.count) {
      const n = new T.InstancedMesh(
        this.geo[g],
        this.material[mat],
        m ? m.count * 2 : 64,
      );
      n.count = 0;
      n.frustumCulled = !this.dynamic;
      n.castShadow = n.receiveShadow = mat === "flat";
      if (this.dynamic) n.instanceMatrix.setUsage(T.DynamicDrawUsage);
      if (m) {
        n.instanceMatrix.array.set(m.instanceMatrix.array);
        n.setColorAt(0, this.tint);
        n.instanceColor.array.set(m.instanceColor.array);
        n.count = m.count;
        m.removeFromParent();
        m.dispose();
      }
      this.g.scene.add(n);
      set.set(key, n);
      m = n;
    }
    o.position.set(X, this.oy + k * y, Z);
    o.rotation.set(rx, ry + this.a, rz, "YXZ");
    o.scale.set(k * w, k * h, k * d);
    o.updateMatrix();
    m.setMatrixAt(m.count, o.matrix);
    m.setColorAt(m.count++, this.tint.set(color));
  }
  box(c, x, y, z, w, h, d, a = 0, rx = 0, rz = 0, l = false) {
    this.add("box", c, x, y, z, w, h, d, a, rx, rz, l ? "light" : "flat");
  }
  disk(c, x, y, z, r, h, mode = "disk", l = false) {
    this.add(mode, c, x, y, z, r, h, r, 0, 0, 0, l ? "light" : "flat");
  }
  rock(c, x, y, z, r, h = r, d = r, a = 0) {
    this.add("stone", c, x, y, z, r, h, d, a);
  }
  gem(c, x, y, z, r, h, a = 0, l = false) {
    this.add("gem", c, x, y, z, r, h, r, a, 0, 0, l ? "light" : "flat");
  }
  shadow(x, z, r, d = r, y = 0.075) {
    this.add("plane", 0x17142a, x, y, z, r, 1, d, 0, 0, 0, "shadow");
  }
  glow(c, x, y, z, r, vertical = false) {
    this.add(
      "plane",
      c,
      x,
      y,
      z,
      r,
      1,
      r,
      vertical ? this.yaw - this.a : 0,
      vertical ? 1.05 : 0,
      0,
      "glow",
    );
  }
  ring(c, x, z, r, y = 0.12) {
    this.add("ring", c, x, y, z, r, 1, r, 0, 0, 0, "light");
  }
  bar(a, y, w, c) {
    this.origin(a.x, a.z, this.yaw);
    const n = clamp(a.hp / a.max, 0, 1) * w;
    this.box(0x161522, 0, y, 0, w + 0.09, 0.15, 0.07, 0, 0, 0, true);
    if (n > 0)
      this.box(
        c,
        (n - w) * 0.5,
        y + 0.055,
        0.038,
        n,
        0.09,
        0.07,
        0,
        0,
        0,
        true,
      );
    this.origin();
  }
  camera(at, height, yaw = 0.4, pitch = 0.84) {
    const c = this.g.camera,
      sun = this.g.sun;
    this.yaw = yaw;
    // Follow the district without changing inspector sun angles.
    if (!this.lightAnchor) {
      sun.position.set(-14, 21, 8);
      this.lightAnchor = true;
    }
    sun.position.sub(sun.target.position);
    sun.target.position.set(Math.round(at.x), 0, Math.round(at.z));
    sun.position.add(sun.target.position);
    const d = height / Math.tan(pitch);
    c.position.set(at.x + Math.sin(yaw) * d, height, at.z + Math.cos(yaw) * d);
    c.lookAt(at.x, 0, at.z);
    c.updateMatrixWorld();
  }
  effects(s) {
    this.origin();
    for (const f of s.fx) {
      const q = 1 - f.life / f.time,
        c = f.color;
      if (f.b) {
        const x = f.x + (f.b.x - f.x) * q,
          z = f.z + (f.b.z - f.z) * q,
          y = 0.75 + Math.sin(q * pi) * 0.48;
        this.gem(c, x, y, z, f.r, 0.19, 0, true);
        this.glow(c, x, y, z, 0.77, true);
        continue;
      }
      const r = f.r * (1 - (1 - q) ** 3);
      this.ring(c, f.x, f.z, r);
      if (q < 0.5) this.glow(c, f.x, 0.12, f.z, r * 1.35);
      for (let j = 0; j < 10; j++) {
        const a = j * 0.628 + q;
        this.gem(
          c,
          f.x + r * Math.sin(a),
          0.18 + Math.sin(q * pi) * (1 + (j % 3) * 0.45),
          f.z + r * Math.cos(a),
          0.12 * (1 - q),
          0.23 * (1 - q),
          0,
          true,
        );
      }
    }
  }
  motes(s, at, c, r = 12) {
    this.origin();
    const rand = random(72);
    for (let j = 0; j < 90; j++) {
      const x = Math.floor(at.x / r) * r + (rand() - 0.35) * r * 3,
        z = Math.floor(at.z / r) * r + (rand() - 0.35) * r * 3;
      this.gem(
        c,
        x + Math.sin(s.t + j),
        0.4 + ((rand() * 6 + 0.42 * s.t) % 5),
        z,
        0.035,
        0.045,
        0,
        true,
      );
    }
  }
}
export function sound(g, sim, dt, i, ...args) {
  sim(g.s, dt, i, ...args);
  for (const n of g.s.events) {
    if (n.startsWith("say:")) g.audio.say(n.slice(4));
    else g.audio.sfx(n);
  }
}
export function tree(p, x, z, k, r, autumn = false) {
  p.origin(x, z, r() * tau, k);
  p.shadow(0, 0, 1.8);
  p.disk(0x633d30, 0, 1, 0, 0.26, 2, "cap");
  const colors = autumn
    ? [0xab3e20, 0xec6a22, 0xffa623, 0xffd653]
    : [0x115c52, 0x208466, 0x57ac62, 0x86c85c];
  for (let j = 0; j < 6; j++) {
    const a = j * 2.39,
      d = j === 5 ? 0 : 0.73,
      w = 0.74 + r() * 0.6;
    p.rock(
      colors[Math.floor(j * 0.6)],
      Math.sin(a) * d,
      1.5 + j * 0.23,
      Math.cos(a) * d,
      w,
      w * 0.88,
      w,
      a,
    );
  }
  p.rock(colors[3], 0, 3.2, 0, 0.7, 0.53, 0.78);
  p.origin();
}
export function flowers(p, x, z, r, col) {
  p.shadow(x, z, 0.58);
  for (let j = 0; j < 6; j++) {
    const X = x + r() * 0.9 - 0.45,
      Z = z + r() * 0.9 - 0.45,
      h = 0.2 + r() * 0.3;
    p.add(
      "gem",
      j % 2 ? 0x65a743 : 0xa1c74c,
      X,
      h * 0.5,
      Z,
      0.09,
      h * 0.66,
      0.08,
      0,
      r() - 0.5,
      r() - 0.5,
    );
    if (j % 2) p.rock(col, X, h, Z, 0.1, 0.09, 0.13);
  }
}
export function actor(p, a, t, cloth, k = 1, kind = "mage", trim = 0xffcf61) {
  const dark = 0x291e34,
    fiend = kind === "fiend" || kind === "lord",
    villager = kind === "folk",
    wizard = kind === "wizard",
    big = kind === "lord",
    mage = kind === "mage" || wizard;
  const phase = (a.walk || 0) * 4.5,
    step = a.moving ? Math.sin(phase) : 0,
    bob = 0.027 * Math.sin(t * 3 + a.x) + Math.abs(step) * 0.083,
    lunge = (a.hit || 0) * 1.3;
  p.origin(a.x, a.z, a.angle || 0, k);
  p.shadow(0, 0, 0.83, 0.66);
  for (const sign of [-1, 1]) {
    p.box(
      dark,
      0.16 * sign,
      0.2 + Math.max(0, step * sign) * 0.14,
      0.24 * sign * step,
      0.22,
      0.33,
      0.32,
    );
    p.rock(
      fiend ? cloth : trim,
      0.35 * sign,
      0.88 + bob,
      0.02,
      0.22,
      0.19,
      0.22,
    );
    p.box(
      cloth,
      0.4 * sign,
      0.68 + bob,
      0.03 + lunge,
      0.21,
      0.42,
      0.23,
      0,
      -0.37 + step * sign * 0.34,
    );
    p.rock(
      fiend ? trim : 0xf9bd93,
      0.41 * sign,
      0.51 + bob,
      0.17 + lunge,
      0.12,
    );
  }
  p.disk(cloth, 0, 0.65 + bob, 0, fiend ? 0.38 : 0.44, 0.78, "cap");
  p.disk(trim, 0, 0.68 + bob, 0, 0.377, 0.09);
  if (!fiend && !villager)
    p.box(
      cloth,
      0,
      0.67 + bob,
      -0.33,
      0.75,
      0.93,
      0.12,
      0,
      0.25 + 0.12 * Math.sin(phase + t),
    );
  p.rock(cloth, 0, 1.27 + bob, 0, 0.47, 0.47, 0.46);
  p.rock(villager ? 0xffbe87 : dark, 0, 1.23 + bob, 0.22, 0.37, 0.31, 0.3);
  for (const sign of [-1, 1])
    p.box(
      villager ? dark : fiend ? 0xff5746 : 0x96ffff,
      0.13 * sign,
      1.27 + bob,
      0.493,
      0.071,
      0.093,
      0.05,
      0,
      0,
      0,
      true,
    );
  if (fiend) {
    for (const d of [-1, 1]) {
      p.add(
        "cone",
        trim,
        0.4 * d,
        1.64 + bob,
        0,
        0.125,
        big ? 0.98 : 0.58,
        0.125,
        0,
        -0.38,
        -0.53 * d,
      );
      if (big)
        p.add(
          "gem",
          cloth,
          0.79 * d,
          1.14,
          -0.38,
          0.33,
          0.84,
          0.22,
          0,
          -0.34,
          -0.6 * d,
        );
    }
  } else if (wizard || villager) {
    p.disk(cloth, 0, 1.54 + bob, 0, wizard ? 0.66 : 0.51, 0.095);
    p.disk(
      cloth,
      0,
      1.57 + bob + (wizard ? 0.39 : 0.12),
      0,
      0.41,
      wizard ? 0.88 : 0.26,
      wizard ? "cone" : "cap",
    );
    p.disk(trim, 0, 1.62 + bob, 0, 0.42, 0.09);
  } else {
    p.disk(trim, 0, 1.42 + bob, 0, 0.439, 0.075);
    p.gem(trim, 0, 1.52 + bob, 0.39, 0.09, 0.16);
  }
  if (mage) {
    const x = -0.53,
      z = 0.28 + lunge;
    p.disk(0x693e33, x, 0.91, z, 0.045, 1.61);
    p.disk(trim, x, 1.7, z, 0.14, 0.12);
    p.gem(0x88ffff, x, 1.95, z, 0.135, 0.25, t, true);
    p.glow(0x28cfff, x, 1.96, z, 0.45, true);
  }
  p.origin();
}
