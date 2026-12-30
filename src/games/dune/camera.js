import { clamp, wrap } from "../expedition/math.js";
import { sand } from "./sim.js";

// Orbit in simulation space. The sand inspection shot follows a patch *behind*
// the boots, while the other views keep both the scarf and feet in the frame.
// A boom follows the macro surface, not the centimetre changes under a heel.
const shots = [
  // angle, radius, elevation, focus height, look behind, lateral framing
  [-0.11, 4.7, 2.1, 1.42, 0, 0.49],
  [0.19, 3.8, 1.08, 0.09, 1.42, 0],
  [2.78, 2.8, 1.37, 1, 0, -0.08],
  [-0.42, 8.35, 3.84, 1.74, 0, 1.13],
];
// Follow dollies out on a fixed lens. Scale the arc and the lead, not the
// distance to the rider, when there is less horizontal room for the wake.
const surf = [-0.94, 8.9, 2.85, 1.32, 0, 1.95];
export class DuneCamera {
  index = 0;
  values = shots[0].slice();
  reveal = 0;
  bank = 0;
  constructor(camera, reduced = false) {
    this.camera = camera;
    this.reduced = reduced;
  }
  next() {
    this.set((this.index + 1) % shots.length);
  }
  set(id) {
    if (!Number.isInteger(id) || !shots[id])
      throw RangeError("Unknown Dune view");
    this.index = id;
  }
  follow(s, dt) {
    const { x, z, level, yaw } = s,
      { camera, index, values } = this;
    const snap = !(dt > 0) || level !== this.level || this.reduced;
    this.level = level;
    const a = snap ? 1 : 1 - Math.exp(-dt * 5);
    const speed = s.speed ?? 0;
    // Filter the descent before moving the boom so crossing the crest or
    // letting go of Shift eases into the sweep instead of kicking the lens.
    const downhill = clamp(-(s.grade ?? 0) * 2, 0, 1);
    const glide =
      index === 0 && !this.reduced && s.surfing
        ? clamp(s.glide ?? 0, 0, 1) *
          clamp((speed - 4) / (9 - 3 * downhill), 0, 1)
        : 0;
    this.reveal += (glide - this.reveal) * (snap ? 1 : 1 - Math.exp(-dt * 3));
    const width = Math.min(1, (camera.aspect * 9) / 16) ** 1.7;
    // Move on the arc, not a straight chord through the player.
    for (let i = 0; i < values.length; i++) {
      let desired = shots[index][i];
      if (index === 0) {
        if (i === 1) desired += 0.025 * Math.abs(speed);
        desired +=
          (surf[i] - desired) * this.reveal * (i === 0 || i === 5 ? width : 1);
      }
      const diff = desired - values[i];
      values[i] =
        i === 0 ? wrap(values[i] + a * wrap(diff)) : values[i] + a * diff;
    }
    const [orbit, radius, rise, focus, back, bias] = values;
    const flat = sand(x, z, level);
    const h = Math.max(0, s.y - flat - 0.05);
    // Let the boom trail the actual turn, not the input. Limit the delay on
    // sharp reversals so the steering direction stays within the view.
    const lag =
      snap || !this.reveal
        ? 0
        : clamp(wrap(this.heading - yaw) * Math.exp(-8 * dt), -0.15, 0.15);
    this.heading = yaw + lag;
    this.bank += (clamp(s.steer ?? 0, -1, 1) * glide - this.bank) * a;
    const angle = yaw + orbit + lag * this.reveal;
    const u = Math.sin(angle),
      v = Math.cos(angle);
    const d = radius + Math.min(1.15, h * 0.13);
    const ex = x - d * u,
      ez = z - d * v;
    const floor = sand(ex, ez, level);
    const lift = clamp(
      (floor - flat) * (0.3 + (0.55 * back) / shots[1][4]),
      -rise * 0.58,
      rise,
    );
    let eye = Math.max(flat + h + rise + lift, floor + 0.53);
    // Protect the direct sightline to the feet when looking uphill over a crest.
    for (let j = 1; j <= 6; j++) {
      const t = j / 7;
      const y = sand(x - d * u * t, z - d * v * t, level);
      eye = Math.max(eye, flat + h + (y - flat - h) / t + 0.28);
    }
    const side = bias * Math.min(1, camera.aspect);
    const tx = x - back * Math.sin(yaw) + v * side,
      tz = z - back * Math.cos(yaw) - u * side;
    const ty =
      sand(x - back * Math.sin(yaw), z - back * Math.cos(yaw), level) +
      focus +
      h;
    camera.position.set(ex, eye, -ez);
    camera.lookAt(tx, ty, -tz);
    if (Math.abs(this.bank) > 1e-5) camera.rotateZ(-0.04 * this.bank);
  }
}
