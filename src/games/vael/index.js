import { BaseGame } from "../../core/BaseGame.js";
import * as T from "three";
import { Art, sound, actor, tree, flowers } from "../legends/art.js";
import { hud, btn, meter, pin } from "../legends/hud.js";
import { random, dist, pos } from "../legends/math.js";
import {
  create,
  simulate,
  yaw,
  npc,
  chapters,
  nodes,
  roads,
  roles,
  specials,
  damage,
  defense,
  nameOf,
  accessible,
  spot,
  line,
} from "./sim.js";
const blue = 0x2151ae,
  oak = 0x6a3728,
  roof = 0xbb3928,
  ivory = 0xffe6be,
  gold = 0xfbbc51;
const party = [blue, 0xa53d27, 0x378354];
function cottage(p, x, z, a, k, c) {
  p.origin(x, z, a, k);
  p.shadow(0, 0, 4.6, 3.8);
  p.box(ivory, 0, 1.86, 0, 4.8, 3.74, 4.4);
  p.box(oak, 0, 0.37, 0, 4.94, 0.74, 4.45);
  for (const h of [1.08, 2.38, 3.66]) p.box(oak, 0, h, 0, 5.08, 0.14, 4.55);
  for (let j = -2; j <= 2; j++)
    p.box(oak, j * 1.17, 1.78, 2.25, 0.15, 3.88, 0.18);
  p.box(oak, 0, 1.15, 2.31, 1.31, 2.3, 0.22);
  p.box(0x9d5030, 0, 1.1, 2.43, 0.95, 2.18, 0.15);
  p.rock(gold, 0.33, 1.16, 2.53, 0.1);
  for (const d of [-1, 1]) {
    const u = d * 1.73;
    p.box(0x48212a, u, 1.8, 2.29, 1, 1.27, 0.1);
    p.box(0xffcb71, u, 1.8, 2.36, 0.77, 0.99, 0.1, 0, 0, 0, true);
    p.box(oak, u, 1.8, 2.42, 0.09, 1, 0.08);
    p.box(oak, u, 1.8, 2.43, 0.97, 0.086, 0.08);
    p.box(oak, u, 1.13, 2.54, 1.13, 0.24, 0.39);
    for (let j = -1; j < 2; j++)
      p.rock(j ? 0xfc5773 : 0xffe489, u + j * 0.3, 1.39, 2.54, 0.18);
    p.box(oak, 1.13 * d, 4.42, 2.26, 0.15, 3.08, 0.2, 0, 0, d * 0.92);
    for (let j = 0; j < 7; j++)
      p.box(
        j % 2 ? c : new T.Color(c).multiplyScalar(0.87),
        d * (0.19 + j * 0.41),
        5.58 - j * 0.3,
        0,
        0.63,
        0.24,
        5.5,
        0,
        0,
        -d * 0.61,
      );
  }
  p.box(ivory, 0, 3.82, 0, 3.41, 1.23, 4.3);
  p.box(oak, 0, 4.68, 0, 0.21, 1.92, 4.77);
  p.box(c, 0, 5.86, 0, 0.45, 0.36, 5.75);
  p.box(0x955445, 1, 5.35, -1, 0.76, 2.2, 0.68);
  p.box(0xb56d57, 1, 6.42, -1, 0.93, 0.29, 0.88);
  p.origin();
}
function square(p) {
  const r = random(555);
  p.box(0x9ca74e, 0, -0.26, 0, 90, 0.5, 90);
  for (let x = -13; x <= 13; x++)
    for (let z = -10; z <= 11; z++)
      if (Math.hypot(x, z) < 8.7 || Math.abs(x) < 2.6 || Math.abs(z) < 2.6)
        p.box(
          new T.Color(0xdcb98a).multiplyScalar(0.79 + 0.37 * r()),
          x + (z % 2) * 0.29,
          -0.06,
          z,
          0.977,
          0.17,
          0.97,
        );
  for (const [x, z, a, k] of [
    [-7, -7, 0.42, 1.22],
    [0.2, -9, 0, 1.44],
    [8, -7, -0.6, 1.21],
    [-12, 0, 1.29, 1.26],
    [12, 1, -1.31, 1.3],
  ])
    cottage(p, x, z, a, k, roof);
  for (let j = 0; j < 145; j++) {
    const x = r() * 48 - 24,
      z = r() * 39 - 21;
    if ((Math.abs(x) > 14 || Math.abs(z) > 11) && Math.abs(x) > 2.6)
      tree(p, x, z, 1.2 + r() * 1.1, r, true);
  }
  for (const x of [-9, 9])
    for (const z of [-3, 5]) tree(p, x, z, 1.52, r, true);
  for (let j = 0; j < 110; j++) {
    const v = r() * 6.28,
      d = 7.6 + r() * 3;
    flowers(
      p,
      Math.cos(v) * d,
      Math.sin(v) * d,
      r,
      j % 2 ? 0xf05771 : 0xffdf88,
    );
  }
  for (const d of [-1, 1]) {
    for (let j = 0; j < 6; j++)
      p.box(oak, d * (3.74 + j * 1.13), 0.54, 7, 0.21, 1.19, 0.21);
    for (const y of [0.42, 0.91]) p.box(oak, d * 6.53, y, 7, 5.93, 0.16, 0.12);
    p.disk(oak, d * 4.29, 1.81, -4.75, 0.095, 3.6);
    p.box(blue, d * 4.29, 2.89, -4.75, 0.86, 1.5, 0.1);
    p.gem(gold, d * 4.29, 2.9, -4.68, 0.22, 0.46);
  }
  p.shadow(0, 0, 2.72);
  p.disk(0xae8e75, 0, 0.25, 0, 1.95, 0.49);
  p.disk(ivory, 0, 0.56, 0, 1.91, 0.24);
  p.disk(0x23b7db, 0, 0.71, 0, 1.65, 0.08);
  p.disk(ivory, 0, 1.3, 0, 0.49, 1.34, "cap");
  p.disk(gold, 0, 1.98, 0, 0.88, 0.18);
  p.gem(ivory, 0, 2.44, 0, 0.37, 0.61);
  for (let j = 0; j < 16; j++) {
    const v = (j * Math.PI) / 8;
    p.box(
      ivory,
      Math.sin(v) * 1.84,
      0.68,
      Math.cos(v) * 1.84,
      0.66,
      0.33,
      0.31,
      v,
    );
  }
}
function landscape(p, s) {
  const r = random(527 + s.chapter),
    map = s.mode === "map",
    ground = [0x8caa58, 0xb6b35f, 0xaaceda, 0xae6d4f, 0x9084bf, 0x705877][
      s.chapter
    ];
  p.box(ground, 0, -0.21, 0, 115, 0.4, 92);
  if (map) {
    p.box(0x3aa6bd, 0, -0.12, 0, 40, 0.26, 35);
    for (let j = 0; j < 205; j++) {
      const x = r() * 42 - 21,
        z = r() * 22 - 11;
      if (Math.hypot(x * 0.67, z) > 10.4) {
        p.box(0x92e4e6, x, 0.07, z, 0.53 + r(), 0.035, 0.13);
        continue;
      }
      p.disk(ground, x, -0.06, z, 1.4 + r() * 2, 0.24, "cap");
    }
    for (const [a, b] of roads) {
      const A = nodes[a],
        B = nodes[b],
        v = Math.atan2(B.x - A.x, B.z - A.z);
      for (let j = 0; j <= 12; j++)
        p.box(
          0xe4c18b,
          A.x + ((B.x - A.x) * j) / 12,
          0.084,
          A.z + ((B.z - A.z) * j) / 12,
          0.46,
          0.052,
          0.39,
          v,
        );
    }
    for (const [j, a] of nodes.entries()) {
      p.disk(0x685563, a.x, 0.12, a.z, 1.65, 0.2);
      p.disk(0xebbd68, a.x, 0.23, a.z, 1.48, 0.13);
      if (!j) cottage(p, a.x, a.z, 0, 0.42, roof);
      else if (j === 5 || j === 4) {
        for (const x of [-0.68, 0, 0.68]) {
          const k = x ? 1 : 1.55;
          p.disk(0x75647f, a.x + x, k, a.z, 0.46, k * 2);
          p.disk(0x992f55, a.x + x, k * 2 + 0.37, a.z, 0.56, 0.97, "cone");
        }
      } else p.gem(j === 3 ? 0xff936a : 0xa9ffff, a.x, 1.16, a.z, 0.83, 1.11);
    }
  } else {
    p.disk(new T.Color(ground).multiplyScalar(0.82), 0, -0.08, 0, 7.5, 0.19);
    p.disk(ground, 0, 0.01, 0, 6.95, 0.08);
    for (let j = 0; j < 24; j++) {
      const v = (j * Math.PI) / 12;
      p.box(
        ivory,
        Math.sin(v) * 7.16,
        0.06,
        Math.cos(v) * 7.16,
        0.56,
        0.13,
        0.31,
        v,
      );
    }
    for (let j = 0; j < 130; j++) {
      const x = r() * 32 - 16,
        z = r() * 30 - 15;
      if (Math.hypot(x, z) > 8.1) flowers(p, x, z, r, 0xffd762);
    }
  }
  for (let j = 0; j < 270; j++) {
    const x = r() * 44 - 22,
      z = r() * 34 - 17;
    if (map) {
      if (Math.abs(z) < 5.5 || Math.abs(z) > 9 || Math.abs(x) > 14) continue;
    } else if (Math.hypot(x, z) < 10 || (z > 4 && Math.abs(x) < 10)) continue;
    if (j % 4 === 0) p.disk(0x756e77, x, 1, z, 1.7, 3.7, "cone");
    else
      tree(p, x, z, map ? 0.38 + r() * 0.3 : 1.1 + r(), r, s.chapter % 2 === 0);
  }
}
const close = btn("close", "X · Back");
function overlay(s) {
  const c = chapters[s.chapter],
    j = s.talk;
  let text = "";
  if (s.panel === "talk") {
    const options = !j
      ? s.cleared.includes(5)
        ? btn("turn", "Report victory", true)
        : !s.accepted
          ? btn("accept", "Take the quest", true)
          : ""
      : j === 1
        ? (!s.side
            ? btn("side", "Promise to help", true)
            : s.cleared.includes(3) && !s.paid
              ? btn("claim", "Claim bounty", true)
              : "") + btn("rest", "Rest · free")
        : btn("buy0", "Sigil · " + (55 + 12 * s.chapter)) +
          btn("buy1", "Cloak · " + (55 + 12 * s.chapter)) +
          btn("buy2", "Tonic · 18");
    text = `<b>${npc[j].name}</b><br>${line(s, j)}<br>${options}`;
  } else if (s.panel === "reward") {
    const v = s.reward;
    text = `<b>${nameOf(s, s.node)} · victory</b><br>+${31 + s.node * 5} crowns · +${s.node === 5 ? 83 : 49} XP · ${v.name} +${v.value}${s.node === 2 ? " · 2 tonics" : ""}<br>Party recovers 29% life. ${s.node === 5 ? "Return to Orrin for your reward." : ""}<br>${btn("bag", "Equip loot", true)}`;
  } else if (s.panel === "bag") {
    const v = s.party[s.recipient];
    text =
      `<b>Pack · ${s.coins} crowns · ${s.potions} tonics</b><br>${s.party.map((a, j) => btn("who" + j, a.name, j === s.recipient)).join("")}<br>${roles[v.j]} · Power ${damage(s, v)} · Armor ${defense(v)}<br>Wearing: ${v.gear.map((a) => (a ? a.name + " +" + a.value : "—")).join(" / ")}<br>` +
      s.bag
        .map((a) =>
          btn(
            "fit" + a.id,
            a.name + " +" + a.value,
            a.value > (v.gear[a.slot]?.value || 0),
          ),
        )
        .join("") +
      "<br>Equip any item. At 12 spare items the weakest sells for 18.<br>";
  } else if (s.panel === "log")
    text = `<b>${c[0]}</b><br>${c[7]}<br>${
      s.accepted
        ? c
            .slice(1, 6)
            .map((v, j) => (s.cleared.includes(j + 1) ? "✓ " : "◇ ") + v)
            .join(" · ")
        : "Speak with Elder Orrin."
    }<br><b>A place at the hearth</b><br>${s.paid ? "Reunited" : s.side ? "Clear " + c[3] + " and return to Nell." : "Speak with Nell at the inn."}<br>`;
  return text ? `<div class="panel lgmenu">${text}${close}</div>` : "";
}
export default class extends BaseGame {
  setup() {
    this.s = create();
    this.world({
      fog: 0xffc690,
      density: 0.011,
      sun: 0xffe2ad,
      power: 2.8,
      fill: 1.63,
    });
    this.p = new Art(this);
    this.p.camera(pos(0, 0), 12, yaw, 0.74);
  }
  step(dt, i) {
    sound(this, simulate, dt, i, this.ground(i));
  }
  draw() {
    const { s, p } = this,
      town = s.mode === "town",
      map = s.mode === "map",
      fight = s.mode === "battle",
      c = chapters[s.chapter];
    const id = s.mode + s.chapter;
    if (id !== this.id) {
      p.clear();
      if (town) square(p);
      else landscape(p, s);
      p.end();
      this.id = id;
    }
    const height = Math.max(
      map ? 18 : town ? 11.8 : 11.2,
      (map ? 27 : 16) / this.camera.aspect,
    );
    p.camera(
      pos(0, town ? 0 : 1),
      height,
      map ? 0.06 : town ? yaw : 0.12,
      map ? 1.13 : 0.77,
    );
    p.begin();
    let extra = "",
      controls = "",
      hints = "",
      goal = "";
    if (town) {
      actor(p, s.hero, s.t, blue, 1.13, "wizard");
      for (const [j, a] of npc.entries()) {
        actor(
          p,
          { ...a, angle: Math.atan2(s.hero.x - a.x, s.hero.z - a.z) },
          s.t,
          [0x4c4875, 0xbc4053, 0x379369][j],
          1.09,
          "folk",
        );
        p.gem(
          0xffdf44,
          a.x,
          2.46 + Math.sin(s.t * 3) * 0.1,
          a.z,
          0.21,
          0.38,
          s.t,
          true,
        );
        extra += pin(this, a, 3, btn("npc" + j, j + 1 + " · " + a.name));
      }
      for (let j = 0; j < 45; j++) {
        const v = (j % 5) * Math.PI * 0.4,
          q = (s.t + j * 0.137) % 1;
        p.gem(
          0x88faff,
          Math.sin(v) * q * 1.44,
          2.1 + 0.6 * q - 2 * q * q,
          Math.cos(v) * q * 1.44,
          0.05,
          0.083,
          0,
          true,
        );
      }
      goal = !s.accepted
        ? "Speak with Elder Orrin"
        : s.cleared.includes(5)
          ? "Report to Elder Orrin"
          : "Travel to " + c[5];
      hints =
        "WASD / click walk · E talk nearby · 1–3 visit villagers · X back";
    } else if (map) {
      for (const [j, a] of nodes.entries()) {
        const done = s.cleared.includes(j),
          open = accessible(s, j);
        p.ring(
          done ? 0x83ffbb : open ? 0xffcd46 : 0x735868,
          a.x,
          a.z,
          1.74,
          0.19,
        );
        extra += pin(
          this,
          a,
          j === 5 ? 3.7 : 2.58,
          open
            ? btn("go" + j, (done ? "✓ " : "") + j + " " + nameOf(s, j), !done)
            : "◇ " + nameOf(s, j),
        );
      }
      const from = nodes[s.node],
        to = nodes[s.travel?.[0]] || from;
      actor(
        p,
        {
          x: from.x + (to.x - from.x) * s.clock,
          z: from.z + (to.z - from.z) * s.clock + 1.6,
          angle: 1.7,
          walk: s.t * 3,
          moving: !!s.travel,
        },
        s.t,
        blue,
        0.96,
        "wizard",
      );
      goal = s.cleared.includes(5)
        ? "Return to Vael · speak with Orrin"
        : "Reach " + c[5] + " · defeat " + c[6];
      hints =
        "Select a linked destination · 0–5 travel · G return to town · X back";
    } else {
      for (const a of s.party)
        if (a.hp) {
          const pt = spot(a.j, true);
          actor(
            p,
            { ...pt, x: pt.x + a.hit * 2, angle: 1.55 },
            s.t,
            party[a.j],
            1.2,
            ["wizard", "guard", "mage"][a.j],
          );
          if (a.j === s.turn || a.guard)
            p.ring(a.guard ? 0x59dfff : 0xffd74c, pt.x, pt.z, 1.24);
        }
      for (const a of s.enemies)
        if (a.hp) {
          const pt = spot(a.j, false),
            k = a.boss ? 1.64 : 1.07;
          actor(
            p,
            { ...pt, x: pt.x - a.hit * 2, angle: -1.6 },
            s.t,
            a.boss ? 0x942143 : a.healer ? 0x257254 : 0x753aa4,
            k,
            a.boss ? "lord" : "fiend",
          );
          if (s.pick === a.j) p.ring(0xff613e, pt.x, pt.z, 1.33);
          p.bar(pt, 2.35 * k, 2.24, 0xff5b53);
          extra += pin(
            this,
            { x: pt.x + 2.5, z: pt.z },
            1.3,
            btn(
              "pick" + a.j,
              `${a.name} · ${a.hp}<br>${a.stun ? "Stunned" : a.intent + (a.intent === "storm" ? " · all" : a.intent === "mend" ? "" : " → " + s.party[a.target].name)}`,
              a.j === s.pick,
            ),
          );
        }
      const a = s.party[s.turn];
      goal = `${nameOf(s, s.node)} · Round ${s.round}<br>${a ? a.name + " · " + roles[a.j] : "Enemy turn"}`;
      controls = a
        ? btn("strike", "1 Strike +1") +
          btn("art", "2 " + specials[a.j] + " −3", a.mp >= 3) +
          btn("guard", "3 Guard +2") +
          btn("potion", "4 Tonic ×" + s.potions) +
          btn("next", "T Target")
        : "Enemies act";
      hints =
        "Choose a target · Guard reduces damage and heals · Tonics revive the party";
    }
    p.effects(s);
    p.motes(s, pos(0, 0), 0xffec94);
    p.end();
    if (!fight)
      controls =
        btn("map", map ? "G Town" : "G Roads", s.accepted) +
        btn("bag", "I Pack") +
        btn("log", "J Journal");
    if (s.panel) {
      extra = overlay(s);
      controls = "";
      hints = "X · Back";
    }
    hud(
      this,
      "vael",
      `Vael · Party Lv ${s.level}`,
      s.party
        .map(
          (a) =>
            `${a.name} <b>${"◆".repeat(a.mp)}${"◇".repeat(6 - a.mp)}</b>` +
            meter(a.hp, a.max),
        )
        .join("") + `XP ${s.xp}/100 · ${s.coins} crowns`,
      `<b>${s.chapter + 1}/6 · ${c[0]}</b><br>${goal}`,
      controls,
      hints,
      extra,
    );
  }
}
