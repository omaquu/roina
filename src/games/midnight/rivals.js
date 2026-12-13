import {
  pos,
  dist,
  clear,
  free,
  walkTo,
  bearing,
  rnd,
  sample,
  sound,
  hurt,
} from "./kernel.js";
export function rival(s, p, type, hp, id) {
  return {
    ...pos(p),
    type,
    id,
    hp,
    max: hp,
    yaw: 3.14,
    state: "patrol",
    memory: 0,
    next: 0,
    walk: 0,
    flash: 0,
    wait: 1 + rnd(s) * 1.6,
    wind: 0,
    stun: 0,
    side: id % 2 ? 1 : -1,
    height: type === "drone" ? 1.86 : 1.28,
    width: type === "warden" ? 0.98 : 0.64,
  };
}
function shelter(s, a, t) {
  let best = null,
    cost = 22;
  for (const b of s.walls) {
    let q = {
        x: b.x + Math.sign(b.x - t.x) * (b.w / 2 + 0.8),
        z: b.z + Math.sign(b.z - t.z) * (b.d / 2 + 0.8),
      },
      d = dist(q, a);
    if (d < cost && free(s, q) && !clear(s, q, t)) {
      best = q;
      cost = d;
    }
  }
  return best;
}
export function launch(s, a, speed, damage, spread = 0) {
  const k = bearing(a, s.p) + spread;
  s.bolts.push({
    ...pos(a),
    y: a.height,
    dx: Math.sin(k) * speed,
    dz: -Math.cos(k) * speed,
    life: 5,
    damage,
    origin: pos(a),
  });
  sound(s, "alert", a);
}
export function projectiles(s, dt, bleed = false) {
  s.bolts = s.bolts.filter((b) => {
    b.x += b.dx * dt;
    b.z += b.dz * dt;
    b.life -= dt;
    if (b.life <= 0 || !free(s, b, 0.08)) return false;
    if (dist(s.p, b) > 0.59) return true;
    if (hurt(s, b.damage, b.origin) && bleed && rnd(s) < 0.48) s.bleed = true;
    return false;
  });
}
export function patrol(s, a, dt, raid = false) {
  const d = dist(s.p, a),
    sees = d < (raid ? 26 : 35) && clear(s, a, s.p);
  a.flash = Math.max(0, a.flash - dt);
  a.stun = Math.max(0, a.stun - dt);
  a.wait -= dt;
  a.memory -= dt;
  if (a.stun > 0) {
    a.wind = 0;
    a.state = "jam";
    a.next = 0;
    return;
  }
  if (sees || d < (s.sprint ? 18 : 6) || (s.loud > 0 && d < 38)) {
    a.last = pos(s.p);
    a.memory = 7;
  }
  if (a.wind > 0) {
    a.wind -= dt;
    a.yaw = bearing(a, s.p);
    if (a.wind <= 0) {
      if (sees) {
        launch(s, a, raid ? 13 : 10, raid ? 13 : a.type === "warden" ? 15 : 9);
        if (a.type === "warden")
          for (let k of [-0.22, 0.22]) launch(s, a, 9, 10, k);
      }
      a.wait = 2 + rnd(s) * 1.6;
      a.next = 0;
      a.hide = true;
    }
    return;
  }
  if (a.wait <= 0 && sees) {
    a.wind = a.type === "warden" ? 1.1 : 0.7;
    a.state = "charge";
    return;
  }
  if (s.time >= a.next || (a.state === "patrol" && a.memory > 0)) {
    a.next = s.time + 1.4 + rnd(s) * 0.7;
    if (a.memory <= 0 && raid) {
      a.state = "patrol";
      if (!a.goal || dist(a, a.goal) < 1) a.goal = sample(s, a, 9);
    } else {
      const t = raid ? a.last : s.p,
        cover = a.hide ? shelter(s, a, t) : null;
      a.hide = false;
      if (cover) {
        a.state = "cover";
        a.goal = cover;
      } else if (sees && d < 21 && a.id % 3 !== 0) {
        let k = bearing(t, a) + a.side * 1.14;
        let q = { x: t.x + 11 * Math.sin(k), z: t.z - 11 * Math.cos(k) };
        a.state = "flank";
        a.goal = free(s, q) ? q : pos(t);
      } else {
        a.state = "pursue";
        a.goal = pos(t);
      }
    }
  }
  if (a.goal && (a.state !== "pursue" || !sees || d > 8))
    walkTo(
      s,
      a,
      a.goal,
      dt * (a.state === "patrol" ? 1.25 : a.type === "warden" ? 1.75 : 2.55),
    );
  if (sees) a.yaw = bearing(a, s.p);
}
