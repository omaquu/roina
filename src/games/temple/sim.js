import { move, dist, angle, clamp, message, rand } from "../expedition/math.js";
export const names = [
  "Jade Mouth",
  "Orchid Basin",
  "The Twin Rivers",
  "Flood Archive",
  "House of Echoes",
  "Lotus Stair",
  "Garden of Teeth",
  "Broken Calendar",
  "Vault of Rain",
  "Sunken Throne",
];
export const symbols = ["Sun", "Reed", "Eye", "Wave", "Moon"];
export const sigils = ["☀", "Ⅱ", "◉", "≈", "☾"];
export const directions = ["North", "East", "South", "West"];
export function floor(z) {
  return z < 17 ? 0 : z < 39 ? 2.45 : z < 50 ? -9 : z < 66 ? 2.45 : 5;
}
export function active(s, a) {
  return ((s.time + a.offset) % a.period) / a.period;
}
export function chamber(s) {
  const k = s.level,
    r = rand(904 + k * 73),
    sign = k % 2 ? -1 : 1;
  const plates = Array.from({ length: 3 + Math.floor(k / 4) }, (_, j) => ({
    x: [-8, 0, 8, -5, 5][j] * sign,
    z: [25, 31, 25, 35, 35][j],
    id: j,
    lit: false,
  }));
  let order = plates.map((p) => p.id);
  for (let j = order.length - 1; j > 0; j--) {
    let a = Math.floor(r() * (j + 1));
    [order[j], order[a]] = [order[a], order[j]];
  }
  const mirrors = Array.from({ length: 2 + Math.floor(k / 4) }, (_, j) => ({
    x: [-8, 8, 0, -6][j] * sign,
    z: [71, 72, 78, 82][j],
    id: j,
    dir: Math.floor(4 * r()),
    goal: (k + j * 3 + Math.floor(3 * r())) % 4,
  }));
  if (mirrors.every((m) => m.dir === m.goal))
    mirrors[0].dir = (mirrors[0].dir + 1) % 4;
  const guards = Array.from({ length: 2 + Math.floor(k / 2) }, (_, j) => ({
    x: (j % 2 ? 7 : -7) * sign,
    z: j < 2 ? 60 : 76 + (j % 3) * 3,
    zone: j < 2 ? 0 : 1,
    life: 5 + Math.floor(k / 3) + (k === 9 && j === 5 ? 16 : 0),
    timer: j * 0.45,
    cast: 0,
    flash: 0,
    heading: Math.PI,
  }));
  const traps = Array.from({ length: 4 + Math.floor(k / 2) }, (_, j) => ({
    x: (r() - 0.5) * 8,
    z: [13, 21, 54, 64, 28, 58, 74, 80][j],
    offset: r() * 3,
    period: 3.3 - k * 0.105,
    dart: j % 2 === 1,
    prev: 0,
  }));
  Object.assign(s, {
    x: 0,
    z: 1,
    y: 0,
    yaw: 0,
    vy: 0,
    move: 0,
    climb: null,
    rope: null,
    anchor: sign * (k % 3) * 3,
    plates,
    order,
    count: 0,
    mirrors,
    guards,
    traps,
    darts: [],
    bolts: [],
    torches: [
      { x: -7 * sign, z: 6, lit: false },
      { x: 7 * sign, z: 11, lit: false },
    ],
    hp: s.maxHp,
    inv: 0,
    fire: 0,
    book: false,
    checkpoint: { x: 0, z: 1 },
    lastPlate: -1,
  });
}
export function create() {
  let s = {
    time: 0,
    result: null,
    events: [],
    level: 0,
    lives: 4,
    maxHp: 7,
    weapon: 0,
    notice: 0,
    kills: 0,
  };
  chamber(s);
  return s;
}
export function clue(s) {
  if (s.torches.some((t) => !t.lit))
    return "The two bowls feed the root. Light both flames, then climb the gold rim.";
  if (s.count < s.order.length)
    return (
      "Read the seals from dawn to dusk. " +
      s.order.map((j) => symbols[j]).join(", ") +
      ". Jump over other seals to avoid resetting the order."
    );
  if (s.z < 50)
    return "The turquoise knot carries a traveller across the flood. Vault on the upswing, just before the rope turns back.";
  if (s.guards.some((g) => g.life > 0))
    return "The wardens wake at the sound of feet. Dodge their fire. Clear both courts.";
  const clue =
    s.level < 6
      ? s.mirrors.map((m) => directions[m.goal])
      : s.mirrors.map(
          (m) =>
            [
              "towards the pole star",
              "towards sunrise",
              "opposite the pole star",
              "towards sunset",
            ][m.goal],
        );
  return (
    (s.level >= 3 ? "A mirror turns the next one too. " : "") +
    "Turn the mirrors from one to " +
    s.mirrors.length +
    ". " +
    clue.join(", ") +
    "."
  );
}
export function goal(s) {
  if (s.rope)
    return {
      x: s.anchor,
      z: 52,
      text: s.rope.release
        ? "Vaulting to the far bank"
        : s.rope.t > 1
          ? "Returning · E at the bank to retry"
          : s.rope.t >= 0.62
            ? "SPACE NOW · Release rope"
            : "Wait for the upswing",
    };
  let t = s.torches.find((t) => !t.lit);
  if (t) return { ...t, text: "E · Ignite the brazier" };
  if (s.z < 17) return { x: 0, z: 17, text: "Space · Mantle the gold ledge" };
  if (s.count < s.order.length)
    return {
      ...s.plates[s.order[s.count]],
      text:
        "Step on " +
        symbols[s.order[s.count]] +
        " · " +
        (s.count + 1) +
        " / " +
        s.order.length,
    };
  if (s.z < 50)
    return { x: s.anchor, z: 38, text: "E · Swing from the turquoise knot" };
  let guard = s.guards.find((g) => g.life > 0 && g.zone === 0);
  if (guard) return { ...guard, text: "Clear the river wardens" };
  if (s.z < 66) return { x: 0, z: 66, text: "Space · Scale the upper court" };
  guard = s.guards.find((g) => g.life > 0);
  if (guard) return { ...guard, text: "Clear the shrine wardens" };
  let m = s.mirrors.find((m) => m.dir !== m.goal);
  if (m)
    return {
      ...m,
      text: `E · Mirror ${m.id + 1}: ${directions[m.dir]} → ${s.level < 3 ? directions[m.goal] : "J for the inscription"}`,
    };
  return {
    x: 0,
    z: 85,
    text: s.level === 9 ? "E · Claim the relic" : "E · Enter the sun door",
  };
}
function hurt(s, fall = false) {
  if (s.inv <= 0 || fall) {
    s.hp--;
    s.events.push("hit");
    s.inv = 1.5;
  }
  if (s.hp <= 0) {
    if (--s.lives <= 0) {
      s.result = "loss";
      s.summary = `Lost at ${names[s.level]} · ${s.kills} wardens`;
      return;
    }
    s.hp = s.maxHp;
    s.darts = [];
    fall = true;
    message(s, "Journal recovered · back at camp");
  }
  if (fall) {
    Object.assign(s, s.checkpoint);
    s.y = floor(s.z);
    s.vy = 0;
    s.rope = s.climb = null;
  }
}
function cross(s, dt, i) {
  if (s.climb) {
    let c = s.climb;
    c.t += dt * 1.35;
    let t = Math.min(1, c.t);
    s.z = c.z + 1.6 * t * t;
    s.y = c.y + (floor(c.z + 1.6) - c.y) * Math.sin(t * 1.57);
    if (t === 1) {
      s.y = floor(s.z);
      s.climb = null;
      s.checkpoint = { x: s.x, z: s.z };
    }
    return;
  }
  if (s.rope) {
    const r = s.rope;
    r.t += dt * 0.59;
    if (
      !r.release &&
      r.t >= 0.62 &&
      r.t <= 1 &&
      (i.tap("Space") || s.level === 0)
    ) {
      r.release = r.t;
      s.events.push("jump");
    }
    const t = r.release ? Math.min(r.t, 1) : Math.max(0, 1 - Math.abs(1 - r.t));
    s.z = r.z + (51.7 - r.z) * (0.5 - 0.5 * Math.cos(t * Math.PI));
    s.x = r.x + (s.anchor - r.x) * t;
    s.y = 2.45 - 2.7 * Math.sin(t * Math.PI);
    if (r.release)
      s.y +=
        1.46 *
        Math.sin((Math.PI * (t - r.release)) / Math.max(0.001, 1 - r.release));
    if (r.release && t === 1) {
      s.rope = null;
      s.checkpoint = { x: s.x, z: s.z };
      s.inv = 1.2;
    } else if (r.t >= 2) {
      s.rope = null;
      message(s, "Try E again · Space at the far bank", 1.8);
    }
    return;
  }
  const [dx, dz] = move(i),
    speed = i.down("ShiftLeft") ? 7 : 4.7,
    y = floor(s.z);
  s.move = Math.hypot(dx, dz);
  if (s.move) s.yaw = Math.atan2(dx, dz);
  if (
    s.z < 39 &&
    s.count === s.order.length &&
    Math.hypot(s.x - s.anchor, s.z - 38) < 3 &&
    i.tap("KeyE")
  ) {
    s.rope = { t: 0, x: s.x, z: s.z };
    s.notice = 0;
    s.yaw = 0;
    s.events.push("wind");
    return;
  }
  if (i.tap("Space")) {
    const wall = s.z < 17 ? 17 : 66;
    if (s.z < wall && s.z > wall - 2.5 && s.z > 0) {
      if (
        (wall === 17 && s.torches.some((t) => !t.lit)) ||
        (wall === 66 && s.guards.some((g) => !g.zone && g.life > 0))
      ) {
        message(s, "The seal is still closed");
        return;
      }
      s.climb = { z: wall - 0.65, y: s.y, t: 0 };
      s.vy = 0;
      s.events.push("jump");
      return;
    }
    if (s.y <= y + 0.01) {
      s.vy = 7;
      s.events.push("jump");
    }
  }
  s.x = clamp(s.x + dx * dt * speed, -10.65, 10.65);
  const next = clamp(
    s.z + dz * dt * speed,
    s.checkpoint.z === 1 ? -1 : Math.floor(s.checkpoint.z),
    86,
  );
  if (floor(next) <= s.y + 0.08) s.z = next;
  s.vy -= dt * 19;
  s.y += s.vy * dt;
  if (s.y <= floor(s.z)) {
    s.y = floor(s.z);
    s.vy = 0;
  }
  if (s.y < -2) hurt(s, true);
}
export function simulate(s, dt, i) {
  if (s.result) return;
  if (i.tap("KeyJ")) {
    s.book = !s.book;
    if (s.book) s.events.push(":" + clue(s));
  }
  if (s.book) return;
  s.time += dt;
  s.inv -= dt;
  s.notice -= dt;
  s.fire -= dt;
  if (i.tap("KeyQ")) {
    s.weapon = 1 - s.weapon;
    s.events.push("click");
  }
  cross(s, dt, i);
  if (s.rope || s.climb || s.result) return;
  if (i.tap("KeyE")) {
    for (const t of s.torches)
      if (!t.lit && dist(t, s) < 2.7) {
        t.lit = true;
        s.events.push("chime");
        if (s.torches.every((a) => a.lit)) s.events.push(":" + clue(s));
      }
    for (const m of s.mirrors)
      if (dist(s, m) < 2.7) {
        m.dir = (m.dir + 1) % 4;
        const next = s.mirrors[m.id + 1];
        if (next && s.level >= 3) next.dir = (next.dir + 1) % 4;
        s.events.push(m.dir === m.goal ? "chime" : "click");
        message(s, `Mirror ${m.id + 1} · ${directions[m.dir]}`, 1);
      }
    if (goal(s).z === 85 && dist(s, goal(s)) < 3) {
      if (s.level === names.length - 1) {
        s.result = "win";
        s.summary = `The Rain Heart recovered · ${s.kills} wardens`;
        return;
      }
      s.level++;
      s.maxHp += s.level % 2;
      s.lives = Math.min(5, s.lives + 1);
      chamber(s);
      s.events.push("chime");
      message(s, "Camp supplied · +1 life");
      return;
    }
  }
  const p = s.plates.find((p) => dist(p, s) < 1.36 && s.y <= 2.6);
  if (p && s.lastPlate !== p.id && s.count < s.order.length) {
    if (p.id === s.order[s.count]) {
      s.count++;
      p.lit = true;
      s.events.push("chime");
    } else {
      s.count = 0;
      s.plates.forEach((a) => (a.lit = false));
      message(s, "Wrong seal · sequence reset");
      s.events.push("alert");
    }
  }
  s.lastPlate = p?.id ?? -1;
  function dart(a, dx, dz, spd) {
    s.darts.push({
      x: a.x,
      z: a.z,
      y: floor(a.z) + 0.68,
      dx: dx * spd,
      dz: dz * spd,
      t: 3,
    });
  }
  for (const a of s.traps) {
    let f = active(s, a);
    if (a.dart && f < a.prev && Math.abs(a.z - s.z) < 16)
      dart({ x: -11, z: a.z }, 1, 0, 12);
    if (
      !a.dart &&
      f > 0.63 &&
      Math.abs(a.x - s.x) < 5.4 &&
      Math.abs(a.z - s.z) < 0.92 &&
      s.y - floor(a.z) < 0.8
    )
      hurt(s);
    a.prev = f;
  }
  const foes = s.guards
    .filter((g) => g.life > 0 && floor(g.z) === floor(s.z) && s.z >= 50)
    .sort((a, b) => dist(a, s) - dist(b, s));
  if (
    foes.length &&
    s.fire <= 0 &&
    (i.down("KeyF") || i.down("Mouse0") || i.tap("KeyF"))
  ) {
    const g = foes[0];
    s.fire = s.weapon ? 0.225 : 0.79;
    s.yaw = angle(s, g);
    s.events.push("shot");
    s.bolts.push({
      x: s.x,
      y: s.y + 1.15,
      z: s.z,
      to: s.guards.indexOf(g),
      power: (s.weapon ? 1 : 4) + (s.weapon ? 0 : Math.floor(s.level / 3)),
    });
  }
  for (const b of s.bolts) {
    let g = s.guards[b.to],
      d = dist(g, b),
      a = angle(b, g);
    b.x += dt * 31 * Math.sin(a);
    b.z += dt * 31 * Math.cos(a);
    if (d < 1 || g.life <= 0) {
      b.dead = true;
      if (g.life > 0) {
        g.life -= b.power;
        g.flash = 0.16;
        s.events.push("hit");
        if (g.life <= 0) {
          s.kills++;
          s.hp = Math.min(s.maxHp, s.hp + 1);
          s.events.push("coin");
        }
      }
    }
  }
  s.bolts = s.bolts.filter((b) => !b.dead);
  for (const g of foes) {
    if (g.life <= 0) continue;
    g.timer -= dt;
    g.flash -= dt;
    const a = angle(g, s),
      d = dist(g, s);
    if (g.cast > 0) {
      g.cast -= dt;
      if (g.cast <= 0) {
        dart(g, Math.sin(g.heading), Math.cos(g.heading), 7 + s.level * 0.35);
        g.timer = 1.9 - s.level * 0.065;
      }
    } else if (g.timer <= 0 && d < 18) {
      g.cast = 0.75;
      g.heading = a;
      s.events.push("alert");
    } else {
      g.heading = a;
      let side = Math.sin(s.time * 1.7 + g.z) * 1.75;
      g.x = clamp(g.x + dt * (side + Math.sin(a) * (d > 5 ? 2 : -1)), -10, 10);
      g.z = clamp(
        g.z + dt * Math.cos(a) * (d > 5 ? 2 : -1),
        g.zone ? 68 : 52,
        g.zone ? 84 : 64,
      );
    }
  }
  for (const a of s.darts) {
    a.t -= dt;
    a.x += dt * a.dx;
    a.z += dt * a.dz;
    if (dist(a, s) < 0.62 && a.y > s.y && a.y < s.y + 1.8) {
      a.t = 0;
      hurt(s);
    }
  }
  s.darts = s.darts.filter((a) => a.t > 0 && Math.abs(a.x) < 12);
}
