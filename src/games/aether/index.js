import { BaseGame } from "../../core/BaseGame.js";
import * as T from "three";
import { Art, actor, tree, flowers, sound } from "../legends/art.js";
import { hud, btn, skill, meter, radar, dot } from "../legends/hud.js";
import { random, dist } from "../legends/math.js";
import {
  create,
  simulate,
  hero,
  towers,
  threshold,
  stages,
  laneZ,
  cost,
  yaw,
} from "./sim.js";
function meadow(p, n) {
  p.clear();
  const r = random(728 + n),
    autumn = n === 1,
    grass = [0x639a50, 0x939345, 0x91bdc3, 0x435969][n],
    path = [0xd5ad7f, 0xdb9862, 0xd3dce7, 0xa599b1][n];
  p.box(grass, 0, -0.23, 0, 180, 0.36, 150);
  for (let x = -47; x <= 47; x++)
    for (let z = -26; z <= 26; z++) {
      const d = Math.min(Math.abs(z), Math.abs(Math.abs(z) - laneZ(x, 1)));
      if (d < 3.6 || (Math.abs(x) > 39 && Math.abs(z) < 7)) {
        const col = new T.Color(path).multiplyScalar(0.78 + r() * 0.35);
        p.box(
          col,
          x + (z % 2) * 0.14,
          -0.044,
          z,
          0.979,
          0.1,
          0.97,
          (r() - 0.5) * 0.045,
        );
        if (d > 2.95 && x % 3 === 0) p.gem(0xffcd75, x, 0.04, z, 0.2, 0.04);
      } else if (r() < 0.1)
        flowers(p, x, z, r, r() < 0.5 ? 0xffbe61 : 0xc69aff);
    }
  for (let j = 0; j < 1750; j++) {
    const x = r() * 128 - 64,
      z = r() * 82 - 41,
      d = Math.min(Math.abs(z), Math.abs(Math.abs(z) - laneZ(x, 1)));
    if (Math.abs(x) < 50 && Math.abs(z) < 29 && d < 5) continue;
    const out = Math.abs(x) > 49 || Math.abs(z) > 27;
    if (out || r() < 0.23)
      tree(p, x, z, (out ? 1.1 : 0.48) + r() * 0.67, r, autumn);
    else
      p.rock(
        r() < 0.5 ? 0x427754 : 0x68834c,
        x,
        0.28,
        z,
        0.5 + r(),
        0.38 + r() * 0.47,
        0.7,
      );
    if (n === 2) p.rock(0xe0f3ff, x, 0.75, z, 0.8, 0.36, 0.78);
  }
  for (const sign of [-1, 1])
    for (const x of [38, 22, 6])
      for (const z of [-4, 4]) {
        p.origin(sign * x, z);
        p.shadow(0, 0, 1.3);
        p.disk(0xd0bb94, 0, 0.4, 0, 0.45, 0.8, "cap");
        p.disk(0xd6ac53, 0, 1.95, 0, 0.066, 3.4);
        p.gem(0xffda73, 0, 3.7, 0, 0.17, 0.29);
        p.box(sign < 0 ? 0x2165c7 : 0xba293b, 0.56, 2.77, 0, 1.1, 1.4, 0.08);
        p.gem(0xffcd6c, 0.55, 2.77, 0.06, 0.22, 0.35);
      }
  p.origin();
  p.end();
}
function monument(p, a, t) {
  const core = a.kind === "core",
    c = a.side < 0 ? 0x11dfed : 0xff3446,
    gold = 0xf4b954,
    ivory = 0xffe6bc;
  p.origin(a.x, a.z, 0, core ? 1.45 : 0.88);
  p.shadow(0, 0, 2.8);
  for (let j = 0; j < 4; j++)
    p.disk(
      j === 2 ? gold : ivory,
      0,
      0.15 + j * 0.25,
      0,
      1.96 - j * 0.18,
      0.28,
    );
  p.disk(0x465373, 0, 1.4, 0, 1.1, 0.84, "cap");
  p.disk(gold, 0, 1.82, 0, 1.34, 0.19);
  p.disk(c, 0, 1.94, 0, 1.13, 0.1, "disk", true);
  for (let j = 0; j < 6; j++) {
    const v = (j * Math.PI) / 3,
      x = Math.sin(v) * 1.2,
      z = Math.cos(v) * 1.2;
    p.box(ivory, x, 1.47, z, 0.33, 1.17, 0.37, v);
    p.gem(gold, x, 2.18, z, 0.23, 0.47);
    if (core)
      p.gem(
        c,
        Math.sin(v + t) * 1.54,
        3.3 + Math.sin(v + t) * 0.36,
        Math.cos(v + t) * 1.54,
        0.18,
        0.4,
        t,
        true,
      );
  }
  p.gem(c, 0, 3.48 + Math.sin(t * 2) * 0.15, 0, 1, 1.45, t * 0.7);
  p.glow(c, 0, 3.5, 0, 2.05, true);
  p.ring(c, 0, 0, 1.19, 2.44);
  p.origin();
  p.bar(a, core ? 7.4 : 4.7, 3, c);
}
export default class extends BaseGame {
  setup() {
    this.s = create();
    this.world({
      fog: 0x9bdcd0,
      density: 0.011,
      sun: 0xffebc3,
      power: 2.55,
      fill: 1.55,
    });
    this.p = new Art(this);
    this.p.camera(hero(this.s), 14, yaw);
  }
  step(dt, i) {
    sound(this, simulate, dt, i, this.ground(i));
  }
  draw() {
    const { s, p } = this,
      h = hero(s);
    if (this.stage !== s.stage) {
      this.stage = s.stage;
      meadow(p, s.stage);
    }
    p.camera(h, s.height, yaw);
    p.begin();
    for (const a of s.units) {
      if (a.hp <= 0 || dist(h, a) > s.height * 2.7) continue;
      if (a.fixed) {
        monument(p, a, s.t);
        continue;
      }
      const friendly = a.side < 0,
        c = friendly ? 0x55ecff : 0xff5151,
        k =
          a === h
            ? 1.27
            : a.kind === "captain"
              ? 1.26
              : a.kind === "giant"
                ? 1
                : 0.69;
      actor(
        p,
        a,
        s.t,
        friendly ? (a === h ? 0x1751c4 : 0x167da7) : 0xbd2146,
        k,
        a === h || a.kind === "spark"
          ? "mage"
          : a.kind === "captain"
            ? "lord"
            : "guard",
        friendly ? 0xffce68 : 0xff9157,
      );
      if (a === h || a.id === s.target) p.ring(c, a.x, a.z, 1.04);
      if (a.stun > 0) p.gem(0xcf8aff, a.x, k * 2.5, a.z, 0.15, 0.22, s.t, true);
      if (a === h && s.ward > 0) p.ring(0xa6ff83, h.x, h.z, 1.36, 0.63);
      p.bar(a, 2.14 * k, k * 1.6, c);
    }
    p.effects(s);
    p.motes(s, h, 0xfffcbd);
    p.end();
    if (this.next > s.t && !s.transition) return;
    this.next = s.t + 0.1;
    const n = towers(s, 1),
      base = s.units.find((a) => a.kind === "core" && a.side === 1),
      home = s.units.find((a) => a.kind === "core" && a.side < 0);
    let extra = radar(
      104,
      62,
      `<path d="M-44 0 L-27 -22 H27 L44 0 L27 22 H-27 Z M-44 0 H44" stroke="#9b9574" stroke-width="3" fill="none"/>` +
        s.units
          .map((a) =>
            dot(
              a,
              a === h ? "white" : a.side < 0 ? "#29f7ff" : "#ff5656",
              a === h ? 2.8 : a.fixed ? 2 : 0.8,
            ),
          )
          .join(""),
    );
    if (s.transition)
      extra += `<div class="panel lgmenu"><b>${stages[s.stage]} liberated</b><br>Carry one heirloom into ${stages[s.stage + 1]}. Levels and amber reset.<br>${["1 · Sunstaff +6 power", "2 · Gilded robe +65 HP", "3 · Eclipse −2s Nova"].map((l, j) => btn("relic" + j, l, true)).join("")}</div>`;
    hud(
      this,
      "aether",
      `Luma · Lv ${s.level}`,
      meter(h.hp, h.max) +
        meter(s.xp, threshold(s), "#248eff", "XP") +
        `<b>◆ ${s.gold}</b> amber · Wave ${s.wave} in ${Math.ceil(s.waveT)}s`,
      `<b>${s.stage + 1}/4 · ${stages[s.stage]}</b> &nbsp; ${n ? `Break ${n} red spires` : "Destroy the Ancient"}<br>Home ${Math.ceil(home.hp)} · Ancient ${Math.ceil(base.hp)}`,
      h.hp <= 0
        ? "Return in " + Math.ceil(s.dead) + "s"
        : skill("q", "Burst", s.cd.q) +
            skill("w", "Mend", s.cd.w) +
            skill("e", "Nova", s.cd.e) +
            skill("r", "Recall", s.cd.r) +
            "<br>" +
            ["Power", "Life", "Waves"]
              .map((a, j) =>
                btn(
                  "buy" + j,
                  `${j + 1} ${a} · ${cost(s, j)}`,
                  s.gold >= cost(s, j),
                ),
              )
              .join(""),
      "Click move / focus · WASD move · Q at cursor · X heal + shield · Escort waves east · Wheel zoom",
      extra,
    );
  }
}
