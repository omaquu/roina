import * as T from "three";
import { PITCH } from "../../../engine/sand/store.js";
import { sand, flank, bench, rise, crown } from "./sim.js";
import { shoulderX, shoulderZ, shoulderDot } from "./shoulders.js";

// A single sheet, no overlapping skirt, decal, or cracks at LOD boundaries.
// Densest over the walker. Each spacing band snaps to the world lattice.
const bands = [
  [1, 96],
  [2, 16],
  [4, 12],
  [8, 8],
  [16, 8],
  [32, 12],
  [64, 16],
  [128, 18],
  [256, 18],
];
const mid = bands.reduce((a, b) => a + b[1], 0),
  N = 2 * mid + 1;
const center = (x) => 32 * Math.round(x / (PITCH * 32));
function axis(out, origin) {
  out[mid] = origin;
  for (const sign of [-1, 1]) {
    let p = origin,
      k = mid;
    for (const [step, count] of bands) {
      // First point strictly beyond the preceding band's edge, including x<0.
      p = sign * Math.floor((sign * p) / step) * step;
      for (let j = 0; j < count; j++) out[(k += sign)] = p += sign * step;
    }
  }
}
function attribute(geo, key, size) {
  const a = new T.BufferAttribute(
    new Float32Array(N * N * size),
    size,
  ).setUsage(T.DynamicDrawUsage);
  geo.setAttribute(key, a);
  return a;
}
function upload(a, lo, hi) {
  // One contiguous run also covers adjacent normals for the interleaved rows.
  if (!lo && hi === N - 1) a.clearUpdateRanges();
  a.addUpdateRange(lo * N * a.itemSize, (hi - lo + 1) * N * a.itemSize);
  a.needsUpdate = true;
}
export class DuneGround {
  xs = new Int32Array(N);
  zs = new Int32Array(N);
  waves = new Float64Array(8 * N);
  flanks = new Float64Array(6 * N);
  row = new Float64Array(6);
  constructor(store, material) {
    this.store = store;
    const geo = new T.BufferGeometry();
    const idx = new Uint32Array(6 * (N - 1) ** 2);
    for (let j = 0, p = 0; j < N - 1; j++)
      for (let i = 0; i < N - 1; i++) {
        const k = i + j * N;
        idx[p++] = k;
        idx[p++] = k + 1;
        idx[p++] = k + N;
        idx[p++] = k + N;
        idx[p++] = k + 1;
        idx[p++] = k + 1 + N;
      }
    geo.setIndex(new T.BufferAttribute(idx, 1));
    this.position = attribute(geo, "position", 3);
    this.normal = attribute(geo, "normal", 3);
    this.displacement = attribute(geo, "displacementMM", 1);
    geo.boundingSphere = new T.Sphere(new T.Vector3(), 540);
    this.mesh = new T.Mesh(geo, material);
    this.mesh.name = "World-locked sand";
    this.mesh.receiveShadow = this.mesh.castShadow = true;
  }
  follow(x, z, level, physical = true) {
    const cx = center(x),
      cz = center(z);
    const { xs, zs, store, position, normal, displacement, mesh } = this;
    const full =
      this.level !== level ||
      this.x !== cx ||
      this.z !== cz ||
      this.physical !== physical;
    if (!full && !store.dirty) return false;
    let a = 0,
      b = N - 1,
      c = 0,
      d = N - 1;
    if (full) {
      this.x = cx;
      this.z = cz;
      this.level = level;
      this.physical = physical;
      axis(xs, cx);
      axis(zs, cz);
      // Separate sin(a+b) and cos(b-a) along each axis. A recenter now
      // evaluates trigonometry per row and column rather than per vertex.
      // Keep tests against the scalar simulation sampler in every realm.
      for (let i = 0; i < N; i++) {
        const x = xs[i] * PITCH,
          p = 8 * i;
        this.waves[p] = 6 * Math.sin(x * 0.036);
        this.waves[p + 1] = 6 * Math.cos(x * 0.036);
        this.waves[p + 2] = 3.6 * Math.cos(x * 0.022);
        this.waves[p + 3] = 3.6 * Math.sin(x * 0.022);
        this.waves[p + 4] = 2.1 * Math.sin(x * 0.079);
        this.waves[p + 5] = 2.1 * Math.cos(x * 0.079);
        this.waves[p + 6] = flank(x);
        this.waves[p + 7] = bench(x);
        if (level === 0) shoulderX(this.flanks, 6 * i, x);
      }
      mesh.geometry.boundingSphere.center.set(
        cx * PITCH,
        sand(cx * PITCH, cz * PITCH, level),
        -cz * PITCH,
      );
    } else {
      const [x0, z0, x1, z1] = store.dirty;
      while (a < N && xs[a] < x0) a++;
      while (c < N && zs[c] < z0) c++;
      while (b >= 0 && xs[b] > x1) b--;
      while (d >= 0 && zs[d] > z1) d--;
    }
    store.clean();
    if (a > b || c > d) return false;
    const v = position.array,
      w = this.waves;
    for (let j = c; j <= d; j++) {
      const pz = zs[j] * PITCH;
      const u1 = pz * 0.051 + level,
        u2 = pz * 0.077 + 1.6 * level,
        u3 = pz * 0.036;
      const c1 = Math.cos(u1),
        s1 = Math.sin(u1),
        c2 = Math.cos(u2),
        s2 = Math.sin(u2),
        c3 = Math.cos(u3),
        s3 = Math.sin(u3),
        ridge = level === 0 ? rise(pz) : 0,
        top = level === 0 ? crown(pz) : 0;
      const valley = level === 0 && pz > -55 && pz < 230;
      if (valley) shoulderZ(this.row, 0, pz);
      for (let i = a; i <= b; i++) {
        const k = j * N + i,
          px = xs[i] * PITCH;
        // Fade before the mesh spacing exceeds the width of a boot. A
        // far LOD sample must never expand a footprint across a huge face.
        const distance = Math.max(Math.abs(j - mid), Math.abs(i - mid));
        const change =
          physical && distance < 124
            ? store.mm(xs[i], zs[j]) * Math.min(1, (124 - distance) / 28)
            : 0;
        const p = 8 * i;
        const height =
          w[p] * c1 +
          w[p + 1] * s1 +
          w[p + 2] * c2 +
          w[p + 3] * s2 +
          w[p + 4] * c3 +
          w[p + 5] * s3 +
          w[p + 6] * ridge +
          w[p + 7] * top +
          (valley && Math.abs(px) > 35 && Math.abs(px) < 154
            ? shoulderDot(this.flanks, 6 * i, this.row, 0)
            : 0) -
          0.026 * pz +
          0.001 * change;
        displacement.array[k] = change;
        v[k * 3] = px;
        v[k * 3 + 1] = height;
        v[k * 3 + 2] = -pz;
      }
    }
    upload(position, c, d);
    upload(displacement, c, d);
    a = Math.max(0, a - 1);
    b = Math.min(N - 1, b + 1);
    c = Math.max(0, c - 1);
    d = Math.min(N - 1, d + 1);
    for (let j = c; j <= d; j++) {
      const prev = Math.max(0, j - 1),
        next = Math.min(N - 1, j + 1);
      const spanZ = (zs[next] - zs[prev]) * PITCH;
      for (let i = a; i <= b; i++) {
        const k = j * N + i,
          lo = Math.max(0, i - 1),
          hi = Math.min(N - 1, i + 1);
        const nx =
          (v[3 * (N * j + lo) + 1] - v[3 * (N * j + hi) + 1]) /
          ((xs[hi] - xs[lo]) * PITCH);
        const nz =
          (v[3 * (N * next + i) + 1] - v[3 * (N * prev + i) + 1]) / spanZ;
        const r = 1 / Math.sqrt(1 + nx * nx + nz * nz);
        normal.setXYZ(k, nx * r, r, nz * r);
      }
    }
    upload(normal, c, d);
    return true;
  }
}
