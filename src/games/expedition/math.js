export const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
export const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
export const angle = (a, b) => Math.atan2(b.x - a.x, b.z - a.z);
export const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export const axis = (i, a, b) =>
  Number(i.down("Key" + a)) - Number(i.down("Key" + b));
export function move(i, yaw = 0) {
  let x = axis(i, "D", "A"),
    z = axis(i, "W", "S"),
    r = Math.max(1, Math.hypot(x, z));
  return [
    (x * Math.cos(yaw) + z * Math.sin(yaw)) / r,
    (z * Math.cos(yaw) - x * Math.sin(yaw)) / r,
  ];
}
export function message(s, text, seconds = 2) {
  s.msg = text;
  s.notice = seconds;
}
export function rand(seed) {
  return () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}
