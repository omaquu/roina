import { move, dist, angle, wrap, clamp, message } from "../expedition/math.js";
export const realms = [
  "Ash Cloister",
  "The Black Choir",
  "Thorn Reliquary",
  "Moon Belfry",
  "Ember Quay",
  "Court of Silence",
  "Iron Orchard",
  "Fallen Basilica",
  "The Empty Throne",
];
export const bosses = [
  "The Penitent",
  "Vesper Twins",
  "Thorn Regent",
  "Bell Widow",
  "The Ferryman",
  "The Mute Saint",
  "Root of Iron",
  "Last Cardinal",
  "Orryx, King of Ash",
];
export const fire = { x: -2.5, z: -8 };
export const styles = {
  cleave: { reach: 3.4, wind: 0.78, rest: 1.28, damage: 16 },
  sunder: { reach: 4.7, wind: 1.18, rest: 1.64, damage: 26 },
  nova: { reach: 6, wind: 1.48, rest: 1.65, damage: 22 },
  lance: { reach: 4, wind: 0.62, rest: 1.1, damage: 14 },
  curse: { reach: 2.55, wind: 1.19, rest: 1.3, damage: 18 },
};
export function populate(s) {
  const boss = s.wave === 2,
    n = boss
      ? s.level === 1
        ? 2
        : 1
      : 2 + Number(s.wave === 1 || s.level >= 4);
  Object.assign(s, {
    cleared: false,
    lock: -1,
    enemies: Array.from({ length: n }, (_, j) => {
      const max = boss
        ? s.level === 1
          ? 260
          : s.level === 8
            ? 1350
            : 325 + s.level * 61
        : 85 + s.level * 14 + s.wave * 15;
      return {
        x: (j - (n - 1) / 2) * 5,
        z: 5 + 2 * (j % 2),
        boss,
        max,
        hp: max,
        type: (j + s.level + s.wave) % 3,
        phase: 1,
        mode: "watch",
        order: 0,
        timer: j * 0.59 + 0.45,
        heading: Math.PI,
        flash: 0,
        posture: 0,
        skill: "cleave",
        tx: 0,
        tz: 0,
      };
    }),
  });
}
function rest(s) {
  Object.assign(s, {
    x: 0,
    z: -8,
    hp: s.maxHp,
    st: s.maxSt,
    flasks: 3,
    action: null,
    roll: 0,
    inv: 0,
    delay: 0,
    hit: 0,
    combo: 0,
    chain: 0,
    lock: -1,
    cam: 0,
    yaw: 0,
    motion: 0,
    heal: 0,
    buffer: null,
  });
  populate(s);
}
export function create() {
  let s = {
    level: 0,
    wave: 0,
    time: 0,
    events: [],
    notice: 0,
    result: null,
    maxHp: 110,
    maxSt: 104,
    damage: 20,
    souls: 0,
    lives: 5,
    kills: 0,
    checkpoint: 0,
  };
  rest(s);
  return s;
}
function bound(p) {
  const d = Math.hypot(p.x, p.z);
  if (d > 12) {
    p.x *= 12 / d;
    p.z *= 12 / d;
  }
}
export const living = (s) => s.enemies.filter((e) => e.hp > 0);
function damage(s, e) {
  if (s.inv > 0 || s.result) return;
  s.hp -= styles[e.skill].damage + (e.boss ? 6 : 0) + s.level;
  s.hit = 0.32;
  s.inv = 0.84;
  s.events.push("hit");
  s.chain = 0;
  if (s.hp <= 0) {
    if (--s.lives <= 0) {
      s.result = "loss";
      s.summary = `${realms[s.level]} · ${s.kills} fallen`;
      return;
    }
    s.wave = s.checkpoint;
    rest(s);
    message(s, "Rekindled · " + s.lives + " embers left", 3);
  }
}
function strike(s, a) {
  let hit = false;
  for (const e of living(s)) {
    if (
      dist(e, s) > (a.heavy ? 3.7 : 3.12) + (e.boss ? 0.48 : 0) ||
      Math.abs(wrap(angle(s, e) - s.yaw)) > (a.heavy ? 1.73 : 1.28)
    )
      continue;
    const armour =
      e.boss && e.mode === "cast" ? 0.36 : e.mode === "stagger" ? 1.42 : 1;
    e.hp -=
      s.damage * (a.heavy ? 1.98 : 1) * (s.combo === 3 ? 1.46 : 1) * armour;
    e.flash = 0.17;
    hit = true;
    e.posture += a.heavy ? 2 : 1;
    if (e.posture >= (e.boss ? 8 : 4)) {
      e.mode = "stagger";
      e.timer = 1.38;
      e.posture = 0;
    }
    if (e.hp <= 0) {
      s.kills++;
      s.events.push("coin");
      s.hp = Math.min(s.maxHp, s.hp + 7);
    }
  }
  if (hit) s.events.push("hit");
}
function think(s, e, dt) {
  e.timer -= dt;
  e.flash -= dt;
  const d = dist(s, e),
    a = angle(e, s),
    phase = e.boss
      ? e.hp < e.max * 0.28
        ? 3
        : e.hp < e.max * 0.64
          ? 2
          : 1
      : 1;
  if (phase !== e.phase) {
    e.phase = phase;
    e.mode = "recover";
    e.timer = 0.9;
    e.posture = 0;
    s.events.push("boom");
    message(
      s,
      phase === 2 ? "Phase II · the floor burns" : "Phase III · the king hunts",
      1.8,
    );
  }
  if (e.mode === "watch") {
    if (d < 10.5 || e.hp < e.max) e.mode = "hunt";
    else return;
  }
  if (e.mode === "cast") {
    if (e.timer <= 0) {
      let skill = styles[e.skill],
        inside =
          e.skill === "curse"
            ? Math.hypot(s.x - e.tx, s.z - e.tz) < skill.reach
            : d < skill.reach &&
              (e.skill === "nova" ||
                Math.abs(wrap(a - e.heading)) <
                  (e.skill === "lance" ? 0.67 : 1.84));
      e.mode = "recover";
      e.timer = skill.rest - (phase - 1) * 0.19;
      s.events.push("boom");
      if (inside) damage(s, e);
    }
    return;
  }
  if (e.mode !== "hunt") {
    if (e.timer <= 0) e.mode = "hunt";
    return;
  }
  e.heading = a;
  const pattern =
    phase === 3
      ? ["curse", "lance", "nova", "cleave"]
      : phase === 2
        ? ["nova", "sunder", "curse"]
        : e.type === 0
          ? ["cleave", "sunder"]
          : e.type === 1
            ? ["lance", "cleave"]
            : ["curse", "cleave"];
  let key = pattern[e.order % pattern.length],
    skill = styles[key];
  if (
    e.timer <= 0 &&
    d < (key === "curse" ? 11 : skill.reach - 0.35) &&
    !s.enemies.some(
      (b) => b.mode === "cast" && Math.abs(b.timer - skill.wind) < 0.36,
    )
  ) {
    e.mode = "cast";
    e.skill = key;
    e.timer = skill.wind - (phase - 1) * 0.052;
    e.tx = s.x;
    e.tz = s.z;
    e.order++;
    s.events.push("alert");
    return;
  }
  let speed = d > 2.05 ? 2.16 + 0.2 * phase + 0.07 * s.level : -0.64;
  e.x += Math.sin(a) * dt * speed;
  e.z += Math.cos(a) * dt * speed;
  for (const b of living(s))
    if (e !== b && dist(e, b) < 2.05) {
      e.x -= dt * 2 * Math.sin(angle(e, b));
      e.z -= dt * 2 * Math.cos(angle(e, b));
    }
  bound(e);
}
export function simulate(s, dt, i) {
  if (s.result) return;
  s.time += dt;
  for (const k of ["inv", "delay", "chain", "notice", "hit", "heal"])
    s[k] -= dt;
  const foes = living(s).sort((a, b) => dist(s, a) - dist(s, b)),
    near = dist(s, fire) < 3.35;
  if (near && s.souls) {
    const n = [1, 2, 3].find(
      (n) => i.tap("Digit" + n) || i.action === "gift" + n,
    );
    if (n) {
      s.souls--;
      if (n === 1) s.damage += s.damage < 30 ? 1.5 : 0.6;
      if (n === 2) {
        s.maxHp += 12;
        s.hp += 12;
      }
      if (n === 3) {
        s.maxSt += 10;
        s.st += 10;
      }
      s.events.push("chime");
      message(
        s,
        ["", "Edge tempered", "Vessel expanded", "Breath deepened"][n],
      );
    }
  }
  if (near && i.tap("KeyE")) {
    if (s.cleared) {
      if (++s.wave === 3) {
        s.level++;
        s.wave = 0;
        s.lives = Math.min(6, s.lives + 1);
      }
      s.checkpoint = s.wave;
    }
    rest(s);
    s.events.push("chime");
    message(s, "Fire bound · flasks restored");
    return;
  }
  if (i.tap("KeyQ")) s.lock = s.lock >= 0 ? -1 : s.enemies.indexOf(foes[0]);
  if (i.tap("KeyR") && foes.length)
    s.lock = s.enemies.indexOf(
      foes[(foes.indexOf(s.enemies[s.lock]) + 1) % foes.length],
    );
  if (s.lock >= 0 && s.enemies[s.lock].hp <= 0)
    s.lock = s.enemies.indexOf(foes[0]);
  const target = s.enemies[s.lock];
  if (target) s.cam += clamp(wrap(angle(s, target) - s.cam), -dt * 4, dt * 4);
  else
    s.cam +=
      dt * 2.35 * (+i.down("ArrowRight") - i.down("ArrowLeft")) +
      (i.down("Mouse1") ? i.dx * 0.004 : 0);
  const [dx, dz] = move(i, s.cam);
  s.motion = Math.hypot(dx, dz);
  if (s.delay <= 0 && !s.action && s.roll <= 0)
    s.st = Math.min(s.maxSt, s.st + dt * 31);
  if (i.tap("Mouse0") || i.tap("KeyJ")) s.buffer = { heavy: false, t: 0.25 };
  if (i.tap("Mouse2") || i.tap("KeyK")) s.buffer = { heavy: true, t: 0.25 };
  if (s.buffer && (s.buffer.t -= dt) < 0) s.buffer = null;
  if (s.roll <= 0 && !s.action && s.heal <= 0) {
    if (target) s.yaw = angle(s, target);
    else if (s.motion) s.yaw = Math.atan2(dx, dz);
    if (i.tap("Space") && s.st >= 24) {
      s.roll = 0.51;
      s.inv = 0.365;
      s.delay = 0.64;
      s.st -= 24;
      s.dir = s.motion ? Math.atan2(dx, dz) : s.yaw + Math.PI;
      s.buffer = null;
      s.events.push("wind");
    } else if (i.tap("KeyF") && s.flasks && s.hp < s.maxHp) {
      s.flasks--;
      s.heal = 0.75;
      s.hp = Math.min(s.maxHp, s.hp + s.maxHp * 0.47);
      s.events.push("chime");
    } else if (s.buffer) {
      let h = s.buffer.heavy,
        cost = h ? 31 : 16;
      if (s.st >= cost) {
        s.combo = s.chain > 0 ? (s.combo % 3) + 1 : 1;
        s.chain = h ? 1.5 : 1.04;
        s.action = {
          heavy: h,
          t: 0,
          contact: h ? 0.43 : 0.155,
          len: h ? 0.94 : 0.49,
          used: false,
        };
        s.st -= cost;
        s.delay = h ? 1.06 : 0.68;
        s.buffer = null;
        s.events.push("wind");
      } else message(s, "Recover stamina", 0.5);
    }
  }
  if (s.roll > 0) {
    s.x += Math.sin(s.dir) * dt * 8.15;
    s.z += Math.cos(s.dir) * dt * 8.15;
    s.roll -= dt;
  } else {
    let speed = s.action ? 1.72 : s.heal > 0 ? 1.3 : 4.35;
    s.x += dt * dx * speed;
    s.z += dt * dz * speed;
  }
  bound(s);
  if (s.action) {
    const a = s.action;
    a.t += dt;
    if (!a.used && a.t >= a.contact) {
      a.used = true;
      strike(s, a);
    }
    if (a.t >= a.len) s.action = null;
  }
  for (const e of living(s)) {
    if (s.roll <= 0 && dist(e, s) < 1.36) {
      let a = angle(e, s);
      s.x = e.x + 1.36 * Math.sin(a);
      s.z = e.z + 1.36 * Math.cos(a);
      bound(s);
    }
    const before = s.lives;
    think(s, e, dt);
    if (s.lives !== before) return;
  }
  if (!s.cleared && !living(s).length) {
    s.cleared = true;
    s.souls += s.wave === 2 ? 2 : 1;
    s.events.push("chime");
    message(s, "Court cleared · return to the fire", 3);
    if (s.level === realms.length - 1 && s.wave === 2) {
      s.result = "win";
      s.summary = `The crown is ash · ${s.kills} defeated`;
    }
  }
}
