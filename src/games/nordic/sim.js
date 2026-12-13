import { clamp, axis, rand } from "../expedition/math.js";
export const hills = [
  "Kivi",
  "Solvik",
  "Birke",
  "Nordfjord",
  "Havu",
  "Alta",
  "Frostvik",
  "Naali",
  "Vinterdal",
  "Ruka Fell",
  "Lumi",
  "Myrdal",
  "Taiga",
  "Yölahti",
  "Valo",
  "Skyfjord",
];
export const K = [
  65, 79, 90, 100, 83, 104, 115, 128, 95, 119, 135, 146, 128, 153, 172, 200,
];
export function track(x, k) {
  // The last metres of the in-run flatten to the lip. The landing bowl eases into a flat runout.
  if (x < 0) return -0.49 * x - 3.6 * (1 - Math.exp(x / 10));
  const d = Math.min(x, 1.66 * k),
    u = Math.max(0, d - 0.7 * k);
  return -3.2 - 0.53 * d + (0.276 * u * u) / k;
}
export function slope(x, k) {
  return x < 0
    ? -0.49 + 0.36 * Math.exp(x / 10)
    : Math.min(0, -0.53 + 0.552 * Math.max(0, x / k - 0.7));
}
export function start(s) {
  const k = K[s.hill],
    x = -k * 0.91 - s.gate * 4 - 4;
  Object.assign(s, {
    k,
    x,
    y: track(x, k),
    speed: 0,
    vy: 0,
    mode: "ready",
    pitch: 0,
    roll: 0,
    travel: 0,
    flight: 0,
    mark: -1,
    jump: -1,
    quality: 0,
    style: 0,
    wind: 0,
    cross: 0,
    target: 0,
    offset: 0,
    clearance: 0,
    windSum: 0,
    breaks: 0,
    clock: 0,
  });
}
export function create() {
  let s = {
    hill: 0,
    round: 0,
    gate: 0,
    gear: 0,
    events: [],
    time: 0,
    result: null,
    total: 0,
    points: 0,
    rank: 1,
    records: [],
    rivals: [
      "K. Niemi",
      "R. Holt",
      "T. Lind",
      "L. Park",
      "A. Cao",
      "D. Beck",
      "E. Aalto",
    ].map((name, j) => ({
      name,
      total: 0,
      points: 0,
      skill: 0.96 - j * 0.037,
    })),
  };
  start(s);
  return s;
}
function finish(s) {
  const r = rand(s.hill * 71 + s.round * 157 + 360),
    wind = s.windSum / s.flight;
  const impact = Math.abs(s.vy - slope(s.x, s.k) * s.speed),
    balance = Math.abs(s.roll);
  const fall =
    balance > 0.94 ||
    impact > 26 * Math.sqrt(s.k / 100) ||
    Math.abs(s.pitch) > 0.98;
  const tele = !fall && s.mark >= 0 && s.mark < 0.53 && balance < 0.5;
  s.landing = fall
    ? "Fall"
    : tele
      ? "Telemark"
      : s.mark < 0
        ? "Parallel"
        : "Early split";
  s.distance = Math.round(s.x * 2) / 2;
  s.style = clamp(
    Math.round(
      2 * (tele ? 20 : fall ? 5 : 15) -
        balance * 6 -
        4 * Math.abs(s.pitch - s.target) -
        s.breaks * 0.6,
    ) / 2,
    0,
    20,
  );
  s.score = Math.max(
    0,
    Math.round(
      (60 +
        (s.distance / s.k - 1) * 155 +
        3 * s.style -
        wind * 3 -
        s.gate * 4.5) *
        10,
    ) / 10,
  );
  s.total += s.score;
  s.points += s.score;
  s.mode = "score";
  for (const a of s.rivals) {
    // Vary risk by deficit; an aggressive gate can cost a rival a clean landing.
    const risk = a.total < s.total - 160 ? 0.65 : 0.28;
    a.last = Math.max(
      0,
      Math.round(
        (60 +
          (a.skill + r() * 0.19 - 0.1 + risk * 0.05 - 1) * 155 +
          49 +
          r() * 9 -
          (r() < risk * 0.19 ? 37 : 0)) *
          10,
      ) / 10,
    );
    a.total += a.last;
    a.points += a.last;
  }
  s.rank = 1 + s.rivals.filter((a) => a.total > s.total).length;
  s.records.push({
    hill: s.hill,
    distance: s.distance,
    score: s.score,
    landing: s.landing,
  });
  s.events.push(
    fall ? "hit" : tele ? "chime" : "step",
    `${s.distance} metres. ${s.landing}. ${s.score} points.`,
  );
}
export function simulate(s, dt, i) {
  if (s.result) return;
  s.time += dt;
  const press = i.tap("Space") || i.action === "go",
    k = s.k;
  if (s.mode === "score") {
    if (press || i.tap("Enter")) {
      if (++s.round === 3) {
        if (s.hill === hills.length - 1) {
          s.result = s.rank <= 3 ? "win" : "loss";
          s.summary = `Cup #${s.rank} · ${s.total.toFixed(1)} points · ${s.records.length} jumps`;
          return;
        }
        s.round = 0;
        s.hill++;
        s.points = 0;
        s.rivals.forEach((a) => (a.points = 0));
        s.gate = 0;
      }
      start(s);
    }
    return;
  }
  const gust = s.time * 0.78 + s.hill * 2.7 + s.round;
  s.wind = Math.sin(gust * 0.49) * 1.6 + Math.sin(gust * 2) * 0.59;
  s.cross =
    (Math.sin(gust) + 0.3 * Math.sin(gust * 2.5)) *
    (0.21 + 0.023 * s.hill) *
    (s.gear === 1 ? 0.59 : 1);
  if (s.mode === "ready") {
    if (i.tap("KeyA") || i.tap("KeyD")) {
      s.gate = clamp(s.gate + (i.tap("KeyA") ? -1 : 1), -2, 2);
      start(s);
    }
    if (i.tap("KeyG")) s.gear = (s.gear + 1) % 3;
    if (press || i.tap("Enter")) {
      s.mode = "run";
      s.events.push("wind");
    }
    return;
  }
  s.clock += dt;
  const scale = Math.sqrt(k / 100),
    step = dt * scale * 0.86;
  s.roll = clamp(
    s.roll + (s.cross + axis(i, "D", "A") * 1.35 - s.roll * 0.43) * step,
    -1.3,
    1.3,
  );
  if (s.mode === "run") {
    if (press && s.jump < 0) {
      s.jump = -s.x;
      s.events.push("jump");
      s.quality = clamp(1 - Math.abs(s.jump - 2.7) / 10, 0, 1);
    }
    const m = slope(s.x, k),
      tuck = i.down("KeyW"),
      friction = tuck ? 0.00036 : 0.0017;
    s.speed +=
      step *
      ((-9.81 * m) / Math.hypot(1, m) -
        0.16 -
        ((friction + Math.abs(s.roll) * 0.0008) * s.speed * s.speed * 100) / k);
    s.x += (step * s.speed) / Math.hypot(1, m);
    if (s.x < 0) s.y = track(s.x, k);
    else {
      s.mode = "fly";
      s.x = 0;
      s.y = 0;
      s.vy = (s.quality * 5.2 - 2.6) * scale;
      s.speed *= 0.965;
      s.events.push("wind");
    }
    return;
  }
  if (press && s.mark < 0) s.mark = 0;
  if (s.mark >= 0) s.mark += step;
  s.flight += step;
  s.windSum += s.wind * step;
  s.target = clamp(0.24 + s.wind * 0.084 - (0.55 * s.x) / k, -0.65, 0.6);
  s.pitch = clamp(
    s.pitch + (axis(i, "S", "W") * 1.17 + 0.1 * s.wind - s.pitch * 0.42) * step,
    -1.15,
    1.15,
  );
  const error = Math.abs(s.pitch - s.target),
    rel = s.speed + s.wind;
  if (error > 0.55 || Math.abs(s.roll) > 0.65) s.breaks += step;
  const lift = clamp(
    1 -
      error * error * 0.88 -
      0.39 * s.roll * s.roll -
      (s.mark >= 0 ? 0.31 : 0),
    0.06,
    1,
  );
  s.vy +=
    step *
    (-9.81 +
      ((rel * rel * 0.0048 * 100) / k) * lift * (s.gear === 2 ? 1.09 : 1));
  s.speed *= Math.exp(
    -step *
      (0.026 + 0.054 * error + 0.028 * Math.abs(s.roll)) *
      (s.gear === 0 ? 0.8 : 1),
  );
  s.x += s.speed * step;
  s.y += s.vy * step;
  s.clearance = s.y - track(s.x, k);
  if (s.clearance <= 0) {
    s.y = track(s.x, k);
    s.clearance = 0;
    finish(s);
  }
}
