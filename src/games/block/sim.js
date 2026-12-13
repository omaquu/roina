import {
  hash,
  noise,
  start,
  advance,
  fail,
  walk,
  axis,
  clamp,
  tau,
  note,
  spend,
  price,
} from "../atlas/math.js";

export const sea = 13.45,
  ceil = 54,
  floor = Math.floor;
export const slots = ["soil", "stone", "wood", "lamp", "hedge"],
  blocks = [2, 3, 4, 9, 5];
export const names = [
  "Air",
  "Turf",
  "Soil",
  "Stone",
  "Wood",
  "Leaves",
  "Sand",
  "Amber",
  "Star glass",
  "Lantern",
  "Snow",
  "Bedrock",
  "Birch",
  "Goldleaf",
];
export const palette = [
  0, 0x95c854, 0x95623e, 0x807d8e, 0x82482a, 0x237460, 0xefd293, 0xff9637,
  0x40f9ff, 0xffd75e, 0xedf6ff, 0x342c42, 0xe3d7c7, 0xf6b534,
];
export const picks = [
  { wood: 3, stone: 4 },
  { amber: 5, stone: 10, wood: 4 },
  { star: 6, amber: 6, wood: 8 },
];
const sites = [
  ["Juniper", -6, -15, { wood: 5, stone: 6 }],
  ["Sun ford", 66, -62, { wood: 7, amber: 4, stone: 12 }],
  ["Glass grotto", -54, -137, { amber: 10, star: 3, wood: 7 }],
  ["Frost pine", -162, -37, { star: 9, amber: 6, stone: 24 }],
  ["Crown", -71, 99, { star: 14, amber: 12, wood: 12, stone: 30 }],
];
export function height(x, z) {
  const d = Math.abs(x - 10 - 6 * Math.sin(z * 0.09) - 3 * Math.sin(z * 0.04)),
    upland = clamp((d - 4) * 0.085, 0, 1);
  return floor(
    10 +
      Math.min(4, d * 0.64) +
      upland *
        (1 +
          6 * noise(x * 0.047, z * 0.045) +
          16 * Math.max(0, noise(x * 0.026, z * 0.026, 3) - 0.45)) +
      noise(x * 0.16, z * 0.16, 8) * 1.8,
  );
}
export function tree(x, z) {
  if (
    (Math.abs(x) < 4 && Math.abs(z) < 10) ||
    sites.some(([, a, b]) => (x - a) ** 2 + (z - b) ** 2 < 12)
  )
    return 0;
  if (x === -4 && z === -3) return 1;
  if (x === 5 && z === -6) return 2;
  if (hash(x, z, 17) > 0.044 || height(x, z) < 15) return 0;
  return hash(x, z, 5) > 0.7 ? 2 : 1;
}
// Generated columns are immutable. Only sparse edits and their mesh revision survive streaming.
export function column(s, x, z) {
  const h = height(x, z),
    a = new Uint8Array(ceil);
  a[0] = 11;
  const l = Math.sin(x * 0.31) + Math.cos(z * 0.32),
    m = Math.cos(x * 0.17 + z * 0.18);
  for (let y = 1; y <= h; y++) {
    const cave =
      l + Math.sin(y * 0.62 + z * 0.14) + Math.sin(y * 0.47 - x * 0.23) + m;
    if (cave > 2.16 && y < h - 2) continue;
    const r = hash(x, z, y + 37);
    a[y] =
      y === h
        ? h < 15
          ? 6
          : h > 22
            ? 10
            : 1
        : y >= h - 2
          ? 2
          : y < 10 && r < 0.062
            ? 8
            : r < 0.144
              ? 7
              : 3;
  }
  for (let i = x - 2; i <= x + 2; i++)
    for (let j = z - 2; j <= z + 2; j++) {
      const species = tree(i, j);
      if (!species) continue;
      const y = height(i, j),
        t = y + 5 + floor(hash(i, j, 7) * 3),
        d = Math.max(Math.abs(x - i), Math.abs(z - j));
      if (!d) a.fill(species === 2 ? 12 : 4, y + 1, t + 1);
      for (let k = t - 3; k <= t + 1; k++)
        if (
          !a[k] &&
          d <=
            (k === t + 1
              ? 0
              : k >= t - 1 || (k === t - 2 && species === 1)
                ? 1
                : 2)
        )
          a[k] = species === 2 ? 13 : 5;
    }
  const edits = s.edits[x + "," + z];
  if (edits) for (const y in edits) a[y] = edits[y];
  return a;
}
export function create() {
  return {
    ...start(100),
    x: 0.5,
    y: height(0, 0) + 1,
    z: 0.5,
    yaw: 0,
    pitch: -0.105,
    on: true,
    edits: {},
    revision: 0,
    dirty: [],
    bag: {
      soil: 12,
      wood: 0,
      stone: 0,
      amber: 0,
      star: 0,
      lamp: 2,
      hedge: 0,
      fruit: 3,
    },
    slot: 0,
    pick: 0,
    thump: 0,
    pulse: 0,
    load: 0,
    focus: "",
    mined: 0,
    altars: sites.map(([name, x, z, cost]) => ({
      x,
      z,
      name,
      cost,
      y: height(x, z) + 1,
    })),
    stage: 0,
    raid: 0,
    integrity: 100,
    mobs: [],
    spawn: 4,
    kills: 0,
    night: false,
    light: 1,
    torch: [],
    guide: false,
  };
}
function change(s, x, y, z, value) {
  const key = x + "," + z;
  (s.edits[key] ??= {})[y] = value;
  s.revision++;
  s.dirty.push([x, z]);
  if (s.dirty.length > 32) s.dirty.shift();
  s.torch = s.torch.filter((a) => a.x !== x || a.z !== z || a.y !== y);
  if (value === 9) s.torch.push({ x, y, z });
}
function sampler(s) {
  const cols = {};
  return (x, y, z) =>
    y < 0 ? 11 : y >= ceil ? 0 : (cols[x + "," + z] ??= column(s, x, z))[y];
}
export function aim(s, cell = sampler(s)) {
  const dx = Math.cos(s.pitch) * Math.sin(s.yaw),
    dz = -Math.cos(s.pitch) * Math.cos(s.yaw),
    dy = Math.sin(s.pitch);
  let adj = null;
  for (let n = 0; n < 6.2; n += 0.04) {
    const x = floor(s.x + n * dx),
      z = floor(s.z + n * dz),
      y = floor(s.y + 1.54 + n * dy),
      id = cell(x, y, z);
    if (id) return { x, y, z, id, adj };
    adj = { x, y, z };
  }
  return null;
}
function overlap(s, x, y, z) {
  return (
    Math.abs(x + 0.5 - s.x) < 0.79 &&
    Math.abs(z + 0.5 - s.z) < 0.79 &&
    y < s.y + 1.78 &&
    y + 1 > s.y
  );
}
function mine(s, i, dt, cell) {
  const a = aim(s, cell);
  s.target = a;
  s.thump = Math.max(0, s.thump - dt);
  if (!a) {
    s.load = 0;
    return;
  }
  const { x, y, z, id, adj } = a,
    key = [x, y, z].join(",");
  if (i.tap("Mouse2") || i.tap("KeyQ")) {
    if (
      !adj ||
      adj.y >= ceil ||
      overlap(s, adj.x, adj.y, adj.z) ||
      !s.bag[slots[s.slot]]
    ) {
      note(s, "Aim at a free face · check stock", "click");
      return;
    }
    s.bag[slots[s.slot]]--;
    change(s, adj.x, adj.y, adj.z, blocks[s.slot]);
    s.events.push("click");
    s.thump = 0.24;
    return;
  }
  if (key !== s.focus || (!i.down("Mouse0") && !i.down("KeyF"))) {
    s.load = 0;
    s.focus = key;
    return;
  }
  if (id === 11 || (id === 7 && s.pick < 1) || (id === 8 && s.pick < 2)) {
    if (s.notice <= 0)
      note(s, id === 11 ? "Bedrock" : "C · upgrade pick first", "click");
    s.focus = "locked";
    s.load = 0;
    return;
  }
  const hard = [
    1, 0.43, 0.36, 0.91, 0.7, 0.14, 0.29, 1.3, 1.6, 0.18, 0.4, 9, 0.7, 0.14,
  ][id];
  s.load += (dt * (1 + 0.58 * s.pick)) / hard;
  if (s.thump <= 0) {
    s.thump = 0.31;
    s.events.push("step");
  }
  if (s.load >= 1) {
    s.load = 0;
    s.mined++;
    change(s, x, y, z, 0);
    s.events.push(id === 7 || id === 8 ? "coin" : "hit");
    const item = [
      "",
      "soil",
      "soil",
      "stone",
      "wood",
      "hedge",
      "soil",
      "amber",
      "star",
      "lamp",
      "soil",
      "",
      "wood",
      "hedge",
    ][id];
    s.bag[item]++;
    if ((id === 5 || id === 13) && hash(x, y, z) < 0.23) s.bag.fruit++;
  }
}
function travel(s, i, dt, cell) {
  const look = i.locked || i.down("Mouse1");
  s.yaw +=
    (look ? i.dx * 0.0026 : 0) +
    dt * (+i.down("ArrowRight") - i.down("ArrowLeft")) * 2.15;
  s.pitch = clamp(
    s.pitch -
      (look ? i.dy * 0.0025 : 0) +
      dt * (+i.down("ArrowUp") - i.down("ArrowDown")) * 1.65,
    -1.55,
    1.55,
  );
  const wet = s.y < sea - 0.4 && height(floor(s.x), floor(s.z)) < sea;
  const [dx, dz] = axis(i, s.yaw),
    v = wet ? 3 : i.down("ShiftLeft") ? 6.6 : 4.7;
  function blocked(x, y, z) {
    for (let a = floor(x - 0.289); a <= floor(x + 0.289); a++)
      for (let b = floor(z - 0.289); b <= floor(z + 0.289); b++)
        for (let c = floor(y + 0.0001); c <= floor(y + 1.779); c++)
          if (cell(a, c, b)) return true;
    return false;
  }
  if ((s.on && i.down("Space")) || (wet && i.down("Space"))) {
    s.vy = wet ? 5 : 8.6;
    if (s.on) s.events.push("jump");
    s.on = false;
  }
  for (const [k, d] of [
    ["x", dx],
    ["z", dz],
  ]) {
    const old = s[k];
    s[k] += d * v * dt;
    if (blocked(s.x, s.y, s.z)) {
      if (s.on && i.down("ShiftLeft") && !blocked(s.x, s.y + 1, s.z)) s.y++;
      else s[k] = old;
    }
  }
  walk(s, s.on && !!(dx || dz) ? v * dt : 0);
  s.vy = Math.max(-20, s.vy - dt * (wet ? 6 : 23));
  s.on = false;
  const q = s.y + s.vy * dt;
  if (blocked(s.x, q, s.z)) {
    if (s.vy < 0) {
      s.on = true;
      s.y = Math.round(s.y);
      if (s.vy < -17 && !wet) {
        s.hp -= 12;
        s.inv = 1;
        s.events.push("hit");
      }
    }
    s.vy = 0;
  } else s.y = q;
}
function shadows(s, dt, i, a, cell) {
  s.pulse -= dt;
  s.spawn -= dt;
  if (
    s.spawn <= 0 &&
    s.mobs.length < 9 &&
    (s.raid > 1 || (s.night && !s.raid))
  ) {
    const angle = tau * hash(floor(s.t * 10), s.stage),
      r = s.raid ? 12 : 15,
      x = (s.raid ? a.x : s.x) + Math.cos(angle) * r,
      z = (s.raid ? a.z : s.z) + Math.sin(angle) * r;
    const heavy = s.stage >= 2 && hash(floor(s.t)) > 0.63;
    s.mobs.push({
      x,
      z,
      y: height(floor(x), floor(z)) + 1,
      hp: heavy ? 5 : 2,
      heavy,
      delay: 0,
      stagger: 0,
    });
    s.spawn = s.raid ? 3.5 - s.stage * 0.36 : 8;
    if (s.raid) s.raid--;
  }
  const pulse = i.down("KeyR") && s.pulse <= 0;
  if (pulse) {
    s.pulse = 0.84;
    s.events.push("wind");
  }
  for (const m of s.mobs) {
    const dist = Math.hypot(s.x - m.x, s.y - m.y, s.z - m.z),
      guard = s.raid && dist > 3.5,
      target = guard ? a : s;
    const dx = target.x - m.x,
      dz = target.z - m.z,
      d = Math.hypot(dx, dz) || 0.01;
    m.delay -= dt;
    m.stagger -= dt;
    if (pulse && dist < 5 + s.pick * 0.33) {
      m.hp -= 1 + floor(s.pick / 2);
      m.stagger = 0.36;
      m.x += (m.x - s.x) * 0.44;
      m.z += (m.z - s.z) * 0.44;
    }
    if (
      (!s.night && !s.raid) ||
      s.torch.some((q) => Math.hypot(m.x - q.x, m.y - q.y, m.z - q.z) < 4)
    )
      m.hp -= dt * 1.8;
    if (m.hp <= 0) {
      s.kills++;
      if (s.kills % 3 === 0) s.bag.fruit++;
      s.events.push("coin");
      continue;
    }
    if (m.stagger > 0) continue;
    const step = Math.min(d, (m.heavy ? 1.52 : 2.08) * dt),
      x = m.x + (dx / d) * step,
      z = m.z + (dz / d) * step;
    let y = clamp(floor(m.y), 1, ceil - 1);
    while (y < ceil && cell(floor(x), y, floor(z))) y++;
    while (y > 1 && !cell(floor(x), y - 1, floor(z))) y--;
    if (y > m.y + 1.3) {
      if (m.delay <= 0) {
        m.delay = 1.6;
        change(s, floor(x), y - 1, floor(z), 0);
      }
    } else {
      m.x = x;
      m.z = z;
      m.y += clamp(y - m.y, -dt * 9, dt * 9);
    }
    if (d < 1.6 && Math.abs(m.y - target.y) < 2.6 && m.delay <= 0) {
      m.delay = 1.65;
      if (guard) s.integrity -= 8;
      else if (s.inv <= 0) {
        s.hp -= m.heavy ? 13 : 8;
        s.inv = 0.84;
      }
      s.events.push("hit");
    }
  }
  s.mobs = s.mobs.filter(
    (m) => m.hp > 0 && Math.hypot(m.x - s.x, m.z - s.z) < 48,
  );
  if (s.raid && s.integrity <= 0) {
    s.raid = 0;
    note(s, "Ward fell · rebuild at the altar", "alert");
  }
  if (s.raid === 1 && !s.mobs.length) {
    s.raid = 0;
    s.stage++;
    s.bag.fruit += 2;
    s.hp = s.max;
    note(s, "Ward secured · route charted");
    if (s.stage === s.altars.length) {
      s.result = "win";
      s.summary = `Five wards alight · ${s.mined} blocks mined · ${s.kills} shades dispersed`;
    }
  }
}
export function simulate(s, dt, i) {
  if (fail(s, "The valley fell silent · " + s.stage + " wards restored"))
    return;
  advance(s, dt);
  s.light = Math.cos((s.t * tau) / 205);
  s.night = s.light < -0.18;
  for (let j = 0; j < 5; j++) if (i.tap("Digit" + (j + 1))) s.slot = j;
  if (i.wheel) s.slot = (s.slot + 5 + Math.sign(i.wheel)) % 5;
  if (i.tap("KeyC") && s.pick < 3 && spend(s, picks[s.pick])) {
    s.pick++;
    note(s, "Pick tier " + s.pick + " forged");
  }
  if (i.tap("KeyL") && spend(s, { wood: 1, amber: 1 })) {
    s.bag.lamp += 4;
    s.slot = 3;
    note(s, "Four ward lanterns");
  }
  if (i.tap("KeyH") && s.hp < s.max && spend(s, { fruit: 1 })) {
    s.hp = Math.min(s.max, s.hp + 30);
    note(s, "Fruit · +30");
  }
  if (i.tap("KeyG")) s.guide = !s.guide;
  const a = s.altars[s.stage],
    cell = sampler(s);
  travel(s, i, dt, cell);
  mine(s, i, dt, cell);
  const d = Math.hypot(a.x + 0.5 - s.x, a.y - s.y, a.z + 0.5 - s.z);
  if (i.tap("KeyE") && !s.raid) {
    if (d > 4) note(s, "Stand by " + a.name + " · " + price(a.cost), "click");
    else if (spend(s, a.cost)) {
      s.raid = 10 + 4 * s.stage;
      s.integrity = 100;
      s.spawn = 0;
      note(s, "Guard the ward · R pulse, lanterns repel shades", "alert");
    }
  }
  if (s.raid && d > 32) {
    s.raid = 0;
    note(s, "Ward abandoned", "alert");
  }
  shadows(s, dt, i, a, cell);
  fail(s, "The valley fell silent · " + s.stage + " wards restored");
}
