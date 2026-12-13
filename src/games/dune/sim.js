import {
  clamp,
  dist,
  angle,
  wrap,
  axis,
  message,
  rand,
} from "../expedition/math.js";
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
export const sand = (x, z, k) =>
  6 * Math.sin(x * 0.036 + z * 0.051 + k) +
  3.6 * Math.cos(z * 0.077 - x * 0.022 + 1.6 * k) +
  2.1 * Math.sin(x * 0.079 + z * 0.036) -
  0.026 * z;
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
    z: 70 + (j * (s.gate.z - 100)) / (4 + k * 2),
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
export function simulate(s, dt, i) {
  if (s.result) return;
  s.time += dt;
  s.grace -= dt;
  s.notice -= dt;
  s.pulse -= dt;
  const k = s.level,
    g = target(s),
    ground = sand(s.x, s.z, k);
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
  const turn =
    axis(i, "D", "A") + (+i.down("ArrowRight") - i.down("ArrowLeft"));
  s.yaw = wrap(
    s.yaw +
      turn * dt * (airborne ? 1.55 : 1.9) +
      (i.down("Mouse0") ? i.dx * 0.004 : 0),
  );
  if (i.down("KeyQ"))
    s.yaw = wrap(s.yaw + clamp(wrap(angle(s, g) - s.yaw), -dt * 1.9, dt * 1.9));
  let surf = i.down("ShiftLeft") || i.down("ShiftRight"),
    fly = i.down("Space") && s.charge > 0.05;
  let vx = Math.sin(s.yaw),
    vz = Math.cos(s.yaw),
    slope = sand(s.x + vx, s.z + vz, k) - ground;
  let desired =
    i.down("KeyW") || i.down("ArrowUp") || surf || fly
      ? airborne
        ? 14
        : surf
          ? 13
          : 7
      : 0;
  if (i.down("KeyS")) desired = -4;
  s.speed +=
    ((desired - s.speed) * (surf ? 1 : 2.6) -
      (airborne || !desired ? 0 : surf ? 11 : 3) * slope) *
    dt;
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
  const floor = sand(s.x, s.z, k);
  s.y += s.vy * dt;
  if (s.y <= floor) {
    s.y = floor;
    s.vy = 0;
  }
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
