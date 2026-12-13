export const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n));
export const list = (n, f) => Array.from({ length: n }, (_, i) => f(i));
export function random(s) {
  s.seed = (Math.imul(s.seed, 1664525) + 1013904223) >>> 0;
  return s.seed / 4294967296;
}
export function shuffle(s, a) {
  for (let i = a.length - 1; i > 0; i--) {
    let j = Math.floor(random(s) * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}
export function choice(i, n, prefix = "pick") {
  return (
    list(n, (k) => k).find(
      (k) => i.tap("Digit" + (k + 1)) || i.action === prefix + k,
    ) ?? -1
  );
}
export function finish(s, won, summary) {
  s.result = won ? "win" : "loss";
  s.summary = summary;
}
