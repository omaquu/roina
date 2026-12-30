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
} from "../legends/math.js";
import { layout, rows, revealJS, scout, sees } from "./vision.js";
export const stages = [
  "Copper Basin",
  "Split Ridge",
  "Ash Plateau",
  "Salt Barrens",
  "Red Divide",
];
export const yaw = 0.27;
export const rules = {
  // Health, range, pulse strength, movement, ore, fabrication seconds
  hq: [1400, 9, 20, 0, 0, 0],
  barracks: [500, 0, 0, 0, 145, 7],
  turret: [395, 10, 26, 0, 115, 5],
  worker: [88, 0, 0, 4.2, 45, 5],
  rover: [133, 6.6, 13, 3.8, 60, 6],
  titan: [290, 8, 27, 2.7, 145, 12],
  relay: [570, 9, 18, 0, 0, 0],
};
export const names = [
  "barracks",
  "turret",
  "worker",
  "rover",
  "titan",
  "upgrade",
  "repair",
];
export function add(s, kind, side, x, z) {
  const [hp, range, power, speed] = rules[kind],
    factor = side > 0 ? 1 + 0.035 * s.stage : 1 + 0.055 * s.stage;
  const a = {
    kind,
    side,
    x,
    z,
    hp: hp * factor,
    max: hp * factor,
    id: ++s.uid,
    fixed: !speed,
    range,
    power: power * factor,
    speed,
    queue: [],
    build: 0,
    cd: 0,
    goal: null,
    target: 0,
    load: 0,
    ore: 0,
    angle: -side * 1.57,
  };
  s.units.push(a);
  return a;
}
export const friendly = scout;
export const enemy = (a) => a.side > 0 && a.hp > 0;
export const forces = (s) => s.units.filter((a) => friendly(a) && !a.fixed);
export const getHQ = (s, side = -1) =>
  s.units.find((a) => a.kind === "hq" && a.side === side);
export const seen = (s, p) => s.units.some((a) => friendly(a) && sees(a, p));
export const valid = (s, p) =>
  p &&
  Math.abs(p.x) < 43 &&
  Math.abs(p.z) < 29 &&
  s.units.some((a) => friendly(a) && a.fixed && !a.build && dist(a, p) < 14) &&
  !s.units.some((a) => a.fixed && dist(a, p) < 4.4) &&
  !s.nodes.some((a) => dist(a, p) < 3);
export function create(seed = 946, reveal = revealJS) {
  const s = {
    ...state(seed),
    uid: 0,
    stage: 0,
    stars: [0, 0, 0],
    total: 0,
    destroyed: 0,
  };
  sector(s, reveal);
  return s;
}
function sector(s, reveal) {
  Object.assign(s, {
    units: [],
    fx: [],
    ore: 315,
    rank: 0,
    mode: "",
    wave: 0,
    waveT: 46,
    drag: null,
    cam: pos(-31, 5),
    height: 17,
    transition: false,
    history: Array(layout.width * rows).fill(0),
  });
  const z = [0, -14, 12, 0, -12][s.stage];
  add(s, "hq", -1, -35, 4);
  add(s, "hq", 1, 35, z);
  s.nodes = [
    [-30, -3],
    [-38, 13],
    [-20, 18],
    [-18, -14],
    [4, -23],
    [5, 18],
    [21, 0],
  ].map(([x, z], j) => ({ x, z, id: j + 1, stock: 850 + 100 * s.stage }));
  for (let j = 0; j < 3; j++) {
    const a = add(s, "worker", -1, -32 + j * 1.7, 3);
    a.ore = j === 2 ? 2 : 1;
  }
  for (let j = 0; j < 3; j++) add(s, "rover", -1, -31 + 2 * j, 8);
  for (const a of [-1, 1]) add(s, "turret", 1, 28, z + 6 * a);
  for (let j = 0; j <= s.stage; j++)
    add(s, "relay", 1, 12 + (j % 2) * 6, [-1, 14, -16, 23, -24][j]);
  for (let j = 0; j < 3 + s.stage; j++)
    add(s, "rover", 1, 24 + roll(s) * 5, z - 5 + roll(s) * 10);
  s.selected = forces(s)
    .filter((a) => a.kind === "rover")
    .map((a) => a.id);
  s.ore += s.stars[0] * 110;
  reveal(s);
  note(s, "Workers online · build barracks near HQ", "chime", 4);
}
export function order(s, p) {
  const squad = forces(s).filter((a) => s.selected.includes(a.id));
  if (!squad.length) {
    note(s, "Select units first");
    return;
  }
  const target = nearest(p, s.units, 2.8, (a) => enemy(a) && seen(s, a)),
    mine = nearest(p, s.nodes, 2.6, (a) => a.stock > 0);
  const width = Math.ceil(Math.sqrt(squad.length));
  squad.forEach((a, j) => {
    a.goal = pos(
      clamp(p.x + ((j % width) - (width - 1) / 2) * 1.6, -44, 44),
      clamp(p.z + (Math.floor(j / width) - (width - 1) / 2) * 1.6, -30, 30),
    );
    a.target = target?.id || 0;
    a.ore = a.kind === "worker" && mine ? mine.id : 0;
  });
  burst(s, p, target ? 0xff7763 : 0x72ffd6, 1.4);
  s.events.push("click");
}
export function select(s, p, box, append) {
  let ids;
  if (box)
    ids = forces(s)
      .filter((a) => box.includes(a.id))
      .map((a) => a.id);
  else {
    const a = nearest(p, forces(s), 1.75);
    ids = a ? [a.id] : [];
  }
  s.selected = append ? [...new Set(s.selected.concat(ids))] : ids;
  if (ids.length) s.events.push("click");
}
function command(s, k) {
  if (k === "army" || k === "miners") {
    s.selected = forces(s)
      .filter((a) => (a.kind === "worker") === (k === "miners"))
      .map((a) => a.id);
    s.mode = "";
    return;
  }
  if (k === "home" || k === "front") {
    const a = getHQ(s, k === "home" ? -1 : 1);
    s.cam = pos(a.x, a.z);
    return;
  }
  const cost =
    k === "upgrade" ? 180 + s.rank * 90 : k === "repair" ? 85 : rules[k]?.[4];
  if (!cost) return;
  if (s.ore < cost) {
    note(s, "Need " + cost + " ore");
    return;
  }
  if (k === "barracks" || k === "turret") {
    s.mode = s.mode === k ? "" : k;
    return;
  }
  if (k === "upgrade") {
    s.rank++;
    note(s, "Pulse output +20%", "chime");
  } else if (k === "repair") {
    for (const a of s.units)
      if (friendly(a) && a.fixed && !a.build)
        a.hp = Math.min(a.max, a.hp + 215);
    note(s, "Base repaired", "chime");
  } else {
    const plant = s.units
      .filter(
        (a) =>
          friendly(a) &&
          !a.build &&
          a.kind === (k === "worker" ? "hq" : "barracks"),
      )
      .sort((a, b) => a.queue.length - b.queue.length)[0];
    if (!plant) {
      note(s, "Build barracks first");
      return;
    }
    if (
      plant.queue.length >= 6 ||
      forces(s).length + s.units.reduce((n, a) => n + a.queue.length, 0) >= 38
    ) {
      note(s, "Queue or fleet full");
      return;
    }
    plant.queue.push({ kind: k, left: rules[k][5] });
    s.events.push("click");
  }
  s.ore -= cost;
  s.mode = "";
}
function harvest(s, a, dt) {
  const base = getHQ(s),
    node = s.nodes.find((n) => n.id === a.ore);
  if (a.load >= 18 || (!node.stock && a.load)) {
    if (move(a, base, a.speed, dt, 2.6)) {
      s.ore += a.load;
      s.total += a.load;
      a.load = 0;
      if (dist(a, s.cam) < 14) s.events.push("coin");
    }
  } else if (!node.stock) {
    a.ore = nearest(a, s.nodes, Infinity, (b) => b.stock > 0)?.id || 0;
    a.goal = null;
  } else if (move(a, node, a.speed, dt, 1.65) && a.cd <= 0) {
    a.cd = 0.45;
    const n = Math.min(6, node.stock);
    a.load += n;
    node.stock -= n;
    burst(s, node, 0x33ecff, 0.17, 0.28, a);
  }
}
function raid(s) {
  s.wave++;
  s.waveT = Math.max(29, 49 - s.stage * 1.7 - s.wave * 0.8);
  const base = getHQ(s, 1),
    home = getHQ(s);
  for (
    let j = 0;
    j < Math.min(18, 3 + Math.floor(s.stage * 0.66 + s.wave * 0.65));
    j++
  ) {
    const a = add(
      s,
      j % 6 === 0 && s.wave + s.stage >= 4 ? "titan" : "rover",
      1,
      base.x - 2 + roll(s) * 3,
      base.z - 4 + roll(s) * 8,
    );
    a.goal = pos(home.x, home.z);
    if (s.wave % 2 === 0) a.via = pos(-7, s.wave % 4 === 0 ? 19 : -16);
  }
  note(
    s,
    "Assault " +
      s.wave +
      " · " +
      (s.wave % 2 ? "central" : s.wave % 4 ? "north" : "south") +
      " approach",
    "alert",
    4,
  );
}
function run(s, a, dt) {
  if (a.hp <= 0) return;
  a.cd -= dt;
  a.moving = false;
  if (a.build > 0) {
    a.build = Math.max(0, a.build - dt);
    if (!a.build) s.events.push("chime");
    return;
  }
  if (a.queue.length && (a.queue[0].left -= dt * (1 + 0.2 * s.stars[1])) <= 0) {
    const u = add(s, a.queue.shift().kind, -1, a.x + 2, a.z + 1);
    u.goal = pos(a.x + 4, a.z + roll(s) * 6 - 3);
    if (u.kind === "worker")
      u.ore = nearest(u, s.nodes, Infinity, (b) => b.stock > 0)?.id || 0;
    s.events.push("chime");
  }
  if (a.kind === "worker") {
    if (a.ore) harvest(s, a, dt);
    else if (a.goal && move(a, a.goal, a.speed, dt)) a.goal = null;
    return;
  }
  if (!a.power) return;
  const ally = a.side < 0,
    lock =
      a.target &&
      s.units.find((v) => v.id === a.target && enemy(v) && seen(s, v));
  if (!lock) a.target = 0;
  const b =
    lock ||
    nearest(a, s.units, a.range + (a.fixed ? 0 : 3), ally ? enemy : friendly);
  if (b && dist(a, b) <= a.range) {
    face(a, b);
    if (a.cd <= 0) {
      a.cd = a.kind === "titan" ? 1.45 : 1.04;
      const shield =
        b.kind === "hq" &&
        b.side > 0 &&
        s.units.some((v) => enemy(v) && v.kind === "relay");
      const dmg = shield
        ? 0
        : (a.power * (ally ? 1 + s.rank * 0.2 : 1)) /
          (ally ? 1 : 1 + s.stars[2] * 0.16);
      b.hp = Math.max(0, b.hp - dmg);
      burst(s, a, ally ? 0x63f9ff : 0xff6937, 0.2, 0.17, b);
      if (s.t > (s.sfxAt || 0) && dist(a, s.cam) < 20) {
        s.sfxAt = s.t + 0.2;
        s.events.push("shot");
      }
      if (!b.hp) {
        burst(s, b, 0xff9832, b.fixed ? 3.5 : 1.4);
        if (ally) {
          s.destroyed++;
          s.ore += b.fixed ? 75 : 9;
        } else if (b.fixed) note(s, b.kind + " destroyed!", "boom");
      }
    }
  } else if (!a.fixed) {
    const dest = b || a.via || a.goal;
    if (dest && move(a, dest, a.speed, dt, 0.18) && !b) {
      if (a.via) a.via = null;
      else a.goal = null;
    }
  }
}
export function simulate(s, dt, i, p = null, box = null, reveal = revealJS) {
  if (s.result) return;
  tick(s, dt);
  if (s.transition) {
    for (let j = 0; j < 3; j++)
      if (i.action === "tech" + j || i.tap("Digit" + (j + 1))) {
        s.stars[j]++;
        s.stage++;
        sector(s, reveal);
        break;
      }
    return;
  }
  const d = axes(i, yaw);
  s.height = clamp(s.height + (i.wheel || 0) * 0.021, 12, 52);
  s.cam.x = clamp(s.cam.x + d.x * dt * s.height, -42, 42);
  s.cam.z = clamp(s.cam.z + d.z * dt * s.height, -28, 28);
  for (const [j, k] of names.entries())
    if (i.tap("Digit" + (j + 1))) command(s, k);
  if (i.tap("Space")) command(s, "home");
  if (i.tap("KeyF")) command(s, "army");
  if (i.action) command(s, i.action);
  if (i.tap("Mouse2") && p) {
    if (s.mode) s.mode = "";
    else order(s, p);
  }
  if (i.tap("Mouse0") && p) {
    if (s.mode) {
      if (!valid(s, p)) note(s, "Clear site needed within 14 of a base");
      else {
        const a = add(s, s.mode, -1, p.x, p.z);
        a.build = rules[s.mode][5];
        s.ore -= rules[s.mode][4];
        s.mode = "";
        s.events.push("click");
      }
    } else s.drag = { x: i.x, y: i.y };
  }
  if (s.drag && i.up("Mouse0")) {
    if (p)
      select(
        s,
        p,
        Math.hypot(s.drag.x - i.x, s.drag.y - i.y) > 0.025 ? box : null,
        i.down("ShiftLeft"),
      );
    s.drag = null;
  }
  if ((s.waveT -= dt) <= 0) raid(s);
  for (const a of s.units) run(s, a, dt);
  spread(s.units, dt, 1.42);
  if (!getHQ(s).hp)
    finish(s, false, "HQ lost · " + s.destroyed + " machines disabled");
  else if (!getHQ(s, 1).hp) {
    if (s.stage === stages.length - 1)
      finish(s, true, "Dominion secured · " + s.total + " ore harvested");
    else {
      s.transition = true;
      s.events.push("win");
      s.noticeT = 0;
    }
  }
  s.units = s.units.filter((a) => a.hp > 0 || a.kind === "hq");
  s.selected = s.selected.filter((id) => s.units.some((a) => a.id === id));
  // There may never be another fixed step after a result or sector break.
  // Flush removed observers even between normal 6 Hz samples.
  if (
    s.result ||
    s.transition ||
    Math.floor(s.t * 6) !== Math.floor((s.t - dt) * 6)
  )
    reveal(s);
}
