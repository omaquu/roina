const lane = 0.145;
const angle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const limit = (v, max) => Math.min(max, Math.max(-max, v));

// Ease the last 10 cm of a long swing into the leg's reach envelope.
function reach(z) {
  const excess = Math.abs(z) - 0.38;
  return excess <= 0
    ? z
    : Math.sign(z) * (0.38 + 0.1 * Math.tanh(excess / 0.1));
}

// Always +Z forward here. Only the renderer negates simulation Z.
function place(f, s, sin, cos, x, z, yaw, lift) {
  f.x = s.x + x * cos + z * sin;
  f.z = s.z - x * sin + z * cos;
  f.yaw = angle(s.yaw + yaw);
  f.lift = lift;
}

function strike(p, { x, z, side, yaw }, kind) {
  p.strikes.push({ x, z, side, yaw, kind });
}

function withinStance(f, s, sin, cos) {
  const dx = f.x - s.x,
    dz = f.z - s.z;
  return (
    Math.abs(dx * sin + dz * cos) < 0.32 &&
    Math.abs(dx * cos - dz * sin - lane * f.side) < 0.09 &&
    Math.abs(angle(f.yaw - s.yaw)) < 0.55
  );
}

/**
 * Advance once per simulation tick. Pose, feet and strikes array are borrowed
 * until the next tick; each strike is an independent world-space snapshot.
 * Speed is measured horizontal m/s. Phase is unwrapped radians, increasing
 * even in reverse: one beat (pi) per step, left at 0 mod 2pi, right at pi.
 * Hold phase during glide/flight; a two-foot landing is not a running beat.
 */
export class Stride {
  constructor() {
    this.swings = [{}, {}];
    this.pose = {
      feet: [-1, 1].map((side) => ({
        x: 0,
        z: 0,
        side,
        yaw: 0,
        lift: 0,
        planted: true,
      })),
      strikes: [],
      phase: 0,
      speed: 0,
      grounded: true,
      surfing: false,
    };
  }

  advance(s, grounded, surfing, dt) {
    const p = this.pose,
      sin = Math.sin(s.yaw),
      cos = Math.cos(s.yaw),
      dx = s.x - (this.x ?? s.x),
      dz = s.z - (this.z ?? s.z),
      distance = Math.hypot(dx, dz);
    p.strikes.length = 0;
    if (this.x === undefined || this.level !== s.level || distance > 1) {
      // Start in double support, with the left boot due to move first.
      this.steps = 1.1;
      p.speed = 0;
      for (const f of p.feet) {
        place(
          f,
          s,
          sin,
          cos,
          lane * f.side,
          grounded && !surfing ? 0 : -0.16 * f.side,
          0,
          grounded ? 0 : 0.08,
        );
        f.planted = grounded && !surfing;
      }
    } else {
      p.speed = dt > 0 ? distance / dt : 0;
      if (!grounded || surfing || !p.grounded || p.surfing) {
        this.glide(s, sin, cos, grounded, surfing, dt);
      } else {
        const turn = Math.abs(angle(s.yaw - this.yaw));
        // Suppress tiny coasting corrections, but not a sustained shuffle
        // (e.g. moving obliquely into a boundary with one axis clamped).
        const moving =
          p.speed > 0.16 ||
          turn > 0.001 ||
          ((distance > 0 || turn > 0) &&
            (!withinStance(p.feet[0], s, sin, cos) ||
              !withinStance(p.feet[1], s, sin, cos)));
        if (moving || !p.feet[0].planted || !p.feet[1].planted) {
          // Beats follow distance or pivot angle. The minimum cadence
          // lets a lifted foot finish its arc even at a sudden stop.
          const length = Math.min(1.3, 0.36 + 0.138 * p.speed);
          const advance = Math.max(distance / length, turn / 0.55, dt * 1.6);
          const travel = advance > 0 ? (dx * sin + dz * cos) / advance : 0;
          for (let j = 0; j < 2; j++)
            this.walk(j, s, sin, cos, moving, advance, travel, dt);
          this.steps += advance;
        }
      }
    }
    p.phase = this.steps * Math.PI;
    this.x = s.x;
    this.z = s.z;
    this.level = s.level;
    this.yaw = s.yaw;
    this.sin = sin;
    this.cos = cos;
    p.grounded = grounded;
    p.surfing = surfing;
    return p;
  }

  // Carry the previous local pose through takeoff instead of dragging
  // the last anchors along the ground. Extend the legs while descending.
  glide(s, sin, cos, grounded, surfing, dt) {
    const p = this.pose,
      contact = grounded && !surfing;
    const blend = 1 - Math.exp(-16 * dt);
    for (const f of p.feet) {
      const dx = f.x - this.x,
        dz = f.z - this.z;
      const x = dx * this.cos - dz * this.sin,
        z = dx * this.sin + dz * this.cos;
      const yaw = angle(f.yaw - this.yaw);
      const height = grounded ? 0 : s.vy < 0 ? 0.035 : 0.079 + 0.009 * f.side;
      // A downhill bound can be airborne for only a single tick. Keep
      // half a swing's height in reserve to extend for immediate impact.
      const lift = contact
        ? 0
        : Math.min(0.088, f.lift + (height - f.lift) * blend);
      place(
        f,
        s,
        sin,
        cos,
        x + (f.side * (surfing ? 0.18 : lane) - x) * blend,
        z + (-f.side * (surfing ? 0.2 : 0.13) - z) * blend,
        yaw + ((surfing ? 0.28 : 0) - yaw) * blend,
        lift,
      );
      f.planted = contact;
      // A carve already touches the sand; leaving it is not a landing.
      if (contact && !p.grounded) strike(p, f, "land");
    }
  }

  walk(j, s, sin, cos, moving, advance, travel, dt) {
    const p = this.pose,
      f = p.feet[j],
      swing = this.swings[j];
    if (f.planted) {
      if (!moving) return;
      const next = Math.floor((this.steps - j) / 2) * 2 + j + 2;
      // On resuming from a glide, don't squeeze a whole recovery swing
      // into the last few frames before an interrupted heel beat.
      swing.next =
        next - this.steps < Math.max(0.8, advance * 7) ? next + 2 : next;
      // Walking can keep a full beat of support; running needs toe-off
      // earlier, before the fixed world anchor gets beyond leg reach.
      if (swing.next - this.steps > 1 && withinStance(f, s, sin, cos)) return;
      const x = f.x - this.x,
        z = f.z - this.z;
      f.planted = false;
      swing.span = swing.next - this.steps;
      swing.x = x * this.cos - z * this.sin;
      swing.z = x * this.sin + z * this.cos;
      swing.yaw = angle(f.yaw - this.yaw);
      swing.travel = travel;
      swing.aim = travel;
      swing.peak = Math.min(0.176, 0.07 + p.speed * 0.02);
    }
    // Hermite return in body space. Opposing the root velocity at both
    // ends gives a smooth departure and a stationary predicted heel strike.
    const left = swing.next - (this.steps + advance);
    const t = Math.min(1, 1 - left / swing.span),
      u = 1 - t;
    const ease = t * t * (3 - 2 * t);
    // A brake can stop the root in one tick. Retarget the incoming
    // tangent gradually instead of snapping the boot back to neutral.
    swing.aim += limit(travel - swing.aim, dt * 8);
    const lead = limit(swing.aim * 0.5, 0.3);
    // On a crossing tick subtract the distance already travelled since
    // contact, so the prints don't acquire a tick's worth of spacing jitter.
    const forward =
      swing.z * u * u * (1 + 2 * t) +
      lead * ease +
      t * u * Math.min(1.6, swing.span) * (t * swing.aim - u * swing.travel) +
      Math.min(0, left) * travel;
    place(
      f,
      s,
      sin,
      cos,
      swing.x + (lane * f.side - swing.x) * ease,
      reach(forward),
      swing.yaw * (1 - ease),
      swing.peak * 16 * t * t * u * u,
    );
    if (left <= 0) {
      f.planted = true;
      strike(p, f, "step");
    }
  }
}
