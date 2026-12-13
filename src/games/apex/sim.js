import {
  clamp,
  list,
  choice,
  finish,
  shuffle,
  random,
} from "../carnival/math.js";
export const teams = [
  "Polaris",
  "Meteors",
  "Orchid",
  "Halos",
  "Sunfish",
  "Circuit",
  "Aurora",
  "Echo",
  "Embers",
  "Spires",
  "Comets",
  "Vortex",
  "Blizzard",
  "Coil",
  "Foxes",
  "Otters",
  "Quasar",
  "Wings",
  "Nova",
  "Pumas",
  "Caps",
  "Tundra",
  "Gulls",
  "Avalanche",
  "Volt",
  "Wave",
  "Oasis",
  "Bears",
  "Royals",
  "Surge",
  "Sparks",
  "Inferno",
];
export const rounds = [
  "Round of 32",
  "Round of 16",
  "Quarter-final",
  "Semi-final",
  "Final",
];
export const mods = [
  "Edge runner · faster skating",
  "Flywheel · quicker power shots",
  "Slipstream · short dash cooldown",
  "Magnet · wider ball control",
];
export const R = 18,
  Z = 10,
  goal = 3.45;
const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
function kickoff(s) {
  s.team = list(6, (j) => {
    let side = j < 3 ? 1 : -1,
      role = j % 3;
    return {
      side,
      role,
      x: -side * [5.4, 9, 16.3][role],
      z: [0, side * 4, 0][role],
      vx: 0,
      vz: 0,
      dx: side,
      dz: 0,
      dash: 0,
      cool: 0,
      stun: 0,
      delay: 0,
      grip: 0,
      think: 0,
      tx: 0,
      tz: 0,
    };
  });
  s.ball = {
    x: 0,
    z: 0,
    vx: 0,
    vz: 0,
    owner: -1,
    last: -1,
    lock: 0,
    power: 0,
    spin: 0,
  };
  s.active = 0;
  s.aim = 0;
  s.warm = 0.88;
  s.shot = 0;
  s.ready = false;
}
function match(s) {
  Object.assign(s, {
    phase: "match",
    clock: 180,
    score: [0, 0],
    meter: 65,
    extra: false,
    banner: "",
    flash: 0,
  });
  kickoff(s);
  s.events.push({
    say: `${rounds[s.round]}. Polaris against ${teams[s.bracket[1]]}. Attack the right goal.`,
  });
}
export function create(seed = 428) {
  let s = {
    seed,
    bracket: [
      0,
      ...shuffle(
        { seed: seed + 222 },
        list(31, (j) => j + 1),
      ),
    ],
    round: 0,
    time: 0,
    perks: [],
    events: [],
    goals: 0,
    saves: 0,
    continues: 2,
  };
  match(s);
  return s;
}
function conclude(s) {
  let win = s.score[0] > s.score[1],
    summary = `${rounds[s.round]} • ${s.score.join(" : ")} • ${s.goals} goals in cup play`;
  if (!win) {
    if (!s.continues) finish(s, false, summary);
    else {
      s.phase = "replay";
      s.continues--;
      s.events.push({ say: "A setback. Challenge them again." });
    }
    return;
  }
  if (s.round === 4) {
    finish(s, true, `Cup champions • ${s.goals} goals • ${s.saves} saves`);
    return;
  }
  s.phase = "draft";
  s.next = [0];
  for (let j = 2; j < s.bracket.length; j += 2)
    s.next.push(s.bracket[j + (random(s) > 0.5 ? 1 : 0)]);
  s.offer = list(4, (k) => k).filter((k) => !s.perks.includes(k));
  s.events.push("win", {
    say: `Polaris advances. Up next, ${teams[s.next[1]]}.`,
  });
}
function net(s, idx) {
  s.score[idx]++;
  if (idx === 0) s.goals++;
  s.flash = 1.65;
  s.banner = (idx ? teams[s.bracket[1]] : "Polaris") + " scores!";
  s.events.push(
    "boom",
    [770, 1.9, 0.45, "noise", 0, 320],
    [1180, 0.82, 0.16, "noise", 0, 3400],
    {
      say: `${s.banner} ${s.score[0]} to ${s.score[1]}.`,
    },
  );
  s.phase = "goal";
  s.meter = clamp(s.meter + 24, 0, 100);
}
function carry(s, k) {
  let b = s.ball,
    p = s.team[k];
  b.owner = k;
  b.last = k;
  b.power = 0;
  b.vx = b.vz = 0;
  p.grip = 0;
  if (k === 0 || k === 1) {
    s.active = k;
    s.meter = Math.min(100, s.meter + 6);
  }
  if (k % 3 === 2) {
    if (k === 2) s.saves++;
    s.events.push([228, 0.14, 0.08, "triangle"]);
  }
}
function kick(s, k, x, z, v, power = false, spin = 0) {
  let a = s.team[k],
    b = s.ball,
    l = Math.hypot(x - b.x, z - b.z) || 1;
  b.owner = -1;
  b.last = k;
  b.lock = 0.13;
  b.power = power ? 0.54 : 0;
  b.spin = spin;
  b.vx = ((x - b.x) / l) * v;
  b.vz = ((z - b.z) / l) * v;
  a.delay = 0.31;
  a.grip = 0;
  s.events.push(power ? "boom" : [310, 0.24, 0.14, "triangle", a.x / R, 70]);
}
function steer(p, x, z, speed, dt) {
  let n = Math.hypot(x, z);
  if (n > 0.001) {
    p.dx = x / n;
    p.dz = z / n;
  } else speed = 0;
  let k = 1 - Math.exp(-dt * (p.stun > 0 ? 3 : 8));
  p.vx += (p.dx * speed - p.vx) * k;
  p.vz += (p.dz * speed - p.vz) * k;
}
function dash(p, cool) {
  p.dash = 0.185;
  p.cool = cool;
  p.vx = p.dx * 19;
  p.vz = p.dz * 19;
}
function human(s, p, i, dt) {
  let x =
      Number(i.down("KeyD") || i.down("ArrowRight")) -
      Number(i.down("KeyA") || i.down("ArrowLeft")),
    z =
      Number(i.down("KeyS") || i.down("ArrowDown")) -
      Number(i.down("KeyW") || i.down("ArrowUp")),
    b = s.ball;
  steer(p, x, z, s.perks.includes(0) ? 9.55 : 8.55, dt);
  if (
    (i.tap("ShiftLeft") || i.tap("ShiftRight") || i.tap("KeyX")) &&
    p.cool <= 0
  ) {
    dash(p, s.perks.includes(2) ? 1.04 : 1.75);
    s.events.push("wind");
  }
  if (b.owner !== s.active) return;
  let aim = clamp(z * 2.7, -2.7, 2.7);
  if (!z) aim = s.team[5].z > 0 ? -1.85 : 1.85;
  s.aim = aim;
  if (i.tap("KeyE")) {
    let mate = s.team[1 - s.active];
    kick(s, s.active, mate.x + mate.vx * 0.12, mate.z + mate.vz * 0.12, 21);
    s.active = 1 - s.active;
    return;
  }
  let superShot = (i.tap("KeyZ") || i.tap("KeyF")) && s.meter >= 100;
  if (i.tap("Space") || (i.down("Space") && p.grip > 0.12) || superShot) {
    if (superShot) s.meter = 0;
    else s.meter = Math.min(100, s.meter + 12);
    kick(
      s,
      s.active,
      R,
      aim,
      superShot ? 39 : 25,
      superShot,
      x < 0 ? z * 0.72 : 0,
    );
    s.shot = 0.22;
  }
}
function ai(s, k, dt) {
  let p = s.team[k],
    b = s.ball,
    r = p.side,
    ally = r > 0,
    goalie = p.role === 2,
    mate = s.team[ally ? (k === 2 ? s.active : 1 - k) : k === 5 ? 3 : 7 - k],
    carrySide = s.team[b.owner]?.side,
    level = s.round,
    skill = ally ? 0.25 : level * 0.094;
  if (b.owner === k) {
    p.tx = r * 16;
    p.tz = p.z * 0.45;
    if (goalie && p.grip > 0.48) {
      let clear = r * (mate.x - p.x) < 5;
      let z = clear ? (mate.z > 0 ? -7 : 7) : mate.z + mate.vz * 0.2;
      kick(s, k, clear ? 3 * r : mate.x + mate.vx * 0.2, z, 24, true);
      b.power = 0.18;
      return;
    }
    if (!goalie) {
      let gap = R - r * p.x,
        challenged = s.team.some((a) => a.side !== r && dist(a, p) < 2.4),
        open = r * (mate.x - p.x) > 2 && Math.abs(mate.z - p.z) > 2;
      if (p.grip > 0.4 && challenged && open) {
        kick(s, k, mate.x, mate.z, 18);
        return;
      }
      if (
        p.grip > (ally ? 0.42 : 1.04 - skill * 0.7) &&
        (gap < 11 || challenged || p.grip > 2.8)
      ) {
        let keeper = s.team[ally ? 5 : 2],
          angle =
            (keeper.z > 0 ? -2.5 : 2.5) +
            (random(s) - 0.5) * (ally ? 2.8 : 6.7 - level * 0.48);
        kick(
          s,
          k,
          r * R,
          angle,
          ally ? 21 : 17 + skill * 7,
          !ally && level > 1 && random(s) < 0.047,
        );
        return;
      }
    }
  } else if ((p.think -= dt) <= 0) {
    p.think = goalie ? 0.1 : 0.22 - random(s) * 0.07 - skill * 0.08;
    let d = R + r * b.x;
    if (goalie) {
      p.tx = -r * (R - 1.42);
      p.tz = clamp(b.z * 0.73 + b.vz * 0.07, -2.8, 2.8);
      if (d < 4 && Math.abs(b.z) < 4.4) {
        p.tx = b.x;
        p.tz = b.z;
      }
    } else if (carrySide === r) {
      p.tx = clamp(b.x + r * 5, -13, 13);
      p.tz = b.z < 0 ? 4.1 : -4.1;
    } else if (dist(p, b) < dist(mate, b) + 0.25 || (ally && d < 7)) {
      p.tx = b.x + b.vx * 0.12;
      p.tz = b.z + b.vz * 0.12;
    } else {
      p.tx = clamp(b.x - r * 5, -13, 13);
      p.tz = clamp(-b.z * 0.4, -5.7, 5.7);
    }
    if (
      !goalie &&
      carrySide === -r &&
      dist(p, b) < 3.2 &&
      p.cool <= 0 &&
      random(s) < 0.15 + skill * 0.34
    ) {
      let len = dist(p, b) || 1;
      p.dx = (b.x - p.x) / len;
      p.dz = (b.z - p.z) / len;
      dash(p, 2.8);
      return;
    }
  }
  let speed = goalie
    ? ally
      ? 7.05
      : 4.9 + skill * 1.5
    : ally
      ? 7.2
      : 5.7 + skill * 2.7;
  if (goalie && b.owner === k) speed = 0;
  steer(
    p,
    p.tx - p.x,
    p.tz - p.z,
    Math.min(speed, Math.hypot(p.tx - p.x, p.tz - p.z) * 4),
    dt,
  );
}
function bounds(p) {
  p.x = clamp(p.x, -R + 0.63, R - 0.63);
  p.z = clamp(p.z, -Z + 0.63, Z - 0.63);
}
function collide(s) {
  let b = s.ball;
  for (let j = 0; j < 6; j++)
    for (let k = j + 1; k < 6; k++) {
      let a = s.team[j],
        p = s.team[k],
        d = dist(a, p);
      if (d > 1.45) continue;
      let nx = d ? (a.x - p.x) / d : 1,
        nz = d ? (a.z - p.z) / d : 0,
        f = (1.45 - d) * 0.5;
      a.x += nx * f;
      a.z += nz * f;
      p.x -= nx * f;
      p.z -= nz * f;
      if (a.side === p.side) continue;
      let attacker = a.dash > 0 ? j : p.dash > 0 ? k : -1;
      if (attacker < 0) continue;
      let victim = attacker === j ? k : j,
        v = s.team[victim],
        u = s.team[attacker];
      v.stun = 0.54;
      v.dash = 0;
      v.vx = u.dx * 9;
      v.vz = u.dz * 9;
      u.dash = 0;
      if (b.owner === victim) carry(s, attacker);
      s.events.push("hit");
      if (attacker === s.active) s.meter = Math.min(100, s.meter + 18);
    }
  s.team.forEach(bounds);
}
function ball(s, dt) {
  let b = s.ball;
  b.lock -= dt;
  b.power -= dt;
  if (b.owner >= 0) {
    let p = s.team[b.owner];
    b.x = clamp(p.x + p.dx * 0.87, -R + 0.02, R - 0.02);
    b.z = clamp(p.z + p.dz * 0.87, -Z + 0.3, Z - 0.3);
    b.vx = p.vx;
    b.vz = p.vz;
    if (p.grip > 0.18)
      for (let k = 0; k < 6; k++) {
        let a = s.team[k];
        if (
          a.side !== p.side &&
          a.stun <= 0 &&
          a.delay <= 0 &&
          dist(a, b) < (k % 3 === 2 ? 1.27 : 0.89) &&
          p.dash <= 0
        ) {
          carry(s, k);
          return;
        }
      }
    return;
  }
  // Two microsteps keep even overdrive travel smaller than the control radius.
  for (let sub = 0; sub < 2; sub++) {
    let h = dt * 0.5;
    b.x += b.vx * h;
    b.z += b.vz * h;
    b.vz += b.spin * b.vx * h;
    b.spin *= Math.exp(-h * 2.4);
    let drag = Math.exp(-0.56 * h);
    b.vx *= drag;
    b.vz *= drag;
    if (Math.abs(b.z) > Z - 0.32) {
      b.z = Math.sign(b.z) * (Z - 0.32);
      b.vz *= -0.87;
      b.spin = 0;
      s.events.push([161, 0.09, 0.04]);
    }
    if (Math.abs(b.x) > R - 0.25) {
      if (Math.abs(b.z) < goal - 0.16) {
        net(s, b.x > 0 ? 0 : 1);
        return;
      }
      b.x = Math.sign(b.x) * (R - 0.25);
      b.vx *= -0.83;
      b.spin = 0;
      s.events.push([196, 0.09, 0.04]);
    }
    for (let k = 0; k < 6; k++) {
      let a = s.team[k];
      if (
        a.stun > 0 ||
        a.delay > 0 ||
        (b.lock > 0 && a.side === s.team[b.last]?.side)
      )
        continue;
      let goalie = k % 3 === 2,
        d = dist(a, b),
        radius = goalie
          ? k === 2
            ? 1.47
            : 1.04 + s.round * 0.04
          : k === s.active
            ? s.perks.includes(3)
              ? 1.58
              : 1.28
            : 1.04;
      if (d > radius) continue;
      if (b.power > 0 && (!goalie || d > 0.55)) {
        a.stun = 0.6;
        continue;
      }
      if (
        Math.hypot(b.vx, b.vz) > 15 &&
        a.side !== s.team[b.last]?.side &&
        d > radius * 0.8 &&
        !goalie
      ) {
        b.vx *= -0.45;
        b.vz += (b.z - a.z) * 5;
        a.delay = 0.26;
        s.events.push("hit");
        continue;
      }
      carry(s, k);
      return;
    }
  }
}
export function simulate(s, dt, i) {
  if (s.result) return;
  s.time += dt;
  if (s.phase === "draft" || s.phase === "replay") {
    let j = choice(i, s.phase === "draft" ? s.offer.length : 1);
    if (j < 0) return;
    if (s.phase === "draft") {
      s.perks.push(s.offer[j]);
      s.bracket = s.next;
      s.round++;
    }
    match(s);
    return;
  }
  if (s.phase === "goal") {
    if ((s.flash -= dt) <= 0) {
      if (s.extra || (s.clock <= 0 && s.score[0] !== s.score[1])) conclude(s);
      else {
        s.phase = "match";
        kickoff(s);
      }
    }
    return;
  }
  if ((s.warm -= dt) > 0) return;
  if (!s.extra) {
    s.clock = Math.max(0, s.clock - dt);
    if (s.clock <= 0) {
      if (s.score[0] !== s.score[1]) {
        conclude(s);
        return;
      }
      s.extra = true;
      s.events.push("alert", { say: "Golden goal! Next point wins." });
    }
  }
  s.meter = Math.min(100, s.meter + dt * (s.perks.includes(1) ? 8 : 5.4));
  s.shot -= dt;
  if (i.tap("KeyQ") && s.ball.owner !== s.active) s.active = 1 - s.active;
  s.team.forEach((p, k) => {
    p.dash -= dt;
    p.cool -= dt;
    p.stun -= dt;
    p.delay -= dt;
    p.grip += dt;
    if (p.stun > 0) steer(p, 0, 0, 0, dt);
    else if (p.dash <= 0) {
      if (k === s.active) human(s, p, i, dt);
      else ai(s, k, dt);
    }
    p.x += p.vx * dt;
    p.z += p.vz * dt;
  });
  collide(s);
  ball(s, dt);
}
