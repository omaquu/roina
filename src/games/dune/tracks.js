import { Stride } from "../../../engine/motion/stride.js";
import { SoftSand, LITRES_PER_MM } from "../../../engine/sand/soft.js";
import { stepSandJS } from "../../../engine/sand/kernel.js";
import { Descent } from "../../../engine/descent/kernel.js";
import { simulate, sand } from "./sim.js";

// Measure ONE continuous run. Read the actual stored surface at two former
// boot locations, not the current effect density or the deepest mark ever.
class Slide {
  distance = 0;
  drop = 0;
  peak = 0;
  carved = 0;
  pair = null;
  constructor(x, z, speed, tracks) {
    this.altitude = tracks.surface.base(x, z);
    this.entry = Math.max(0, speed);
    this.firstSteps = tracks.footfalls;
  }
  rutMM(t) {
    if (!this.pair || !t.enabled) return 0;
    const [a, b] = this.pair;
    if (
      Math.hypot(t.s.x - a.x, t.s.z - a.z) < 1.5 ||
      Math.hypot(t.s.x - b.x, t.s.z - b.z) < 1.5
    )
      return 0;
    const data = t.surface.store;
    return Math.max(
      0,
      Math.round(
        -1000 * Math.max(data.offset(a.x, a.z), data.offset(b.x, b.z)),
      ),
    );
  }
  measure(t, distance, carved) {
    this.distance += distance;
    this.drop = this.altitude - t.surface.base(t.s.x, t.s.z);
    this.peak = Math.max(this.peak, t.frame.speed);
    if (!carved) return;
    this.carved++;
    if (this.pair && this.distance - this.sampleAt > 4 && !this.rutMM(t))
      this.pair = null;
    if (
      !this.pair &&
      this.distance > 2 &&
      t.frame.feet.every((f) => t.surface.store.offset(f.x, f.z) < -0.006)
    ) {
      this.pair = t.frame.feet.map(({ x, z }) => ({ x, z }));
      this.sampleAt = this.distance;
    }
  }
  read(t) {
    const { backend, steps: solverSteps, bloodSteps } = t.descent;
    return {
      backend,
      solverSteps,
      bloodSteps,
      firstSteps: this.firstSteps,
      carved: this.carved,
      distance: this.distance,
      drop: this.drop,
      entry: this.entry,
      peak: this.peak,
      gain: Math.max(0, this.peak - this.entry),
      rutMM: this.rutMM(t),
    };
  }
}

// Own the physical surface for exactly one game. No renderer or tape here:
// the same 60 Hz code drives play, the example and the headless replay.
export class DuneTracks {
  enabled = true;
  stride = new Stride();
  #ruts = [{ kind: "surf" }, { kind: "surf" }];
  constructor(s, open, spray = null, openDescent = null) {
    this.s = s;
    this.descent = new Descent(openDescent);
    this.spray = spray;
    this.surface = new SoftSand(
      (x, z) => sand(x, z, s.level),
      stepSandJS,
      open,
    );
    this.reset();
  }
  reset() {
    this.surface.reset();
    this.descent.reset();
    this.spray?.clear();
    this.footfalls = this.landings = this.carves = this.tick = 0;
    this.witness = null;
    this.carving = false;
    this.slide = new Slide(this.s.x, this.s.z, 0, this);
    this.frame = this.stride.advance(this.s, true, false, 0);
  }
  height = (x, z) =>
    this.enabled ? this.surface.height(x, z) : this.surface.base(x, z);
  // Comparison mode suspends the memory sheet rather than destroying it.
  enable(value) {
    if (this.enabled === !!value) return;
    this.enabled = !!value;
    this.carving = false;
    this.spray?.clear();
    const s = this.s;
    if (this.frame.grounded) s.y = this.height(s.x, s.z);
  }
  get retainedMM() {
    const p = this.witness;
    if (
      !p ||
      !this.enabled ||
      this.tick - p.tick < 32 ||
      Math.hypot(p.x - this.s.x, p.z - this.s.z) < 1.5
    )
      return 0;
    return Math.max(0, Math.round(-1000 * this.surface.store.offset(p.x, p.z)));
  }
  reading() {
    const a = this.surface;
    return {
      enabled: this.enabled,
      backend: a.backend,
      steps: a.steps,
      bloodSteps: a.bloodSteps,
      bloodStamps: a.bloodStamps,
      footfalls: this.footfalls,
      landings: this.landings,
      carves: this.carves,
      slide: this.slide.read(this),
      marks: a.marks,
      depthMM: a.depthMM,
      rimMM: a.rimMM,
      retainedMM: this.retainedMM,
      pressedL: a.compressed * LITRES_PER_MM,
      flowL: a.flow * LITRES_PER_MM,
      downhillL: a.downhill * LITRES_PER_MM,
      releasedFlowL: a.releasedFlow * LITRES_PER_MM,
      balance: a.store.sum + a.store.retired,
      pages: a.store.size,
      evicted: a.store.evicted,
    };
  }
  #press(mark) {
    const { x, z, yaw, kind } = mark;
    if (!this.surface.press(mark)) return false;
    if (kind === "step") {
      this.footfalls++;
      if (
        !this.witness ||
        this.surface.store.offset(this.witness.x, this.witness.z) > -0.01
      )
        this.witness = { x, z, tick: this.tick };
    }
    if (kind !== "surf")
      this.spray?.emit(x, this.height(x, z), z, yaw, this.s.speed, kind);
    return true;
  }
  #surf(s) {
    // Sample the runners separately at their real contact positions. If a
    // fast turn spans longer than the stamp, bridge that single tick only.
    let carved = false;
    for (let i = 0; i < 2; i++) {
      const p = this.#ruts[i],
        f = this.frame.feet[i];
      const dx = this.carving ? f.x - p.x : 0,
        dz = this.carving ? f.z - p.z : 0;
      const distance = Math.hypot(dx, dz);
      if (this.carving && distance < 0.175) continue;
      // The boot toes point outwards while bracing. Its swept groove is
      // aligned with the actual travel direction, not the toe angle.
      p.yaw = s.yaw;
      const n = Math.max(1, Math.min(3, Math.ceil(distance / 0.31)));
      for (let j = n - 1; j >= 0; j--) {
        p.x = f.x - (dx * j) / n;
        p.z = f.z - (dz * j) / n;
        if (this.#press(p)) carved = true;
      }
    }
    this.carving = true;
    if (carved) this.carves++;
    if (!(this.tick % 2))
      this.spray?.emit(s.x, this.height(s.x, s.z), s.z, s.yaw, s.speed, "surf");
    return carved;
  }
  step(dt, i) {
    const { s, surface } = this;
    if (s.result) return;
    const { level, x, z, speed } = s;
    if (this.enabled) {
      this.tick++;
      surface.advance();
      if (this.frame.grounded) s.y = this.height(s.x, s.z);
    }
    simulate(s, dt, i, this.height, this.descent.step);
    if (level !== s.level) {
      this.reset();
      return;
    }
    if (s.result || s.echo >= 0) {
      this.carving = false;
      this.spray?.advance(dt, this.height);
      return;
    }
    const grounded = s.vy === 0 && Math.abs(s.y - this.height(s.x, s.z)) < 1e-6;
    const surf = grounded && s.surfing;
    this.frame = this.stride.advance(s, grounded, surf, dt);
    if (!this.enabled) return;
    if (surf && s.speed > 0 && this.frame.speed > 0.12) {
      if (!this.carving) this.slide = new Slide(x, z, speed, this);
      this.slide.measure(this, Math.hypot(s.x - x, s.z - z), this.#surf(s));
    } else this.carving = false;
    let landing = false;
    for (const mark of this.frame.strikes)
      if (this.#press(mark) && mark.kind === "land") landing = true;
    if (landing) this.landings++;
    if (grounded) s.y = this.height(s.x, s.z);
    this.spray?.advance(dt, this.height);
  }
}
