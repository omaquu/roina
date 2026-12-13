import {
  state,
  tick,
  dist,
  nearest,
  pos,
  move,
  face,
  axes,
  clamp,
  burst,
  spread,
  note,
  finish,
  roll,
  cool,
} from "../legends/math.js";
export const yaw = 0.55,
  depth = 12;
export const colors = [0xd5cdbc, 0x71ed91, 0x68baff, 0xd584ff, 0xffbb33];
export const rarities = ["Worn", "Verdant", "Astral", "Royal", "Mythic"];
export const zones = [
  "Ossuary",
  "The Salt Choir",
  "Vault of Thorns",
  "Mourning Hall",
];
export const bosses = [
  "The Bell Eater",
  "Vesper Knight",
  "The Blind Thorn",
  "The Ash Regent",
];
export function dungeon(seed, floor = 1) {
  const rng = { seed },
    rooms = [],
    edges = [];
  const width = floor % 3 === 0 ? 4 : 3;
  for (let row = 0; row < 3; row++)
    for (let col = 0; col < width; col++) {
      const id = rooms.length,
        room = {
          id,
          x: col * 21 + Math.floor(roll(rng) * 4),
          z: row * 21 + Math.floor(roll(rng) * 4),
          r: 7 + Math.floor(roll(rng) * 2),
          links: [],
          level: 0,
        };
      rooms.push(room);
    }
  // Randomized spanning tree. The farthest leaf always owns the descent.
  const frontier = [0],
    seen = new Set(frontier);
  while (frontier.length) {
    const j = Math.floor(roll(rng) * frontier.length),
      a = frontier[j];
    const candidates = [a - width, a + width, a - 1, a + 1].filter(
      (b) =>
        rooms[b] &&
        !seen.has(b) &&
        (Math.abs(a - b) === width ||
          Math.floor(a / width) === Math.floor(b / width)),
    );
    if (!candidates.length) {
      frontier.splice(j, 1);
      continue;
    }
    const b = candidates[Math.floor(roll(rng) * candidates.length)],
      A = rooms[a],
      B = rooms[b];
    seen.add(b);
    frontier.push(b);
    A.links.push(b);
    B.links.push(a);
    B.level = A.level + 1;
    edges.push([a, b]);
  }
  const far = rooms.reduce((a, b) => (a.level >= b.level ? a : b));
  far.gate = true;
  far.r = 8;
  const choices = rooms
    .filter((a) => a.id && !a.gate)
    .sort((a, b) => a.links.length - b.links.length || b.level - a.level);
  for (let j = 0; j < (floor < 4 ? 3 : floor < 8 ? 4 : 5); j++)
    choices[j].seal = true;
  choices.at(-1).shrine = true;
  return { rooms, edges };
}
export function walkable(s, p, pad = 0.28) {
  for (const a of s.rooms)
    if (Math.abs(a.x - p.x) < a.r - pad && Math.abs(a.z - p.z) < a.r - pad)
      return true;
  for (const [j, k] of s.edges) {
    const a = s.rooms[j],
      b = s.rooms[k];
    if (
      Math.abs(p.x - (a.x + b.x) / 2) <
        Math.max(1.95 - pad, Math.abs(a.x - b.x) / 2) &&
      Math.abs(p.z - (a.z + b.z) / 2) <
        Math.max(1.95 - pad, Math.abs(a.z - b.z) / 2)
    )
      return true;
  }
  return false;
}
export function clearPath(s, a, b) {
  const n = Math.ceil(dist(a, b) / 0.48);
  for (let j = 1; j <= n; j++)
    if (
      !walkable(
        s,
        pos(a.x + ((b.x - a.x) * j) / n, a.z + ((b.z - a.z) * j) / n),
        0.2,
      )
    )
      return false;
  return true;
}
export function create(seed = 144) {
  const s = {
    ...state(seed),
    floor: 1,
    uid: 0,
    h: { x: 0, z: 0, hp: 245, max: 245, hit: 0, walk: 0, angle: 1.9 },
    level: 1,
    xp: 0,
    kills: 0,
    gear: [null, null, null],
    talent: [0, 0, 0],
    flasks: 3,
    dust: 0,
    height: 12,
    cd: { attack: 0, q: 0, w: 0, e: 0, r: 0 },
    safe: 0,
    focus: 100,
  };
  enter(s);
  return s;
}
function spawn(s, r, kind) {
  const boss = kind === "boss",
    elite = kind === "keeper",
    hp =
      (boss ? 960 : elite ? 255 : kind === "seer" ? 53 : 72) *
      (1 + (s.floor - 1) * 0.178);
  const a = {
    id: ++s.uid,
    room: r.id,
    kind,
    x: r.x + (boss ? 0 : (roll(s) - 0.5) * 10),
    z: r.z + (boss ? 0 : (roll(s) - 0.5) * 10),
    max: hp,
    hp,
    cd: 0.5 + roll(s),
    hit: 0,
    slow: 0,
    phase: 0,
    angle: -1.6,
  };
  s.foes.push(a);
  return a;
}
function enter(s) {
  Object.assign(s, dungeon(Math.floor(roll(s) * 1e8), s.floor), {
    foes: [],
    warn: [],
    loot: [],
    seals: 0,
    transition: false,
    goal: null,
    target: 0,
    fx: [],
    safe: 2,
    focus: 100,
    room: 0,
  });
  const start = s.rooms[0];
  Object.assign(s.h, { x: start.x, z: start.z, hp: s.h.max });
  s.flasks = Math.min(5, s.flasks + 1);
  s.need = s.rooms.filter((r) => r.seal).length;
  for (const r of s.rooms) {
    if (r.gate) continue;
    const n = r.id ? 5 + Math.floor(roll(s) * 4) + Math.floor(s.floor / 4) : 3;
    for (let j = 0; j < n; j++) {
      const a = spawn(s, r, j % 4 === 3 ? "seer" : "thrall");
      if (!r.id) {
        a.x = start.x + 4;
        a.z = start.z + (j - 1) * 3;
      }
    }
    if (r.seal) spawn(s, r, "keeper");
  }
  note(s, "Hunt purple keepers · collect their seals", "chime", 3.3);
}
export const power = (s) =>
  22 + 3 * (s.level - 1) + (s.gear[0]?.value || 0) + s.talent[0] * 5;
export const armor = (s) => (s.gear[1]?.value || 0) + s.talent[1] * 9;
export const haste = (s) =>
  1 + (s.gear[2]?.value || 0) * 0.01 + s.talent[2] * 0.1;
export const xpCap = (s) => 85 + 15 * s.level;
export function item(s, a, bonus = 0) {
  const n = roll(s),
    rarity = Math.min(
      4,
      bonus + (n < 0.035 ? 4 : n < 0.13 ? 3 : n < 0.35 ? 2 : n < 0.68 ? 1 : 0),
    ),
    slot = Math.floor(roll(s) * 3);
  const value = Math.ceil(
    (s.floor * 1.35 + rarity * 3 + roll(s) * 3) * [1.2, 2.4, 1.35][slot],
  );
  return {
    x: a.x,
    z: a.z,
    slot,
    value,
    rarity,
    name: rarities[rarity] + " " + ["brand", "mantle", "dial"][slot],
  };
}
function collect(s, a) {
  if (a.slot === -1) {
    s.flasks = Math.min(6, s.flasks + 1);
    note(s, "Ruby flask recovered", "coin");
    return;
  }
  const old = s.gear[a.slot],
    better = !old || old.value < a.value;
  if (better) s.gear[a.slot] = a;
  s.dust += better ? (old ? old.rarity + 1 : 0) : a.rarity + 1;
  note(
    s,
    a.name +
      " · +" +
      a.value +
      [" power", " armor", "% haste"][a.slot] +
      (better ? " equipped" : " salvaged"),
    "coin",
    1.8,
  );
}
function hit(s, a, n) {
  if (a.hp <= 0) return;
  a.hp = Math.max(0, a.hp - n);
  a.hit = 0.18;
  if (!a.hp) {
    s.kills++;
    s.xp += a.kind === "keeper" ? 40 : 11;
    burst(s, a, 0xd792fe, 1.1);
    if (a.kind === "keeper") {
      s.seals++;
      note(s, "Seal bound · " + s.seals + " / " + s.need, "chime");
      if (s.seals === s.need) {
        const gate = s.rooms.find((b) => b.gate);
        spawn(s, gate, "boss");
        note(s, "The crown has awakened · seek the gold gate", "alert", 4);
      }
    }
    if (a.kind === "boss") {
      if (s.floor === depth)
        finish(s, true, "The throne is cold · " + s.kills + " shades banished");
      else {
        s.transition = true;
        s.events.push("win");
        s.noticeT = 0;
      }
    } else if (a.kind === "keeper" || roll(s) < 0.24)
      s.loot.push(item(s, a, a.kind === "keeper" ? 1 : 0));
    else if (roll(s) < 0.072) s.loot.push({ ...pos(a.x, a.z), slot: -1 });
    if (s.xp >= xpCap(s)) {
      s.xp -= xpCap(s);
      s.level++;
      s.h.max += 12;
      s.h.hp = Math.min(s.h.max, s.h.hp + 66);
      note(s, "Level " + s.level + " · strength and life increased", "chime");
    }
  }
}
function advance(s, a, b, speed, dt, stop = 0.05) {
  const x = a.x,
    z = a.z,
    done = move(a, b, speed, dt, stop);
  if (!walkable(s, a)) {
    const nz = a.z;
    a.z = z;
    if (!walkable(s, a)) {
      a.x = x;
      a.z = nz;
      if (!walkable(s, a)) a.z = z;
    }
  }
  return done || (x === a.x && z === a.z);
}
function cast(s, i, point, dt) {
  const h = s.h,
    dir = axes(i, yaw),
    key = (k) =>
      i.tap(k === "w" ? "KeyX" : "Key" + k.toUpperCase()) || i.action === k;
  if (point && (i.tap("Mouse0") || i.tap("Mouse2"))) {
    const a = nearest(point, s.foes, 1.66);
    s.target = a?.id || 0;
    s.goal = a ? null : point;
  }
  if (dir.x || dir.z) {
    s.goal = null;
    s.target = 0;
    advance(s, h, pos(h.x + dir.x, h.z + dir.z), 5.65, dt);
  }
  const lock = s.foes.find((v) => v.id === s.target),
    target = lock || nearest(h, s.foes, 2.8);
  if (s.goal && advance(s, h, s.goal, 5.65, dt)) s.goal = null;
  if (lock && dist(h, lock) > 2.35) advance(s, h, lock, 5.65, dt, 2.1);
  if (
    target &&
    dist(h, target) < 2.8 &&
    clearPath(s, h, target) &&
    !s.cd.attack
  ) {
    face(h, target);
    h.hit = 0.21;
    hit(s, target, power(s));
    burst(s, h, 0xffbd4d, 0.18, 0.16, target);
    s.cd.attack = 0.54;
    s.focus = Math.min(100, s.focus + 5);
    s.events.push("shot");
  }
  if (key("r") && s.flasks && h.hp < h.max && !s.cd.r) {
    s.flasks--;
    h.hp = Math.min(h.max, h.hp + h.max * 0.56);
    s.cd.r = 4;
    s.events.push("coin");
    burst(s, h, 0xff7762, 2);
  }
  if (key("f")) {
    if (s.dust < 14) note(s, "Need 14 dust to temper");
    else {
      s.dust -= 14;
      s.talent[0]++;
      note(s, "Tempered · +5 power", "chime");
    }
  }
  if ((key("e") || i.tap("Space")) && !s.cd.e) {
    const dest =
      dir.x || dir.z
        ? pos(h.x + dir.x * 8, h.z + dir.z * 8)
        : point || pos(h.x + 5, h.z);
    for (let j = 0; j < 14; j++) if (advance(s, h, dest, 1, 0.34)) break;
    s.cd.e = 3.8;
    s.safe = 0.65;
    s.goal = null;
    s.target = 0;
    s.events.push("wind");
    burst(s, h, 0x5ffadb, 2);
  }
  for (const k of ["q", "w"])
    if (key(k) && !s.cd[k]) {
      const ice = k === "w",
        price = ice ? 36 : 24;
      if (s.focus < price) {
        note(s, "Low focus · basic hits restore it");
        continue;
      }
      s.focus -= price;
      s.cd[k] = ice ? 8.7 : 3.75;
      const r = ice ? 7.4 : 5.35;
      for (const a of s.foes)
        if (dist(a, h) < r && clearPath(s, h, a)) {
          hit(s, a, power(s) * (ice ? 1.63 : 2.55));
          if (ice) a.slow = a.kind === "boss" ? 1.1 : 3.1;
        }
      burst(s, h, ice ? 0x5ce8ff : 0xffb642, r, 0.7);
      s.events.push("boom");
    }
}
function tell(s, a, b, r, t, power) {
  s.warn.push({ x: b.x, z: b.z, r, t, left: t, power, source: a.id });
}
function think(s, a, dt) {
  const h = s.h,
    d = dist(a, h),
    boss = a.kind === "boss",
    caster = a.kind === "seer",
    elite = a.kind === "keeper",
    r = s.rooms[a.room];
  a.hit = Math.max(0, a.hit - dt);
  a.moving = false;
  a.slow -= dt;
  if (
    a.hp <= 0 ||
    a.slow > 0 ||
    d > 14 ||
    dist(h, r) > 12.5 ||
    !clearPath(s, a, h)
  )
    return;
  if (boss && a.phase < 2 && a.hp / a.max < 0.68 - a.phase * 0.34) {
    a.phase++;
    note(s, "The court rises!", "alert");
    for (let j = 0; j < 3; j++) spawn(s, r, j ? "thrall" : "seer");
  }
  a.cd -= dt;
  if (d > (caster ? 6 : boss ? 3.5 : 1.7))
    advance(s, a, h, boss ? 2.45 : elite ? 2.26 : 1.95, dt);
  else if (a.cd <= 0) {
    face(a, h);
    a.cd = boss ? 2.25 - a.phase * 0.35 : caster ? 3.2 : 1.96 + roll(s) * 0.5;
    tell(
      s,
      a,
      h,
      boss ? 2.65 : elite ? 2 : caster ? 1.72 : 1.19,
      boss ? 0.99 : caster ? 0.92 : 0.6,
      boss ? 41 : elite ? 20 : caster ? 16 : 12,
    );
    if (boss) {
      for (let j = 0; j < 6; j++) {
        const v = s.t + (j * Math.PI) / 3;
        tell(
          s,
          a,
          pos(a.x + 4.4 * Math.cos(v), a.z + 4.4 * Math.sin(v)),
          1.64,
          1.35,
          29,
        );
      }
    }
  }
}
export function simulate(s, dt, i, point = null) {
  if (s.result) return;
  tick(s, dt);
  if (s.transition) {
    for (let j = 0; j < 3; j++)
      if (i.action === "gift" + j || i.tap("Digit" + (j + 1))) {
        s.talent[j]++;
        s.floor++;
        enter(s);
        break;
      }
    return;
  }
  const h = s.h;
  h.moving = false;
  h.hit = Math.max(0, h.hit - dt);
  s.safe -= dt;
  cool(s.cd, dt * haste(s));
  s.focus = Math.min(100, s.focus + dt * 5.2);
  s.height = clamp(s.height + (i.wheel || 0) * 0.012, 9, 20);
  cast(s, i, point, dt);
  if (s.transition || s.result) return;
  const room = nearest(h, s.rooms);
  s.room = room.id;
  if (room.shrine && dist(h, room) < 2) {
    room.shrine = false;
    h.hp = h.max;
    s.flasks = Math.min(6, s.flasks + 1);
    note(s, "Well of mercy · restored", "chime");
  }
  for (const a of s.foes) think(s, a, dt);
  s.foes = s.foes.filter((a) => a.hp > 0);
  const active = s.foes.filter((a) => dist(h, a) < 14);
  spread(active, dt, 1.12);
  for (const a of active)
    if (!walkable(s, a)) {
      const r = s.rooms[a.room];
      a.x = clamp(a.x, r.x - r.r + 0.48, r.x + r.r - 0.48);
      a.z = clamp(a.z, r.z - r.r + 0.48, r.z + r.r - 0.48);
    }
  s.warn = s.warn.filter((a) => {
    if (!s.foes.some((b) => a.source === b.id)) return false;
    if ((a.left -= dt) > 0) return true;
    burst(s, a, 0xff5135, a.r, 0.25);
    if (dist(h, a) < a.r && s.safe <= 0) {
      h.hp = Math.max(
        0,
        h.hp - (a.power * (1 + s.floor * 0.125) * 100) / (100 + armor(s)),
      );
      s.safe = 0.32;
      s.events.push("hit");
    }
    return false;
  });
  s.loot = s.loot.filter((a) => {
    if (dist(h, a) > 1.95) return true;
    collect(s, a);
    return false;
  });
  if (!h.hp)
    finish(
      s,
      false,
      "Lost in " +
        zones[Math.floor((s.floor - 1) / 3)] +
        " · depth " +
        s.floor +
        " · " +
        s.kills +
        " shades",
    );
}
