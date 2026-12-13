import {
  start,
  advance,
  fail,
  walk,
  clamp,
  noise,
  hash,
  tau,
  note,
  spend,
  price,
} from "../atlas/math.js";

export const ores = ["copper", "aqua", "ruby", "opal", "sun"],
  colors = [0xff8a4c, 0x33fcec, 0xff427e, 0xb999ff, 0xffda4e];
export const ridge = (x) =>
  Math.abs(x) < 10
    ? 0
    : Math.floor(1.8 + 1.65 * Math.sin(x * 0.29) + noise(x * 0.16, 3) * 2.8);
export const tier = (y) => clamp(Math.floor((-y + 2) / 32), 0, 4);
export const cost = (s) => ({
  wood: 3 + s.stage,
  [ores[Math.min(4, s.stage)]]: 7 + s.stage * 3,
  stone: 5 + s.stage * 3,
});
export const workshop = [
  { wood: 6, stone: 5 },
  { copper: 6, aqua: 3, wood: 6 },
  { ruby: 7, opal: 4, wood: 8 },
];
export const ward = (s) => ({ wood: 4, stone: 10, copper: 3 + s.guard });
export function create() {
  const vaults = [
    "Copper Widow",
    "Glass Regent",
    "Fever Moth",
    "Violet Maw",
    "Dawn Engine",
  ].map((name, j) => ({
    x: [-24, 36, -50, 60, -66][j],
    y: -24 - j * 32,
    name,
  }));
  const tiles = [],
    trees = [];
  for (let x = -93; x <= 93; x++) {
    const col = [];
    tiles.push(col);
    for (let y = 8; y >= -169; y--) {
      let v = y >= ridge(x) ? 0 : 1;
      if (y < -4 && noise(x * 0.12, y * 0.117, 3) > 0.688) v = 0;
      if (v && noise(x * 0.24, y * 0.27, 17) + hash(x, y) * 0.22 > 0.815)
        v = 2 + tier(y);
      if (v && y < -3 && hash(x, y, 31) < 0.012) v = 7;
      if ((x >= -7 && x <= -3 && y >= -5 && y <= -2) || (x === -4 && y === -1))
        v = 0;
      if (y === -2 && x >= -2 && x < 1) v = 2;
      if (Math.hypot(x - 6, y + 5) < 1.9 || Math.hypot(x + 12, y + 2) < 2.1)
        v = 3;
      if (Math.hypot(x - 11, y + 3) < 1.9 || Math.hypot(x + 7, y + 6) < 1.8)
        v = 2;
      for (const a of vaults)
        if (Math.abs(x - a.x) < 10 && y >= a.y - 1 && y < a.y + 9)
          v = y === a.y - 1 ? 8 : 0;
      if (y === -1 && x >= 3 && x <= 6) v = 8;
      col.push(v);
    }
    if (
      x === -7 ||
      x === -2 ||
      x === 10 ||
      (Math.abs(x) > 11 && x % 3 === 0 && hash(x) < 0.67)
    )
      trees.push({ x: x + 0.5, y: ridge(x), cut: false, regrow: 0 });
  }
  return {
    ...start(100),
    x: 0.5,
    face: -Math.PI / 2,
    tiles,
    trees,
    vaults,
    stage: 0,
    pick: 0,
    bench: 0,
    guard: 0,
    base: 100,
    bag: {
      wood: 0,
      stone: 0,
      copper: 0,
      aqua: 0,
      ruby: 0,
      opal: 0,
      sun: 0,
      tonic: 2,
    },
    on: true,
    load: 0,
    focus: "",
    mined: 0,
    hit: null,
    cool: 0,
    mobs: [],
    wave: 0,
    spawn: 0,
    boss: null,
    bolts: [],
    auto: 0,
    air: 1,
    alarm: 0,
    deepest: 0,
    sign: 1,
    gate: null,
    guide: false,
  };
}
export function tile(s, x, y) {
  return y > 8 ? 0 : (s.tiles[x + 93]?.[8 - y] ?? 8);
}
const nearBase = (s) => s.y >= -0.01 && Math.hypot(s.x - 4, s.y) < 5.4;
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
export const siege = (s) => s.wave > 0 || s.mobs.some((m) => m.raid);
export function objective(s) {
  const a = s.vaults[s.stage];
  if (siege(s)) return "Defend workshop · SPACE pulse · R return";
  if (!a) return "R return · E deliver the cores";
  if (s.boss) return "Evade the charge · SPACE pulse · H heal";
  if (s.pick <= s.stage) {
    if (s.bench < 1 + Math.floor(s.stage / 2))
      return "1 · Workshop " + (s.bench + 1) + " · " + price(workshop[s.bench]);
    return "2 · Forge drill " + (s.pick + 1) + " · " + price(cost(s));
  }
  return `E awaken ${a.name} · ${Math.round(Math.abs(a.x - s.x))} ${s.x < a.x ? "right" : "left"} · depth ${-a.y}`;
}
function workshopAction(s, i) {
  if (i.tap("KeyG")) s.guide = !s.guide;
  const n = [1, 2, 3, 4, 5].find(
    (k) => i.tap("Digit" + k) || i.action === "forge" + k,
  );
  if (!n) return;
  if (!nearBase(s)) {
    note(s, "R · Return to the workshop", "click");
    return;
  }
  if (n === 1) {
    if (s.bench >= 3 || s.bench > Math.floor(s.stage / 2)) {
      note(s, "Workshop tier ready", "click");
      return;
    }
    if (spend(s, workshop[s.bench])) {
      s.bench++;
      note(
        s,
        ["", "Sawmill built", "Foundry lit", "Prism lathe built"][s.bench],
      );
    }
  } else if (n === 2) {
    if (s.pick > s.stage || s.stage === 5) {
      note(s, "Clear the next vault first", "click");
      return;
    }
    if (s.bench <= Math.floor(s.stage / 2)) {
      note(s, "Upgrade workshop first", "click");
      return;
    }
    if (spend(s, cost(s))) {
      s.pick++;
      s.hp = 100;
      s.wave = 6 + s.stage * 3;
      s.spawn = 2;
      note(s, "Drill ready · protect the workshop!", "alert");
    }
  } else if (n === 3 && s.guard < 6 && spend(s, ward(s))) {
    s.guard++;
    note(s, "Watch lamp " + s.guard + " · automatic pulses");
  } else if (n === 4 && spend(s, { wood: 2, stone: 6 })) {
    s.base = Math.min(100, s.base + 35);
    note(s, "Timber braces +35");
  } else if (n === 5 && spend(s, { copper: 1, wood: 1 })) {
    s.bag.tonic += 2;
    note(s, "Two tonics");
  }
}
function move(s, dt, i) {
  const axis = +i.down("KeyD") - i.down("KeyA");
  if (axis) {
    s.sign = axis;
    s.face = (-axis * Math.PI) / 2;
  }
  function blocked(x, y) {
    for (let a = Math.floor(x - 0.286); a <= Math.floor(x + 0.286); a++)
      for (let b = Math.floor(y + 0.001); b <= Math.floor(y + 1.56); b++)
        if (tile(s, a, b)) return true;
    return false;
  }
  if (i.tap("KeyW") && (s.on || s.air)) {
    if (!s.on) s.air--;
    s.vy = 11.2;
    s.on = false;
    s.events.push("jump");
  }
  const next = s.x + axis * dt * 6.4;
  if (!blocked(next, s.y)) s.x = next;
  else if (s.on && !blocked(next, s.y + 1)) {
    s.y++;
    s.x = next;
  }
  walk(s, s.on && axis ? 6.4 * dt : 0);
  s.vy = Math.max(-17, s.vy - 27 * dt);
  s.on = false;
  const q = s.y + s.vy * dt;
  if (blocked(s.x, q)) {
    if (s.vy < 0) {
      s.y = Math.round(s.y);
      s.on = true;
      s.air = 1;
    }
    s.vy = 0;
  } else s.y = q;
  s.deepest = Math.max(s.deepest, -Math.floor(s.y));
}
function mine(s, i, dt) {
  let x = Math.floor(s.x),
    y = Math.floor(s.y),
    manual = i.down("Mouse0") || i.tap("Mouse2");
  if (manual && Number.isFinite(i.mx)) {
    x = Math.floor(i.mx);
    y = Math.floor(i.my);
  } else if (i.down("KeyS")) y--;
  else if (i.down("ArrowUp")) y += 2;
  else {
    x += s.sign;
    if (!tile(s, x, y)) y++;
  }
  const v = tile(s, x, y),
    d = Math.hypot(x + 0.5 - s.x, y - 0.32 - s.y);
  s.hit = { x, y, v, ok: d < 4.4 };
  if (i.tap("Mouse2") || i.tap("KeyQ")) {
    if (
      v ||
      d >= 4.4 ||
      y > 8 ||
      (Math.abs(x + 0.5 - s.x) < 0.8 && y < s.y + 1.6 && y + 1 > s.y) ||
      (y >= 0 && Math.abs(x - 4) < 5)
    ) {
      note(s, "Choose an empty space nearby", "click");
      return;
    }
    if (spend(s, { stone: 1 })) {
      s.tiles[x + 93][8 - y] = 1;
      s.events.push("click");
    }
    return;
  }
  const id = x + "," + y;
  if (s.focus !== id) s.load = 0;
  s.focus = id;
  if (!v || v === 8 || d >= 4.4 || (!i.down("Mouse0") && !i.down("KeyF"))) {
    s.load = 0;
    return;
  }
  if (tier(y) > s.pick) {
    if (s.notice <= 0) note(s, "Forge the next drill", "click");
    return;
  }
  s.load +=
    (dt * (1 + 0.29 * s.pick)) /
    ((v === 1 ? 0.4 : 0.73) * (1 + tier(y) * 0.29));
  if (s.load < 1) return;
  s.load = 0;
  s.tiles[x + 93][8 - y] = 0;
  s.mined++;
  s.events.push(v === 1 ? "step" : "coin");
  if (v === 7) {
    s.hp -= 8;
    s.events.push("boom");
  } else s.bag[v === 1 ? "stone" : ores[v - 2]]++;
  if (y < -9 && s.mined % 21 === 0 && !s.boss)
    s.mobs.push({
      x: x + 0.5,
      y: y + 0.5,
      hp: 3 + tier(y),
      raid: false,
      delay: 1,
    });
}
function interact(s, i) {
  if (i.tap("KeyH") && s.hp < 100 && spend(s, { tonic: 1 })) {
    s.hp = Math.min(100, s.hp + 48);
    note(s, "Restored 48 HP");
  }
  if (i.tap("KeyR")) {
    if (!nearBase(s)) {
      if (!s.boss) s.gate = { x: s.x, y: s.y };
      s.x = 4.5;
      s.y = 0;
      s.boss = null;
      s.bolts = [];
      s.hp = Math.min(100, s.hp + 22);
      s.vy = 0;
      note(s, "Workshop · R rides lift back");
    } else if (s.gate && !siege(s)) {
      s.x = s.gate.x;
      s.y = s.gate.y;
      s.gate = null;
      s.vy = 0;
      note(s, "Lift returned");
    }
  }
  if (!i.tap("KeyE")) return;
  const a = s.vaults[s.stage],
    tree = s.trees.find((q) => !q.cut && dist(q, s) < 2.7);
  if (!a && nearBase(s) && !siege(s)) {
    s.result = "win";
    s.summary = `Dawn engine online · ${s.mined} blocks cut · ${s.base}% workshop`;
    return;
  }
  if (tree) {
    tree.cut = true;
    tree.regrow = s.t + 85;
    s.bag.wood += 5;
    s.events.push("hit");
    note(s, "Pine +5 wood", "coin");
    return;
  }
  if (a && !s.boss && dist(a, s) < 6 && s.pick > s.stage && !siege(s)) {
    const max = 54 + s.stage * 34;
    s.boss = {
      x: a.x + 4,
      y: a.y + 4,
      max,
      hp: max,
      phase: 0,
      clock: 1.55,
      mode: "circle",
      vx: 0,
      vy: 0,
    };
    note(s, a.name, "alert");
    return;
  }
  note(s, objective(s), "click");
}
function harm(s, n) {
  if (s.inv <= 0) {
    s.inv = 0.89;
    s.hp -= n;
    s.events.push("hit");
  }
}
function guardian(s, dt, pulse) {
  const b = s.boss,
    a = s.vaults[s.stage];
  if (!b) return;
  if (dist(s, a) > 17) {
    s.boss = null;
    s.bolts = [];
    note(s, "Vault sealed", "click");
    return;
  }
  if (pulse && dist(b, s) < 5.8) {
    b.hp -= 4 + s.pick;
    s.events.push("hit");
  }
  if (b.hp <= 0) {
    s.stage++;
    s.boss = null;
    s.bolts = [];
    s.bag.tonic += 2;
    s.hp = 100;
    note(s, "Core recovered · R return");
    return;
  }
  const rage = b.hp < b.max * 0.5;
  b.clock -= dt;
  if (b.mode === "circle") {
    b.x += dt * 2 * (a.x + Math.sin(s.t * 1.7) * 6 - b.x);
    b.y += dt * 2 * (a.y + 3 + Math.cos(s.t * 2) * 1.8 - b.y);
    if (b.clock <= 0) {
      b.mode = "tell";
      b.clock = rage ? 0.57 : 0.92;
      b.tx = s.x;
      b.ty = s.y + 0.7;
      b.pattern =
        b.phase % 2
          ? "Rush"
          : [
              "Floor wave",
              "Shard rain",
              "Brood call",
              "Inward spiral",
              "Solar cross",
            ][s.stage];
      s.events.push("alert");
    }
  } else if (b.mode === "tell" && b.clock <= 0) {
    const theta = Math.atan2(b.ty - b.y, b.tx - b.x),
      count = s.stage + 3 + (rage ? 2 : 0);
    b.phase++;
    b.mode = "rush";
    b.clock = 0.51;
    b.vx = (b.tx - b.x) * 2.13;
    b.vy = (b.ty - b.y) * 2.13;
    if (b.pattern !== "Rush") {
      b.vx = 0;
      b.vy = 0;
    }
    const fire = (x, y, vx, vy) => s.bolts.push({ x, y, vx, vy, life: 3 });
    switch (b.pattern) {
      case "Floor wave":
        for (const dir of [-1, 1])
          fire(a.x - 9 * dir, a.y + 0.6, dir * (rage ? 8 : 6), 0);
        break;
      case "Shard rain":
        for (let j = -3; j <= 3; j++)
          fire(b.tx + j * 2.7, a.y + 8, 0, -6 - Math.abs(j));
        break;
      case "Brood call":
        for (const dir of [-1, 1])
          s.mobs.push({
            x: a.x + 8 * dir,
            y: a.y + 2,
            hp: rage ? 10 : 6,
            raid: false,
            delay: 1,
          });
        break;
      case "Inward spiral":
        for (let j = 0; j < count; j++) {
          const angle = (j * tau) / count + b.phase,
            vx = Math.sin(angle),
            vy = Math.cos(angle);
          fire(b.tx + vx * 7, b.ty + vy * 7, -vx * 4 + vy, -vy * 4 - vx);
        }
        break;
      case "Solar cross":
        for (let j = 0; j < 4; j++)
          for (let n = 0; n < 3; n++) {
            const angle = (j * tau) / 4 + 0.37 * b.phase + n * 0.18;
            fire(
              b.x,
              b.y,
              Math.sin(angle) * (4 + n),
              Math.cos(angle) * (4 + n),
            );
          }
        break;
      default:
        for (let j = 0; j < count; j++) {
          const angle = theta + (j - (count - 1) * 0.5) * 0.37,
            speed = 3.7 + 0.53 * s.stage;
          fire(b.x, b.y, Math.cos(angle) * speed, Math.sin(angle) * speed);
        }
    }
  } else if (b.mode === "rush") {
    b.x += b.vx * dt;
    b.y += b.vy * dt;
    if (b.clock <= 0) {
      b.mode = "circle";
      b.clock = rage ? 1.18 : 1.91;
    }
  }
  if (dist(s, b) < 1.53) harm(s, 10 + s.stage);
  for (const a of s.bolts) {
    a.x += a.vx * dt;
    a.y += a.vy * dt;
    a.life -= dt;
    if (Math.hypot(s.x - a.x, s.y + 0.75 - a.y) < 0.69) {
      harm(s, 8 + s.stage);
      a.life = 0;
    }
  }
  s.bolts = s.bolts.filter((a) => a.life > 0);
}
function fight(s, dt, i) {
  s.cool -= dt;
  s.auto -= dt;
  s.spawn -= dt;
  if (s.wave && s.spawn <= 0) {
    s.spawn = 2.8 - s.stage * 0.22;
    s.mobs.push({
      x: 4 + (s.wave % 2 ? 17 : -17),
      y: 2,
      hp: 5 + s.stage * 2,
      raid: true,
      delay: 0,
    });
    s.wave--;
  }
  const pulse = i.down("Space") && s.cool <= 0;
  if (pulse) {
    s.cool = 0.46;
    s.events.push("wind");
  }
  for (const m of s.mobs) {
    const target = m.raid ? { x: 4, y: 1 } : s,
      d = dist(m, target) || 0.01;
    m.delay -= dt;
    if (pulse && dist(m, s) < 5.8) {
      m.hp -= 3 + s.pick;
      m.x += Math.sign(m.x - s.x) * 1.25;
      s.events.push("hit");
    }
    if (m.raid && s.guard && d < 10 && s.auto <= 0) {
      s.auto = 0.84;
      m.hp -= s.guard * 1.3;
      s.alarm = m.x;
    }
    if (m.hp <= 0) continue;
    if (d > 1.3) {
      m.x += ((target.x - m.x) * dt * 2.15) / d;
      m.y += ((target.y - m.y) * dt * 2.15) / d;
    } else if (m.delay <= 0) {
      m.delay = 1.6;
      if (m.raid) {
        s.base -= 6;
        s.events.push("alert");
      } else harm(s, 7);
    }
  }
  s.mobs = s.mobs.filter((m) => m.hp > 0 && (m.raid || dist(s, m) < 25));
  guardian(s, dt, pulse);
}
export function simulate(s, dt, i) {
  if (fail(s, "The headlamp went dark")) return;
  advance(s, dt);
  for (const q of s.trees) if (q.cut && s.t >= q.regrow) q.cut = false;
  move(s, dt, i);
  mine(s, i, dt);
  interact(s, i);
  workshopAction(s, i);
  fight(s, dt, i);
  if (s.base <= 0) {
    s.result = "loss";
    s.summary = "The workshop collapsed · " + s.stage + " cores recovered";
  }
  fail(s, "Lost below · " + s.deepest + " m");
}
