// Trial API 1. No engine globals: feed this session one simulation tick at a time.
const reason = {
  timeout: {
    fi: "Tavoite ei täyttynyt esimerkkiajossa.",
    en: "The example did not meet its goal.",
  },
  target: {
    fi: "Kohde jäi kuvan ulkopuolelle.",
    en: "The target was outside the view.",
  },
  invalid: { fi: "Virheellinen mittaustulos.", en: "Invalid observation." },
};
const vector = (v, n) =>
  Array.isArray(v) && v.length === n && v.every(Number.isFinite);
const onScreen = (p) =>
  vector(p, 2) && Math.abs(p[0]) <= 1 && Math.abs(p[1]) <= 1;
const noKeys = [];

// A virtual input port, not synthetic DOM events. Physical input is never patched.
export class Tape {
  index = 0;
  at = 0;
  last = noKeys;
  cursor = [0, 0];
  constructor(segments) {
    if (!Array.isArray(segments) || !segments.length)
      throw Error("Empty example");
    let total = 0;
    for (const {
      ticks,
      keys = noKeys,
      cursor,
      world,
      action = "",
      dx = 0,
      dy = 0,
      wheel = 0,
    } of segments) {
      if (
        !Number.isInteger(ticks) ||
        ticks < 1 ||
        (total += ticks) > 900 ||
        !Array.isArray(keys) ||
        keys.some((k) => typeof k !== "string" || !k) ||
        typeof action !== "string" ||
        ![dx, dy, wheel].every(Number.isFinite) ||
        (cursor !== undefined && !onScreen(cursor)) ||
        (world !== undefined && (!vector(world, 3) || cursor !== undefined))
      )
        throw Error("Invalid example segment");
    }
    this.segments = segments;
    this.length = total;
  }
  next(project) {
    const part = this.segments[this.index];
    if (!part) return null;
    const {
      keys = noKeys,
      action = "",
      world,
      dx = 0,
      dy = 0,
      wheel = 0,
    } = part;
    const cursor =
      world && project ? project(world) : (part.cursor ?? this.cursor);
    if (!onScreen(cursor)) throw RangeError("Offscreen target");
    const previous = this.last,
      edge = this.at === 0;
    this.cursor = cursor;
    this.last = keys;
    if (++this.at === part.ticks) {
      this.index++;
      this.at = 0;
    }
    return {
      down: (k) => keys.includes(k),
      tap: (k) => keys.includes(k) && !previous.includes(k),
      up: (k) => previous.includes(k) && !keys.includes(k),
      x: cursor[0],
      y: cursor[1],
      world,
      dx,
      dy,
      locked: part.dx !== undefined || part.dy !== undefined,
      wheel: edge ? wheel : 0,
      action: edge ? action : "",
    };
  }
}

// One trial owns its observer and its tape. A new playthrough cannot inherit a
// previous pass, an input edge or a reference to the old mutable game state.
export class Trial {
  status = "waiting";
  reason = null;
  ticks = 0;
  progress = 0;
  value = "—";
  constructor(spec, initial, example = false) {
    this.example = example;
    if (example) this.status = "running";
    try {
      this.tape = example ? new Tape(spec.demo) : null;
      this.sample = spec.track(initial);
      if (typeof this.sample !== "function") this.fail(reason.invalid);
    } catch {
      // Even if an adapter cannot start, replace any previous trial with a
      // fresh, failed record. The enclosing game remains playable.
      this.fail(reason.invalid);
    }
  }
  get done() {
    return this.status !== "waiting" && this.status !== "running";
  }
  get auto() {
    return this.example && !this.done;
  }
  cancel() {
    if (!this.done) this.status = "cancelled";
  }
  fail(why) {
    if (this.done) return;
    this.reason = why;
    this.status = "failed";
  }
  input(physical, project) {
    if (!this.auto) return physical;
    try {
      const sample = this.tape.next(project);
      if (sample) return sample;
      this.fail(reason.timeout);
    } catch {
      this.fail(reason.target);
    }
    return physical;
  }
  observe(state, controls, game) {
    if (this.done) return;
    this.ticks++;
    const r = this.sample(state, controls, game);
    if (r != null) {
      if (r.error) return this.fail(r.error);
      if (
        !Number.isFinite(r.progress) ||
        typeof r.value !== "string" ||
        !r.value.trim() ||
        r.value.length > 32
      )
        return this.fail(reason.invalid);
      this.value = r.value;
      this.progress = Math.max(0, Math.min(1, r.progress));
      if (r.passed === true) {
        this.status = "passed";
        this.progress = 1;
        return;
      }
      if (this.progress > 0) this.status = "running";
    }
    if (this.auto && this.ticks >= this.tape.length) this.fail(reason.timeout);
  }
}
