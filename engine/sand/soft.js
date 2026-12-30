import { SandStore, PITCH } from "./store.js";
import { stamp, WIDTH, RADIUS } from "./brush.js";

// Integrate only disturbed patches on the fixed clock. Each pass reads the
// latest shared sheet, so overlapping bootprints cannot overwrite each other.
const N = WIDTH * WIDTH;
const TALUS = 25; // mm per 40 mm cell; about 32 degrees
const MAX_PATCHES = 12;
const SWEEPS = 16;
export const LITRES_PER_MM = PITCH * PITCH;

export class SoftSand {
  store = new SandStore();
  #bed = new Int32Array(N);
  #delta = new Int32Array(N);
  #brush = new Int32Array(N);
  #report = new Int32Array(3);
  // Only base elevations are immutable within a realm. Never cache the
  // deformation: a later boot may overlap the settling patch.
  #slots = Array.from({ length: MAX_PATCHES }, () => ({
    age: 0,
    x: 0,
    z: 0,
    bed: new Int32Array(N),
  }));
  #tick = 0;
  #activeKernel;
  #reference;
  backend = "JS";
  constructor(base, reference, open) {
    if (typeof base !== "function" || typeof reference !== "function")
      throw TypeError("Expected a height sampler and reference kernel");
    this.base = base;
    this.#reference = reference;
    if (open) {
      try {
        const fn = open();
        if (typeof fn !== "function") throw TypeError("No sand implementation");
        this.#activeKernel = fn;
        this.backend = "Blood";
      } catch {
        this.backend = "JS fallback";
      }
    }
    this.reset();
  }
  reset() {
    this.store.reset();
    this.#tick = 0;
    this.marks = 0;
    this.steps = 0;
    this.bloodSteps = 0;
    this.bloodStamps = 0;
    this.depthMM = 0;
    this.rimMM = 0;
    this.compressed = 0;
    this.flow = 0;
    this.downhill = 0;
    this.releasedFlow = 0;
    for (const p of this.#slots) p.age = 0;
  }
  height = (x, z) => this.base(x, z) + this.store.offset(x, z);
  get active() {
    let n = 0;
    for (const p of this.#slots) if (p.age) n++;
    return n;
  }
  #prepare(ox, oz, mark, cachedBed) {
    this.store.read(ox, oz, WIDTH, this.#delta);
    if (cachedBed) this.#bed.set(cachedBed);
    else
      for (let j = 0, k = 0; j < WIDTH; j++) {
        const z = (oz + j) * PITCH;
        for (let i = 0; i < WIDTH; i++) {
          const y = this.base((ox + i) * PITCH, z);
          if (!Number.isFinite(y) || Math.abs(y) > 1000)
            throw RangeError("Height outside the sand model");
          this.#bed[k++] = Math.round(1000 * y);
        }
      }
    if (mark) {
      const generate = this.#activeKernel?.stamp ?? stamp;
      generate(this.#brush, ox, oz, mark.x, mark.z, mark.yaw, mark.kind);
    } else this.#brush.fill(0);
    this.#report.fill(0);
  }
  #run(ox, oz, mark, phase, cachedBed) {
    const bed = this.#bed,
      delta = this.#delta,
      brush = this.#brush,
      report = this.#report;
    if (this.#activeKernel) {
      try {
        this.#prepare(ox, oz, mark, cachedBed);
        if (
          this.#activeKernel(bed, delta, brush, report, WIDTH, TALUS, phase) !==
          N
        )
          throw Error("Incomplete sand update");
        this.bloodSteps++;
        if (mark && this.#activeKernel.stamp) this.bloodStamps++;
      } catch {
        // Never use a possibly damaged arena, or apply a half-written operation.
        this.#activeKernel = null;
        this.backend = "JS fallback";
      }
    }
    if (!this.#activeKernel) this.#prepare(ox, oz, mark, cachedBed);
    if (
      !this.#activeKernel &&
      this.#reference(bed, delta, brush, report, WIDTH, TALUS, phase) !== N
    )
      throw Error("Invalid sand reference result");
    this.steps++;
    this.compressed += report[0];
    this.flow += report[1];
    this.downhill += report[2];
    if (!mark) this.releasedFlow += report[1];
    if (report[0] || report[1]) this.store.write(ox, oz, WIDTH, delta);
    return report;
  }
  press(mark) {
    const { x, z, yaw, kind } = mark;
    if (
      !Number.isFinite(x) ||
      !Number.isFinite(z) ||
      !Number.isFinite(yaw) ||
      !(kind === "step" || kind === "land" || kind === "surf")
    )
      throw RangeError("Invalid sand contact");
    const ox = Math.round(x / PITCH) - RADIUS,
      oz = Math.round(z / PITCH) - RADIUS;
    const moved = this.#run(ox, oz, mark, this.#tick & 1);
    if (!moved[0]) return false;
    this.marks++;
    // Expose peak pressure evidence only under this sole and its new rim.
    for (let i = 0; i < N; i++) {
      if (this.#brush[i] > 0)
        this.depthMM = Math.max(this.depthMM, -this.#delta[i]);
      if (this.#brush[i] < 0) this.rimMM = Math.max(this.rimMM, this.#delta[i]);
    }
    // A carve reuses a nearby settling patch. Otherwise choose a free/old slot.
    let slot = this.#slots[0];
    for (const p of this.#slots) {
      if (p.age && Math.abs(p.x - ox) <= 5 && Math.abs(p.z - oz) <= 5) {
        slot = p;
        break;
      }
      if (p.age < slot.age) slot = p;
    }
    slot.x = ox;
    slot.z = oz;
    slot.bed.set(this.#bed);
    slot.age = SWEEPS;
    return true;
  }
  advance() {
    if (++this.#tick % 2) return;
    for (const p of this.#slots) {
      if (!p.age) continue;
      const r = this.#run(p.x, p.z, null, (this.#tick >> 1) & 1, p.bed);
      p.age = r[1] ? p.age - 1 : 0;
    }
  }
}
