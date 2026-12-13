import { BaseGame } from "../../core/BaseGame.js";
import * as T from "three";
import { create, simulate, mods, teams, rounds, R, Z, goal } from "./sim.js";
import {
  TAU,
  group,
  box,
  tube,
  gem,
  mesh,
  put,
  ring,
  batch,
  flat,
  lit,
  paint,
  floor,
  glowMap,
  glow,
  sound,
  hud,
  pop,
} from "../carnival/art.js";
import { list, random } from "../carnival/math.js";
const blue = 0x44faff,
  coral = 0xff4c67,
  navy = 0x101c41,
  gold = 0xffdc5d;
function ice(c, w, h) {
  let rng = { seed: 423 },
    rand = () => random(rng);
  let g = c.createLinearGradient(0, 0, w, h);
  g.addColorStop(0, "#2272b6");
  g.addColorStop(0.52, "#3369aa");
  g.addColorStop(1, "#465596");
  c.fillStyle = g;
  c.fillRect(0, 0, w, h);
  for (let x = 0; x < w; x += 120)
    for (let y = 0; y < h; y += 120) {
      c.fillStyle = (x + y) % 240 ? "#0c294421" : "#b0effb13";
      c.fillRect(x, y, 120, 120);
    }
  c.lineWidth = 7;
  c.strokeStyle = "#c2fbfa";
  c.setLineDash([33, 21]);
  c.beginPath();
  c.moveTo(w / 2, 0);
  c.lineTo(w / 2, h);
  c.stroke();
  c.setLineDash([]);
  function circ(x, y, r) {
    c.beginPath();
    c.arc(x, y, r, 0, TAU);
    c.stroke();
  }
  circ(w / 2, h / 2, 206);
  c.save();
  c.translate(w / 2, h / 2);
  c.fillStyle = "#ceeaff5a";
  c.beginPath();
  for (let i = 0; i < 16; i++) {
    let t = (i * TAU) / 16,
      r = i % 2 ? 48 : 160;
    c.lineTo(Math.cos(t) * r, Math.sin(t) * r);
  }
  c.fill();
  c.restore();
  for (let k of [-1, 1]) {
    c.strokeStyle = k < 0 ? "#62ffff" : "#ff919a";
    circ(w / 2 + k * w * 0.5, h / 2, 264);
    c.globalAlpha = 0.54;
    c.fillStyle = c.strokeStyle;
    c.fillRect(w / 2 + k * 534, 0, 9, h);
    for (let z of [292, h - 292]) {
      circ(w / 2 + k * 713, z, 97);
      circ(w / 2 + k * 713, z, 16);
    }
    c.globalAlpha = 1;
    for (let j = 0; j < 20; j++) {
      c.fillStyle = "#eaffff1a";
      c.fillRect(
        w / 2 + (k * rand() * w) / 2,
        rand() * h,
        rand() * 9,
        rand() * 300,
      );
    }
  }
  c.lineWidth = 1.3;
  c.strokeStyle = "#e6ffff22";
  for (let j = 0; j < 5500; j++) {
    let x = rand() * w,
      y = rand() * h;
    c.beginPath();
    c.moveTo(x, y);
    c.lineTo(x + rand() * 200 - 100, y + rand() * 80 - 40);
    c.stroke();
  }
}
function arena(g) {
  let p = g.scene;
  floor(p, paint(2160, 1200, ice), 0, 0.005, 0, R * 2, Z * 2);
  box(p, navy, 0, -0.55, 0, 100, 1, 80);
  let { add, build } = batch(p),
    rng = { seed: 9 },
    rand = () => random(rng),
    fans = batch(g.crowd);
  for (let sign of [-1, 1]) {
    let edge = sign < 0 ? blue : coral;
    for (let k of [-1, 1]) {
      add("box", 0x223653, R * sign, 0.38, k * 6.79, 0.25, 0.8, 6.52);
      add("boxLight", edge, R * sign, 0.79, k * 6.79, 0.26, 0.09, 6.52);
      add("boxLight", edge, R * sign, 1, k * goal, 0.19, 2, 0.19);
      add("boxLight", edge, sign * (R + 1), 1.96, k * goal, 2, 0.16, 0.16);
      for (let j = 0; j < 8; j++)
        add(
          "boxLight",
          edge,
          sign * (R + 1),
          j * 0.25,
          k * goal,
          2,
          0.028,
          0.028,
        );
    }
    for (let j = 0; j < 20; j++) {
      let z = -goal + (2 * goal * j) / 19;
      add("boxLight", edge, sign * (R + 2), 1, z, 0.028, 2, 0.028);
      add("boxLight", edge, sign * (R + 1), 2, z, 2, 0.028, 0.028);
    }
    for (let j = 0; j < 9; j++)
      add("boxLight", edge, sign * (R + 2), j * 0.25, 0, 0.03, 0.03, 2 * goal);
    add("boxLight", edge, sign * R, 2, 0, 0.19, 0.19, 2 * goal);
    glow(p, g.glow, edge, sign * R, 1.3, 0, 9, 0.42);
    put(p, new T.PointLight(edge, 39, 9), 16 * sign, 3, 0);
    add("box", 0x253c62, 0, 0.42, Z * sign, R * 2, 0.84, 0.29);
    for (let j = -9; j < 9; j++) {
      add(
        "boxLight",
        j < 0 ? blue : coral,
        j * 2 + 1,
        0.75,
        Z * sign,
        1.8,
        0.12,
        0.33,
      );
      if (j % 3 === 0)
        add("boxLight", 0xf3ffff, j * 2 + 1, 0.36, Z * sign, 1.45, 0.09, 0.33);
    }
    for (let side of [0, 1])
      for (let row = 0; row < 8; row++) {
        let span = side ? Z : R,
          off = sign * ((side ? R + 2 : Z) + 1.2 + row * 0.88),
          height = 0.38 + row * 0.46;
        add(
          "box",
          0x182548,
          side ? off : 0,
          height - 0.56,
          side ? 0 : off,
          side ? 0.9 : span * 2 + 5,
          1.08,
          side ? span * 2 : 0.9,
        );
        for (let j = -span - 1; j < span + 1; j += 0.66) {
          let x = side ? off : j,
            z = side ? j : off,
            h = height + rand() * 0.41,
            c =
              rand() < 0.42
                ? x < 0
                  ? 0x167ed9
                  : 0xe32a65
                : [0x252966, 0x73719c, 0x5ba5ce, 0xbd5159, 0x33467e][
                    Math.floor(rand() * 5)
                  ];
          fans.add("box", c, x, h + 0.19, z, 0.51, 0.66, 0.48);
          fans.add(
            "rock",
            rand() < 0.4 ? 0xdb9278 : 0x3f3158,
            x,
            h + 0.61,
            z,
            0.46,
            0.53,
            0.49,
          );
          if (rand() < 0.25)
            fans.add(
              "boxLight",
              x < 0 ? blue : coral,
              x,
              h + 1,
              z,
              0.55,
              0.09,
              0.1,
              0,
              0,
              rand() - 0.5,
            );
        }
      }
  }
  for (let j = -4; j <= 4; j++) {
    add("box", navy, j * 5, 4.1, -13, 0.16, 8, 0.15);
    for (let a = -2; a <= 2; a++)
      add("boxLight", 0xe8faff, j * 5 + a * 0.38, 6, -13, 0.29, 0.4, 0.4);
    glow(p, g.glow, 0x8ac4ff, j * 5, 6, -12.7, 5, 0.65);
  }
  build();
  fans.build();
}
function skater(p, j) {
  let root = group(p),
    body = group(root),
    c = j < 3 ? 0x1787ef : 0xf02e54,
    edge = flat(j < 3 ? blue : coral),
    white = 0xfafff7,
    legs = [];
  tube(
    root,
    flat(0x0f224a, { transparent: true, opacity: 0.58 }),
    0.08,
    0.025,
    0.18,
    0.84,
    0.01,
  ).scale.z = 0.8;
  for (let k of [-1, 1]) {
    let leg = group(body, k * 0.245, 0.55, 0);
    legs.push(leg);
    box(leg, navy, 0, -0.2, 0, 0.31, 0.52, 0.33);
    box(leg, white, 0, -0.35, 0, 0.32, 0.11, 0.35);
    box(leg, 0x15233e, 0, -0.47, 0.07, 0.37, 0.15, 0.6);
    let arm = box(body, c, k * 0.49, 0.89, 0.24, 0.31, 0.67, 0.34);
    arm.rotation.x = -0.69;
    gem(body, navy, k * 0.49, 0.61, 0.49, 0.224);
  }
  tube(body, c, 0, 0.95, 0, 0.56, 0.82, 0.39, 8);
  tube(body, edge, 0, 0.74, 0, 0.46, 0.14, 0.44, 8);
  tube(body, white, 0, 1.27, 0, 0.54, 0.11, 0.55, 8);
  let head = mesh(
    body,
    new T.SphereGeometry(0.495, 14, 10),
    lit(c, { roughness: 0.27 }),
    0,
    1.67,
    0.12,
  );
  head.scale.z = 1.09;
  box(body, navy, 0, 1.67, 0.48, 0.84, 0.34, 0.34);
  box(body, edge, 0, 1.71, 0.66, 0.69, 0.096, 0.04);
  box(body, white, 0, 2.139, 0.11, 0.13, 0.06, 0.49);
  let handle = box(body, 0x221f31, 0.37, 0.47, 0.77, 0.073, 0.078, 1.49);
  handle.rotation.x = 0.52;
  box(body, 0x162338, 0.12, 0.12, 1.41, 0.63, 0.13, 0.12);
  box(body, white, -0.045, 0.12, 1.42, 0.09, 0.14, 0.138);
  if (j % 3 === 2) body.scale.set(1.19, 1.08, 1.1);
  return { root, body, legs };
}
export default class Apex extends BaseGame {
  setup() {
    this.s = create();
    this.world({
      sky: 0x110e2a,
      horizon: 0x29508b,
      fog: 0x212256,
      density: 0.005,
      sun: 0xe1f6ff,
      fill: 1.9,
      power: 2.5,
    });
    this.glow = glowMap();
    this.crowd = group(this.scene);
    arena(this);
    this.skaters = list(6, (j) => skater(this.scene, j));
    this.disc = ring(this.scene, flat(gold), 0, 0.05, 0, 1.17, 0.109);
    this.mark = tube(this.scene, flat(gold), 0, 2.85, 0, 0.31, 0.44, 0, 4);
    this.ball = group(this.scene);
    mesh(this.ball, new T.SphereGeometry(0.42, 20, 16), flat(0xfffcd3));
    for (let xyz of [
      [1, 0, 0],
      [-1, 0, 0],
      [0, 1, 0],
      [0, -1, 0],
      [0, 0, -1],
      [0, 0, 1],
    ])
      gem(this.ball, flat(0xc48417), ...xyz.map((n) => n * 0.35), 0.17);
    glow(this.ball, this.glow, 0xffdb53, 0, 0.38, 0, 2.7, 0.85);
    this.trail = list(9, () =>
      gem(
        this.scene,
        flat(0xffdd66, { transparent: true, depthWrite: false }),
        0,
        0,
        0,
        0.28,
      ),
    );
    this.camera.fov = 36;
    this.camera.updateProjectionMatrix();
  }
  step(dt, i) {
    simulate(this.s, dt, i);
    sound(this);
  }
  draw() {
    let s = this.s,
      b = s.ball,
      p = s.team[s.active],
      t = s.time,
      zoom = Math.max(1, 1.7 / this.camera.aspect);
    this.camera.position.set(0, 34 * zoom, 21 * zoom);
    this.camera.lookAt(0, 0, 1.1);
    this.crowd.position.y =
      Math.sin(t * 7) * (s.phase === "goal" ? 0.26 : 0.07);
    this.skaters.forEach(({ root, body, legs }, j) => {
      let a = s.team[j],
        v = Math.min(1, Math.hypot(a.vx, a.vz) / 8);
      root.position.set(a.x, 0, a.z);
      root.rotation.y = Math.atan2(a.dx, a.dz);
      body.rotation.x = a.dash > 0 ? 0.49 : v * 0.16;
      body.rotation.z = a.stun > 0 ? 0.8 : 0.08 * v * Math.sin(t * 13 + j);
      legs.forEach(
        (l, k) =>
          (l.rotation.x = (k ? -1 : 1) * Math.sin(t * 14 + j) * 0.58 * v),
      );
    });
    this.disc.position.set(p.x, 0.057, p.z);
    this.mark.position.set(p.x, 2.92 + 0.13 * Math.sin(t * 6), p.z);
    this.ball.position.set(b.x, 0.5, b.z);
    this.ball.rotation.set(t * 4, 0, t * 6);
    this.trail.forEach((m, k) => {
      m.position.set(b.x - b.vx * k * 0.017, 0.43, b.z - b.vz * k * 0.017);
      m.scale.setScalar((9 - k) / 9);
      m.material.opacity = (9 - k) * 0.084;
      m.visible = b.owner === -1 && Math.hypot(b.vx, b.vz) > 4;
      m.material.color.setHex(b.power > 0 ? 0xff6e1d : gold);
    });
    let sec = Math.ceil(s.clock),
      name = teams[s.bracket[1]],
      next = s.next?.slice(0, 8).map((k) => teams[k]),
      pairs = next
        ?.filter((_, j) => !(j % 2))
        .map((v, j) => v + " v " + next[2 * j + 1])
        .join("　•　");
    this.ui(
      hud(
        "#ffde72",
        `<div class="top pane">CUP　 /　${rounds[s.round]}<br>${s.saves} saves　•　${s.goals} goals</div>
 <div class="mid pane" style="top:2%;font-size:clamp(16px,3.8vh,38px);white-space:nowrap;border-bottom:3px solid #e6ecff"><span style="color:#66f8ff">POLARIS　${s.score[0]}</span>　${s.extra ? "OT" : Math.floor(sec / 60) + ":" + String(sec % 60).padStart(2, "0")}　<span style="color:#ff8494">${s.score[1]}　${name.toUpperCase()}</span></div>
 ${s.phase === "goal" || s.warm > 0 ? `<div class="mid pane" style="top:36%;font-size:4vh"><b>${s.phase === "goal" ? s.banner : "Polaris　→　Attack right"}</b></div>` : ""}
 <div class="mid low pane"><b>⚡ ${Math.floor(s.meter)}%　${s.meter >= 100 ? "Z OVERDRIVE" : "Z power shot"}　</b> •　X / Shift tackle ${p.cool > 0 ? p.cool.toFixed(1) : "ready"}　 •　WASD skate　 •　Space shoot (W/S aim)　 •　E pass　 •　Q switch</div>
 ${
   s.phase === "draft"
     ? pop(
         `Through to the ${rounds[s.round + 1]}`,
         `${s.score.join(" – ")} vs ${name}<br>${pairs}${s.next.length > 8 ? " …" : ""}<br>Choose a team upgrade.`,
         s.offer.map((k) => mods[k]),
       )
     : s.phase === "replay"
       ? pop(
           "Extra entry",
           `${s.score.join(" – ")} vs ${name} · ${s.continues} spare entries after this replay.`,
           ["Replay this match"],
         )
       : ""
 }`,
        ".cv .pane{background:#0b1537ed;border-color:#7293d2;transform-origin:center}.cv{font-size:clamp(12px,2.1vh,21px)}",
      ),
    );
  }
}
