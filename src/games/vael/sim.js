import {
  state,
  tick,
  dist,
  nearest,
  pos,
  move,
  face,
  axes,
  clamp,
  burst,
  note,
  finish,
  roll,
} from "../legends/math.js";
export const yaw = 0.32;
export const chapters = [
  [
    "The Borrowed Bell",
    "Willow Ford",
    "Orchard of Glass",
    "Clover Fell",
    "Sunken Mill",
    "Belfry",
    "Bell Thief",
    "Last night the bell rang under the river. Take the ford and follow its echo.",
  ],
  [
    "Salt in the Well",
    "Sable Coast",
    "Cliff Orchard",
    "Beacon Rock",
    "Coral Tomb",
    "Salt Citadel",
    "Sea Abbot",
    "Our well tastes of brine. A drowned abbey rose at low tide. Break its curse.",
  ],
  [
    "A Summer of Ice",
    "Frostway",
    "Lantern Pines",
    "White Pass",
    "Wolf Hollow",
    "Ice Garden",
    "Winter Bride",
    "Every apple froze on the stem. Find the bride who never saw spring.",
  ],
  [
    "The Hungry Road",
    "Copper Trail",
    "Violet Spires",
    "Ash Market",
    "Mirror Lake",
    "Red Gate",
    "Gate Keeper",
    "Caravans vanish where the road eats its shadow. Carry our light to the red gate.",
  ],
  [
    "The Stolen Sky",
    "High Moor",
    "Cloudfarm",
    "Harp Bridge",
    "Storm Vault",
    "Star Tower",
    "Star Serpent",
    "The stars fell into the shepherds’ nets. Climb the high moor and set them free.",
  ],
  [
    "A Name for Dawn",
    "Black Strand",
    "Pilgrim Steps",
    "Silent Court",
    "Last Library",
    "Hollow Crown",
    "Lord of Dusk",
    "The thief behind all six curses wears a hollow crown. Bring the morning home.",
  ],
];
export const npc = [
  { name: "Elder Orrin", x: 2, z: -3.7 },
  { name: "Nell · Inn", x: -5.5, z: -0.65 },
  { name: "Ivo · Forge", x: 6, z: 1.75 },
];
export const nodes = [
  pos(-12, 1),
  pos(-7, 1),
  pos(-2, -4),
  pos(-1, 4),
  pos(5, 1),
  pos(11, 0),
];
export const roads = [
  [0, 1],
  [1, 2],
  [1, 3],
  [2, 4],
  [3, 4],
  [4, 5],
];
export const roles = ["Sage", "Warden", "Cantor"];
export const specials = ["Starfall · all", "Break · stun", "Chorus · heal all"];
export const skills = ["strike", "art", "guard", "potion"];
const foes = [
  "Briar imp",
  "Witch",
  "Boneguard",
  "Moth priest",
  "Shade",
  "Wolf",
];
export function create(seed = 82) {
  const s = {
    ...state(seed),
    chapter: 0,
    coins: 75,
    potions: 3,
    bag: [],
    nextId: 1,
    recipient: 0,
    level: 1,
    xp: 0,
    wins: 0,
    sideDone: 0,
    accepted: false,
    side: false,
    paid: false,
    cleared: [0],
    party: ["Eira", "Tovin", "Pip"].map((name, j) => ({
      name,
      hp: [107, 147, 114][j],
      max: [107, 147, 114][j],
      mp: 4,
      gear: [null, null],
      j,
      hit: 0,
    })),
    panel: "",
    mode: "town",
    hero: { x: -2, z: 3.8, angle: 2.55 },
    goal: null,
    talk: -1,
    node: 0,
    travel: null,
    clock: 0,
  };
  item(s, 0, 1);
  item(s, 1, 1);
  return s;
}
export function nameOf(s, j) {
  return j === 0 ? "Vael" : chapters[s.chapter][j];
}
export const damage = (s, a) =>
  [23, 19, 17][a.j] + (s.level - 1) * 3 + (a.gear[0]?.value || 0);
export const defense = (a) => a.gear[1]?.value || 0;
export function item(s, slot, level) {
  const type = slot ? "Cloak" : "Sigil",
    value = 3 + level * 2 + Math.floor(roll(s) * 4);
  const v = {
    slot,
    name:
      ["Pearl", "Rowan", "Opal", "Sun", "Frost", "Ash"][
        Math.floor(roll(s) * 6)
      ] +
      " " +
      type,
    value,
    id: s.nextId++,
  };
  if (s.bag.length >= 12) {
    const i = s.bag.reduce(
      (low, a, k) => (a.value < s.bag[low].value ? k : low),
      0,
    );
    s.bag.splice(i, 1);
    s.coins += 18;
  }
  s.bag.push(v);
  return v;
}
export function equip(s, j, id) {
  const a = s.party[j],
    k = s.bag.findIndex((b) => b.id === id);
  if (!a || k < 0) return;
  const v = s.bag.splice(k, 1)[0];
  if (a.gear[v.slot]) s.bag.push(a.gear[v.slot]);
  a.gear[v.slot] = v;
  s.events.push("coin");
}
export function line(s, j) {
  const c = chapters[s.chapter];
  if (!j)
    return !s.accepted
      ? c[7]
      : s.cleared.includes(5)
        ? "I heard the old bell again. The road is safe, thanks to you."
        : "Face the " +
          c[6] +
          " at " +
          c[5] +
          ". The folk of Vael are counting on you.";
  if (j === 1)
    return s.paid
      ? "There is always a bed by my hearth."
      : !s.side
        ? "My twin went through " +
          c[3] +
          ". Please clear that path. I’ll pay in coin and bottles."
        : s.cleared.includes(3)
          ? "My twin is safe. Take these, and remember us."
          : "Bring word from " +
            c[3] +
            ". The fire is warm if you need to rest.";
  return "Sigils strengthen your spells. A cloak softens blows. Choose a companion in your pack to fit one.";
}
function talk(s, j) {
  s.talk = j;
  s.goal = null;
  face(s.hero, npc[j]);
  s.panel = "talk";
  s.events.push("say:" + line(s, j));
}
export function accessible(s, j) {
  return (
    j === 0 ||
    s.cleared.includes(j) ||
    roads.some(([a, b]) => b === j && s.cleared.includes(a))
  );
}
function dialogue(s, a) {
  if (a === "accept" && !s.talk) {
    s.accepted = true;
    s.panel = "";
    note(s, "Quest accepted · G opens the roads", "chime");
  }
  if (a === "side" && s.talk === 1) {
    s.side = true;
    s.panel = "";
    note(s, "Added: A place at the hearth", "chime");
  }
  if (
    a === "claim" &&
    s.talk === 1 &&
    s.side &&
    !s.paid &&
    s.cleared.includes(3)
  ) {
    s.paid = true;
    s.sideDone++;
    s.coins += 85;
    s.potions += 2;
    s.panel = "";
    note(s, "Earned 85 crowns and 2 tonics", "coin");
  }
  if (a === "rest") {
    for (const v of s.party) {
      v.hp = v.max;
      v.mp = 5;
    }
    s.panel = "";
    note(s, "Rested · party restored", "chime");
  }
  if (a === "turn" && !s.talk && s.cleared.includes(5)) {
    if (s.chapter === chapters.length - 1) {
      finish(
        s,
        true,
        "Dawn over Vael · " +
          s.wins +
          " victories · " +
          s.sideDone +
          " families reunited",
      );
      return;
    }
    s.chapter++;
    s.coins += 75;
    s.potions += 2;
    s.cleared = [0];
    s.side = false;
    s.paid = false;
    s.accepted = false;
    talk(s, 0);
  }
  const j = ["buy0", "buy1", "buy2"].indexOf(a);
  if (j >= 0) {
    const price = j === 2 ? 18 : 55 + s.chapter * 12;
    if (s.coins < price) {
      note(s, "Not enough crowns");
      return;
    }
    s.coins -= price;
    if (j === 2) s.potions++;
    else item(s, j, 2 + s.chapter * 2);
    note(s, "Added to pack", "coin");
  }
}
function intend(s) {
  const alive = s.party.filter((a) => a.hp > 0);
  for (const a of s.enemies) {
    a.target = alive[Math.floor(roll(s) * alive.length)].j;
    a.intent =
      a.boss && s.round % 3 === 0
        ? "storm"
        : a.healer && s.round % 2 === 0
          ? "mend"
          : (s.round + a.j) % 4 === 0
            ? "crush"
            : "claw";
  }
}
export function battle(s, j) {
  s.mode = "battle";
  s.node = j;
  s.round = 1;
  s.turn = s.party.findIndex((a) => a.hp > 0);
  s.pick = 0;
  s.phase = "player";
  s.panel = "";
  s.wait = 0;
  s.fx = [];
  const boss = j === 5,
    count = boss || j > 1 ? 3 : 2;
  for (const a of s.party) {
    a.guard = false;
    a.hit = 0;
    a.mp = Math.min(6, a.mp + 1);
  }
  s.enemies = Array.from({ length: count }, (_, k) => {
    const leader = boss && k === 1,
      type = (s.chapter + j + k) % foes.length,
      healer = !leader && type === 3;
    const max = Math.ceil(
      (leader ? 270 : healer ? 55 : 65 + j * 7) * (1 + s.chapter * 0.4),
    );
    return {
      j: k,
      boss: leader,
      healer,
      name: leader ? chapters[s.chapter][6] : foes[type],
      hp: max,
      max,
      power: (leader ? 23 : 11 + j) * (1 + 0.29 * s.chapter),
      hit: 0,
      stun: false,
    };
  });
  intend(s);
  note(
    s,
    nameOf(s, j) + " · " + (boss ? "The curse stirs" : "Ambush"),
    "alert",
    1.45,
  );
}
export const spot = (j, ally) =>
  pos((ally ? -1 : 1) * (3.45 + Math.abs(j - 1) * 0.52), (j - 1) * 3.05);
function victory(s) {
  s.wins++;
  s.mode = "map";
  s.cleared.push(s.node);
  s.coins += 31 + s.node * 5;
  s.xp += s.node === 5 ? 83 : 49;
  s.potions += s.node === 2 ? 2 : 0;
  if (s.xp >= 100) {
    s.xp -= 100;
    s.level++;
    for (const a of s.party) a.max += 13;
  }
  for (const a of s.party) {
    a.hp = Math.min(a.max, a.hp + Math.ceil(a.max * 0.29));
    a.mp = Math.min(6, a.mp + 1);
  }
  const v = item(
    s,
    Math.floor(roll(s) * 2),
    1 + s.chapter * 2 + (s.node === 5 ? 2 : 0),
  );
  s.panel = "reward";
  s.reward = v;
  s.events.push("win");
  s.noticeT = 0;
  s.fx = [];
}
function act(s, action) {
  const a = s.party[s.turn],
    b = s.enemies[s.pick],
    k = a.j,
    art = action === "art";
  if (art && a.mp < 3) {
    note(s, "Need 3 focus · strike or guard");
    return;
  }
  if (action === "potion" && !s.potions) {
    note(s, "No tonics · visit Ivo");
    return;
  }
  const strike = (v, n) => {
    v.hp = Math.max(0, v.hp - Math.ceil(n));
    v.hit = 0.26;
    burst(s, spot(k, true), 0xffbd63, 0.23, 0.23, spot(v.j, false));
    burst(s, spot(v.j, false), 0xff8648, 1.4);
  };
  if (art) a.mp -= 3;
  if (action === "guard") {
    a.guard = true;
    a.mp = Math.min(6, a.mp + 2);
    a.hp = Math.min(a.max, a.hp + Math.ceil(a.max * 0.12));
    burst(s, spot(k, true), 0x6ac4ff, 1.46);
  } else if (action === "potion" || (art && k === 2)) {
    if (!art) s.potions--;
    for (const v of s.party) {
      v.hp = Math.min(
        v.max,
        v.hp + Math.ceil(art ? damage(s, a) * 1.72 : v.max * 0.47),
      );
      burst(s, spot(v.j, true), 0x62ffaa, 1.32);
    }
  } else if (art && !k) {
    for (const v of s.enemies) if (v.hp > 0) strike(v, damage(s, a) * 1.36);
  } else {
    strike(b, damage(s, a) * (art ? 1.64 : 1));
    if (art && !b.stunCooldown) b.stun = true;
    if (!art) a.mp = Math.min(6, a.mp + 1);
  }
  a.hit = 0.28;
  s.wait = 0.27;
  s.events.push(art ? "boom" : "shot");
  s.noticeT = 0;
  if (!s.enemies.some((a) => a.hp > 0)) {
    victory(s);
    return;
  }
  if (!b.hp) s.pick = s.enemies.findIndex((v) => v.hp > 0);
  s.turn = s.party.findIndex((v) => v.hp > 0 && v.j > k);
  if (s.turn < 0) {
    s.phase = "enemy";
    s.enemyIndex = 0;
    s.wait = 0.46;
  }
}
function enemyTurn(s) {
  const a = s.enemies[s.enemyIndex++];
  if (!a) {
    s.phase = "player";
    s.turn = s.party.findIndex((v) => v.hp > 0);
    s.round++;
    for (const v of s.party) v.guard = false;
    intend(s);
    return;
  }
  if (a.hp <= 0) return;
  if (a.stun) {
    a.stun = false;
    a.stunCooldown = true;
    note(s, a.name + " staggered", "click", 0.65);
    return;
  }
  a.stunCooldown = false;
  a.hit = 0.31;
  s.wait = 0.45;
  if (a.intent === "mend") {
    for (const b of s.enemies)
      if (b.hp > 0) b.hp = Math.min(b.max, b.hp + Math.round(a.power * 1.16));
    burst(s, spot(a.j, false), 0x86ff9e, 3.8);
    s.events.push("chime");
    return;
  }
  const target = s.party[a.target].hp
    ? s.party[a.target]
    : s.party.find((b) => b.hp);
  for (const v of s.party)
    if (v.hp && (v === target || a.intent === "storm")) {
      const amount =
        (a.power *
          (a.intent === "storm" ? 0.93 : a.intent === "crush" ? 1.93 : 1) *
          (v.guard ? 0.2 : 1) *
          45) /
        (45 + defense(v));
      v.hp = Math.max(0, v.hp - Math.ceil(amount));
      burst(s, spot(a.j, false), 0xef4277, 0.32, 0.24, spot(v.j, true));
      burst(s, spot(v.j, true), 0xff5448, 1.18);
    }
  s.events.push("hit");
  if (!s.party.some((v) => v.hp > 0))
    finish(
      s,
      false,
      "The party fell at " + nameOf(s, s.node) + " · " + s.wins + " victories",
    );
}
function travel(s, node) {
  if (!accessible(s, node)) return;
  if (s.node === node) {
    if (!node) s.mode = "town";
    return;
  }
  // Shortest unlocked trail, including a return trip from the farthest keep.
  const todo = [[s.node]],
    seen = new Set([s.node]);
  while (todo.length) {
    const path = todo.shift(),
      end = path.at(-1);
    if (end === node) {
      s.travel = path.slice(1);
      s.clock = 0;
      s.events.push("step");
      return;
    }
    for (const [a, b] of roads) {
      const next = a === end ? b : b === end ? a : -1;
      if (
        next >= 0 &&
        !seen.has(next) &&
        (next === node || s.cleared.includes(next))
      ) {
        seen.add(next);
        todo.push([...path, next]);
      }
    }
  }
}
export function simulate(s, dt, i, point = null) {
  if (s.result) return;
  tick(s, dt);
  const a = i.action || "";
  if (s.mode === "battle") {
    for (const v of [...s.party, ...s.enemies]) v.hit = Math.max(0, v.hit - dt);
    if ((s.wait -= dt) > 0) return;
    if (s.phase === "enemy") {
      enemyTurn(s);
      return;
    }
    if (i.tap("Tab") || i.tap("KeyT") || a === "next") {
      do {
        s.pick = (s.pick + 1) % s.enemies.length;
      } while (!s.enemies[s.pick].hp);
    }
    for (const v of s.enemies)
      if (
        v.hp &&
        (a === "pick" + v.j ||
          (i.tap("Mouse0") && point && dist(point, spot(v.j, false)) < 2.1))
      )
        s.pick = v.j;
    const k = skills.findIndex((v, j) => a === v || i.tap("Digit" + (j + 1)));
    if (k >= 0) act(s, skills[k]);
    return;
  }
  if (s.travel) {
    s.clock += dt * 2.35;
    if (s.clock >= 1) {
      s.node = s.travel.shift();
      s.clock = 0;
      s.events.push("step");
      if (!s.travel.length) {
        s.travel = null;
        if (!s.node) s.mode = "town";
        else if (!s.cleared.includes(s.node)) battle(s, s.node);
      }
    }
    return;
  }
  if (a === "close" || i.tap("KeyX")) {
    s.panel = "";
    s.talk = -1;
    return;
  }
  if (i.tap("KeyI") || a === "bag") {
    s.panel = s.panel === "bag" ? "" : "bag";
    return;
  }
  if (i.tap("KeyJ") || a === "log") {
    s.panel = s.panel === "log" ? "" : "log";
    return;
  }
  if (s.panel) {
    if (s.panel === "bag") {
      if (a.startsWith("who")) s.recipient = Number(a.slice(3));
      if (a.startsWith("fit")) equip(s, s.recipient, Number(a.slice(3)));
    }
    if (s.panel === "talk") dialogue(s, a);
    return;
  }
  if (i.tap("KeyG") || a === "map") {
    if (s.mode === "map") travel(s, 0);
    else if (s.accepted) {
      s.mode = "map";
      s.node = 0;
      s.goal = null;
    } else note(s, "Talk to Elder Orrin first");
    return;
  }
  if (s.mode === "map") {
    for (const [j, v] of nodes.entries())
      if (
        a === "go" + j ||
        i.tap("Digit" + j) ||
        (point && i.tap("Mouse0") && dist(point, v) < 2.1)
      ) {
        travel(s, j);
        return;
      }
    return;
  }
  const h = s.hero;
  h.moving = false;
  const d = axes(i, yaw),
    near = nearest(h, npc, 2.7);
  if (i.tap("KeyE") && near) {
    talk(s, npc.indexOf(near));
    return;
  }
  if (point && i.tap("Mouse0")) {
    const b = nearest(point, npc, 1.86);
    s.talk = b ? npc.indexOf(b) : -1;
    s.goal = b || pos(clamp(point.x, -8, 8), clamp(point.z, -5, 6));
  }
  for (let j = 0; j < 3; j++)
    if (a === "npc" + j || i.tap("Digit" + (j + 1))) {
      s.talk = j;
      s.goal = npc[j];
    }
  if (d.x || d.z) {
    s.goal = null;
    s.talk = -1;
    move(h, pos(h.x + d.x, h.z + d.z), 4.6, dt);
  }
  if (s.goal && move(h, s.goal, 5.4, dt, s.talk >= 0 ? 1.6 : 0.1)) {
    s.goal = null;
    if (s.talk >= 0) talk(s, s.talk);
  }
  h.x = clamp(h.x, -8, 8);
  h.z = clamp(h.z, -5, 6);
  if (dist(h, { x: 0, z: 0 }) < 1.78) {
    const v = Math.atan2(h.x, h.z);
    h.x = Math.sin(v) * 1.79;
    h.z = Math.cos(v) * 1.79;
    if (s.goal) {
      const turn = h.x * s.goal.z - h.z * s.goal.x < 0 ? 1 : -1;
      h.x = Math.sin(v + turn * dt * 3) * 1.82;
      h.z = Math.cos(v + turn * dt * 3) * 1.82;
      if (dist(s.goal, { x: 0, z: 0 }) < 1.7) s.goal = null;
    }
  }
}
