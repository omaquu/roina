import {
  start,
  advance,
  fail,
  walk,
  axis,
  hash,
  noise,
  mix,
  clamp,
  tau,
  note,
  spend,
  price,
} from "../atlas/math.js";

export const size = 36,
  kinds = ["reed", "resin", "quartz"],
  hues = [0x92ffb1, 0xff9635, 0x70e8ff];
export const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export function land(x, z) {
  const d = Math.hypot(x, z),
    lake = Math.hypot((x + 15) * 1.25, z + 49);
  const plain =
    3.7 +
    0.036 * x +
    0.063 * z +
    Math.sin(x * 0.17 + z * 0.08) * 0.52 +
    noise(x * 0.11, z * 0.11, 3) * 0.65 -
    clamp((45 - lake) * 0.4, 0, 9);
  const hill = clamp((noise(x / 155, z / 155, 18) - 0.45) * 3.1, 0, 1);
  const outer =
    -4 +
    noise(x * 0.016, z * 0.016, 19) * 12 +
    3.1 * Math.sin(z * 0.038) +
    2 * (noise(x * 0.09, z * 0.09, 4) - 0.5) +
    hill * (16 + noise(x * 0.029, z * 0.029) * 31);
  return mix(plain, outer, clamp((d - 47) / 37, 0, 1));
}
export const floorY = (x, z) => Math.max(-0.49, land(x, z));
export const biome = (x, z, y = land(x, z)) =>
  y < 0.45
    ? "Lake"
    : y > 23
      ? "High peaks"
      : noise(x * 0.031, z * 0.031, 91) > 0.56 && Math.hypot(x, z) > 22
        ? "Cedar wood"
        : "Gold meadow";
function dry(x, z) {
  for (let i = 0; i < 56; i++) {
    const a = x + Math.sin(i * 2.4) * i * 0.94,
      b = z + Math.cos(i * 2.4) * i * 0.94;
    if (land(a, b) > 1.2) return { x: a, z: b };
  }
  return { x, z };
}
export function nodes(a, b) {
  const out = [];
  for (let j = 0; j < 12; j++) {
    const x = (a + hash(a, b, j + 22)) * size,
      z = (b + hash(a, b, j + 67)) * size,
      y = land(x, z);
    const type = j < 6 ? j % 3 : y < 2 ? 0 : y > 17 ? 2 : 1;
    if (y < -1 && type !== 0) continue;
    out.push({
      id: `${a}:${b}:${j}`,
      x,
      z,
      y: Math.max(y, 0),
      kind: kinds[type],
      type,
    });
  }
  return out;
}
const route = [
  ["Dawn", 9, -17],
  ["Seagrass", -128, -111],
  ["Vale", -372, -98],
  ["Heron", -516, -338],
  ["Foxfire", -271, -504],
  ["White oak", 52, -586],
  ["Storm", 346, -432],
  ["Antler", 573, -182],
  ["Moonpool", 477, 161],
  ["Thunderhead", 218, 336],
  ["Winter", -89, 431],
  ["Homewind", -326, 151],
];
export const recipe = (s) =>
  s.shrines[Math.min(s.stage, route.length - 1)].recipe;
export const equipment = [
  ["wing", { reed: 4, resin: 3 }],
  ["boots", { resin: 4, quartz: 3 }],
  ["cloak", { reed: 3, quartz: 4 }],
];
export function create() {
  const shrines = route.map(([name, x, z], j) => {
    const a = dry(x, z),
      runes = [];
    for (let n = 0; n < 2 + Math.floor(j / 4); n++) {
      const angle = j * 0.71 + n * 2.4,
        r = j === 0 ? 10 + n * 4 : 24 + j * 3 + hash(j, n) * 17;
      const point = dry(a.x + Math.cos(angle) * r, a.z + Math.sin(angle) * r);
      runes.push({ ...point, found: false });
    }
    const tier = 1 + Math.floor(j / 3),
      recipe = { [kinds[j % 3]]: tier + 1, [kinds[(j + 1) % 3]]: tier };
    if (j >= 5) recipe[kinds[(j + 2) % 3]] = 2;
    return { ...a, name, runes, recipe, lit: false };
  });
  return {
    ...start(100),
    shrines,
    stage: 0,
    ground: true,
    y: land(0, 0),
    face: 0,
    yaw: 0,
    pitch: 0.16,
    speed: 0,
    stamina: 100,
    glide: false,
    swim: false,
    boost: 0,
    wing: 0,
    boots: 0,
    cloak: 0,
    bag: { resin: 0, reed: 0, quartz: 0 },
    seal: false,
    spent: {},
    cool: 0,
    light: 1,
    night: false,
    weather: 0,
    foes: [],
    spawn: 14,
    pulse: 0,
    track: -1,
    auto: false,
    guide: false,
    travelled: 0,
    chunks: [],
    gx: 999,
    gz: 999,
    foraged: 0,
    charted: false,
  };
}
export const unlit = (s) =>
  s.shrines[s.stage]?.runes.filter((p) => !p.found) || [];
export function target(s) {
  const a = s.shrines[s.stage] || s.shrines.at(-1),
    need = unlit(s);
  if (s.track >= 0) {
    const q = s.chunks.reduce(
      (p, n) =>
        n.type === s.track &&
        !(s.spent[n.id] > s.t) &&
        (!p || dist(s, n) < dist(s, p))
          ? n
          : p,
      null,
    );
    if (q) return { ...q, label: q.kind };
  }
  if (!s.charted || !need.length) return { ...a, label: a.name };
  const next = need[0];
  return {
    ...next,
    label: `Echo ${a.runes.length + 1 - need.length}/${a.runes.length}`,
  };
}
function stream(s) {
  const a = Math.floor(s.x / size),
    b = Math.floor(s.z / size);
  if (a === s.gx && b === s.gz) return;
  s.gx = a;
  s.gz = b;
  s.chunks = [];
  for (let i = -1; i <= 1; i++)
    for (let j = -1; j <= 1; j++) s.chunks.push(...nodes(a + i, b + j));
  for (const id in s.spent) if (s.spent[id] <= s.t) delete s.spent[id];
}
function gather(s) {
  const closest = s.chunks.reduce(
    (q, n) =>
      !(s.spent[n.id] > s.t) &&
      dist(n, s) < 3.15 &&
      Math.abs(n.y - s.y) < 3.6 &&
      (!q || dist(n, s) < dist(q, s))
        ? n
        : q,
    null,
  );
  if (!closest) return false;
  const n = closest;
  s.spent[n.id] = s.t + 130;
  s.bag[n.kind] += 2;
  s.foraged++;
  note(s, "+2 " + n.kind, "coin", 0.88);
  if (n.type === s.track && s.bag[n.kind] >= (recipe(s)[n.kind] || 1))
    s.track = -1;
  return true;
}
function interact(s, i) {
  const a = s.shrines[s.stage];
  if (i.tap("KeyG")) s.guide = !s.guide;
  if (i.tap("KeyT")) s.track = s.track === 2 ? -1 : s.track + 1;
  if (i.tap("KeyC") && !s.seal) {
    if (spend(s, a.recipe)) {
      s.seal = true;
      s.track = -1;
      note(s, a.name + " seal crafted");
    } else s.track = kinds.findIndex((k) => s.bag[k] < a.recipe[k]);
  }
  if (i.tap("KeyH") && s.hp < 100 && spend(s, { reed: 1, resin: 1 })) {
    s.hp = Math.min(100, s.hp + 48);
    note(s, "Reed balm · +48");
  }
  for (const [j, [id, cost]] of equipment.entries())
    if (i.tap("Digit" + (j + 1)) || i.action === id) {
      if (s[id] >= 4) note(s, "Fully upgraded", "click");
      else if (spend(s, cost)) {
        s[id]++;
        note(s, id + " · tier " + s[id]);
      }
    }
  if (!s.charted && dist(s, a) < 34) {
    s.charted = true;
    s.track = -1;
    note(s, a.name + " · follow the echoes", "chime", 1.9);
  }
  if (i.tap("KeyE")) {
    const p = unlit(s)[0];
    if (p && dist(s, p) < 4 && Math.abs(floorY(p.x, p.z) - s.y) < 6) {
      p.found = true;
      s.charted = true;
      s.track = -1;
      s.hp = Math.min(100, s.hp + 15);
      s.stamina = 100;
      note(
        s,
        "Echo bound · " +
          (unlit(s).length ? "follow the compass" : "return to shrine"),
      );
      return;
    }
    if (dist(s, a) < 5 && Math.abs(s.y - floorY(a.x, a.z)) < 6) {
      if (p) note(s, "Find the echo stones first", "click");
      else if (!s.seal) note(s, "C · craft " + price(a.recipe), "click");
      else {
        a.lit = true;
        s.stage++;
        s.charted = false;
        s.hp = 100;
        s.stamina = 100;
        s.track = -1;
        s.seal = false;
        s.foes = [];
        s.spawn = 20;
        s.boost = 5;
        note(s, a.name + " lit · jump now for a thermal lift", "chime", 4);
        if (s.stage === s.shrines.length) {
          s.result = "win";
          s.summary = `All twelve shrines lit · ${Math.round(s.travelled)} m travelled · ${s.foraged} harvests`;
        }
      }
      return;
    }
    if (!gather(s)) note(s, "Approach a glowing plant or stone", "click");
  } else if (i.down("KeyF") && s.cool <= 0) {
    gather(s);
    s.cool = 0.19;
  }
}
function travel(s, i, dt) {
  const look = i.locked || i.down("Mouse0") || i.down("Mouse2");
  s.yaw +=
    (look ? i.dx * 0.0027 : 0) +
    dt * (+i.down("ArrowRight") - i.down("ArrowLeft")) * 2.2;
  s.pitch = clamp(
    s.pitch +
      (look ? i.dy * 0.002 : 0) +
      dt * (+i.down("ArrowDown") - i.down("ArrowUp")) * 1.1,
    -0.28,
    0.79,
  );
  if (i.tap("KeyQ") || i.down("KeyQ")) {
    const a = target(s);
    s.yaw = Math.atan2(a.x - s.x, s.z - a.z);
    s.pitch = 0.2;
  }
  const [dx, dz] = axis(i, s.yaw),
    moving = dx || dz,
    run = i.down("ShiftLeft") && s.stamina > 2 && moving;
  if (s.ground && i.tap("Space")) {
    s.vy = s.boost > 0 ? 24 : 9.6;
    s.boost = 0;
    s.ground = false;
    s.events.push("jump");
  }
  s.glide = !s.ground && i.down("Space") && s.vy <= 0.4 && s.stamina > 1;
  const speed = s.glide
    ? 12 + s.wing * 1.4
    : s.swim
      ? 3.1 + s.wing * 0.5
      : run
        ? 8.8 + s.boots * 0.6
        : 5.7 + s.boots * 0.39;
  const wind = s.glide ? s.weather * 0.84 : 0,
    x = s.x + (dx * speed + wind) * dt,
    z = s.z + dz * speed * dt,
    y = floorY(x, z);
  if (moving) s.face = Math.atan2(-dx, -dz);
  const cost = s.glide ? 8 - s.wing : s.swim && moving ? 5 : run ? 9 : 0;
  s.stamina = clamp(s.stamina + (cost ? -cost : 14) * dt, 0, 100);
  s.speed = moving ? speed : 0;
  walk(s, s.ground && moving && !s.swim ? speed * dt : 0);
  s.travelled += Math.hypot(x - s.x, z - s.z);
  s.x = x;
  s.z = z;
  if (s.glide) s.vy = -1.52 + s.wing * 0.22;
  else s.vy = Math.max(-27, s.vy - dt * 21);
  s.y += s.vy * dt;
  if (s.y <= y || (s.ground && s.y - y < 0.45)) {
    if (s.vy < -20 && y > 0) {
      s.hp -= 13;
      s.inv = 1;
      s.events.push("hit");
    }
    s.y = y;
    s.vy = 0;
    s.ground = true;
    s.glide = false;
  } else s.ground = false;
  s.swim = s.y < -0.1;
  if ((s.swim && s.stamina <= 1) || (s.y > 23 && s.weather > 0 && !s.glide))
    s.hp -= dt * (1.1 - 0.22 * s.cloak);
}
function spirits(s, i, dt) {
  s.spawn -= dt;
  s.pulse -= dt;
  if (s.spawn <= 0 && s.foes.length < (s.night ? 4 : 2)) {
    const a = hash(Math.floor(s.t)) * tau,
      x = s.x + Math.sin(a) * 15,
      z = s.z + Math.cos(a) * 15;
    s.foes.push({
      x,
      z,
      y: floorY(x, z) + 1,
      life: 2 + (s.stage > 6 ? 1 : 0),
      mode: "circle",
      clock: 2,
      vx: 0,
      vz: 0,
    });
    s.spawn = s.night ? 8 : 21;
  }
  const pulse = i.tap("KeyR") && s.pulse <= 0;
  if (pulse) {
    s.pulse = 1.75;
    s.events.push("wind");
  }
  for (const q of s.foes) {
    const d = dist(q, s) || 0.001,
      dx = (s.x - q.x) / d,
      dz = (s.z - q.z) / d;
    q.clock -= dt;
    if (pulse && d < 7 && Math.abs(s.y - q.y) < 5) {
      q.life--;
      q.mode = "circle";
      q.clock = 2;
      q.x -= dx * 5;
      q.z -= dz * 5;
      if (q.life === 0) {
        s.bag.quartz++;
        note(s, "Spirit released · +1 quartz", "coin");
      }
    }
    if (q.mode === "circle") {
      const r = d > 4 ? 3.4 : 0;
      q.x += (dx * r + dz * 1.9) * dt;
      q.z += (dz * r - dx * 1.9) * dt;
      if (d < 9 && q.clock < 0) {
        q.mode = "flare";
        q.clock = 1;
        q.vx = dx * 14;
        q.vz = dz * 14;
        s.events.push("alert");
      }
    } else if (q.mode === "flare" && q.clock <= 0) {
      q.mode = "dive";
      q.clock = 0.72;
    } else if (q.mode === "dive") {
      q.x += q.vx * dt;
      q.z += q.vz * dt;
      if (d < 1.6 && Math.abs(q.y - s.y) < 2.4 && s.inv <= 0) {
        s.hp -= 13 - s.cloak * 2;
        s.inv = 1.2;
        s.events.push("hit");
      }
      if (q.clock <= 0) {
        q.mode = "circle";
        q.clock = 3.5;
      }
    }
    q.y = floorY(q.x, q.z) + 1.2 + Math.sin(s.t * 3) * 0.26;
  }
  s.foes = s.foes.filter((q) => q.life > 0 && dist(q, s) < 39);
}
export function simulate(s, dt, i) {
  if (fail(s, "The winds claimed your trail · " + s.stage + " shrines lit"))
    return;
  advance(s, dt);
  s.cool -= dt;
  s.boost -= dt;
  s.light = Math.cos(((s.t - 18) * tau) / 270);
  s.night = s.light < -0.28;
  s.weather = [0, 1, 0, 2, 0, 1, 2][Math.floor(s.t / 61) % 7];
  stream(s);
  travel(s, i, dt);
  interact(s, i);
  if (!s.result) spirits(s, i, dt);
  fail(s, "The winds claimed your trail · " + s.stage + " shrines lit");
}
