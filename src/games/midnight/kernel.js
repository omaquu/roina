// Shared fixed-step planar spaces. A view may throw away all caches on any frame.
export const clamp = (v, l, h) => Math.max(l, Math.min(h, v)),
  dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const rnd = (s) =>
  (s.seed = (Math.imul(s.seed, 1664525) + 1013904223) >>> 0) / 4294967296;
export const pos = (a) => ({ x: a.x, z: a.z }),
  bearing = (a, b) => Math.atan2(b.x - a.x, a.z - b.z);
export function base(seed, r) {
  return {
    seed,
    r,
    time: 0,
    stage: 1,
    layout: 0,
    p: { x: 0, z: r - 4, yaw: 0, pitch: 0 },
    hp: 100,
    max: 100,
    energy: 100,
    walls: [],
    actors: [],
    effects: [],
    events: [],
    bolts: [],
    msg: "",
    notice: 0,
    kick: 0,
    hit: 0,
    hurt: 0,
    cd: 0,
    travel: 0,
    stride: 0,
    zoom: false,
    upgrades: [0, 0, 0],
    choose: false,
    points: 0,
    result: "",
    summary: "",
  };
}
export function reset(s) {
  s.layout++;
  s.walls = [];
  s.actors = [];
  s.bolts = [];
  s.effects = [];
  s.p = { x: 0, z: s.r - 4, yaw: 0, pitch: 0 };
  s.hp = s.max;
  s.energy = 100;
  s.hurt = s.kick = s.cd = s.hit = 0;
  s.zoom = false;
}
export function wall(s, x, z, w, d, h, kind = "crate") {
  s.walls.push({ x, z, w, d, h, kind });
}
export function free(s, p, m = 0.36) {
  return (
    Math.max(Math.abs(p.x), Math.abs(p.z)) <= s.r - m &&
    !s.walls.some(
      (b) =>
        Math.abs(p.x - b.x) < b.w / 2 + m && Math.abs(p.z - b.z) < b.d / 2 + m,
    )
  );
}
export function sample(s, from = s.p, min = 0, margin = 1) {
  let best = null,
    score = -1;
  for (let i = 0; i < 180; i++) {
    const p = {
      x: (rnd(s) * 2 - 1) * (s.r - margin),
      z: (rnd(s) * 2 - 1) * (s.r - margin),
    };
    if (!free(s, p, margin)) continue;
    const d = dist(p, from);
    if (d >= min) return p;
    if (d > score) {
      best = p;
      score = d;
    }
  }
  return best || pos(s.p);
}
export function move(s, p, dx, dz) {
  if (free(s, { x: p.x + dx, z: p.z })) p.x += dx;
  if (free(s, { x: p.x, z: p.z + dz })) p.z += dz;
}
export function clear(s, a, b, m = 0) {
  const dx = b.x - a.x || 1e-10,
    dz = b.z - a.z || 1e-10;
  for (const o of s.walls) {
    let x = (o.x - a.x) / dx,
      z = (o.z - a.z) / dz,
      w = (o.w / 2 + m) / Math.abs(dx),
      d = (o.d / 2 + m) / Math.abs(dz);
    if (Math.max(0, x - w, z - d) <= Math.min(1, x + w, z + d)) return false;
  }
  return true;
}
const cache = new WeakMap();
// Grid search runs only if direct steering is occluded. Reuse static walkability across agents.
function route(s, a, b) {
  const r = s.r,
    n = 2 * r + 1,
    N = n * n,
    pt = (j) => ({ x: (j % n) - r, z: Math.floor(j / n) - r }),
    cell = (p) => Math.round(p.x) + r + n * (Math.round(p.z) + r);
  let ok = cache.get(s.walls);
  if (!ok) {
    ok = Uint8Array.from({ length: N }, (_, j) => +free(s, pt(j), 0.39));
    cache.set(s.walls, ok);
  }
  const prev = new Int32Array(N).fill(-1),
    q = [cell(a)];
  let best = q[0],
    d = dist(pt(best), b);
  prev[best] = best;
  for (let k = 0; k < q.length && d > 0.71; k++)
    for (const j of [q[k] - 1, q[k] + 1, q[k] - n, q[k] + n])
      if (ok[j] && prev[j] < 0) {
        prev[j] = q[k];
        q.push(j);
        let h = dist(pt(j), b);
        if (h < d) {
          best = j;
          d = h;
        }
      }
  const path = [];
  while (best !== q[0]) {
    path.push(pt(best));
    best = prev[best];
  }
  return path;
}
export function walkTo(s, a, b, step) {
  let goal = b;
  if (!clear(s, a, b, 0.36)) {
    if (!a.path?.length || a.until < s.time) {
      a.path = route(s, a, b);
      a.until = s.time + 1.25;
    }
    while (a.path.length > 1 && clear(s, a, a.path.at(-2), 0.36)) a.path.pop();
    goal = a.path.at(-1) || b;
    if (dist(a, goal) < 0.08) a.path.pop();
  } else a.path = null;
  const d = dist(a, goal);
  if (d < 0.02) return;
  a.yaw = bearing(a, goal);
  const old = pos(a);
  move(
    s,
    a,
    (goal.x - a.x) * Math.min(1, step / d),
    (goal.z - a.z) * Math.min(1, step / d),
  );
  a.walk = (a.walk || 0) + dist(old, a);
}
export function sound(s, name, p) {
  const pan = p ? Math.sin(bearing(s.p, p) - s.p.yaw) : 0;
  s.events.push({ name, pan });
  if (s.events.length > 20) s.events.shift();
}
export function note(s, text, seconds = 2.4) {
  s.msg = text;
  s.notice = seconds;
}
export function finish(s, won, msg) {
  s.result = won ? "win" : "loss";
  s.summary = msg;
}
export function hurt(s, dmg, source) {
  if (s.hurt > 0) return false;
  s.hp = Math.max(0, s.hp - dmg);
  s.hurt = 0.65;
  s.source = pos(source);
  sound(s, "hit", source);
  if (!s.hp) finish(s, false, `Sector ${s.stage}  /  ${s.points} points`);
  return true;
}
export function upgrade(s, i, fn) {
  if (!s.choose) return false;
  const k = [1, 2, 3].find(
    (k) => i.tap("Digit" + k) || i.action === "perk" + k,
  );
  if (k) {
    s.choose = false;
    s.upgrades[k - 1]++;
    fn(k);
    sound(s, "chime");
  }
  return true;
}
export function update(s, dt, i, speed = 4, zoom = true) {
  const p = s.p;
  s.time += dt;
  s.events = [];
  for (const k of ["hurt", "hit", "cd", "notice"])
    s[k] = Math.max(0, s[k] - dt);
  s.kick *= Math.exp(-dt * 12);
  s.effects = s.effects.filter((e) => (e.life -= dt) > 0);
  s.map = i.down("KeyB");
  s.zoom = zoom && i.down("Mouse2");
  const sens = s.zoom ? 0.55 : 1;
  p.yaw +=
    sens *
    ((i.locked || i.down("Mouse0") || i.down("Mouse2") ? i.dx * 0.0024 : 0) +
      dt * 2 * (i.down("ArrowRight") - i.down("ArrowLeft")));
  p.pitch = clamp(
    p.pitch +
      sens *
        ((i.locked || i.down("Mouse0") || i.down("Mouse2")
          ? -i.dy * 0.0024
          : 0) +
          dt * 1.35 * (i.down("ArrowUp") - i.down("ArrowDown"))),
    -1.23,
    1.23,
  );
  const f = i.down("KeyW") - i.down("KeyS"),
    r = i.down("KeyD") - i.down("KeyA"),
    l = Math.hypot(f, r),
    before = pos(p);
  s.sprint = !!(l && i.down("ShiftLeft") && s.energy > 0 && !s.tired);
  s.energy = clamp(s.energy + dt * (s.sprint ? -16 : 11), 0, 100);
  s.tired = s.energy === 0 || (s.tired && s.energy < 24) || false;
  let step = (dt * speed * (s.sprint ? 1.72 : s.zoom ? 0.62 : 1)) / (l || 1);
  move(
    s,
    p,
    (Math.sin(p.yaw) * f + Math.cos(p.yaw) * r) * step,
    (-Math.cos(p.yaw) * f + Math.sin(p.yaw) * r) * step,
  );
  const d = dist(p, before);
  s.moving = d > 0;
  s.travel += d;
  s.stride += d;
  if (s.stride > 1.85) {
    s.stride = 0;
    sound(s, "step");
  }
}
export function target(s, list = s.actors, maxDist = 65) {
  const p = s.p;
  let selected = null,
    best = maxDist;
  for (const a of list) {
    const d = dist(a, p),
      k = bearing(p, a) - p.yaw;
    if (
      a.hp <= 0 ||
      d >= best ||
      Math.cos(k) < 0 ||
      Math.abs(Math.sin(k) * d) > (a.width || 0.58) + d * 0.018 ||
      Math.abs(
        (s.eye || 1.62) + Math.tan(p.pitch + s.kick) * d - (a.height || 1.28),
      ) >
        (a.tall || 0.94) + d * 0.01 ||
      !clear(s, p, a)
    )
      continue;
    selected = a;
    best = d;
  }
  return selected;
}
export function pulse(s, a, color, force = 0.045) {
  const p = s.p,
    d = a ? dist(a, p) : 40;
  s.kick += force;
  sound(s, "shot");
  if (a) {
    a.flash = 0.16;
    s.hit = 0.16;
  }
  s.effects.push({
    x: p.x + 0.18 * Math.cos(p.yaw),
    z: p.z + 0.18 * Math.sin(p.yaw),
    y: (s.eye || 1.62) - 0.16,
    tx: p.x + d * Math.sin(p.yaw),
    tz: p.z - d * Math.cos(p.yaw),
    ty: (s.eye || 1.62) + Math.tan(p.pitch) * d,
    life: 0.115,
    color,
  });
}
