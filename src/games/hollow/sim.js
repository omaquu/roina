import {
  base,
  reset,
  rnd,
  wall,
  dist,
  sound,
  update,
  note,
  upgrade,
  finish,
  pos,
  bearing,
  clear,
  walkTo,
  hurt,
} from "../midnight/kernel.js";
export const sectors = [
  "Intake",
  "Paediatrics",
  "Isolation",
  "Pathology",
  "West Annex",
  "Surgery",
  "The Transmitter",
];
export const perks = ["Cell life +25%", "Quieter steps", "Extra decoy"];
export function create(seed = 1761) {
  const s = base(seed, 28);
  ward(s);
  return s;
}
const center = (j) => ({
  x: ((j % 11) - 5) * 5,
  z: (Math.floor(j / 11) - 5) * 5,
});
function ward(s) {
  reset(s);
  Object.assign(s, {
    charge: 100,
    light: true,
    noise: 0,
    decoys: 2 + s.upgrades[2],
    panel: false,
    entered: 0,
    key: false,
    beat: 0,
    wardTime: 0,
    nodes: [],
    exit: center(5),
    whisper: 0,
  });
  const edge = (a, b) => Math.min(a, b) * 121 + Math.max(a, b),
    visited = new Set(),
    open = new Set(),
    stack = [];
  // A long arrival vista followed by randomized loops off a guaranteed spanning tree.
  for (let j = 115; j >= 60; j -= 11) {
    visited.add(j);
    stack.push(j);
    if (j < 115) open.add(edge(j, j + 11));
  }
  while (stack.length) {
    let j = stack.at(-1),
      opts = [j - 1, j + 1, j + 11, j - 11].filter(
        (n) =>
          n >= 0 &&
          n < 121 &&
          !visited.has(n) &&
          dist(center(j), center(n)) < 6,
      );
    if (!opts.length) {
      stack.pop();
      continue;
    }
    let n = opts[Math.floor(rnd(s) * opts.length)];
    visited.add(n);
    stack.push(n);
    open.add(edge(j, n));
  }
  const cells = [];
  for (let j = 0; j < 121; j++) {
    let p = center(j);
    if (Math.abs(p.x) > 4) cells.push(p);
    if (j % 11 < 10 && !open.has(edge(j, j + 1)) && rnd(s) > 0.15)
      wall(s, p.x + 2.5, p.z, 0.46, 5.46, 3.8, "tile");
    if (j < 110 && !open.has(edge(j, j + 11)) && rnd(s) > 0.15)
      wall(s, p.x, p.z + 2.5, 5.46, 0.46, 3.8, "tile");
  }
  const n = 3 + Math.floor(s.stage / 2);
  const tones = [];
  for (let j = 0; j < n + 8; j++) {
    const options = cells.filter((p) => j > n || (j % 2 ? p.x < -9 : p.x > 9)),
      q = options[Math.floor(rnd(s) * options.length)];
    cells.splice(cells.indexOf(q), 1);
    const digit = 1 + Math.floor(rnd(s) * 3);
    if (j < n) tones.push(digit);
    s.nodes.push({
      ...q,
      type: j < n ? "tape" : j === n ? "key" : "cell",
      order: j + 1,
      digit,
      taken: false,
    });
  }
  s.rule = (s.stage - 1) % 3;
  s.code =
    s.rule === 0
      ? tones
      : s.rule === 1
        ? tones.reverse()
        : tones.map((v) => 4 - v);
  s.actors = [
    {
      ...center(60),
      state: "roam",
      type: "echo",
      hp: 1,
      walk: 0,
      yaw: 3.14,
      goal: center(55),
      memory: 0,
      stun: 0,
      flash: 0,
    },
  ];
}
export function near(s) {
  return s.nodes.find(
    (a) => !a.taken && dist(a, s.p) < 2.35 && clear(s, a, s.p),
  );
}
export const ready = (s) =>
  s.key && s.nodes.every((a) => a.type !== "tape" || a.taken);
export const rules = [
  "Play in tape order",
  "Play last tape first",
  "In tape order • swap 1 and 3",
];
function hear(a, p, t) {
  a.goal = pos(p);
  a.memory = t;
  a.state = "listen";
  a.path = null;
}
export function simulate(s, dt, i) {
  if (
    s.result ||
    upgrade(s, i, () => {
      s.stage++;
      ward(s);
    })
  )
    return;
  const a = s.actors[0],
    p = s.p,
    quiet = i.down("KeyC");
  update(s, dt, i, s.panel ? 0 : quiet ? 1.55 : 3.2, false);
  s.wardTime += dt;
  s.eye = quiet ? 1.1 : 1.62;
  s.noise = s.moving
    ? (quiet ? 1.2 : s.sprint ? 24 : 8) / (1 + s.upgrades[1] * 0.22)
    : 0;
  if (i.tap("KeyF") && s.charge > 0) {
    s.light = !s.light;
    sound(s, "click");
    s.noise = 7;
  }
  if (s.light) {
    s.charge = Math.max(0, s.charge - (dt * 1.25) / (1 + s.upgrades[0] * 0.25));
    if (!s.charge) {
      s.light = false;
      note(s, "Battery flat • find a green cell");
    }
  }
  if (i.tap("KeyQ") && s.decoys) {
    let q = pos(p);
    for (let n = 1; n < 20; n++) {
      let r = { x: p.x + Math.sin(p.yaw) * n, z: p.z - Math.cos(p.yaw) * n };
      if (Math.abs(r.x) > 27 || Math.abs(r.z) > 27 || !clear(s, p, r, 0.3))
        break;
      q = r;
    }
    s.decoys--;
    hear(a, q, 7);
    a.lure = 5;
    sound(s, "coin", q);
    note(s, "Tape loop thrown • move quietly");
  }
  if (i.tap("KeyE")) {
    let item = near(s);
    if (s.panel) s.panel = false;
    else if (dist(s.exit, p) < 2.5) {
      if (ready(s)) {
        s.panel = true;
        s.entered = 0;
      } else note(s, "Locked • recover key and all tapes");
    } else if (item) {
      if (item.type === "cell") {
        s.charge = Math.min(100, s.charge + 58);
        s.light = true;
        s.hp = Math.min(100, s.hp + 14);
        note(s, "Spare cell • power restored");
      } else if (item.type === "key") {
        s.key = true;
        note(s, "Brass ward key");
      } else note(s, `Tape ${item.order}  /  Signal ${item.digit}`);
      item.taken = true;
      sound(s, "chime");
      s.points += 50;
      s.noise = 15;
    }
  }
  if (s.panel) {
    let k = [1, 2, 3].find(
      (k) => i.tap("Digit" + k) || i.action === "tone" + k,
    );
    if (k) {
      sound(s, "click");
      if (k !== s.code[s.entered]) {
        s.panel = false;
        hear(a, p, 14);
        sound(s, "alert");
        note(s, "Wrong sequence • it heard that");
      } else if (++s.entered === s.code.length) {
        s.points += 500;
        s.panel = false;
        if (s.stage === sectors.length)
          finish(s, true, `Signal severed • ${s.points} pts`);
        else s.choose = true;
        return;
      }
    }
  }
  const d = dist(a, p);
  a.memory -= dt;
  a.lure = Math.max(0, (a.lure || 0) - dt);
  a.stun = Math.max(0, a.stun - dt);
  if (!a.stun) {
    const sight = d < (s.light ? 14 : quiet ? 2.8 : 5) && clear(s, a, p);
    if (!a.lure || d < 3) {
      if (d < s.noise) hear(a, p, 6);
      if (sight) {
        a.goal = pos(p);
        a.memory = 5;
        a.state = "chase";
      }
    }
    if (a.memory <= 0 && (a.state !== "roam" || dist(a, a.goal) < 0.45)) {
      a.state = "roam";
      a.goal = center(Math.floor(rnd(s) * 121));
    }
    walkTo(
      s,
      a,
      a.goal,
      dt *
        (a.state === "chase"
          ? 3.65 + s.stage * 0.12
          : a.memory > 0
            ? 3.1
            : 1.55),
    );
    if (d < 1.38 && sight) {
      hurt(s, 36, a);
      s.panel = false;
      a.stun = 4.5;
      note(s, "Run • break its line of sight");
    }
  }
  s.beat -= dt;
  if (d < 20 && s.beat <= 0) {
    s.beat = 0.33 + d * 0.075;
    sound(s, a.memory > 0 ? "alert" : "wind", a);
  }
  s.whisper = Math.max(0, 1 - d / 17);
}
