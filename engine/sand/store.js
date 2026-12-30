// Sparse signed displacement (millimetres), separate from the immutable dune.
// A read is never a touch: camera motion cannot change the simulated history.
export const PITCH = 0.04;
const SIZE = 32,
  LIMIT = 1 << 20;
const key = (x, z) => (x >> 5) + 65536 * (z >> 5);
const index = (x, z) => (x & 31) + SIZE * (z & 31);
function validate(x, z, w, a) {
  if (
    !Number.isInteger(x) ||
    !Number.isInteger(z) ||
    !Number.isInteger(w) ||
    w < 1 ||
    w > 65 ||
    x < -LIMIT ||
    z < -LIMIT ||
    x + w > LIMIT ||
    z + w > LIMIT ||
    !(a instanceof Int32Array) ||
    a.length !== w * w
  )
    throw new RangeError("Invalid sand patch");
}

export class SandStore {
  #pages = new Map();
  #limit;
  revision = 0;
  dirty = null;
  positive = 0;
  negative = 0;
  retired = 0;
  evicted = 0;
  constructor(capacity = 2048) {
    if (!Number.isInteger(capacity) || capacity < 16 || capacity > 16384)
      throw new RangeError("Invalid sand page budget");
    this.#limit = capacity;
  }
  get size() {
    return this.#pages.size;
  }
  get sum() {
    return this.positive - this.negative;
  }
  mm(x, z) {
    if (x < -LIMIT || z < -LIMIT || x >= LIMIT || z >= LIMIT) return 0;
    return this.#pages.get(key(x, z))?.cells[index(x, z)] ?? 0;
  }
  // Public world-space sampler, in metres. Use the same triangle split as the
  // near-field mesh when interpolating between cell centers.
  offset(x, z) {
    const u = x / PITCH,
      v = z / PITCH,
      a = Math.floor(u),
      b = Math.floor(v),
      fx = u - a,
      fz = v - b;
    const right = this.mm(a + 1, b),
      front = this.mm(a, b + 1);
    return (
      (fx + fz <= 1
        ? this.mm(a, b) * (1 - fx - fz) + right * fx + front * fz
        : this.mm(a + 1, b + 1) * (fx + fz - 1) +
          right * (1 - fz) +
          front * (1 - fx)) / 1000
    );
  }
  read(x, z, w, out) {
    validate(x, z, w, out);
    for (let j = 0, k = 0; j < w; j++)
      for (let i = 0; i < w; i++) out[k++] = this.mm(x + i, z + j);
  }
  clean() {
    this.dirty = null;
  }
  #include(x, z, X, Z) {
    const r = this.dirty;
    if (!r) this.dirty = [x, z, X, Z];
    else {
      r[0] = Math.min(x, r[0]);
      r[1] = Math.min(z, r[1]);
      r[2] = Math.max(X, r[2]);
      r[3] = Math.max(Z, r[3]);
    }
  }
  write(x, z, w, input) {
    validate(x, z, w, input);
    for (let i = 0; i < input.length; i++)
      if (Math.abs(input[i]) > 120)
        throw new RangeError("Sand outside model limits");
    let changed = false;
    // Process one whole page at a time. A 65x65 patch needs at most 9 pages.
    // Evict after all overlapping pages have been protected, never mid-write.
    for (let oz = z & ~31; oz < z + w; oz += SIZE)
      for (let ox = x & ~31; ox < x + w; ox += SIZE) {
        const id = key(ox, oz);
        let page = this.#pages.get(id),
          edits = false;
        const X = Math.min(ox + SIZE, x + w),
          Z = Math.min(oz + SIZE, z + w);
        for (let j = Math.max(z, oz); j < Z; j++)
          for (let i = Math.max(x, ox); i < X; i++) {
            const at = index(i, j),
              next = input[(j - z) * w + i - x],
              prev = page?.cells[at] ?? 0;
            if (next === prev) continue;
            if (!page)
              page = {
                cells: new Int8Array(SIZE ** 2),
                positive: 0,
                negative: 0,
                x: ox,
                z: oz,
              };
            const up = Math.max(next, 0) - Math.max(prev, 0),
              down = Math.max(-next, 0) - Math.max(-prev, 0);
            this.positive += up;
            this.negative += down;
            page.positive += up;
            page.negative += down;
            page.cells[at] = next;
            edits = changed = true;
          }
        if (edits) {
          this.#include(Math.max(x, ox), Math.max(z, oz), X - 1, Z - 1);
          this.#pages.delete(id);
          if (page.positive || page.negative) this.#pages.set(id, page);
        }
      }
    if (!changed) return false;
    if (this.size > this.#limit) {
      for (const [id, p] of this.#pages) {
        if (p.x < x + w && p.x + SIZE > x && p.z < z + w && p.z + SIZE > z)
          continue;
        this.retired += p.positive - p.negative;
        this.positive -= p.positive;
        this.negative -= p.negative;
        this.#include(p.x, p.z, p.x + 31, p.z + 31);
        this.#pages.delete(id);
        this.evicted++;
        if (this.size <= this.#limit) break;
      }
    }
    this.revision++;
    return true;
  }
  reset() {
    this.#pages.clear();
    this.positive = this.negative = this.evicted = this.retired = 0;
    this.revision++;
    this.#include(-LIMIT, -LIMIT, LIMIT - 1, LIMIT - 1);
  }
}
