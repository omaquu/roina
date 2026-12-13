import { BaseGame } from "../../core/BaseGame.js";
import * as T from "three";
import omens from "./omens.webp?inline";
import {
  create,
  simulate,
  CARDS,
  rivals,
  powers,
  gifts,
  legal,
} from "./sim.js";
import {
  box,
  tube,
  gem,
  ring,
  group,
  glowMap,
  glow,
  paint,
  flat,
  lit,
  floor,
  sound,
  hud,
  button,
  pop,
  TAU,
  put,
} from "../carnival/art.js";
import { list, random } from "../carnival/math.js";
const gold = 0xfed38a,
  lane = (k) => (k - 2) * 2.16,
  hand = (k, n) => (k - (n - 1) / 2) * 1.79;
function circle(c, x, y, r, color) {
  c.beginPath();
  c.arc(x, y, r, 0, TAU);
  c.fillStyle = color;
  c.fill();
}
function altar(c, w, h) {
  let rng = { seed: 927 },
    gr = c.createRadialGradient(w / 2, h / 2, 80, w / 2, h / 2, w / 2);
  gr.addColorStop(0, "#54224b");
  gr.addColorStop(0.7, "#210e29");
  gr.addColorStop(1, "#130d1c");
  c.fillStyle = gr;
  c.fillRect(0, 0, w, h);
  for (let j = 0; j < 62000; j++) {
    c.fillStyle = j % 2 ? "#e98ed912" : "#0d061422";
    c.fillRect(random(rng) * w, random(rng) * h, random(rng) * 5, 3);
  }
  c.translate(w / 2, h / 2);
  c.strokeStyle = "#e7ae5e";
  c.lineWidth = 2;
  for (let r of [80, 87, 312, 318, 590, 690, 696, 720, 880, 905]) {
    c.beginPath();
    c.arc(0, 0, r, 0, TAU);
    c.stroke();
  }
  for (let j = 0; j < 120; j++) {
    c.rotate(TAU / 120);
    c.fillStyle = "#f0c581";
    c.fillRect(-1, 696, 2, j % 5 === 0 ? 22 : 8);
    circle(c, 0, 590, j % 5 === 0 ? 6 : 2, "#f8d67f");
    if (j % 10 === 0) {
      c.beginPath();
      c.moveTo(-26, 12);
      c.lineTo(0, 165);
      c.lineTo(26, 12);
      c.stroke();
      c.fillStyle = "#f4bb5e33";
      c.fill();
    }
  }
  for (let j = 0; j < 780; j++)
    circle(
      c,
      random(rng) * w - w / 2,
      random(rng) * h - h / 2,
      random(rng) * 1.7,
      "#f3ca86aa",
    );
}
function face(m, img, a, k) {
  let tex = m.material.map,
    c = tex.image.getContext("2d"),
    [name, cost, atk, hp, text] = CARDS[a.type];
  let grad = c.createLinearGradient(0, 0, 255, 324);
  ["#ffedab", "#a97132", "#ffe499", "#a8672c", "#fbe197"].forEach((v, j) =>
    grad.addColorStop(j / 4, v),
  );
  c.fillStyle = grad;
  c.fillRect(0, 0, 256, 328);
  c.fillStyle = "#180e26";
  c.fillRect(6, 6, 244, 316);
  c.strokeStyle = "#d5a467";
  c.lineWidth = 2;
  c.strokeRect(11, 11, 234, 306);
  if (img.naturalWidth)
    c.drawImage(
      img,
      (a.type % 4) * 224 + 4,
      Math.floor(a.type / 4) * 224 + 4,
      216,
      216,
      13,
      13,
      230,
      224,
    );
  c.textAlign = "center";
  c.textBaseline = "middle";
  c.fillStyle = "#ffedb9";
  c.font = "bold 30px Georgia";
  c.fillText(name, 128, 255, 220);
  c.font = "bold 23px Arial";
  c.fillStyle = "#fff9e3";
  c.fillText(a.ready === false ? "Resting" : text, 128, 294, hp ? 126 : 218);
  function badge(x, y, v, t) {
    circle(c, x, y, 30, "#f8d98c");
    circle(c, x, y, 26, t);
    c.font = "bold 39px Georgia";
    c.fillStyle = "#fffaeb";
    c.fillText(v, x, y + 1);
  }
  badge(32, 32, k !== null ? k : cost, k === null ? "#154e87" : "#614117");
  if (hp) {
    badge(32, 296, a.atk ?? atk, "#155681");
    badge(224, 296, a.hp ?? hp, "#902337");
  }
  tex.needsUpdate = true;
}
export default class Arcana extends BaseGame {
  setup() {
    this.s = create();
    this.world({
      sky: 0x160d22,
      horizon: 0x110e1c,
      fog: 0x130920,
      density: 0.003,
      sun: 0xffe6bd,
      power: 2.1,
      fill: 1.55,
    });
    let p = this.scene,
      brass = lit(0xb48642, { metalness: 0.52 }),
      g = glowMap();
    this.atlas = new Image();
    this.atlas.src = omens;
    this.flames = [];
    floor(p, paint(2048, 2048, altar), 0, -0.04, -0.7, 23, 23);
    box(p, 0x23151b, 0, -0.3, 0, 44, 0.48, 30);
    for (let sign of [-1, 1]) {
      for (let zz of [-3.9, 3.35]) {
        let x = sign * 7.42;
        tube(p, brass, x, 0.04, zz, 1.05, 0.14);
        tube(p, 0x522637, x, 0.115, zz, 0.89, 0.02);
        ring(p, brass, x, 0.13, zz, 0.95, 0.04);
        for (let j = 0; j < 3; j++) {
          let cx = x + Math.sin(j * 2.1) * 0.52,
            z = zz + Math.cos(j * 2.1) * 0.45,
            h = 0.55 + j * 0.46;
          tube(p, 0xffd99a, cx, 0.13 + h / 2, z, 0.24, h);
          let f = group(p, cx, 0.33 + h, z);
          gem(f, flat(0xffed9b), 0, 0, 0, 0.13).scale.y = 2;
          glow(f, g, 0xff8726, 0, 0.05, 0, 2.4);
          this.flames.push(f);
        }
        put(p, new T.PointLight(0xffa252, 2.4, 5), x, 1.75, zz);
      }
      for (let r of [0.48, 0.75, 0.9])
        ring(p, brass, sign * 7.5, 0.15, -0.26, r, 0.042).rotation.x += r * 0.7;
      gem(p, 0xb46eee, sign * 7.5, 0.4, -0.26, 0.39);
    }
    this.slots = list(10, (k) => {
      let x = lane(k % 5),
        z = k < 5 ? 0.8 : -2.48;
      box(p, 0xc99253, x, 0.01, z, 1.94, 0.04, 2.61);
      box(p, 0x351d39, x, 0.04, z, 1.88, 0.04, 2.54);
      ring(p, brass, x, 0.075, z, 0.47, 0.02);
      box(p, brass, x, 0.078, z, 0.38, 0.012, 0.38).rotation.y = Math.PI / 4;
      return box(p, flat(0xffdd85), x, 0.107, z, 1.99, 0.018, 2.65);
    });
    this.cards = list(18, () => {
      let obj = group(p);
      box(obj, brass, 0, 0, 0, 1.87, 0.07, 2.45);
      let img = floor(
        obj,
        paint(256, 328, () => {}),
        0,
        0.041,
        0,
        1.85,
        2.44,
      );
      return { obj, img, key: "" };
    });
    this.view();
  }
  view() {
    let c = this.camera;
    c.fov = 36;
    c.position.set(0, 18, 5.9).multiplyScalar(Math.max(1, 1.33 / c.aspect));
    c.lookAt(0, 0, 0.35);
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
  }
  step(dt, i) {
    let s = this.s,
      pt = this.ground(i, 0.21),
      p = s.players[0],
      act = i.action;
    this.hover = -1;
    if (pt) {
      let k = p.hand.findIndex(
        (a, k) =>
          Math.abs(pt.x - hand(k, p.hand.length)) < 0.89 &&
          pt.z > 2.42 &&
          pt.z < 5.4,
      );
      this.hover = k;
      if (i.tap("Mouse0") && !act) {
        if (k >= 0) act = "hand" + k;
        else if (Math.abs(pt.x) < 5.4 && pt.z > -4.3 && pt.z < 2.35)
          act = "lane" + (Math.round(pt.x / 2.16) + 2);
      }
    }
    simulate(s, dt, { tap: (k) => i.tap(k), action: act });
    sound(this);
  }
  draw() {
    this.view();
    let s = this.s,
      [p, q] = s.players,
      sel = p.hand[s.selected],
      detail = sel || p.hand[this.hover],
      turn = s.phase === "play",
      clash = s.phase === "clash",
      time = s.time;
    this.flames.forEach(
      (f, k) => (f.scale.y = 0.94 + 0.15 * Math.sin(time * 17 + k)),
    );
    let show = (j, a, x, y, z, num, scale = 1, tilt = 0) => {
      let { obj, img } = this.cards[j];
      obj.visible = !!a;
      if (!a) return;
      let key = [
        a.id,
        a.type,
        a.hp,
        a.atk,
        a.ready,
        num,
        this.atlas.naturalWidth,
      ].join(":");
      if (this.cards[j].key !== key) {
        face(img, this.atlas, a, num);
        this.cards[j].key = key;
      }
      obj.position.set(x, y, z);
      obj.rotation.set(0, tilt, 0);
      obj.scale.setScalar(scale);
    };
    this.slots.forEach((o, j) => {
      let l = j % 5,
        a = (j < 5 ? p : q).row[l];
      o.visible =
        turn &&
        !!sel &&
        legal(p, q, sel.type, l) &&
        (CARDS[sel.type][3] ? j < 5 : true);
      let t = a ? Math.max(0, 1 - (time - a.born) * 2.4) : 0,
        kick = clash && l === s.lane ? Math.sin((s.wait / 0.32) * Math.PI) : 0;
      show(
        j,
        a,
        lane(l),
        0.17 + t * 1.1 + kick * 0.35,
        (j < 5 ? 0.8 : -2.48) + (j < 5 ? 1 : -1) * (2.1 * t - 0.56 * kick),
        null,
        1,
        t * 0.3,
      );
    });
    for (let j = 0; j < 7; j++) {
      let chosen = j === s.selected,
        active = chosen || this.hover === j,
        x = hand(j, p.hand.length);
      show(
        10 + j,
        p.hand[j],
        x,
        active ? 0.91 : 0.24,
        3.78 + x * x * 0.008 - (active ? 0.42 : 0),
        null,
        active ? 1.09 : 0.89,
        -x * 0.026,
      );
    }
    let mv = s.move,
      t = mv ? (time - mv.at) * 1.8 : 1;
    show(
      17,
      t < 1 && !CARDS[mv.t][3] ? { type: mv.t } : null,
      lane(mv?.l ?? 0),
      0.9 + Math.sin(t * Math.PI),
      -0.8,
      null,
      1 - t * 0.65,
      t * 0.25,
    );
    let rule = detail ? CARDS[detail.type] : null,
      tip = rule
        ? `${rule[0]} · ${rule[1]} mana · ${rule[4]} — ${rule[3] ? "empty slot" : detail.type === 9 ? "allied unit" : detail.type === 8 ? "enemy or open lane" : "any column"}`
        : s.note;
    this.ui(
      hud(
        "#ffda90",
        `<div class="top pane"><b>SEAL ${s.stage + 1} / 8</b>　${rivals[s.stage]}　<span style="color:#ff9798">♥ ${q.hp}</span>　•　${powers[s.stage]}</div>
 <div class="pane" style="position:absolute;left:1.5%;bottom:4%"><b>YOU　♥ ${p.hp}</b><br><span style="color:#80deff">◆ ${p.mana} mana</span><br>${p.deck.length} in deck<br>${s.lives} lives<br>Guard blocks<br>next lanes</div>
 <div class="mid pane" style="top:38.2%;font-size:.95em;white-space:nowrap">${turn ? tip : clash ? "CLASH　•　Open lanes damage the opposing heart" : "RIVAL　/　" + s.note}</div>
 <div style="position:absolute;right:1.6%;bottom:6%;text-align:right"><b>ROUND ${s.turn}</b><br>${turn ? button("end", "Space · Clash →", true) + "<br>" + button("cycle", `R · Redraw ${s.redraw}`) : ""}</div>
 <div class="mid low pane" style="bottom:.3%;padding:.18em 1em;font-size:.92em">1–7 / Click card　·　A S D F G / Click column　·　Open lanes hit hearts　·　Swift acts now</div>
 ${
   s.phase === "gift"
     ? pop(
         "Seal broken",
         `Choose a blessing for the remaining duels · Next: ${rivals[s.stage + 1]}`,
         s.offer.map((k) => gifts[k]),
       )
     : s.phase === "retry"
       ? pop(
           "The omen fades",
           `${s.lives} lives remain. Your blessings are safe.`,
           ["Deal again"],
         )
       : ""
 }`,
        ".cv{font-family:Georgia,serif;font-size:clamp(11px,1.79vh,18px)}.cv .pane,.cv button{background:#200e24ed;border-color:#bc8b57}.cv button{margin-top:.4em}",
      ),
    );
  }
}
