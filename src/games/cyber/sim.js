import {
  base,
  reset,
  update,
  dist,
  sample,
  rnd,
  wall,
  target,
  pulse,
  clear,
  sound,
  note,
  upgrade,
  finish,
} from "../midnight/kernel.js";
import { rival, patrol, projectiles } from "../midnight/rivals.js";
export const sectors = [
  "Underpass",
  "Glassworks",
  "Silica Pier",
  "Black Rain",
  "Mirror Array",
  "Vector Park",
  "Arc Furnace",
  "Root Vault",
];
export const perks = ["Pulse gain +12%", "Hull +25", "Jam radius +3m"];
export function create(seed = 771) {
  let s = {
    ...base(seed, 33),
    wave: 1,
    ammo: 18,
    flux: 0,
    reload: 0,
    emp: 0,
    kills: 0,
  };
  district(s);
  return s;
}
function district(s) {
  reset(s);
  s.wave = 1;
  s.emp = s.reload = 0;
  s.ammo = 18;
  s.flux = 0;
  for (let x = -25; x <= 25; x += 10)
    for (let z = -24; z <= 24; z += 8) {
      if (rnd(s) < 0.23) continue;
      let high = Math.abs(x) > 8 && rnd(s) < 0.45;
      wall(
        s,
        x + rnd(s) * 2 - 1,
        z + rnd(s) * 2 - 1,
        high ? 6 : 3.6,
        high ? 5 : 3,
        high ? 5 + rnd(s) * 4 : 2.1,
        high ? "stack" : "crate",
      );
    }
  wall(s, -4, 26, 3, 2, 2);
  s.goals = [
    { x: 1.55, z: 9 },
    { x: 30, z: 18 },
    { x: -30, z: -18 },
    { x: 0, z: -28 },
  ];
  wave(s);
}
function wave(s) {
  s.goal = s.goals[s.wave - 1];
  s.actors = [];
  const count = 3 + Math.floor((s.stage + s.wave) / 2);
  for (let j = 0; j < count; j++) {
    let boss = j === 0 && s.wave === 4,
      spawn = sample(s, s.p, 19);
    if (!j && s.wave === 1) spawn = { x: -1, z: 16 };
    s.actors.push(
      rival(
        s,
        spawn,
        boss ? "warden" : "drone",
        boss ? 28 + 4 * s.stage : 5 + Math.floor(s.stage * 0.7),
        j,
      ),
    );
  }
  s.bolts = [];
  s.hp = Math.min(s.max, s.hp + 28);
  sound(s, "chime");
}
export function simulate(s, dt, i) {
  if (
    s.result ||
    upgrade(s, i, (k) => {
      if (k === 2) s.max += 25;
      s.stage++;
      district(s);
    })
  )
    return;
  update(s, dt, i, 4.7);
  s.emp = Math.max(0, s.emp - dt);
  s.flux = Math.max(0, s.flux - dt);
  if (i.tap("KeyQ") && !s.emp) {
    s.emp = 14;
    let n = 0;
    for (let a of s.actors)
      if (dist(a, s.p) < 17 + 3 * s.upgrades[2]) {
        a.stun = 4;
        n++;
      }
    s.bolts = [];
    sound(s, "boom");
    note(s, "NULL FIELD  /  " + n + " stalled");
  }
  if (s.reload > 0) {
    s.reload -= dt;
    if (s.reload <= 0) {
      s.ammo = 18;
      sound(s, "click");
    }
  } else if ((i.tap("KeyR") || !s.ammo) && s.ammo < 18) s.reload = 1.18;
  else if (!s.cd && (i.down("Mouse0") || i.down("Space"))) {
    const beam = i.down("KeyF"),
      a = target(s);
    s.ammo--;
    s.cd = beam ? 0.52 : 0.128;
    pulse(s, a, beam ? 0xff42cf : 0x42f6fc, beam ? 0.08 : 0.027);
    if (a) {
      let power = 1 + s.upgrades[0] * 0.12;
      a.hp -= power * (beam ? 3.5 : 1.35);
      if (beam) {
        for (let b of s.actors)
          if (b !== a && dist(a, b) < 7 && clear(s, a, b)) b.hp -= power * 2;
      }
    }
  }
  for (let a of s.actors)
    if (a.hp <= 0) {
      s.kills++;
      s.points += 100;
      sound(s, "boom", a);
    } else patrol(s, a, dt);
  s.actors = s.actors.filter((a) => a.hp > 0);
  projectiles(s, dt);
  if (s.result) return;
  if (!s.actors.length && dist(s.p, s.goal) < 3 && i.tap("KeyE")) {
    s.points += 300;
    sound(s, "coin");
    if (s.wave < 4) {
      s.wave++;
      wave(s);
    } else if (s.stage === sectors.length)
      finish(
        s,
        true,
        `Root unlocked • ${s.kills} nodes purged • ${s.points} pts`,
      );
    else s.choose = true;
  }
}
