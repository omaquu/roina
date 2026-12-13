import {
  start,
  advance,
  fail,
  walk,
  hash,
  axis,
  clamp,
  note,
} from "../atlas/math.js";

export const hours = [
  "First light",
  "Pendulum ferry",
  "The escapement",
  "Kite wall",
  "Vermilion guards",
  "Vault springs",
  "Porcelain run",
  "Crosswinds",
  "False chimes",
  "Scarlet gears",
  "High orrery",
  "Midnight bell",
];
const themes = [
  "ggggg",
  "gmgmg",
  "legel",
  "gwmgw",
  "bmgbl",
  "sgslg",
  "cgmcc",
  "lwmsm",
  "bccbw",
  "mbslb",
  "wclws",
  "bswcm",
];
// Five jewels between winding posts. Later hours interleave previous mechanics.
export function create() {
  const track = [];
  let z = 0,
    y = 0,
    x = 0;
  for (let id = 0; id <= 288; id++) {
    const h = Math.min(11, Math.floor(id / 24)),
      j = id % 6,
      prev = track.at(-1),
      side = Math.floor(id / 6) % 2 ? 1 : -1;
    const style = h && Math.floor(id / 6) % 4 === 3 ? h - 1 : h;
    let kind = j ? themes[style][(j - 1 + Math.floor(id / 6)) % 5] : "post";
    if (id) {
      z -=
        prev.kind === "s"
          ? 11.8
          : h > 1 && id % 7 === 4
            ? 10
            : 5.7 + Math.min(1.7, h * 0.18) + hash(id) * 0.6;
      x += clamp(Math.sin(id * 0.83) * 3.1 - x * 0.18, -3.6, 3.6);
      y +=
        prev.kind === "s"
          ? 3.4
          : prev.kind === "w"
            ? 3.65
            : id % 4 === 0
              ? -0.95
              : 0.65;
    }
    track.push({
      id,
      h,
      kind,
      x,
      y,
      z,
      baseX: x,
      baseY: y,
      r: j ? 2.45 - h * 0.052 : 3.65,
      side,
      got: false,
      broken: 0,
      fuse: 0,
      botX: x + 3,
      botZ: z,
      stun: 0,
    });
  }
  return {
    ...start(8),
    track,
    on: 0,
    vx: 0,
    vz: 0,
    check: 0,
    grace: 6,
    buffer: 0,
    air: 1,
    charges: 1,
    dash: 0,
    wall: 0,
    lock: 0,
    gems: 0,
    bonus: 0,
    wind: 0,
    magnet: 0,
    spring: 0,
    face: 0,
  };
}
export const quota = (s) => (s.check >= 216 ? 4 : 3);
export const local = (s) =>
  s.track.slice(s.check + 1, s.check + 6).filter((p) => p.got).length;
export const area = (s) =>
  s.track.slice(Math.max(0, s.check - 3), s.check + 22);
export const intact = (p, t) => p.broken <= t;
function reset(s, cost) {
  const p = s.track[s.check];
  Object.assign(s, {
    x: p.x,
    y: p.y,
    z: p.z,
    on: p.id,
    vx: 0,
    vy: 0,
    vz: 0,
    air: 1,
    dash: 0,
    wall: 0,
    lock: 0,
    inv: 1.6,
  });
  s.hp -= cost;
  note(
    s,
    cost ? "Rewound to winding post" : "Rewound · jewels kept",
    cost ? "hit" : "click",
  );
}
function post(s, p) {
  if (p.id !== s.check + 6 || local(s) < quota(s)) return;
  if (local(s) === 5) s.bonus++;
  s.check = p.id;
  s.hp = Math.min(s.max, s.hp + 1);
  if (p.id === s.track.length - 1) {
    s.result = "win";
    s.summary = `Midnight rings • ${s.gems} jewels • ${s.bonus} perfect sectors`;
    return;
  }
  if (p.id % 24 === 0) {
    s.wind++;
    s.hp = s.max;
    note(s, "Hour restored · choose a gear", "chime", 3);
  } else note(s, "Post wound · +1 heart", "chime", 1.2);
}
export function simulate(s, dt, i) {
  if (fail(s, "Mainspring unwound · " + s.gems + " jewels")) return;
  advance(s, dt);
  if (s.wind) {
    for (const [k, id] of ["magnet", "spring", "max"].entries())
      if (i.tap("Digit" + (k + 1)) || i.action === id) {
        if (s[id] >= (k === 2 ? 14 : 4)) {
          note(s, "Already tuned", "click");
          break;
        }
        s[id]++;
        s.wind--;
        if (k === 2) s.hp++;
        note(s, ["Wider pickup", "Stronger jumps", "Extra heart"][k]);
        break;
      }
  }
  if (i.tap("KeyR")) reset(s, 0);
  const list = area(s),
    t = s.t;
  for (const p of list) {
    const x = p.x,
      y = p.y,
      phase = t * 1.6 + p.id;
    if (p.kind === "m") p.x = p.baseX + Math.sin(phase) * 2.35;
    if (p.kind === "l") p.y = p.baseY + Math.sin(phase) * 1.3;
    if (p.fuse > 0 && (p.fuse -= dt) <= 0) {
      p.broken = t + 3;
      s.events.push("boom");
    }
    if (s.on === p.id) {
      s.x += p.x - x;
      s.y += p.y - y;
      if (!intact(p, t)) s.on = -1;
    }
    if (p.kind === "b" && t >= p.stun) {
      const hunt = Math.abs(s.z - p.z) < 4,
        rate = Math.min(dt * (hunt ? 2 : 4), 1);
      p.botX +=
        ((hunt ? clamp(s.x, p.x - 2, p.x + 2) : p.x + Math.sin(phase) * 2) -
          p.botX) *
        rate;
      p.botZ += ((hunt ? clamp(s.z, p.z - 1, p.z + 1) : p.z) - p.botZ) * rate;
      if (Math.hypot(p.botX - s.x, p.botZ - s.z, s.y - p.y) < 1.02) {
        if (s.dash > 0) {
          p.stun = t + 4;
          s.events.push("boom");
        } else if (s.inv <= 0) {
          s.hp--;
          s.inv = 2;
          s.vy = 6;
          s.events.push("hit");
        }
      }
    }
  }
  let [dx, dz] = axis(i);
  s.lock -= dt;
  if (dx || dz) s.face = Math.atan2(-dx, -dz);
  if (s.on >= 0) {
    s.grace = 6;
    s.air = 1;
    s.charges = 1;
  } else s.grace--;
  s.buffer = i.tap("Space") ? 8 : s.buffer - 1;
  let boost = 0;
  if (s.buffer > 0) {
    if (s.grace > 0) boost = 11.4;
    else if (s.wall) {
      boost = 12.8;
      s.vx = -s.wall * 5.5;
      s.lock = 0.14;
      s.air = 1;
      s.charges = 1;
    } else if (s.air) {
      boost = 10.6;
      s.air--;
    }
  }
  if (boost) {
    s.vy = boost + s.spring * 0.35;
    s.on = -1;
    s.grace = 0;
    s.buffer = 0;
    s.dash = 0;
    s.events.push("jump");
  }
  if (i.up("Space") && s.vy > 5) s.vy *= 0.74;
  if (
    (i.tap("ShiftLeft") || i.tap("ShiftRight") || i.tap("KeyE")) &&
    s.charges
  ) {
    if (!dx && !dz) dz = -1;
    s.charges--;
    s.dash = 0.17;
    s.vx = dx * 21;
    s.vz = dz * 21;
    s.vy = 0;
    s.events.push("wind");
  }
  if (s.dash <= 0) {
    const a = dt * (s.on >= 0 ? 78 : 49);
    if (s.lock <= 0) s.vx += clamp(dx * 7.9 - s.vx, -a, a);
    s.vz += clamp(dz * 7.9 - s.vz, -a, a);
    s.vy = Math.max(-23, s.vy - dt * (s.vy < 0 ? 35 : 29));
  } else if ((s.dash -= dt) <= 0) {
    s.vx *= 0.38;
    s.vz *= 0.38;
  }
  const last = s.y;
  s.x += dt * s.vx;
  s.z += dt * s.vz;
  s.y += dt * s.vy;
  s.on = -1;
  s.wall = 0;
  const gate = s.track[s.check + 6];
  s.z = Math.max(s.z, gate.z - 1.6);
  for (const p of list) {
    const dist = Math.hypot(s.x - p.x, s.z - p.z);
    if (
      p.kind === "w" &&
      Math.abs(s.z - p.z) < 2.8 &&
      s.y > p.y - 1 &&
      s.y < p.y + 5.4 &&
      Math.abs(s.x - p.x - p.side * 2) < 0.68
    ) {
      s.wall = p.side;
      s.x = p.x + p.side * 1.4;
      s.vy = Math.max(s.vy, -2.5);
      s.vx = 0;
    }
    if (
      !p.got &&
      p.kind !== "post" &&
      dist < 1.53 + s.magnet * 0.38 &&
      Math.abs(s.y - p.y) < 2 + s.magnet * 0.25
    ) {
      p.got = true;
      s.gems++;
      s.events.push("coin");
    }
    if (
      !intact(p, t) ||
      dist > p.r + 0.13 ||
      last < p.y - 0.065 ||
      s.y > p.y ||
      s.vy > 0
    )
      continue;
    s.y = p.y;
    s.vy = 0;
    s.on = p.id;
    if (p.kind === "c" && p.fuse <= 0) p.fuse = 0.87;
    if (p.kind === "s") {
      s.vy = 16;
      s.on = -1;
      s.grace = 0;
      s.air = 1;
      s.charges = 1;
      s.events.push("jump");
    }
    if (p.kind === "post") post(s, p);
  }
  walk(s, s.on >= 0 ? Math.hypot(s.vx, s.vz) * dt : 0);
  if (s.y < s.track[s.check].y - 7 || s.z > s.track[s.check].z + 18)
    reset(s, 1);
  fail(s, "Mainspring unwound · " + s.gems + " jewels");
}
