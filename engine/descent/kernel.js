// Descent ABI v1. Speeds are horizontal metres per second. Grade is signed
// rise / run along the heading, NOT an angle or the absolute slope magnitude.
function guard(speed, grade, steer, dt) {
  if (
    !Number.isFinite(speed) ||
    Math.abs(speed) > 60 ||
    !Number.isFinite(grade) ||
    Math.abs(grade) > 2 ||
    !Number.isFinite(steer) ||
    Math.abs(steer) > 1 ||
    !Number.isFinite(dt) ||
    dt <= 0 ||
    dt > 0.12
  )
    throw new RangeError(
      "Descent: invalid speed, grade, steering or time step",
    );
}
function advance(speed, grade, steer, dt) {
  // Project gravity onto the slope, then back onto the horizontal plane.
  const gravity = (-9.81 * grade) / (1 + grade * grade);
  const drive = Math.max(0, 1 - Math.max(0, speed) / 9) * 8;
  const drag = 0.16 + 0.39 * Math.abs(steer);
  const next =
    speed +
    dt * (gravity + drive - drag * speed - 0.003 * speed * Math.abs(speed));
  return Math.max(-6, Math.min(23, next));
}
export function descentJS(speed, grade, steer, dt) {
  guard(speed, grade, steer, dt);
  return advance(speed, grade, steer, dt);
}
function checked(speed) {
  if (!Number.isFinite(speed) || speed < -6 || speed > 23)
    throw new RangeError("Descent: invalid output");
  return speed;
}
export function makeDescent(module) {
  const { roina_descent: run } = new WebAssembly.Instance(module).exports;
  if (typeof run !== "function" || run.length !== 4)
    throw new TypeError("Expected Descent ABI v1");
  return (speed, grade, steer, dt) => {
    guard(speed, grade, steer, dt);
    return checked(run(speed, grade, steer, dt));
  };
}
// A fault never consumes an extra tick, mutates the caller or disables other
// kernels. Reset only clears telemetry: a failing instance stays retired.
export class Descent {
  #run = null;
  constructor(open = null) {
    this.backend = open ? "JS fallback" : "JS";
    this.reset();
    if (!open) return;
    try {
      const run = open();
      if (typeof run === "function") {
        this.#run = run;
        this.backend = "Blood";
      }
    } catch {
      /* Optional WASM (blocked by policy, unsupported or incompatible). */
    }
  }
  reset() {
    this.steps = this.bloodSteps = 0;
  }
  step = (speed, grade, steer, dt) => {
    guard(speed, grade, steer, dt);
    this.steps++;
    if (this.#run) {
      try {
        const v = checked(this.#run(speed, grade, steer, dt));
        this.bloodSteps++;
        return v;
      } catch {
        this.#run = null;
        this.backend = "JS fallback";
      }
    }
    return advance(speed, grade, steer, dt);
  };
}
