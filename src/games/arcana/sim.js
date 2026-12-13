import { list, random, shuffle, choice, finish } from "../carnival/math.js";
// Name, mana, attack, health, rules. Spells (0 HP) target the column too.
export const CARDS = [
  ["Moon owl", 1, 1, 2, "Draw one"],
  ["Briar shell", 2, 1, 6, "Guard"],
  ["Ash fox", 1, 2, 1, "Swift"],
  ["Phoenix", 4, 4, 3, "Revive at 1"],
  ["Star stag", 3, 3, 4, "Heal self 3"],
  ["Oracle", 4, 3, 5, "Draw two"],
  ["Citadel", 5, 4, 9, "Guard"],
  ["Sea wyrm", 7, 7, 7, "Splash 2"],
  ["Volt", 2, 0, 0, "Deal 4"],
  ["Amethyst", 1, 0, 0, "Ally +2 / +2"],
  ["Sunrise", 3, 0, 0, "Heal 6 + draw"],
  ["Whiteout", 4, 0, 0, "All foes −2 HP"],
  ["Howler", 2, 3, 2, "Drain life"],
  ["Sun lion", 5, 5, 5, "Allies +1 ATK"],
  ["Aerial", 3, 3, 2, "Swift"],
  ["Regalia", 5, 0, 0, "Allies +2 / +2"],
];
export const rivals = [
  "Vesper • Owl Court",
  "Briar • Deepwood",
  "Kitsune • Red Vale",
  "Lyra • Frost Hall",
  "Io • Phoenix Gate",
  "Nacre • Sea Vault",
  "Sable • Lion Court",
  "Astra • Last Eclipse",
];
export const powers = [
  "Draws extra owls",
  "Shells have +2 life",
  "Swift creatures gain +1 power",
  "Whiteout deals 3",
  "Phoenix revives at 3",
  "Wyrms cost 5",
  "Lion grants +2 power",
  "Each third turn: all rivals +1 power",
];
const specials = [0, 1, 2, 11, 3, 7, 13, 15];
export const gifts = [
  "Rose seal · +5 starting life",
  "Dawn ink · start with one extra mana each turn",
  "Sapphire · Volt also hits the rival for 2",
  "Evergreen · all summons +1 life",
  "Onyx · swift creatures +1 attack",
  "Dusk · heal 1 after every clash",
  "Quill · one extra redraw per turn",
  "Crown · start each match with a Sun lion",
];
function draw(s, p, n = 1) {
  for (let j = 0; j < n; j++) {
    if (!p.deck.length) {
      p.deck = shuffle(s, p.discard);
      p.discard = [];
      p.fatigue++;
    }
    if (!p.deck.length) break;
    let c = p.deck.pop();
    (p.hand.length < 7 ? p.hand : p.discard).push(c);
  }
}
function player(s, enemy) {
  let hp = enemy
    ? 22 + 3 * s.stage
    : 34 + 5 * s.perks.filter((k) => k === 0).length;
  let types = [
    0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 6, 7, 8, 8, 8, 9, 9, 10, 11, 12, 12, 13,
    14, 14, 15,
  ];
  if (enemy) types.push(...list(4, () => specials[s.stage]));
  let p = {
    enemy,
    hp,
    max: hp,
    mana: 0,
    hand: [],
    deck: shuffle(
      s,
      types.map((type) => ({ type, id: ++s.id })),
    ),
    discard: [],
    row: Array(5).fill(null),
    fatigue: 0,
  };
  // Keep opening hands playable without changing the deck's composition.
  for (let k of [enemy ? 1 : 0, enemy ? 2 : 12])
    p.hand.push(
      ...p.deck.splice(
        p.deck.findIndex((c) => c.type === k),
        1,
      ),
    );
  draw(s, p, 3);
  return p;
}
const perk = (s, p, k) => !p.enemy && s.perks.includes(k);
export const price = (s, p, t) =>
  p.enemy && s.stage === 5 && t === 7 ? 5 : CARDS[t][1];
export function legal(p, q, t, l) {
  if (l < 0 || l >= 5) return false;
  if (CARDS[t][3]) return !p.row[l];
  if (t === 9) return !!p.row[l];
  if (t === 15) return p.row.some(Boolean);
  if (t === 11) return q.row.some(Boolean);
  return true;
}
function reap(s, p) {
  p.row.forEach((c, j) => {
    if (!c || c.hp > 0) return;
    if (c.type === 3 && !c.reborn) {
      c.hp = p.enemy && s.stage === 4 ? 3 : 1;
      c.reborn = true;
      return;
    }
    p.row[j] = null;
    p.discard.push({ type: c.type, id: c.id });
  });
}
function heal(p, h) {
  p.hp = Math.min(p.max, p.hp + h);
}
function hit(p, l, n) {
  let c = p.row[l];
  if (c) c.hp -= n;
  else p.hp -= n;
}
function play(s, p, q, index, l) {
  let card = p.hand[index],
    t = card.type,
    [name, , atk, hp] = CARDS[t];
  let cost = price(s, p, t);
  if (cost > p.mana || !legal(p, q, t, l)) return false;
  p.mana -= cost;
  p.hand.splice(index, 1);
  s.events.push(p.enemy ? "click" : "chime");
  s.move = { t, l, enemy: p.enemy, at: s.time };
  s.note = (p.enemy ? "Rival • " : "You • ") + name + "  /  " + CARDS[t][4];
  if (hp) {
    let swift = t === 2 || t === 14;
    if (perk(s, p, 3)) hp++;
    if (p.enemy && s.stage === 1 && t === 1) hp += 2;
    if (swift && (perk(s, p, 4) || (p.enemy && s.stage === 2))) atk++;
    p.row[l] = { ...card, hp, atk, born: s.time, ready: swift, reborn: false };
    if (t === 0 || t === 5) draw(s, p, t === 5 ? 2 : 1);
    if (t === 4) heal(p, 3);
    if (t === 13)
      p.row.forEach((c, k) => {
        if (c && k !== l) c.atk += p.enemy && s.stage === 6 ? 2 : 1;
      });
  } else {
    if (t === 8) {
      hit(q, l, 4);
      if (perk(s, p, 2)) q.hp -= 2;
    }
    if (t === 9 || t === 15)
      p.row.forEach((c, k) => {
        if (c && (t === 15 || k === l)) {
          c.atk += 2;
          c.hp += 2;
        }
      });
    if (t === 10) {
      heal(p, 6);
      draw(s, p);
    }
    if (t === 11)
      q.row.forEach((c) => {
        if (c) c.hp -= p.enemy && s.stage === 3 ? 3 : 2;
      });
    p.discard.push(card);
    reap(s, q);
  }
  return true;
}
function end(s) {
  let [p, q] = s.players;
  if (p.hp > 0 && q.hp > 0) return false;
  const won = p.hp > 0;
  s.selected = -1;
  s.events.push(won ? "coin" : "boom");
  if (won && s.stage === rivals.length - 1)
    finish(s, true, `Eight seals broken in ${s.rounds} rounds`);
  else if (won) {
    s.phase = "gift";
    s.offer = shuffle(
      s,
      list(gifts.length, (k) => k).filter((k) => !s.perks.includes(k)),
    ).slice(0, 3);
  } else if (--s.lives <= 0)
    finish(
      s,
      false,
      `${s.stage} seals broken • ${rivals[s.stage]} held the table`,
    );
  else s.phase = "retry";
  return true;
}
function attack(s, p, q, l) {
  let c = p.row[l];
  if (!c?.ready) return;
  let target = l;
  if (!q.row[l])
    for (let k of [l - 1, l + 1])
      if ([1, 6].includes(q.row[k]?.type)) {
        target = k;
        break;
      }
  hit(q, target, c.atk);
  if (c.type === 12) heal(p, Math.min(c.atk, 3));
  if (c.type === 7)
    for (let k of [l - 1, l + 1]) if (q.row[k]) q.row[k].hp -= 2;
}
function begin(s) {
  let [p, q] = s.players;
  s.turn++;
  s.rounds++;
  s.phase = "rival";
  s.wait = 0.3;
  s.redraw = 1 + Number(s.perks.includes(6));
  s.selected = -1;
  s.lane = -1;
  for (let a of [p, q]) {
    a.mana = Math.min(9, s.turn + 1) + Number(perk(s, a, 1));
    a.row.forEach((c) => {
      if (c) c.ready = true;
    });
    if (s.turn > 1) draw(s, a, 2);
    if (s.turn > 14) a.hp -= s.turn - 14;
  }
  if (s.stage === 7 && s.turn % 3 === 0)
    q.row.forEach((c) => {
      if (c) c.atk++;
    });
  end(s);
}
function deal(s) {
  s.turn = 0;
  s.move = null;
  s.note = "";
  s.players = [player(s, false), player(s, true)];
  let [p, q] = s.players;
  for (let a of [p, q]) {
    let t = a.enemy ? specials[s.stage] : s.perks.includes(7) ? 13 : 4;
    if (!CARDS[t][3]) t = 1;
    a.hand.unshift({ type: t, id: ++s.id });
    a.mana = 10;
    play(s, a, a === p ? q : p, 0, a.enemy ? 3 : 1);
  }
  for (let a of [p, q]) {
    let t = a.enemy ? 12 : 1;
    a.hand.unshift({ type: t, id: ++s.id });
    a.mana = 3;
    play(s, a, a === p ? q : p, 0, a.enemy ? 1 : 3);
  }
  begin(s);
}
export function create(seed = 23042) {
  let s = {
    seed,
    stage: 0,
    rounds: 0,
    time: 0,
    id: 0,
    events: [],
    perks: [],
    lives: 3,
  };
  deal(s);
  return s;
}
// Evaluate all affordable placements. Guards protect adjacent open lanes; swift can race lethal.
export function best(s, p, q) {
  let out = null,
    score = -Infinity;
  p.hand.forEach(({ type: t }, index) => {
    let cost = price(s, p, t);
    if (cost > p.mana) return;
    for (let l = 0; l < 5; l++) {
      if (!legal(p, q, t, l)) continue;
      let foe = q.row[l],
        ally = p.row[l],
        v = cost + (foe ? foe.atk * 0.75 : 1) + random(s) * 0.7;
      if (t === 8)
        v = q.hp <= 4 && !foe ? 100 : foe ? (foe.hp <= 4 ? foe.atk + 4 : 2) : 1;
      if (t === 9) v = ally.atk + 1;
      if (t === 10) v = p.max - p.hp >= 5 ? 4.5 : 0;
      if (t === 11)
        v = q.row.filter(Boolean).reduce((a, c) => a + (c.hp <= 2 ? 4 : 1), 0);
      if (t === 15) v = p.row.filter(Boolean).length * 2.7;
      if (v > score) {
        out = { index, l };
        score = v;
      }
    }
  });
  return out;
}
export function simulate(s, dt, i) {
  if (s.result) return;
  s.time += dt;
  let [p, q] = s.players;
  if (s.phase === "gift" || s.phase === "retry") {
    let k = choice(i, s.phase === "gift" ? s.offer.length : 1);
    if (k >= 0) {
      if (s.phase === "gift") {
        s.perks.push(s.offer[k]);
        s.stage++;
      }
      deal(s);
    }
    return;
  }
  if (s.phase === "rival") {
    if ((s.wait -= dt) > 0) return;
    let a = best(s, q, p);
    if (a) {
      play(s, q, p, a.index, a.l);
      s.wait = 0.48;
      end(s);
    } else {
      s.phase = "play";
      s.note = "Choose a card • then choose a column";
      s.events.push([440, 0.22, 0.06]);
    }
    return;
  }
  if (s.phase === "clash") {
    if ((s.wait -= dt) > 0) return;
    do {
      s.lane++;
    } while (s.lane < 5 && !p.row[s.lane]?.ready && !q.row[s.lane]?.ready);
    if (s.lane >= 5) {
      if (s.perks.includes(5)) heal(p, 1);
      begin(s);
      return;
    }
    attack(s, p, q, s.lane);
    attack(s, q, p, s.lane);
    reap(s, p);
    reap(s, q);
    s.wait = 0.32;
    s.events.push("hit");
    end(s);
    return;
  }
  let k = choice(i, p.hand.length, "hand");
  if (k >= 0) {
    s.selected = s.selected === k ? -1 : k;
    s.events.push("click");
    s.note = s.selected < 0 ? "Choose a card" : CARDS[p.hand[k].type][4];
  }
  if (i.tap("Mouse2")) s.selected = -1;
  if (i.tap("Space") || i.action === "end") {
    s.phase = "clash";
    s.lane = -1;
    s.wait = 0.08;
    s.selected = -1;
    return;
  }
  if (s.selected < 0) return;
  if ((i.tap("KeyR") || i.action === "cycle") && s.redraw) {
    p.discard.push(...p.hand.splice(s.selected, 1));
    draw(s, p);
    s.selected = -1;
    s.redraw--;
    s.events.push("wind");
    s.note = "Redrawn";
    return;
  }
  let l = list(5, (k) => k).find(
    (k) => i.tap("Key" + "ASDFG"[k]) || i.action === "lane" + k,
  );
  if (l === undefined) return;
  if (!play(s, p, q, s.selected, l)) {
    s.events.push("alert");
    s.note =
      CARDS[p.hand[s.selected].type][1] > p.mana
        ? "Not enough mana"
        : "Choose a valid column";
    return;
  }
  s.selected = -1;
  end(s);
}
