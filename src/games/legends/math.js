export const clamp = (n, min, max) => Math.min(max, Math.max(min, n));
export const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const pos = (x, z) => ({ x, z });
export const roll = (s) =>
  (s.seed = (Math.imul(s.seed, 1664525) + 1013904223) >>> 0) / 4294967296;
export function random(seed) {
  const o = { seed };
  return () => roll(o);
}
export function nearest(a, list, max = Infinity, filter = () => true) {
  let best = null;
  for (const b of list)
    if (filter(b)) {
      const x = b.x - a.x,
        z = b.z - a.z,
        d = x * x + z * z;
      if (d < max * max) {
        max = Math.sqrt(d);
        best = b;
      }
    }
  return best;
}
export function face(a, b) {
  a.angle = Math.atan2(b.x - a.x, b.z - a.z);
}
export function move(a, b, speed, dt, stop = 0.05) {
  const d = dist(a, b);
  if (d <= stop) return true;
  face(a, b);
  const step = Math.min(d - stop, dt * speed);
  a.x += ((b.x - a.x) * step) / d;
  a.z += ((b.z - a.z) * step) / d;
  a.walk = (a.walk || 0) + step;
  a.moving = true;
  return step >= d - stop - 0.00001;
}
export function axes(i, yaw = 0) {
  const x = +i.down("KeyD") - i.down("KeyA"),
    z = +i.down("KeyS") - i.down("KeyW"),
    c = Math.cos(yaw),
    s = Math.sin(yaw);
  return pos(x * c + z * s, z * c - x * s);
}
export function tick(s, dt) {
  s.t += dt;
  s.events.length = 0;
  s.noticeT -= dt;
  s.fx = s.fx.filter((v) => (v.life -= dt) > 0);
}
export const state = (seed) => ({
  seed,
  t: 0,
  events: [],
  fx: [],
  notice: "",
  noticeT: 0,
  result: null,
  summary: "",
});
export function note(s, text, sound = "click", duration = 2) {
  s.notice = text;
  s.noticeT = duration;
  s.events.push(sound);
}
export function burst(s, a, color, r = 2, time = 0.42, b = null) {
  s.fx.push({
    x: a.x,
    z: a.z,
    color,
    r,
    time,
    life: time,
    b: b && pos(b.x, b.z),
  });
}
export function finish(s, win, text) {
  s.result = win ? "win" : "loss";
  s.summary = text;
}
export function cool(a, dt) {
  for (const k of Object.keys(a)) a[k] = Math.max(0, a[k] - dt);
}
export function spread(units, dt, r = 0.8) {
  for (let j = 0; j < units.length; j++) {
    const a = units[j];
    if (a.fixed || a.hp <= 0) continue;
    for (let k = 0; k < j; k++) {
      const b = units[k];
      if (b.fixed || b.hp <= 0) continue;
      let x = a.x - b.x,
        z = a.z - b.z;
      if (Math.abs(x) > r || Math.abs(z) > r) continue;
      if (!x && !z) x = 0.001;
      const d = Math.hypot(x, z),
        f = ((r - d) * Math.min(0.5, dt * 6)) / d;
      if (f > 0) {
        a.x += x * f;
        a.z += z * f;
        b.x -= x * f;
        b.z -= z * f;
      }
    }
  }
}
