import { clamp, list, choice, finish, random } from "../carnival/math.js";
export const N = 15,
  index = (x, z) => (x < 0 || x >= N || z < 0 || z >= N ? -1 : x + z * N);
export const tools = [
  ["Road", 6, 0, "Connect to Town Hall"],
  ["Homes", 58, 1, "12 residents • taxes"],
  ["Wind", 95, 0, "Generates 9 power"],
  ["Farm", 64, 1, "Harvests grain"],
  ["Mill", 90, 2, "Grain → bread"],
  ["Market", 86, 2, "Sell bread • happiness"],
  ["Park", 46, 0, "Beautify nearby homes"],
  ["Mine", 105, 2, "Ore on rocky plots"],
  ["Works", 136, 3, "Ore → export • pollution"],
  ["Clear", 0, 0, "Recover half the cost"],
  ["Raise", 75, 0, "Upgrade building to level 2"],
  ["Hall", 0, 0, "Exports machinery by ferry"],
];
export const islands = [
  "Pinehaven",
  "Amber Sound",
  "The Narrows",
  "Winterglass",
  "Crown Delta",
];
export const policies = [
  "Tidal grid · +3 energy per turbine",
  "Light rail · 45% faster trucks",
  "Co-op · construction costs 15% less",
  "Clean air · halve industrial pollution",
];
export const goods = ["grain", "bread", "ore", "engine"];
const near = (a) =>
  [
    index((a % N) - 1, Math.floor(a / N)),
    index((a % N) + 1, Math.floor(a / N)),
    a - N,
    a + N,
  ].filter((k) => k >= 0 && k < N * N);
const manhattan = (a, b) =>
  Math.abs((a % N) - (b % N)) + Math.abs(Math.floor(a / N) - Math.floor(b / N));
const hub = index(7, 7),
  building = (t) => ({
    t,
    level: 1,
    stock: 0,
    feed: 0,
    work: 0,
    online: false,
    connected: false,
  });
export function goals(s) {
  let k = s.stage;
  return [
    [
      ["Residents", s.pop, 48 + k * 12],
      ["Bread sold", s.sales, 6 + k * 2],
    ],
    [
      ["Engines shipped", s.exports, 5 + k * 3],
      ["Powered homes", s.capacity, 60 + k * 12],
    ],
    [
      ["Residents", s.pop, 72 + k * 24],
      ["Happiness", s.joy, 73 + k * 3],
      ["Bread sold", s.sales, 17 + k * 7],
      ["Engines", s.exports, 10 + k * 5],
    ],
  ][s.task];
}
function start(s) {
  Object.assign(s, {
    cash: 585 + s.stage * 30,
    pop: 20,
    joy: 72,
    sales: 0,
    exports: 0,
    day: 1,
    clock: 0,
    flow: 0,
    task: 0,
    tool: 1,
    revision: s.revision + 1,
    phase: "build",
    trucks: [],
    map: Array(N * N).fill(null),
    tax: 2,
    speed: 1,
    tip: "Build beside roads • connect farms → mills → markets",
    tipTime: 6,
    hover: -1,
    drag: -1,
  });
  s.land = list(N * N, (k) => {
    let x = (k % N) - 7,
      z = Math.floor(k / N) - 7,
      r = Math.hypot(x, z);
    if (
      r > 8.85 - random(s) * 1.1 ||
      (s.stage === 2 && Math.abs(z) === 4 && Math.abs(x) > 2) ||
      (s.stage === 4 && Math.abs(x) === 5 && Math.abs(z) > 1)
    )
      return -1;
    return r > 3 && random(s) < 0.125 ? 2 : random(s) < 0.25 ? 1 : 0;
  });
  for (let [x, z] of [
    [2, 6],
    [12, 8],
    [6, 2],
    [8, 12],
    [3, 10],
    [11, 4],
  ])
    s.land[index(x, z)] = 2;
  function place(x, z, t) {
    let a = index(x, z);
    s.land[a] = 0;
    s.map[a] = building(t);
  }
  for (let k = 4; k <= 10; k++) {
    place(7, k, 0);
    place(k, 7, 0);
  }
  place(7, 7, 11);
  place(6, 6, 1);
  place(6, 8, 1);
  place(8, 8, 6);
  place(8, 6, 2);
  place(4, 6, 3);
  place(5, 8, 4);
  place(8, 5, 5);
  place(9, 8, 1);
  place(10, 6, 2);
  place(6, 10, 6);
  connect(s);
}
export function create(seed = 702) {
  let s = { seed, stage: 0, revision: 0, perks: [], events: [], time: 0 };
  start(s);
  return s;
}
function road(s, k) {
  return s.map[k]?.t === 0 || k === hub;
}
// Roads double as buried grid cables. Flood from Hall, then prioritise homes on brownouts.
export function connect(s) {
  let queue = [hub],
    seen = new Set(queue);
  for (let a of queue)
    for (let k of near(a))
      if (road(s, k) && !seen.has(k)) {
        seen.add(k);
        queue.push(k);
      }
  let wind = [9, 8, 9, 7, 8][s.stage] + (s.perks.includes(0) ? 3 : 0);
  s.supply = 0;
  s.need = 0;
  s.capacity = 0;
  s.jobs = 0;
  s.disconnected = 0;
  s.map.forEach((b, k) => {
    if (!b) return;
    b.connected = road(s, k) ? seen.has(k) : near(k).some((a) => seen.has(a));
    b.online = false;
    if (!b.connected) {
      if (b.t !== 0) s.disconnected++;
      return;
    }
    if (b.t === 2) s.supply += wind * b.level;
    s.need += tools[b.t][2] * b.level;
  });
  let left = s.supply;
  for (let t of [0, 11, 2, 1, 6, 3, 4, 5, 7, 8])
    s.map.forEach((b) => {
      if (!b?.connected || b.t !== t) return;
      let cost = tools[t][2] * b.level;
      if (cost <= left) {
        left -= cost;
        b.online = true;
        if (t === 1) s.capacity += 12 * b.level;
        else if (t > 2 && t < 9) s.jobs += (t === 6 ? 3 : 12) * b.level;
      }
    });
  s.trucks = s.trucks.filter(
    (t) =>
      t.path.every((k) => road(s, k)) &&
      s.map[t.to]?.t === t.dest &&
      s.map[t.from]?.t === t.src,
  );
}
function route(s, a, b) {
  let q = near(a).filter((k) => road(s, k)),
    prev = new Map(q.map((k) => [k, -1])),
    goal = b === hub ? [hub] : near(b);
  for (let k of q) {
    if (goal.includes(k)) {
      let path = [];
      while (k !== -1) {
        path.unshift(k);
        k = prev.get(k);
      }
      return path;
    }
    for (let j of near(k))
      if (!prev.has(j) && road(s, j)) {
        q.push(j);
        prev.set(j, k);
      }
  }
  return null;
}
export function cost(s, t = s.tool) {
  return Math.ceil(tools[t][1] * (s.perks.includes(2) ? 0.85 : 1));
}
export function reason(s, a) {
  let b = s.map[a],
    t = s.tool;
  if (a === hub) return "Town Hall • protected";
  if (a < 0 || s.land[a] === -1) return "Open sea";
  if (t === 9) return b ? "" : "Nothing to clear";
  if (t === 10) {
    if (!b || !b.t || b.level > 1) return "Choose a level 1 building";
  } else if (b) return "Occupied • use Clear or Raise";
  if (t === 7 && s.land[a] !== 2) return "Place mine on gray rock";
  return s.cash < cost(s) ? "Insufficient funds" : "";
}
function notice(s, msg, fx = "click") {
  s.tip = msg;
  s.tipTime = 3.6;
  s.events.push(fx);
}
export function build(s, a) {
  let err = reason(s, a);
  if (err) {
    notice(s, err, "alert");
    return false;
  }
  let b = s.map[a],
    t = s.tool;
  s.cash -= cost(s);
  if (t === 9) {
    s.cash += Math.floor((cost(s, b.t) + (b.level - 1) * cost(s, 10)) * 0.5);
    s.map[a] = null;
  } else if (t === 10) b.level++;
  else s.map[a] = building(t);
  s.revision++;
  connect(s);
  notice(
    s,
    !s.map[a]
      ? "Cleared"
      : !s.map[a].connected
        ? "Link roads back to Town Hall"
        : !s.map[a].online
          ? "Brownout • build wind power"
          : tools[s.map[a].t][0] + " online",
  );
  return true;
}
const links = { 3: [4, 0], 4: [5, 1], 7: [8, 2], 8: [11, 3] };
function dispatch(s, from, b) {
  let [dest, item] = links[b.t],
    best = null,
    rank = Infinity;
  s.map.forEach((target, to) => {
    if (!target?.online || target.t !== dest) return;
    let incoming = s.trucks.filter((t) => t.to === to).length,
      load = target.feed + incoming;
    if (dest !== 11 && load >= target.level * 3) return;
    let path = route(s, from, to);
    if (!path) return;
    let metric = load * 10 + path.length;
    if (metric < rank) {
      rank = metric;
      best = { from, to, src: b.t, dest, item, path, progress: 0 };
    }
  });
  if (best) {
    b.stock--;
    s.trucks.push(best);
  }
}
function tick(s) {
  s.day++;
  let profit = 0,
    parks = 0,
    pollution = 0,
    homes = [],
    markets = 0;
  s.map.forEach((b, a) => {
    if (!b?.online) return;
    let t = b.t,
      L = b.level;
    if (t === 1) homes.push(a);
    if (t === 6) parks += L;
    if (t === 7 || t === 8) pollution += L;
    if (t > 1 && t < 9) profit -= L;
    if (t === 5 && b.feed) {
      let n = Math.min(L, b.feed);
      b.feed -= n;
      s.sales += n;
      profit += n * 11;
      b.work = 4;
    }
    if (t === 5 && b.work > 0) {
      markets += L;
      b.work--;
    }
    if (!links[t]) return;
    if ((t === 3 || t === 7) && b.stock < 4) {
      if (++b.work >= (t === 7 ? 3 : 2)) {
        b.stock += L;
        b.work = 0;
      }
    }
    if ((t === 4 || t === 8) && b.feed && b.stock < 4) {
      let n = Math.min(b.feed, L);
      b.feed -= n;
      b.stock += n;
    }
    for (let j = 0; j < L && b.stock > 0; j++) dispatch(s, a, b);
  });
  let local = 0;
  for (let a of homes) {
    let beauty = 0;
    for (let k = 0; k < s.map.length; k++) {
      let b = s.map[k];
      if (b?.online && manhattan(a, k) <= 3) {
        if (b.t === 6) beauty += 9 * b.level;
        if (b.t === 7 || b.t === 8) beauty -= s.perks.includes(3) ? 4 : 9;
      }
    }
    local += Math.min(beauty, 18);
  }
  let target =
    56 +
    Math.min(20, parks * 4) +
    Math.min(18, markets * 10) +
    local / Math.max(1, homes.length) -
    (s.perks.includes(3) ? 1 : 2) * pollution -
    (s.tax - 2) * 9 -
    (s.need > s.supply ? 22 : 0) -
    Math.max(0, s.pop - s.jobs - 12) * 0.35;
  s.joy = clamp(s.joy + clamp(Math.round(target) - s.joy, -4, 4), 0, 100);
  let cap = Math.min(s.capacity, s.jobs + 18);
  s.pop = Math.min(
    s.capacity,
    clamp(
      s.pop +
        (s.joy < 30
          ? -3
          : s.pop > cap
            ? -1
            : s.joy > 45 && s.pop < cap
              ? Math.min(cap - s.pop, 3)
              : 0),
      0,
      500,
    ),
  );
  profit += Math.floor((s.tax * s.pop) / 8) + 3;
  s.cash += profit;
  s.flow = profit;
  if (s.cash < -80 || s.joy === 0) {
    finish(
      s,
      false,
      `${islands[s.stage]} • ${s.cash < 0 ? "Insolvent" : "Council recalled"} on day ${s.day}`,
    );
    return;
  }
  if (goals(s).every(([, a, b]) => a >= b)) {
    if (s.task < 2) {
      s.task++;
      s.cash += 135;
      notice(s, "Charter fulfilled • grant +135", "coin");
    } else if (s.stage === 4)
      finish(s, true, `Five ports united • ${s.pop} citizens in Crown Delta`);
    else {
      s.phase = "policy";
      s.offer = list(4, (k) => k).filter((k) => !s.perks.includes(k));
      s.events.push("chime");
    }
  }
}
export function simulate(s, dt, i, a = -1) {
  if (s.result) return;
  if (s.phase === "policy") {
    let k = choice(i, s.offer.length);
    if (k !== -1) {
      s.perks.push(s.offer[k]);
      s.stage++;
      start(s);
      s.events.push("coin");
    }
    return;
  }
  s.hover = a;
  s.tipTime -= dt;
  let tool = choice(i, 9, "tool");
  if (i.tap("Digit0") || i.action === "tool9" || i.tap("Mouse2")) tool = 9;
  if (i.tap("KeyU") || i.action === "tool10") tool = 10;
  if (tool !== -1) {
    s.tool = tool;
    notice(
      s,
      tools[tool][2]
        ? tools[tool][3] + ` • needs ${tools[tool][2]} power`
        : tools[tool][3],
    );
  }
  if (i.tap("KeyT") || i.action === "tax") s.tax = (s.tax % 3) + 1;
  if (i.tap("Space") || i.action === "speed")
    s.speed = s.speed === 1 ? 3 : s.speed === 3 ? 0 : 1;
  if (
    a >= 0 &&
    !i.action &&
    (i.tap("Mouse0") ||
      (s.tool === 0 && i.down("Mouse0") && s.drag !== a && s.drag !== -1))
  ) {
    s.drag = a;
    build(s, a);
  }
  if (!i.down("Mouse0")) s.drag = -1;
  dt *= s.speed;
  s.time += dt;
  s.clock += dt;
  s.trucks = s.trucks.filter((t) => {
    t.progress += dt * (s.perks.includes(1) ? 3.48 : 2.4);
    if (t.progress < t.path.length + 1) return true;
    if (t.dest === 11) {
      s.cash += 22;
      s.exports++;
      s.events.push([740, 0.12, 0.026]);
    } else s.map[t.to].feed++;
    return false;
  });
  if (s.clock >= 2) {
    s.clock -= 2;
    tick(s);
  }
}
