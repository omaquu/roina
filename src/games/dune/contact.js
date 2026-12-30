import { clamp, wrap } from "../expedition/math.js";

// Convert from the world-locked planner to the traveller's local (-Z forward)
// ankle targets. Fit the tilt to a boot's span rather than a single sand cell.
const maxTilt = Math.PI / 6;
export class DuneContact {
  frame = { feet: [{}, {}] };
  pose(s, stride, height) {
    const out = this.frame,
      sn = Math.sin(s.yaw),
      cs = Math.cos(s.yaw);
    out.time = s.time;
    out.speed = s.speed;
    out.phase = stride.phase;
    out.capacity = s.capacity;
    out.grounded = stride.grounded;
    out.surfing = stride.surfing;
    out.steer = s.steer ?? 0;
    out.grade = s.grade ?? 0;
    out.glide = s.glide ?? (stride.surfing ? 1 : 0);
    for (let i = 0; i < 2; i++) {
      const f = stride.feet[i],
        o = out.feet[i],
        dx = f.x - s.x,
        dz = f.z - s.z;
      o.side = f.side;
      o.planted = f.planted;
      o.yaw = wrap(s.yaw - f.yaw);
      o.x = dx * cs - dz * sn;
      o.z = -(dx * sn + dz * cs);
      o.y = f.lift;
      if (!stride.grounded) {
        o.pitch = o.roll = 0;
        continue;
      }
      o.y += height(f.x, f.z) - s.y;
      const a = Math.sin(f.yaw),
        b = Math.cos(f.yaw);
      const slope =
        (height(f.x + 0.122 * a, f.z + 0.122 * b) -
          height(f.x - 0.122 * a, f.z - 0.122 * b)) /
        0.244;
      const cross =
        (height(f.x + 0.06 * b, f.z - 0.06 * a) -
          height(f.x - 0.06 * b, f.z + 0.06 * a)) /
        0.12;
      o.pitch = clamp(Math.atan(slope), -maxTilt, maxTilt);
      o.roll = clamp(Math.atan(cross * Math.cos(o.pitch)), -maxTilt, maxTilt);
    }
    return out;
  }
}
