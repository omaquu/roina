import {
  base,
  reset,
  rnd,
  wall,
  dist,
  sound,
  update,
  note,
  upgrade,
  finish,
  target,
  pulse,
  clear,
  sample,
  pos,
} from "../midnight/kernel.js";
import { rival, patrol, projectiles } from "../midnight/rivals.js";
export const sectors = [
  "Switchyard",
  "Cold Harbor",
  "The Foundry",
  "Relay Spur",
  "Long Haul",
  "Timberline",
  "White Field",
  "Last Freight",
];
export const perks = ["Pack +5 kg", "Extra medkit", "Coil power +15%"];
export const items = {
  core: ["Relay", 2, 2, 4, 500],
  wire: ["Cable", 1, 2, 2, 140],
  lens: ["Optic", 1, 1, 1, 220],
  kit: ["Medkit", 1, 1, 0, 0],
  ore: ["Iridium", 3, 2, 7, 850],
  cell: ["Shield", 1, 1, 0, 0],
};
export const weight = (s) => s.bag.reduce((n, it) => n + items[it.type][3], 0),
  copies = (s) => s.bag.filter((it) => it.type === "core").length;
export const value = (s) => s.bag.reduce((n, it) => n + items[it.type][4], 0);
export function create(seed = 29117) {
  let s = { ...base(seed, 61), limit: 23, uid: 0 };
  raid(s);
  return s;
}
function raid(s) {
  reset(s);
  Object.assign(s, {
    clock: 310,
    hold: 0,
    open: -1,
    bag: [],
    boxes: [],
    selected: 0,
    need: 2 + Math.floor(s.stage / 3),
    kits: 2 + s.upgrades[1],
    bleed: false,
    armor: 0,
    loud: 0,
    reload: 0,
    ammo: 14,
  });
  const slots = [];
  for (let x = -49; x <= 49; x += 14)
    for (let z = -49; z <= 49; z += 14) {
      if (rnd(s) > 0.14) {
        const h = rnd(s) > 0.42;
        const stack = rnd(s) < 0.24;
        if (z === 49 && Math.abs(x) < 10)
          wall(s, x + Math.sign(x) * 2, z, 7, 4, 2.7, "cargo");
        else wall(s, x, z, h ? 10 : 4, h ? 4 : 10, stack ? 6.2 : 3.1, "cargo");
      }
      if (Math.abs(z) === 21 && x * z < 0 && Math.abs(x) <= 21) {
        if (s.walls.at(-1)?.x === x && s.walls.at(-1).z === z) s.walls.pop();
        wall(s, x, z, 9, 9, 20, "tank");
      }
      if (Math.abs(x) > 8 || z < 30) slots.push({ x: x - 5, z: z + 7 });
    }
  s.exit = { x: s.stage % 2 ? 54 : -54, z: -55 };
  let gate = Math.floor(rnd(s) * 4);
  for (let j = 0; j < 14; j++) {
    let b =
      j === 0
        ? { x: -1.6, z: 53 }
        : slots.splice(Math.floor(rnd(s) * slots.length), 1)[0];
    const types = [
      j > 0 && (j + gate) % 13 < s.need
        ? "core"
        : rnd(s) < 0.5
          ? "ore"
          : "lens",
      rnd(s) < 0.5 ? "kit" : "cell",
      rnd(s) < 0.5 ? "wire" : "lens",
    ];
    s.boxes.push({
      ...b,
      seen: false,
      items: types.map((type) => ({ type, id: ++s.uid })),
    });
  }
  for (let j = 0; j < 7 + s.stage; j++)
    s.actors.push(
      rival(s, sample(s, s.p, 27), "scav", 4 + Math.floor(s.stage / 3), j),
    );
}
export function grid(s) {
  const cells = Array(24).fill(0);
  for (const it of s.bag) {
    for (let y = 0; y < it.h; y++)
      for (let x = 0; x < it.w; x++) cells[it.cell + x + y * 6] = it.id;
  }
  return cells;
}
function fit(s, item) {
  const [, w, h, kg] = items[item.type];
  if (weight(s) + kg > s.limit) return null;
  const cells = grid(s);
  for (let [a, b] of [
    [w, h],
    [h, w],
  ])
    for (let c = 0; c < 24; c++) {
      if ((c % 6) + a > 6 || Math.floor(c / 6) + b > 4) continue;
      let ok = true;
      for (let y = 0; y < b; y++)
        for (let x = 0; x < a; x++) if (cells[c + x + 6 * y]) ok = false;
      if (ok) return { ...item, w: a, h: b, cell: c };
    }
  return null;
}
export function nearby(s) {
  let best = 2.9,
    slot = -1;
  s.boxes.forEach((b, j) => {
    const d = dist(b, s.p);
    if (d < best && clear(s, s.p, b)) {
      slot = j;
      best = d;
    }
  });
  return slot;
}
function manage(s, i) {
  if (i.tap("KeyE") || i.tap("KeyI")) {
    if (s.open !== -1) s.open = -1;
    else {
      s.open = i.tap("KeyI") ? -2 : nearby(s);
      if (s.open >= 0) {
        s.boxes[s.open].seen = true;
        sound(s, "click");
      }
    }
    return;
  }
  if (s.open === -1) return;
  const box = s.boxes[s.open],
    k = [1, 2, 3].find((k) => i.tap("Digit" + k) || i.action === "loot" + k),
    it = box?.items[k - 1];
  if (box?.items.length > 3 && i.tap("KeyZ")) {
    box.items.push(box.items.shift());
    return;
  }
  if (it) {
    if (it.type === "kit") s.kits++;
    else if (it.type === "cell") s.armor = Math.min(60, s.armor + 24);
    else {
      const next = fit(s, it);
      if (!next) {
        note(s, "Pack full • discard or swap for smaller salvage");
        return;
      }
      s.bag.push(next);
    }
    box.items.splice(k - 1, 1);
    s.selected = Math.max(0, s.bag.length - 1);
    sound(s, "coin");
  }
  if (!s.bag.length) return;
  if (i.tap("KeyQ")) s.selected = (s.selected + 1) % s.bag.length;
  if (i.tap("KeyX")) {
    const { type, id } = s.bag[s.selected];
    let dest = box || s.boxes[nearby(s)];
    if (!dest) {
      dest = { ...pos(s.p), seen: true, items: [] };
      s.boxes.push(dest);
    }
    dest.items.unshift({ type, id });
    s.bag.splice(s.selected, 1);
    s.selected = 0;
    sound(s, "click");
  }
}
export function simulate(s, dt, i) {
  if (
    s.result ||
    upgrade(s, i, (k) => {
      if (k === 1) s.limit += 5;
      s.stage++;
      raid(s);
    })
  )
    return;
  update(s, dt, i, s.open !== -1 ? 0 : 4.7 - weight(s) * 0.054);
  s.clock -= dt;
  s.loud = Math.max(0, s.loud - dt);
  if (i.tap("KeyH") && s.kits && (s.hp < s.max || s.bleed)) {
    s.kits--;
    s.bleed = false;
    s.hp = Math.min(s.max, s.hp + 48);
    sound(s, "chime");
  }
  if (s.bleed) s.hp -= dt * 0.62;
  if (s.hp <= 0 || s.clock <= 0) {
    finish(s, false, `Raid lost • ${s.points} banked / ${value(s)} forfeited`);
    return;
  }
  manage(s, i);
  if (s.reload > 0) {
    s.reload -= dt;
    if (s.reload <= 0) {
      s.ammo = 14;
      sound(s, "click");
    }
  } else if (s.open === -1) {
    if (!s.ammo || (i.tap("KeyR") && s.ammo < 14)) s.reload = 1.6;
    else if (!s.cd && (i.down("Space") || i.down("Mouse0"))) {
      let a = target(s);
      s.loud = 0.35;
      s.cd = 0.225;
      s.ammo--;
      pulse(s, a, 0xffdc78);
      if (a) a.hp -= 1.55 * (1 + s.upgrades[2] * 0.15);
    }
  }
  for (let a of s.actors)
    if (a.hp > 0) patrol(s, a, dt, true);
    else {
      sound(s, "coin", a);
      s.boxes.push({
        ...pos(a),
        seen: true,
        items: [
          { type: "kit", id: ++s.uid },
          { type: "lens", id: ++s.uid },
        ],
      });
    }
  s.actors = s.actors.filter((a) => a.hp > 0);
  const hp = s.hp;
  s.hp += s.armor;
  projectiles(s, dt, true);
  s.armor = Math.max(0, s.hp - hp);
  s.hp = Math.min(hp, s.hp);
  if (s.result) return;
  if (dist(s.exit, s.p) < 4 && copies(s) >= s.need) {
    s.hold += dt;
    if (s.hold >= 6) {
      s.points += value(s);
      s.open = -1;
      sound(s, "chime");
      if (s.stage === sectors.length)
        finish(s, true, `Train clear • ${s.points} credits secured`);
      else s.choose = true;
    }
  } else s.hold = 0;
}
