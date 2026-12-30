import {
  clamp,
  dist,
  angle,
  wrap,
  axis,
  message,
  rand,
} from "../expedition/math.js";
import { descentJS } from "../../../engine/descent/kernel.js";
import { shoulderHeight } from "./shoulders.js";
export const lands = [
  "Saffron Tide",
  "The Singing Wells",
  "Wind Loom",
  "Salt Cathedral",
  "The Buried City",
  "Garden of Glass",
  "Ink Horizon",
  "Mirror Sea",
  "The Last Dawn",
];
// First realm only: a shallow walk to a crest and a long unbroken slip face.
// Separable terms let the mesh sample identical rows without evaluating the
// entire height function at each vertex. The other eight realms are unchanged.
function shoulder(t) {
  t = clamp(t, 0, 1);
  return 1 - t * t * (3 - 2 * t);
}
export const flank = (x) => shoulder((Math.abs(x) - 35) / 55);
export const rise = (z) =>
  16 * shoulder((z - 15) / 70) - (0.185 * z) / (1 + (z * z) / 8);
export const bench = (x) => (-0.235 * x) / (1 + (x * x) / 310);
export const crown = (z) => shoulder((z - 15) / 33);
export const sand = (x, z, k) =>
  6 * Math.sin(x * 0.036 + z * 0.051 + k) +
  3.6 * Math.cos(z * 0.077 - x * 0.022 + 1.6 * k) +
  2.1 * Math.sin(x * 0.079 + z * 0.036) -
  0.026 * z +
  (k === 0
    ? flank(x) * rise(z) + bench(x) * crown(z) + shoulderHeight(x, z)
    : 0);
export const notes = [293.66, 369.99, 440, 554.37];
function realm(s) {
  const k = s.level,
    r = rand(7027 + k * 313);
  s.glyphs = Array.from({ length: 10 + (k % 4) }, (_, j) => ({
    x: j ? Math.round((r() - 0.5) * (125 + k * 12)) : 0,
    z: j ? j * (101 + 3 * k) + 15 : 17,
    alt: j && r() < 0.21 + 0.035 * k ? 5 + (k >> 1) : 0,
    note: Math.floor(r() * 4),
  }));
  s.gate = { x: 0, z: s.glyphs.at(-1).z + 86, alt: 0 };
  s.song = s.glyphs.slice(-(3 + (k >> 1))).map((g) => g.note);
  s.storms = Array.from({ length: 4 + k * 2 }, (_, j) => ({
    // Let every start time clear the teaching slope before the first hazard.
    z: k === 0 && j === 0 ? 153 : 70 + (j * (s.gate.z - 100)) / (4 + k * 2),
    phase: r() * 6,
    speed: r() * 0.48 + 0.26,
    x: 120,
  }));
  Object.assign(s, {
    x: 0,
    z: 0,
    y: sand(0, 0, k),
    yaw: 0,
    speed: 0,
    grade: 0,
    steer: 0,
    bankInput: 0,
    glide: 0,
    surfing: false,
    vy: 0,
    charge: s.capacity,
    index: 0,
    echo: -1,
    pulse: 0,
    grace: 3,
    guide: { x: 1, z: 5 },
    checkpoint: { x: 0, z: 0 },
  });
}
export function create() {
  let s = {
    time: 0,
    level: 0,
    total: 0,
    events: [],
    capacity: 4,
    hp: 5,
    notice: 0,
    result: null,
  };
  realm(s);
  return s;
}
export const target = (s) => s.glyphs[s.index] || s.gate;
function harm(s) {
  if (s.grace > 0) return;
  s.hp--;
  s.grace = 4;
  s.events.push("hit");
  s.speed *= 0.3;
  s.charge = s.capacity;
  message(s, "Glass storm · climb above the vortex");
  if (s.hp <= 0) {
    s.result = "loss";
    s.summary = `Lost in ${lands[s.level]} · ${s.total} glyphs`;
  }
}
export function simulate(s, dt, i, height = sand, descent = descentJS) {
  if (s.result) return;
  s.time += dt;
  s.grace -= dt;
  s.notice -= dt;
  s.pulse -= dt;
  const k = s.level,
    g = target(s),
    ground = height(s.x, s.z, k);
  if (s.echo >= 0) {
    for (let n = 0; n < 4; n++)
      if (i.tap("Digit" + (n + 1)) || i.action === "tone" + n) {
        s.events.push(notes[n]);
        if (s.song[s.echo] !== n) {
          s.echo = 0;
          message(s, "Broken chord · play from the first note");
          break;
        }
        if (++s.echo === s.song.length) {
          if (k === lands.length - 1) {
            s.result = "win";
            s.summary = `The sky sings again · ${s.total} glyphs`;
          } else {
            s.level++;
            s.hp = 5;
            s.events.push("chime");
            realm(s);
            message(s, lands[s.level] + " · scarf restored");
          }
          return;
        }
      }
    return;
  }
  const airborne = s.y > ground + 0.04;
  if (i.tap("KeyE") && s.pulse <= 0) {
    s.pulse = 2.4;
    s.events.push(notes[g.note ?? 0]);
    s.charge = Math.min(s.capacity, s.charge + 1.4);
  }
  const turn = clamp(
    axis(i, "D", "A") + (+i.down("ArrowRight") - i.down("ArrowLeft")),
    -1,
    1,
  );
  const brake = i.down("KeyS") || i.down("ArrowDown"),
    surf = (i.down("ShiftLeft") || i.down("ShiftRight")) && !brake,
    fly = i.down("Space") && s.charge > 0.05;
  const previous = s.yaw;
  // Keyboard inertia must not feed back into mouse or guide steering.
  const relax = 1 - Math.exp(-12 * dt);
  s.bankInput += (turn - s.bankInput) * relax;
  s.yaw = wrap(
    s.yaw +
      (surf && !airborne
        ? s.bankInput * 1.34
        : turn * (airborne ? 1.55 : 1.9)) *
        dt +
      (i.down("Mouse0") ? i.dx * 0.004 : 0),
  );
  if (i.down("KeyQ"))
    s.yaw = wrap(s.yaw + clamp(wrap(angle(s, g) - s.yaw), -dt * 1.9, dt * 1.9));
  const steer =
    i.down("KeyQ") || i.down("Mouse0")
      ? clamp(wrap(s.yaw - previous) / Math.max(dt * 1.34, 0.0001), -1, 1)
      : turn;
  s.steer += (steer - s.steer) * relax;
  const vx = Math.sin(s.yaw),
    vz = Math.cos(s.yaw);
  // Measure grade in the direction of travel, across a stride so that a
  // single boot depression doesn't act as a jump ramp or an extra motor.
  s.grade = clamp(
    (height(s.x + vx, s.z + vz, k) -
      height(s.x - 0.7 * vx, s.z - 0.7 * vz, k)) /
      1.7,
    -2,
    2,
  );
  s.surfing = surf && !airborne && !fly;
  if (s.surfing) {
    s.speed = descent(s.speed, s.grade, s.steer, dt);
  } else {
    const forward = i.down("KeyW") || i.down("ArrowUp") || surf || fly;
    const desired = brake
      ? -4
      : !forward
        ? 0
        : airborne
          ? 14
          : i.down("KeyX")
            ? 1.85
            : 7;
    s.speed +=
      ((desired - s.speed) * (airborne && surf ? 1 : 2.6) -
        (airborne || !desired ? 0 : 3) * s.grade) *
      dt;
  }
  if (fly) {
    s.charge = Math.max(0, s.charge - dt);
    s.vy = Math.min(6, s.vy + dt * 21);
  } else {
    s.vy = Math.max(-12, s.vy - dt * 9);
    if (!airborne)
      s.charge = Math.min(s.capacity, s.charge + dt * (surf ? 1.3 : 0.87));
  }
  if (s.vy > 0 && s.y - ground > 17) s.vy *= 0.8;
  s.x = clamp(
    s.x +
      dt * (s.speed * vx + (airborne ? Math.sin(s.time * 0.65) * k * 0.5 : 0)),
    -195,
    195,
  );
  s.z = clamp(s.z + dt * s.speed * vz, -40, s.gate.z + 50);
  const floor = height(s.x, s.z, k);
  // Carry the rising ground's normal motion into the launch. Otherwise the
  // first 0.35 m/s of lift hits the uphill slope and gets reset every tick.
  if (fly && !airborne && floor > ground && s.vy > 0 && dt > 0)
    s.vy = Math.min(6, Math.max(s.vy, (floor - ground) / dt + 21 * dt));
  s.y += s.vy * dt;
  // Follow a walkable descent instead of repeatedly launching and landing
  // when the slope recedes faster than one tick of gravity. Never pull a
  // flying actor down to a stamp, or snap across an actual drop.
  if (
    s.y <= floor ||
    (!airborne && !fly && s.vy <= 0 && ground - floor <= 0.22)
  ) {
    s.y = floor;
    s.vy = 0;
  }
  s.surfing = s.surfing && s.vy === 0 && s.y === floor;
  s.glide += ((s.surfing ? 1 : 0) - s.glide) * (1 - Math.exp(-8 * dt));
  for (const a of s.storms) {
    a.x = Math.sin(a.phase + s.time * a.speed) * 100;
    if (dist(a, s) < 8 && s.y - floor < 8 && s.pulse < 1.6) harm(s);
  }
  if (s.result) return;
  // The kite waits at forks and circles back to a traveller who strays.
  const d = dist(s, g),
    lead = Math.min(d, dist(s, s.guide) > 19 ? 4 : 13),
    a = angle(s, g);
  s.guide.x += (s.x + lead * Math.sin(a) - s.guide.x) * dt * 3;
  s.guide.z += (s.z + lead * Math.cos(a) - s.guide.z) * dt * 3;
  if (
    d < (s.pulse > 1.5 ? 10 : 6) &&
    s.y - floor >= g.alt - 0.7 &&
    s.y - floor <= g.alt + 8
  ) {
    if (g === s.gate) {
      s.echo = 0;
      s.speed = 0;
      s.surfing = false;
      s.steer = s.glide = 0;
      s.events.push("chime");
      s.notice = 0;
      return;
    }
    s.index++;
    s.total++;
    s.events.push(notes[g.note]);
    s.capacity = 4 + Math.min(5, s.total * 0.065);
    s.charge = s.capacity;
    if (s.index % 4 === 0) {
      s.hp = Math.min(5, s.hp + 1);
      message(s, "Silk woven · longer flight · +1 heart");
    }
  } else if (d < 9 && g.alt > s.y - floor + 1)
    message(s, "Hold SPACE to rise to the glyph", 0.5);
}
