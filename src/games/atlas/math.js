export const clamp = (v, a, b) => Math.max(a, Math.min(v, b)),
  tau = Math.PI * 2;
export const mix = (a, b, t) => a + (b - a) * t;
export function hash(x, z = 0, k = 1) {
  let n =
    Math.imul(x, 73856093) ^ Math.imul(z, 19349663) ^ Math.imul(k, 83492791);
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}
export function noise(x, z, k = 1) {
  const a = Math.floor(x),
    b = Math.floor(z),
    u = x - a,
    v = z - b,
    t = u * u * (3 - 2 * u);
  return mix(
    mix(hash(a, b, k), hash(a + 1, b, k), t),
    mix(hash(a, b + 1, k), hash(a + 1, b + 1, k), t),
    v * v * (3 - 2 * v),
  );
}
export function axis(i, yaw = 0) {
  const a = +i.down("KeyD") - i.down("KeyA"),
    b = +i.down("KeyS") - i.down("KeyW"),
    n = Math.hypot(a, b) || 1;
  return [
    (a * Math.cos(yaw) - b * Math.sin(yaw)) / n,
    (b * Math.cos(yaw) + a * Math.sin(yaw)) / n,
  ];
}
export function note(s, text, sound = "chime", duration = 2) {
  s.msg = text;
  s.notice = duration;
  s.events.push(sound);
}
export function spend(s, cost) {
  const list = Object.entries(cost);
  if (list.some(([id, n]) => s.bag[id] < n)) {
    note(s, "Need " + price(cost), "click");
    return false;
  }
  for (const [id, n] of list) s.bag[id] -= n;
  return true;
}
export const price = (cost) =>
  Object.entries(cost)
    .map(([id, n]) => `${n} ${id}`)
    .join(" + ");
export function start(hp) {
  return {
    t: 0,
    x: 0,
    y: 0,
    z: 0,
    vy: 0,
    events: [],
    notice: 0,
    msg: "",
    hp,
    max: hp,
    inv: 0,
    pace: 0,
    walking: false,
    result: null,
  };
}
export function advance(s, dt) {
  s.t += dt;
  s.notice -= dt;
  s.inv -= dt;
}
export function fail(s, summary) {
  if (s.hp <= 0 && !s.result) {
    s.result = "loss";
    s.summary = summary;
  }
  return !!s.result;
}
export function walk(s, d) {
  s.walking = !!d;
  const before = s.pace;
  s.pace += d * 2.7;
  if (Math.floor(before / Math.PI) !== Math.floor(s.pace / Math.PI))
    s.events.push("step");
}
