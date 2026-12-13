import * as T from "three";
import { rnd } from "./kernel.js";
export const PI = Math.PI,
  TAU = 2 * PI;
export function random(seed) {
  let state = { seed };
  return () => rnd(state);
}
function surface(n, fn) {
  const data = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      let [r, g, b, a = 255] = fn(x, y);
      data.set(
        [r, g, b, a].map((v) => Math.max(0, Math.min(255, v))),
        4 * (x + y * n),
      );
    }
  let t = new T.DataTexture(data, n, n);
  t.wrapS = t.wrapT = T.RepeatWrapping;
  t.magFilter = T.LinearFilter;
  t.minFilter = T.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}
export function ground(root, kind, r) {
  const random01 = random(718),
    mid = kind === "cyber",
    tile = kind === "hollow",
    ice = kind === "extraction",
    dust = kind === "dust";
  let tex = surface(256, (x, y) => {
    const a = random01(),
      v =
        Math.sin(0.0245437 * x + 2 * Math.cos(0.049087 * y)) +
        Math.sin(0.07363 * y + 1.5 * Math.cos(0.12272 * x)) +
        Math.sin(0.24544 * x + 2 * Math.cos(0.29452 * y)) * 0.65;
    let val = 168 + 16 * v + 62 * (a - 0.5);
    if (tile || mid) {
      const c = tile ? 32 : 64;
      val += ((Math.floor(x / c) + Math.floor(y / c)) % 2) * 18;
      if (x % c < 2 || y % c < 2) val *= 0.42;
      else if (x % c === 2 || y % c === 2) val += 30;
    } else if (ice || dust) {
      if (x % 64 < 6 && y % 10 > 2) val *= 0.68;
      val += 10 * Math.sin((x * TAU) / 64);
    } else if (a < 0.055) val *= 0.52;
    return [val, val, val];
  });
  tex.colorSpace = T.SRGBColorSpace;
  tex.repeat.setScalar((2 * r) / (tile ? 5 : mid ? 9 : 13));
  tex.anisotropy = 4;
  const colors = {
    cyber: 0x516579,
    hollow: 0x77917b,
    dino: 0xa98848,
    dust: 0xf7b36a,
    extraction: 0xf7fbff,
  };
  const m = new T.MeshStandardMaterial({
    color: colors[kind],
    map: tex,
    bumpMap: tex,
    bumpScale: mid ? 0.025 : 0.095,
    roughness: mid ? 0.24 : tile ? 0.55 : 0.97,
    metalness: mid ? 0.51 : 0.04,
  });
  const floor = new T.Mesh(new T.PlaneGeometry(2 * r, 2 * r), m);
  floor.rotation.x = -PI / 2;
  floor.receiveShadow = true;
  root.add(floor);
}
function blade() {
  const g = new T.BufferGeometry(),
    verts = [];
  for (let i = 0; i < 5; i++) {
    const t = i / 4,
      z = -t,
      y = Math.sin(t * PI) * 0.22;
    let w = 0.5 * Math.sin(Math.PI * (0.03 + 0.965 * t));
    verts.push(-w, y, z, 0, y + 0.045, z, w, y, z);
  }
  let idx = [];
  for (let j of [0, 1, 3, 4, 6, 7, 9, 10])
    idx.push(j, j + 1, j + 3, j + 1, j + 4, j + 3);
  g.setAttribute("position", new T.Float32BufferAttribute(verts, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
function geometry(shape) {
  switch (shape) {
    case "cube":
      return new T.BoxGeometry();
    case "cyl":
      return new T.CylinderGeometry(0.5, 0.5, 1, 10);
    case "spire":
      return new T.ConeGeometry(0.5, 1, 7);
    case "rock":
      return new T.DodecahedronGeometry(0.5);
    case "orb":
      return new T.SphereGeometry(0.5, 10, 7);
    case "leaf":
      return blade();
    case "ring":
      return new T.TorusGeometry(0.5, 0.026, 6, 40);
    case "flat":
      return new T.PlaneGeometry();
  }
}
function material(mode, kind) {
  if (mode === "lit")
    return new T.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  if (mode === "shadow" || mode === "glow") {
    let map = surface(64, (x, y) => [
      255,
      255,
      255,
      255 *
        Math.max(0, 1 - Math.hypot(x - 32, y - 32) / 32) **
          (mode === "glow" ? 2 : 1.15),
    ]);
    return new T.MeshBasicMaterial({
      map,
      transparent: true,
      opacity: mode === "glow" ? 0.82 : 0.74,
      side: T.DoubleSide,
      depthWrite: false,
      blending: mode === "glow" ? T.AdditiveBlending : T.NormalBlending,
    });
  }
  if (mode === "plant")
    return new T.MeshLambertMaterial({ side: T.DoubleSide });
  if (mode === "stone") return new T.MeshLambertMaterial({ flatShading: true });
  const steel = kind === "cyber" || kind === "extraction",
    r = random(101);
  let mat = new T.MeshStandardMaterial({
    roughness: steel ? 0.54 : 0.83,
    metalness: steel ? 0.25 : 0.02,
  });
  if (mode === "grain") {
    let tex = surface(128, (x, y) => {
      let v =
        218 +
        42 * (r() - 0.5) +
        15 * Math.sin(0.2454 * x + Math.sin(0.2945 * y)) +
        12 * Math.sin(0.14726 * y);
      if (kind === "hollow" && y < 55) v *= 0.54;
      if (r() < 0.015) v *= 0.5;
      return [v, v, v];
    });
    tex.colorSpace = T.SRGBColorSpace;
    mat.map = tex;
    mat.bumpMap = tex;
    mat.bumpScale = 0.04;
  }
  return mat;
}
// Instances are grouped by shape and shading. Matrix stacks can describe animated limbs without scene churn.
export class Batch {
  constructor(root, kind, live = false) {
    this.root = root;
    this.kind = kind;
    this.live = live;
    this.groups = new Map();
    this.materials = new Map();
    this.geos = new Map();
    this.transform = new T.Matrix4();
    this.temp = new T.Object3D();
    this.reset();
  }
  reset() {
    for (let q of this.groups.values()) q.n = 0;
    this.transform.identity();
  }
  local(x, y, z, ry = 0, rx = 0, rz = 0, w = 1, h = 1, d = 1) {
    let t = this.temp;
    t.position.set(x, y, z);
    t.rotation.set(rx, ry, rz, "YXZ");
    t.scale.set(w, h, d);
    t.updateMatrix();
    return t.matrix;
  }
  at(x, y, z, ry, fn, scale = 1, rx = 0, rz = 0) {
    const prev = this.transform;
    this.transform = prev
      .clone()
      .multiply(this.local(x, y, z, ry, rx, rz, scale, scale, scale));
    fn();
    this.transform = prev;
  }
  put(shape, mode, c, x, y, z, w, h, d, ry, rx, rz) {
    let id = shape + mode,
      q = this.groups.get(id);
    if (!q) {
      q = { shape, mode, n: 0, matrices: [], colors: [] };
      this.groups.set(id, q);
    }
    const j = q.n++;
    (q.matrices[j] ??= new T.Matrix4()).multiplyMatrices(
      this.transform,
      this.local(x, y, z, ry, rx, rz, w, h, d),
    );
    const color = (q.colors[j] ??= new T.Color()).set(c);
    if (mode === "lit") color.multiplyScalar(1.7);
  }
  box(c, x, y, z, w, h, d, ry = 0, rx = 0, rz = 0, mode = "solid") {
    this.put("cube", mode, c, x, y, z, w, h, d, ry, rx, rz);
  }
  neon(c, ...args) {
    this.put("cube", "lit", c, ...args);
  }
  cyl(c, ...args) {
    this.put("cyl", "solid", c, ...args);
  }
  peak(c, ...args) {
    this.put("spire", "stone", c, ...args);
  }
  rock(c, ...args) {
    this.put("rock", "stone", c, ...args);
  }
  orb(c, ...args) {
    this.put("orb", "solid", c, ...args);
  }
  leaf(c, x, y, z, w, d, ry, rx) {
    this.put("leaf", "plant", c, x, y, z, w, d, d, ry, rx);
  }
  ring(c, x, y, z, w, ry = 0, rx = 0) {
    this.put("ring", "lit", c, x, y, z, w, w, w, ry, rx);
  }
  ao(x, z, w, d, ry = 0) {
    this.put("flat", "shadow", 0x090d1c, x, 0.024, z, w, d, 1, ry, -PI / 2);
  }
  glow(c, x, y, z, w, h, ry = 0, rx = 0) {
    this.put("flat", "glow", c, x, y, z, w, h, 1, ry, rx);
  }
  flush() {
    for (let q of this.groups.values()) {
      if (q.n && (!q.mesh || q.mesh.instanceMatrix.count < q.n)) {
        if (q.mesh) {
          q.mesh.removeFromParent();
          q.mesh.dispose();
        }
        if (!this.geos.has(q.shape)) this.geos.set(q.shape, geometry(q.shape));
        if (!this.materials.has(q.mode))
          this.materials.set(q.mode, material(q.mode, this.kind));
        let mesh = (q.mesh = new T.InstancedMesh(
          this.geos.get(q.shape),
          this.materials.get(q.mode),
          this.live ? Math.max(48, q.n * 2) : q.n,
        ));
        this.root.add(mesh);
        mesh.frustumCulled = false;
        mesh.castShadow = mesh.receiveShadow =
          !["lit", "shadow", "glow"].includes(q.mode) && this.kind !== "hollow";
        if (q.mode === "glow") mesh.renderOrder = 3;
      }
      if (!q.mesh) continue;
      q.mesh.count = q.n;
      for (let j = 0; j < q.n; j++) {
        q.mesh.setMatrixAt(j, q.matrices[j]);
        q.mesh.setColorAt(j, q.colors[j]);
      }
      if (q.n) {
        q.mesh.instanceMatrix.needsUpdate = true;
        q.mesh.instanceColor.needsUpdate = true;
      }
    }
  }
}
export function sign(root, text, x, y, z, width, height, ink, bg, ry = 0) {
  if (typeof document === "undefined") return;
  let canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 128;
  let ctx = canvas.getContext("2d");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, 512, 128);
  ctx.strokeStyle = ctx.fillStyle = ink;
  ctx.lineWidth = 4;
  ctx.strokeRect(6, 6, 500, 116);
  ctx.font = "bold 86px monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 256, 69, 470);
  let tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  let mesh = new T.Mesh(
    new T.PlaneGeometry(width, height),
    new T.MeshBasicMaterial({ map: tex, side: T.DoubleSide }),
  );
  mesh.position.set(x, y, z);
  mesh.rotation.y = ry;
  root.add(mesh);
}
