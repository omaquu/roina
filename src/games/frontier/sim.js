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
  walkTo,
  hurt,
  bearing,
  sample,
  pos,
  clamp,
  free,
} from "../midnight/kernel.js";
import { rival, launch, projectiles } from "../midnight/rivals.js";
export const sectors = [
  "Copper Bend",
  "Dry Fork",
  "Blue Mesa",
  "Three Falls",
  "Sable Gap",
  "The Narrows",
  "Red Basin",
  "High Crown",
];
export const perks = [
  "Vitality +20",
  "Faster recharge",
  "Longer focus / sleep",
];
export const names = [
  "Jasper Jack",
  "Cinder Belle",
  "The Fiddler",
  "Calico Lou",
  "Iron Finch",
  "El Largo",
  "The Poet",
  "Kid Vesper",
  "The Widow",
  "Half Moon",
];
export function create(seed = 1878, mode = "dino") {
  let s = { ...base(seed, 62), mode, other: null, ride: false };
  range(s);
  return s;
}
function range(s) {
  reset(s);
  let west = s.mode === "dust";
  Object.assign(s, {
    focus: 100,
    scan: 0,
    slow: false,
    tracks: [],
    camp: { x: 1.75, z: 56 },
    reload: 0,
    ammo: west ? 6 : 9,
    duel: -1,
    search: 0,
    stock: [],
    eye: 1.62,
    alert: 0,
  });
  if (west) {
    for (let j of [-44, -16, 16, 44])
      for (let z = -49; z <= 49; z += 14) {
        if (rnd(s) < 0.18) continue;
        wall(s, j, z, 12, 10, 5 + Math.floor(rnd(s) * 4), "town");
      }
    for (let x of [-24, 24, -6, 6])
      for (let z = -45; z < 52; z += 15)
        if (rnd(s) < 0.5) wall(s, x, z, 2.1, 2.1, 2.16, "hay");
  } else
    for (let j = 0; j < 175; j++) {
      let q = sample(s, s.p, 6, 2.25);
      if (Math.abs(q.x) < 9 && q.z > 31) continue;
      wall(s, q.x, q.z, 1.3, 1.3, 9 + rnd(s) * 9, "palm");
    }
  for (let j = 0; j < 4 + Math.floor(s.stage / 2); j++) {
    let q = sample(s, s.p, 27),
      big = j % 3 === 0;
    if (!j) q = west ? { x: -1, z: 35 } : { x: -3, z: 45 };
    else if (j === 1 && !west) q = { x: 4, z: 48 };
    const a = rival(
      s,
      q,
      west ? "outlaw" : big ? "rex" : "raptor",
      west
        ? 4 + Math.floor(s.stage / 3)
        : big
          ? 7 + Math.floor(s.stage / 3)
          : 3 + (j % 2),
      j,
    );
    Object.assign(a, {
      base: pos(q),
      yaw: j % 2 ? 1.6 : -1.55,
      width: west ? 0.58 : big ? 1.55 : 0.88,
      height: west ? 1.3 : big ? 2.3 : 1.05,
      tall: big && !west ? 2.1 : 1,
      goal: pos(q),
      wait: 3 + rnd(s) * 4,
      sleep: 0,
      done: false,
      tracked: west,
      claim: 0,
      mark: 0,
      roam: 0,
    });
    s.actors.push(a);
    if (!west) {
      let track = j ? sample(s, q, 10) : { x: -0.7, z: 54 };
      s.tracks.push({ ...track, id: j });
    }
  }
  for (let k = 0; k < 8; k++) s.stock.push({ ...sample(s), taken: false });
}
export const remain = (s) => s.actors.filter((a) => !a.done);
export const prints = (s) => s.tracks.filter((t) => !s.actors[t.id].tracked);
export function near(s) {
  const list = [
    ...remain(s).filter((a) => a.sleep > 0),
    ...prints(s),
    ...s.stock.filter((b) => !b.taken),
  ];
  return list.find((a) => dist(a, s.p) < 3 && clear(s, a, s.p));
}
function interact(s) {
  const a = near(s);
  if (!remain(s).length && dist(s.p, s.camp) < 4) {
    if (s.stage === sectors.length)
      finish(
        s,
        true,
        `${s.mode === "dust" ? "Bounties paid" : "Sanctuary secured"} • ${s.points} pts`,
      );
    else s.choose = true;
    return;
  }
  if (!a) return;
  if (a.sleep) {
    a.done = true;
    a.sleep = 0;
    s.points += 250;
    note(s, a.type === "outlaw" ? "Bounty secured" : "Tagged • released");
  } else if (a.id != null) {
    s.actors[a.id].tracked = true;
    note(s, "Trail linked • use the sleep pulse");
    s.scan = 10;
  } else {
    a.taken = true;
    s.hp = Math.min(s.max, s.hp + 40);
    s.focus = 100;
    note(s, "Supplies • restored");
  }
  sound(s, "coin");
}
function animal(s, a, dt, d, seen) {
  const rex = a.type === "rex";
  a.roam -= dt;
  if (seen && (d < (rex ? 10 : 7) || a.flash > 0)) a.memory = 7;
  if (a.memory > 0) {
    a.memory -= dt;
    if (seen) a.goal = pos(s.p);
    a.state = "charge";
    if (d < (rex ? 2.7 : 1.85) && seen) {
      hurt(s, rex ? 25 : 14, a);
      a.memory = 0;
      a.roam = 0;
      a.stun = 1.6;
      return;
    }
  } else if (a.roam <= 0) {
    a.roam = 4 + rnd(s) * 4;
    a.state = "roam";
    let k = rnd(s) * 6.28,
      q = { x: a.base.x + Math.sin(k) * 9, z: a.base.z + Math.cos(k) * 9 };
    a.goal = free(s, q) ? q : a.base;
  }
  walkTo(s, a, a.goal, dt * (a.memory > 0 ? (rex ? 4.6 : 6.25) : 1.13));
}
function showdown(s, a, dt, d, seen) {
  a.wait -= dt;
  a.memory -= dt;
  if (seen && d < 27) {
    a.memory = 5;
    a.goal = pos(s.p);
  }
  if (a.memory <= 0) {
    walkTo(s, a, a.base, 2 * dt);
    return;
  }
  if (!seen || d > 17) {
    walkTo(s, a, a.goal, 3.8 * dt);
    return;
  }
  a.yaw = bearing(a, s.p);
  a.state = "draw";
  if (a.wind > 0) {
    a.wind -= dt;
    if (a.wind <= 0) {
      launch(s, a, 17, 17);
      a.wait = 2.2;
      a.side *= -1;
    }
    return;
  }
  if (a.wait <= 0) {
    a.wind = 1.18;
    sound(s, "click", a);
    return;
  }
  const q = {
    x: a.x + Math.cos(a.yaw) * a.side,
    z: a.z + Math.sin(a.yaw) * a.side,
  };
  if (free(s, q)) walkTo(s, a, q, 1.7 * dt);
  a.yaw = bearing(a, s.p);
}
export function simulate(s, dt, i) {
  if (s.result) return;
  if (i.tap("KeyV") || i.action === "mode") {
    const next = s.other || create(4138, s.mode === "dino" ? "dust" : "dino"),
      snapshot = { ...s, other: null, events: [] };
    for (let k in s) delete s[k];
    Object.assign(s, next, { other: snapshot });
    return;
  }
  if (
    upgrade(s, i, (k) => {
      if (k === 1) s.max += 20;
      s.stage++;
      range(s);
    })
  )
    return;
  const west = s.mode === "dust";
  if (west && i.tap("KeyH")) {
    s.ride = !s.ride;
    sound(s, "step");
  }
  s.slow = west && i.down("KeyQ") && s.focus > 0 && !s.exhausted;
  s.focus = clamp(
    s.focus + dt * (s.slow ? -22 / (1 + s.upgrades[2] * 0.25) : 8),
    0,
    100,
  );
  s.exhausted = s.focus === 0 || !!(s.exhausted && s.focus < 26);
  const world = dt * (s.slow ? 0.21 : 1);
  update(s, dt, i, (s.ride ? 9 : 4.6) * (s.slow ? 0.5 : 1));
  s.eye = s.ride ? 2.42 : 1.62;
  s.scan = Math.max(0, s.scan - dt);
  if (!west && i.tap("KeyQ") && s.focus >= 25) {
    s.scan = 8;
    s.focus -= 25;
    sound(s, "chime");
  }
  if (i.tap("KeyE")) interact(s);
  if (s.choose || s.result) return;
  const aim = target(s, remain(s));
  if (s.slow && aim) aim.mark = 0.8;
  if (s.reload > 0) {
    s.reload -= dt;
    if (s.reload <= 0) {
      s.ammo = west ? 6 : 9;
      sound(s, "click");
    }
  } else if (!s.ammo || i.tap("KeyR"))
    s.reload = 1.45 / (1 + s.upgrades[1] * 0.22);
  else if (!s.cd && (i.down("Space") || i.down("Mouse0"))) {
    s.cd = (west ? 0.35 : 0.49) / (1 + s.upgrades[1] * 0.08);
    s.ammo--;
    pulse(s, aim, west ? 0xffab59 : 0xa0f573, 0.055);
    if (aim) {
      if (!aim.tracked) note(s, "Find its tracks first • Q scan");
      else {
        const perfect = west && s.slow && aim.wind > 0 && aim.wind <= 0.75;
        if (perfect) {
          aim.hp = 0;
          s.points += 125;
          sound(s, "chime");
        } else aim.hp -= west && aim.mark > 0 ? 3 : 1;
        aim.wait += 0.25;
        if (aim.hp <= 0) {
          aim.sleep = 24 + 7 * s.upgrades[2];
          aim.wind = 0;
          note(
            s,
            perfect
              ? "Perfect draw +125 • E to claim"
              : west
                ? "Yielded • E to claim"
                : "Asleep • E to tag",
          );
        }
      }
    }
  }
  for (let a of remain(s)) {
    a.flash = Math.max(0, a.flash - dt);
    a.mark = Math.max(0, a.mark - dt);
    a.stun = Math.max(0, a.stun - world);
    if (a.sleep > 0) {
      a.sleep = Math.max(0, a.sleep - world);
      if (!a.sleep) a.hp = a.max;
      continue;
    }
    if (a.stun > 0) continue;
    let d = dist(s.p, a),
      seen = d < 40 && clear(s, a, s.p);
    if (west) showdown(s, a, world, d, seen);
    else animal(s, a, world, d, seen);
  }
  projectiles(s, world);
}
