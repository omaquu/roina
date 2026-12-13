import { BaseGame } from "../../core/BaseGame.js";
import * as T from "three";
import { Art, sound, actor } from "../legends/art.js";
import { hud, skill, meter, btn, radar, dot } from "../legends/hud.js";
import { random, dist } from "../legends/math.js";
import {
  create,
  simulate,
  walkable,
  zones,
  bosses,
  colors,
  depth,
  yaw,
  power,
  armor,
  haste,
  xpCap,
} from "./sim.js";
function carve(p, s, n) {
  p.clear();
  const r = random(s.floor),
    stone = [0x675882, 0x535f84, 0x554672, 0x743c4f][n],
    walls = [0x352c4e, 0x25304a, 0x312341, 0x422532][n];
  p.box(0x0d0918, 32, -1.23, 23, 172, 0.2, 150);
  for (let x = -10; x < 77; x++)
    for (let z = -10; z < 56; z++) {
      const a = { x: x + 0.5, z: z + 0.5 };
      if (!walkable(s, a, 0)) continue;
      const shade = new T.Color(stone).multiplyScalar(0.7 + r() * 0.45);
      p.box(shade, a.x, -0.22, a.z, 0.977, 0.43, 0.98, (r() - 0.5) * 0.043);
      if (r() < 0.1)
        p.rock(walls, x + 0.3, 0.018, z + 0.5, 0.17, 0.052, 0.09, r() * 6);
      for (const [dx, dz] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        if (walkable(s, { x: a.x + dx, z: a.z + dz }, 0)) continue;
        const X = a.x + dx * 0.84,
          Z = a.z + dz * 0.84,
          count = dx + dz > 0 ? 2 : 6;
        for (let j = 0; j < count; j++)
          p.box(
            new T.Color(walls).multiplyScalar(0.7 + r() * 0.68),
            X,
            0.235 + j * 0.47,
            Z,
            dx ? 0.66 : 0.99,
            0.456,
            dz ? 0.66 : 0.99,
          );
        p.box(
          stone,
          X,
          count * 0.47 + 0.08,
          Z,
          dx ? 0.87 : 0.99,
          0.18,
          dz ? 0.87 : 0.99,
        );
        if ((x + z) % 4 === 0) {
          const h = count * 0.68;
          p.box(walls, X, h * 0.5, Z, 1, h, 1);
          p.box(stone, X, h - 0.3, Z, 1.17, 0.23, 1.17);
          p.box(stone, X, h, Z, 1.17, 0.15, 1.17);
          if (count === 6)
            p.box(
              0x83255c,
              X - dx * 0.56,
              h - 0.98,
              Z - dz * 0.56,
              dx ? 0.07 : 0.78,
              1.8,
              dz ? 0.07 : 0.78,
            );
        } else if (count === 2 && x % 2 === 0)
          p.disk(0x211c32, X, 1.54, Z, 0.085, 1.29, "cone");
      }
    }
  for (const a of s.rooms) {
    p.origin(a.x, a.z);
    p.disk(walls, 0, 0.002, 0, 3.8, 0.04);
    p.disk(stone, 0, 0.03, 0, 3.39, 0.04);
    for (let j = 0; j < 12; j++) {
      const v = (j * Math.PI) / 6;
      p.box(
        0xc39570,
        Math.sin(v) * 3.62,
        0.038,
        Math.cos(v) * 3.62,
        0.12,
        0.038,
        0.36,
        v,
      );
    }
    if (a.gate) {
      p.ring(0xffc566, 0, 0, 2.52);
      p.ring(0xf9933b, 0, 0, 2.18);
    }
    for (const u of [-1, 1])
      for (const v of [-1, 1]) {
        const x = (a.r - 0.82) * u,
          z = (a.r - 0.82) * v;
        p.shadow(x, z, 1.38);
        p.disk(0x1e1b31, x, 0.68, z, 0.58, 1.36, "cap");
        p.disk(0xa4866d, x, 1.39, z, 0.61, 0.16);
        p.disk(0x483751, x, 1.6, z, 0.74, 0.34);
      }
  }
  p.origin();
  p.end();
}
const hex = (c) => "#" + c.toString(16).padStart(6, "0");
export default class extends BaseGame {
  setup() {
    this.s = create();
    this.world({
      fog: 0x241533,
      density: 0.032,
      sun: 0xe7d5ff,
      power: 1.55,
      fill: 1.14,
    });
    this.p = new Art(this);
    this.p.camera(this.s.h, 12, yaw);
    this.lights = [0xffb749, 0x14ffaa, 0x14ffaa, 0x14ffaa, 0x14ffaa].map(
      (c) => {
        const l = new T.PointLight(c, 16, 10);
        this.scene.add(l);
        return l;
      },
    );
  }
  step(dt, i) {
    sound(this, simulate, dt, i, this.ground(i));
  }
  draw() {
    const { s, p } = this,
      h = s.h,
      n = Math.floor((s.floor - 1) / 3),
      fire = [0x35ffb1, 0x5cbdff, 0xd568ff, 0xff6539][n];
    if (this.stage !== s.floor) {
      this.stage = s.floor;
      carve(p, s, n);
    }
    p.camera(h, s.height, yaw);
    p.begin();
    const torches = [];
    for (const r of s.rooms)
      if (dist(r, h) < 36) {
        for (const u of [-1, 1])
          for (const v of [-1, 1]) {
            const x = r.x + (r.r - 0.82) * u,
              z = r.z + (r.r - 0.82) * v,
              y = 2.31 + 0.12 * Math.sin(s.t * 6 + x);
            p.gem(fire, x, y, z, 0.39, 0.87, s.t, true);
            p.glow(fire, x, y, z, 1.75, true);
            p.glow(fire, x, 0.11, z, 2.6);
            torches.push({ x, z });
            for (let j = 0; j < 4; j++)
              p.gem(
                0xc4fff5,
                x + 0.3 * Math.cos(j + s.t),
                y + ((j * 0.4 + s.t) % 1.3),
                z + 0.34 * Math.sin(j),
                0.052,
                0.13,
                0,
                true,
              );
          }
        if (r.shrine) {
          p.ring(0x48ffac, r.x, r.z, 1.6);
          p.gem(0x65efbd, r.x, 1.54, r.z, 0.53, 0.88, s.t, true);
        }
      }
    torches.sort((a, b) => dist(h, a) - dist(h, b));
    for (const [j, l] of this.lights.entries()) {
      const a = j ? torches[j - 1] : h;
      l.position.set(a.x, j ? 2.45 : 3, a.z);
      l.intensity = j ? 30 + 3 * Math.sin(s.t * 5 + j) : 22;
      if (j) l.color.set(fire);
    }
    actor(p, h, s.t, 0xfff0cc, 1.23, "mage");
    p.ring(s.safe > 0 ? 0x84f2fd : 0xffc554, h.x, h.z, 1.15);
    for (const a of s.foes)
      if (dist(a, h) < s.height * 2.35) {
        const boss = a.kind === "boss",
          elite = a.kind === "keeper",
          caster = a.kind === "seer",
          k = boss ? 2.15 : elite ? 1.39 : caster ? 0.97 : 0.86;
        actor(
          p,
          a,
          s.t,
          a.slow > 0
            ? 0x45ddff
            : boss
              ? 0xaf113a
              : elite
                ? 0xbb2cc5
                : caster
                  ? 0x6844d8
                  : 0x973b95,
          k,
          boss || elite ? "lord" : "fiend",
          elite || boss ? 0xffae51 : 0xcfa0df,
        );
        if (elite || boss) p.ring(elite ? 0xe285ff : 0xff7344, a.x, a.z, k);
        p.bar(a, 2.32 * k, k * 1.6, 0xff4357);
      }
    for (const a of s.warn) {
      p.ring(0xff4432, a.x, a.z, a.r);
      p.ring(0xff8664, a.x, a.z, a.r * (1 - a.left / a.t));
      p.glow(0xfc270a, a.x, 0.12, a.z, a.r);
    }
    for (const a of s.loot) {
      const c = a.slot === -1 ? 0xff3333 : colors[a.rarity];
      p.gem(
        c,
        a.x,
        0.6 + Math.sin(s.t * 3 + a.z) * 0.12,
        a.z,
        0.25,
        0.42,
        s.t,
        true,
      );
      p.glow(c, a.x, 0.34, a.z, 1.3, true);
    }
    p.effects(s);
    p.motes(s, h, 0xffde81);
    p.end();
    if (s.t < this.next && !s.transition) return;
    this.next = s.t + 0.12;
    const boss = s.foes.find((v) => v.kind === "boss");
    let extra = radar(
      88,
      66,
      `<g transform="translate(${-s.rooms.at(-1).x / 2},-22)">` +
        s.edges
          .map(
            ([a, b]) =>
              `<line x1="${s.rooms[a].x}" y1="${s.rooms[a].z}" x2="${s.rooms[b].x}" y2="${s.rooms[b].z}" stroke="#9685a2" stroke-width="3"/>`,
          )
          .join("") +
        s.rooms
          .map(
            (r) =>
              `<rect x="${r.x - 6}" y="${r.z - 6}" width="12" height="12" fill="#54455e"/>` +
              (r.gate
                ? dot(r, "#ffb238", 4)
                : r.shrine
                  ? dot(r, "#39efaf", 3)
                  : ""),
          )
          .join("") +
        s.foes
          .filter((a) => a.kind === "keeper")
          .map((a) => dot(a, "#fa64ff", 3))
          .join("") +
        dot(h, "white", 2.45) +
        "</g>",
    );
    if (s.transition)
      extra += `<div class="panel lgmenu"><b>${bosses[n]} banished · descend to ${s.floor + 1}</b><br>Bind a permanent blessing.<br>${["1 · Ember +5 power", "2 · Oak +9 armor", "3 · Gale +10% haste"].map((l, j) => btn("gift" + j, l, true)).join("")}</div>`;
    hud(
      this,
      "crypt",
      `Ashbearer · Lv ${s.level}`,
      meter(h.hp, h.max, "#ec3644") +
        meter(s.focus, 100, "#356dea", "Focus") +
        [
          "Power " + power(s),
          "Armor " + armor(s),
          "Haste " + Math.round((haste(s) - 1) * 100) + "%",
        ]
          .map(
            (v, j) =>
              `<span style="color:${hex(colors[s.gear[j]?.rarity || 0])}">${v}</span>`,
          )
          .join(" · ") +
        `<br>XP ${s.xp}/${xpCap(s)} · Dust ${s.dust}`,
      `<b>${zones[n]} · ${s.floor}/${depth}</b><br>` +
        (boss
          ? bosses[n] + meter(boss.hp, Math.ceil(boss.max), "#cb3653")
          : `Hunt purple keepers · ${s.seals}/${s.need} seals`),
      skill("q", "Sunburst", s.cd.q) +
        skill("w", "Frost", s.cd.w) +
        skill("e", "Dash", s.cd.e) +
        skill("r", "Flask ×" + s.flasks, s.cd.r) +
        btn("f", "F Temper · 14", s.dust >= 14),
      "WASD / click move · Auto strike · Dodge red rings · Walk over loot to equip or salvage · Gold gate = boss",
      extra,
    );
  }
}
