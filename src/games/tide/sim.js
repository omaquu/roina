import { clamp, list, choice, finish, random } from "../carnival/math.js";
export const ports = [
  "Apricot Reach",
  "Reed Harbor",
  "Paper Strait",
  "Lavender Keys",
  "Inkfall",
  "Amber Shoals",
  "Cobalt Passage",
  "Starward Sound",
  "Blush Reef",
  "The Last Lantern",
];
export const stories = [
  "The sea has folded. Sing inside the gold rings to call the paper cranes home.",
  "One crane carries the map. The others carry its memory.",
  "Between the reefs, the smallest folds are the strongest.",
  "These bells were once church roofs. Now they keep time with the waves.",
  "Watch the ink. Its fins turn with the tide.",
  "A family of lantern keepers is waiting on the far shore.",
  "The low voice belongs to the ocean. Sing above it.",
  "The stars have slipped into the sea. Follow the brightest.",
  "Behind the last reef, a lighthouse without a flame.",
  "One more chorus. Give the sky back its wings.",
];
export const upgrades = [
  "Waxed paper • +1 hull heart",
  "Bell string • wider timing window",
  "Star compass • rescue from next lane 3 times",
  "Saffron sail • quicker lane changes",
  "Silver reed • shield after 5 notes instead of 8",
  "Echo • +1 free beacon note",
];
export const tempos = [84, 88, 92, 96, 90, 100, 104, 97, 108, 112];
export const spacing = 5.1;
export const px = (k) => k * 3.1;
export function phrase(seed, stage) {
  let rng = { seed },
    route = [],
    lane = 0;
  for (let verse = 0; verse < 4; verse++) {
    let beat = 0;
    while (beat < 32) {
      let at = 4 + verse * 32 + beat,
        rescue = beat === 8 || beat === 24,
        delta = beat === 0 && verse === 0 ? 0 : Math.floor(random(rng) * 3) - 1;
      if (stage > 3 && beat % 8 === 0 && !rescue && random(rng) < 0.45)
        delta *= 2;
      lane = clamp(lane + delta, -2, 2);
      let moving = stage >= 4 && beat % 8 === 4;
      let reefs = [];
      if (beat % 4 === 0 && at > 8) {
        let lanes = list(5, (k) => k - 2).filter((k) => k !== lane);
        let n = Math.floor(random(rng) * 4);
        reefs.push(lanes[n]);
        if (stage >= 2) reefs.push(lanes[(n + 2) % 4]);
        if (stage >= 7) reefs.push(lanes[(n + 1) % 4]);
      }
      route.push({
        at,
        lane,
        rescue,
        reefs,
        moving,
        verse,
        hit: false,
        passed: false,
      });
      beat +=
        stage && beat % 4 === 0 && random(rng) < 0.25 + stage * 0.045
          ? 2
          : beat % 4 !== 0
            ? 2
            : 4;
    }
  }
  // Lighthouse answer: the same rising then falling motif, compressed across later ports.
  let motif = [0, 1, 2, 1, 0, -1, -2, -1, 0, 1, 0, -1];
  for (let j = 0; j < 12; j++)
    route.push({
      at: 134 + j * 2,
      lane: motif[j] * (stage % 2 ? -1 : 1),
      rescue: false,
      reefs: [],
      moving: false,
      verse: 4,
      hit: false,
      passed: false,
    });
  return route;
}
export function windowSize(s) {
  return 0.245 + 0.024 * Math.min(2, s.perks[1]);
}
export function target(s) {
  return 3 + Math.floor(s.stage / 4);
}
export function coda(s) {
  return 5 + Math.floor(s.stage / 3);
}
function sail(s) {
  let k = s.stage;
  Object.assign(s, {
    route: phrase(s.seed + 1031 * k, k),
    phase: "sail",
    speed: tempos[k] / 60,
    beat: 0,
    tick: -1,
    chain: 0,
    combo: 0,
    guard: false,
    lane: 0,
    x: 0,
    heart: 5 + s.perks[0],
    margin: s.perks[2] * 3,
    voices: 0,
    notes: 0,
    reply: s.perks[5],
    msg: "",
    pulse: 0,
    lock: 0,
    flock: [],
    at: 0,
    feedback: 0,
    flash: 0,
    dir: 0,
    hold: 0,
  });
  s.events.push({ say: stories[k] });
}
export function create(seed = 97433) {
  let s = {
    seed,
    stage: 0,
    time: 0,
    events: [],
    perks: [0, 0, 0, 0, 0, 0],
    total: 0,
    score: 0,
    lives: 4,
  };
  sail(s);
  return s;
}
function toast(s, msg, type = 1) {
  s.msg = msg;
  s.feedback = 0.56;
  s.flash = type;
}
function fail(s, why) {
  s.why = why;
  s.events.push("alert");
  if (--s.lives <= 0)
    finish(s, false, `${why} • ${s.total} cranes returned • ${ports[s.stage]}`);
  else s.phase = "again";
}
function dock(s) {
  if (s.voices < target(s)) return fail(s, "Too few cranes answered");
  if (s.reply < coda(s)) return fail(s, "The beacon needs more notes");
  s.total += s.voices;
  s.score += s.notes * 100 + s.voices * 350 + s.combo * 20;
  if (s.stage === 9) {
    finish(
      s,
      true,
      `${s.total} cranes home • ${s.score} harmony • all lanterns alight`,
    );
    return;
  }
  s.phase = "upgrade";
  const limits = [4, 2, 3, 4, 1, 4];
  s.offer = [0, 2, 4, 1, 3, 5]
    .map((k) => (k + s.stage + Math.floor(s.stage / 2)) % 6)
    .filter((k) => s.perks[k] < limits[k])
    .slice(0, 3);
  s.events.push("win", {
    say: `${ports[s.stage]} is shining. ${s.voices} cranes home.`,
  });
}
function damage(s, msg) {
  s.chain = 0;
  if (s.guard) {
    s.guard = false;
    toast(s, "Shield spent");
    s.events.push("wind");
    return;
  }
  s.heart--;
  toast(s, msg, -1);
  s.events.push("hit");
  if (s.heart <= 0) fail(s, "The folds came apart");
}
const scale = [1, 1.125, 1.25, 1.5, 1.666667];
function sing(s) {
  let note = s.route[s.at];
  if (!note || s.lock > 0 || note.hit) return;
  s.lock = 0.16;
  let offset = (s.beat - note.at) / s.speed,
    d = Math.abs(s.x - px(note.lane)),
    assist = s.margin > 0 && note.rescue && d < 4.2;
  if (Math.abs(offset) > windowSize(s)) {
    toast(s, offset < 0 ? "Early" : "Late", 0);
    return;
  }
  if (d > 1.82 && !assist) {
    toast(s, note.lane > s.lane ? "Track right →" : "← Track left", 0);
    return;
  }
  if (d > 1.82) s.margin--;
  note.hit = true;
  s.notes++;
  s.chain++;
  s.combo = Math.max(s.combo, s.chain);
  s.pulse = 0.5;
  if (s.chain % (s.perks[4] ? 5 : 8) === 0) s.guard = true;
  if (note.rescue) {
    s.voices++;
    s.flock.push({
      x: px(note.lane),
      y: 1.55,
      z: offset * s.speed * spacing,
      vx: 0,
      vz: 0,
    });
    s.events.push("chime");
  }
  if (note.verse === 4) s.reply++;
  toast(
    s,
    note.rescue
      ? "Crane answered"
      : Math.abs(offset) < 0.096
        ? "Perfect"
        : "In tune",
  );
  let f = 392 * scale[note.lane + 2];
  s.events.push(
    [f, 1, 0.115, "sine", note.lane * 0.32],
    [f * 1.5, 0.75, 0.046, "triangle"],
  );
}
// Every fourth bird scouts ahead; the rest steer into paired formations and avoid the next reef.
function guide(s, dt) {
  const n = s.route[s.at];
  s.flock.forEach((bird, j) => {
    const scout = j % 4 === 0 && n && !n.hit && n.at - s.beat < 4;
    const side = j % 2 ? 1 : -1;
    const x = scout
      ? px(n.lane) + j * 0.16
      : s.x * 0.7 + side * (2.45 + j * 0.54);
    const z = scout
      ? -Math.max(2.2, (n.at - s.beat) * spacing * 0.65)
      : -1 - j * 0.77;
    let avoid = 0;
    if (n && n.at - s.beat < 2)
      for (const reef of n.reefs) {
        const gap = bird.x - px(reef);
        if (Math.abs(gap) < 1.6)
          avoid += (gap < 0 ? -1 : 1) * (1.6 - Math.abs(gap));
      }
    bird.vx += ((x + avoid - bird.x) * 18 - bird.vx * 7) * dt;
    bird.vz += ((z - bird.z) * 11 - bird.vz * 6) * dt;
    bird.x += bird.vx * dt;
    bird.z += bird.vz * dt;
    bird.y +=
      ((scout ? 2.45 : 1.6 + j * 0.31) +
        0.22 * Math.sin(s.time * 3 + j) -
        bird.y) *
      dt *
      6;
  });
}
export function simulate(s, dt, i) {
  if (s.result) return;
  s.time += dt;
  if (s.phase !== "sail") {
    let k = choice(i, s.phase === "again" ? 1 : 3);
    if (k >= 0) {
      if (s.phase === "upgrade") {
        s.perks[s.offer[k]]++;
        s.stage++;
      }
      sail(s);
    }
    return;
  }
  s.beat += dt * s.speed;
  s.feedback -= dt;
  s.lock -= dt;
  s.pulse -= dt;
  let tick = Math.floor(s.beat);
  if (tick !== s.tick) {
    s.tick = tick;
    let note = s.route[s.at],
      down = tick % 4 === 0,
      f = 98 * [1, 1.5, 1.25, 1.125][Math.floor(tick / 8) % 4];
    if (down) s.events.push([f, 1.64, 0.086, "sine"]);
    if (s.voices && tick % 2 === 0) {
      const voice = s.flock[(tick / 2) % s.voices];
      s.events.push([
        196 * scale[clamp(2 + Math.round(voice.x / 3.1), 0, 4)],
        1.2,
        0.048,
        "sine",
        clamp(voice.x / 10, -1, 1),
      ]);
    }
    s.events.push([
      note?.at === tick ? 784 : 392,
      0.14,
      note?.at === tick ? 0.085 : 0.034,
      "triangle",
    ]);
    if (tick === 129)
      s.events.push({ say: "Sing the final rings to light the tower." });
    if (tick === 70)
      s.events.push({ say: `${s.voices} voices aboard. Keep to the gold.` });
  }
  let dir =
    Number(i.down("KeyD") || i.down("ArrowRight")) -
    Number(i.down("KeyA") || i.down("ArrowLeft"));
  let tap =
    Number(i.tap("KeyD") || i.tap("ArrowRight") || i.action === "right") -
    Number(i.tap("KeyA") || i.tap("ArrowLeft") || i.action === "left");
  s.hold -= dt;
  if (tap || (dir && (dir !== s.dir || s.hold <= 0))) {
    s.lane = clamp(s.lane + (tap || dir), -2, 2);
    s.hold = dir !== s.dir ? 0.32 : 0.19;
    s.events.push([244, 0.08, 0.019, "triangle"]);
  }
  s.dir = dir;
  s.x += clamp(
    px(s.lane) - s.x,
    -dt * (14 + s.perks[3] * 3),
    dt * (14 + s.perks[3] * 3),
  );
  if (i.tap("Space") || i.tap("Mouse0") || i.action === "sing") sing(s);
  guide(s, dt);
  let n = s.route[s.at];
  if (n && !n.passed && s.beat >= n.at) {
    n.passed = true;
    if (n.reefs.some((k) => Math.abs(s.x - px(k)) < 1.17))
      damage(s, "Reef • −1 hull");
    if (s.phase !== "sail" || s.result) return;
  }
  if (n && (s.beat - n.at) / s.speed > windowSize(s)) {
    if (!n.hit) {
      s.chain = 0;
      if (n.rescue) toast(s, "Crane missed", -1);
      else if (s.feedback <= 0) toast(s, "Miss", 0);
    }
    s.at++;
  }
  if (s.beat >= 158) dock(s);
}
