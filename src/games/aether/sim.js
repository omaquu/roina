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
  cool,
  note,
  finish,
  roll,
} from "../legends/math.js";
export const stages = [
  "Spring Court",
  "Ember Vale",
  "The Winter Spire",
  "Eclipse Bastion",
];
export const lanes = ["North", "Middle", "South"];
export const laneZ = (x, l) => l * 22 * clamp((44 - Math.abs(x)) / 17, 0, 1);
export const yaw = -0.48;
function unit(s, kind, side, x, z, hp, power, range, rate, lane = 0) {
  const a = {
    kind,
    side,
    x,
    z,
    lane,
    hp,
    max: hp,
    power,
    range,
    rate,
    id: ++s.uid,
    cd: 0,
    hit: 0,
    stun: 0,
    fixed: ["core", "spire"].includes(kind),
    angle: -side * 1.57,
  };
  s.units.push(a);
  return a;
}
export function create(seed = 54) {
  const s = {
    ...state(seed),
    stage: 0,
    uid: 0,
    deaths: 0,
    kills: 0,
    load: [0, 0, 0],
    height: 14,
  };
  battle(s);
  return s;
}
function battle(s) {
  Object.assign(s, {
    units: [],
    fx: [],
    wave: 0,
    waveT: 0,
    elapsed: 0,
    cd: { q: 0, w: 0, e: 0, r: 0 },
    target: 0,
    goal: null,
    dead: 0,
    gold: 0,
    xp: 0,
    level: 1,
    upgrades: [0, 0, 0],
    captainT: 10,
    transition: false,
    ward: 0,
  });
  for (const side of [-1, 1]) {
    unit(s, "core", side, 44 * side, 0, 1800 + 300 * s.stage, 32, 8, 1);
    for (const l of [-1, 0, 1])
      for (const x of [13, 26])
        unit(
          s,
          "spire",
          side,
          x * side,
          l * 22,
          950 + 180 * s.stage,
          29 + s.stage * 2,
          8,
          1,
          l,
        );
  }
  const h = unit(
    s,
    "hero",
    -1,
    -38,
    2.4,
    340 + 65 * s.load[1],
    24 + 6 * s.load[0],
    5.9,
    0.55,
  );
  s.hero = h.id;
  wave(s);
  note(s, "Follow a wave east. Allies break spire armor.", "chime", 5);
}
function wave(s) {
  s.wave++;
  s.waveT = 17;
  for (const side of [-1, 1])
    for (const l of [-1, 0, 1]) {
      const bonus =
        (side < 0 ? s.upgrades[2] * 0.08 : s.stage * 0.045) +
        Math.min(0.7, s.wave * 0.014);
      const champion =
        s.wave % 3 === 0 ||
        (side > 0 && s.stage >= 2 && l === (s.wave % 3) - 1);
      for (let j = 0; j < (champion ? 5 : 4); j++) {
        const x = (37 + j * 1.14) * side,
          z = laneZ(x, l) + ((j % 2) - 0.5) * 1.5;
        const big = j === 4,
          ranged = j >= 2;
        unit(
          s,
          big ? "giant" : ranged ? "spark" : "guard",
          side,
          x,
          z,
          Math.round((big ? 200 : ranged ? 64 : 98) * (1 + bonus)),
          (big ? 17 : ranged ? 10 : 8) * (1 + bonus),
          ranged ? 4.7 : 1.55,
          1.25,
          l,
        );
      }
    }
}
export const hero = (s) => s.units.find((a) => a.id === s.hero);
export const towers = (s, side) =>
  s.units.filter((a) => a.side === side && a.kind === "spire" && a.hp > 0)
    .length;
export const threshold = (s) => 50 + 20 * s.level;
function damage(s, a, b, n) {
  if (b.hp <= 0) return;
  if (b.kind === "core" && towers(s, b.side)) return;
  if (b.kind === "hero" && s.ward > 0) n *= 0.32;
  if (b.fixed && a.kind === "hero")
    n *= nearest(
      b,
      s.units,
      8.5,
      (v) => v !== a && v.side < 0 && !v.fixed && v.hp > 0,
    )
      ? 0.63
      : 0.11;
  b.hp = Math.max(0, b.hp - n);
  if (b.hp) return;
  const h = hero(s);
  if (b.side > 0) {
    const value = b.fixed
      ? 70
      : b.kind === "captain"
        ? 50
        : dist(h, b) < 14
          ? 13
          : 2;
    s.gold += value;
    s.xp += value;
    if (a === h) s.kills++;
    if (b.fixed)
      note(s, lanes[b.lane + 1] + " spire shattered · +70 amber", "boom");
    if (s.xp >= threshold(s)) {
      s.xp -= threshold(s);
      s.level++;
      h.power += 3;
      h.max += 23;
      if (h.hp > 0) h.hp = Math.min(h.max, h.hp + 60);
      note(s, "Level " + s.level + " · stronger spells and vitality", "chime");
    }
  } else if (b.kind === "hero") {
    s.deaths++;
    s.dead = 7;
    s.goal = null;
    s.target = 0;
    note(s, "Fallen · returning to the fountain", "loss");
  } else if (b.kind === "spire")
    note(s, lanes[b.lane + 1] + " defense lost!", "alert");
  if (b.kind === "captain") s.captainT = 27;
  burst(s, b, b.side < 0 ? 0x56ecff : 0xff8167, b.fixed ? 4 : 1.15);
}
export const cost = (s, j) => 95 + 55 * s.upgrades[j];
function player(s, h, dt, i, point) {
  if (h.hp <= 0) {
    if ((s.dead -= dt) <= 0) {
      h.hp = h.max;
      h.x = -39;
      h.z = 0;
      s.ward = 3;
    }
    return;
  }
  const act = (k) =>
    i.tap(k === "w" ? "KeyX" : "Key" + k.toUpperCase()) || i.action === k;
  const opponent = (a) => a.side > 0 && a.hp > 0;
  for (let j = 0; j < 3; j++)
    if (i.tap("Digit" + (j + 1)) || i.action === "buy" + j) {
      const price = cost(s, j);
      if (s.gold < price) {
        note(s, "Need " + price + " amber");
        continue;
      }
      s.gold -= price;
      s.upgrades[j]++;
      if (!j) h.power += 7;
      if (j === 1) {
        h.max += 75;
        h.hp += 75;
      }
      note(
        s,
        ["Focus raised", "Vitality raised", "All future waves empowered"][j],
        "coin",
      );
    }
  if (point && (i.tap("Mouse0") || i.tap("Mouse2"))) {
    const b = nearest(point, s.units, 2.4, opponent);
    s.target = b?.id || 0;
    s.goal = b ? null : pos(clamp(point.x, -47, 47), clamp(point.z, -26, 26));
    if (!b) burst(s, s.goal, 0x88ffec, 0.9);
  }
  const dir = axes(i, yaw),
    walking = dir.x || dir.z;
  if (walking) {
    s.target = 0;
    s.goal = null;
    move(h, pos(h.x + dir.x, h.z + dir.z), 6.5, dt);
  }
  if (act("r") && !s.cd.r) {
    s.cd.r = 34;
    h.x = -39;
    h.z = 0;
    s.goal = null;
    s.target = 0;
    burst(s, h, 0x70ffcd, 3);
    s.events.push("wind");
  }
  if (act("q") && !s.cd.q) {
    s.cd.q = 4.5;
    const b =
      point && dist(point, h) < 10
        ? point
        : nearest(h, s.units, 10, opponent) || h;
    burst(s, b, 0x5efbff, 4.6);
    for (const v of s.units)
      if (opponent(v) && dist(v, b) <= 4.6) damage(s, h, v, 2.5 * h.power);
    s.events.push("shot");
  }
  if (act("w") && !s.cd.w) {
    s.cd.w = 13;
    s.ward = 4;
    burst(s, h, 0x7aff8d, 6);
    s.events.push("chime");
    for (const v of s.units)
      if (v.side < 0 && !v.fixed && v.hp > 0 && dist(h, v) < 6)
        v.hp = Math.min(v.max, v.hp + 65 + 6 * s.level);
  }
  if (act("e") && !s.cd.e) {
    s.cd.e = 22 - 2 * s.load[2];
    s.events.push("boom");
    burst(s, h, 0xc386ff, 8, 1);
    for (const v of s.units)
      if (opponent(v) && dist(v, h) < 8) {
        damage(s, h, v, h.power * 4);
        if (!v.fixed) v.stun = 2.7;
      }
  }
  const lock = s.units.find((a) => a.id === s.target && opponent(a));
  if (lock && dist(h, lock) > h.range) move(h, lock, 6.5, dt, h.range - 0.1);
  else if (s.goal && move(h, s.goal, 6.5, dt)) s.goal = null;
  const b = lock || nearest(h, s.units, h.range, opponent);
  if (b && dist(b, h) <= h.range && h.cd <= 0) attack(s, h, b);
  h.x = clamp(h.x, -47, 47);
  h.z = clamp(h.z, -26, 26);
  h.hp = Math.min(
    h.max,
    h.hp + (dist(h, { x: -44, z: 0 }) < 8 ? 60 : 1.25) * dt,
  );
}
function attack(s, a, b) {
  face(a, b);
  a.hit = 0.18;
  a.cd = a.rate;
  damage(s, a, b, a.power);
  burst(s, a, a.side < 0 ? 0x7ceeff : 0xff5532, 0.17, 0.19, b);
  if (a.kind === "hero") s.events.push("shot");
  if (b.kind === "hero" && a.fixed) s.events.push("hit");
}
export function simulate(s, dt, i, point = null) {
  if (s.result) return;
  tick(s, dt);
  if (s.transition) {
    for (let j = 0; j < 3; j++)
      if (i.action === "relic" + j || i.tap("Digit" + (j + 1))) {
        s.load[j]++;
        s.stage++;
        battle(s);
        break;
      }
    return;
  }
  s.height = clamp(s.height + (i.wheel || 0) * 0.014, 10, 26);
  s.elapsed += dt;
  s.ward -= dt;
  cool(s.cd, dt);
  if ((s.waveT -= dt) <= 0) wave(s);
  if ((s.captainT -= dt) <= 0) {
    s.captainT = 1e6;
    unit(
      s,
      "captain",
      1,
      41,
      0,
      240 + s.stage * 90,
      19 + s.stage * 3,
      5,
      0.9,
      Math.floor(roll(s) * 3) - 1,
    );
  }
  const h = hero(s);
  for (const a of s.units) {
    a.moving = false;
    a.hit = Math.max(0, a.hit - dt);
    a.cd -= dt;
    a.stun -= dt;
  }
  player(s, h, dt, i, point);
  for (const a of s.units) {
    if (a === h || a.hp <= 0 || a.stun > 0) continue;
    const cap = a.kind === "captain",
      b = nearest(
        a,
        s.units,
        a.fixed ? a.range : cap ? 10 : 6.8,
        (v) =>
          v.side !== a.side &&
          v.hp > 0 &&
          (v.kind !== "core" || !towers(s, v.side)),
      );
    if (b && dist(a, b) <= a.range) {
      if (a.cd <= 0) attack(s, a, b);
    } else if (!a.fixed) {
      const x = clamp(a.x - a.side * 2, -44, 44);
      move(a, b || pos(x, laneZ(x, a.lane)), cap ? 3.7 : 2.55, dt);
    }
  }
  spread(s.units, dt, 0.93);
  for (const a of s.units)
    if (a.kind === "core" && a.hp <= 0) {
      if (a.side < 0)
        finish(
          s,
          false,
          "Ancient lost in " + stages[s.stage] + " · " + s.kills + " takedowns",
        );
      else if (s.stage === stages.length - 1)
        finish(
          s,
          true,
          "Four Ancients broken · " +
            s.kills +
            " takedowns · " +
            s.deaths +
            " falls",
        );
      else {
        s.transition = true;
        s.events.push("win");
        s.noticeT = 0;
      }
    }
  s.units = s.units.filter((a) => a.hp > 0 || a === h || a.kind === "core");
}
