import * as T from "three";
import { BaseGame } from "../../core/BaseGame.js";
import {
  create,
  simulate,
  ports,
  upgrades,
  px,
  spacing,
  target,
  coda,
  windowSize,
  tempos,
} from "./sim.js";
import { list, random, clamp } from "../carnival/math.js";
import {
  TAU,
  group,
  mesh,
  tube,
  gem,
  box,
  glowMap,
  glow,
  ring,
  flat,
  paint,
  batch,
  sound,
  hud,
  button,
  pop,
} from "../carnival/art.js";
// Hand-cut folds: faces deliberately split along the keel, sail spine and bird wings.
function folds(p, faces) {
  let g = new T.BufferGeometry(),
    pts = [],
    cols = [];
  for (let [color, a, b, c] of faces) {
    let v = new T.Color(color);
    pts.push(...a, ...b, ...c);
    for (let j = 0; j < 3; j++) cols.push(v.r, v.g, v.b);
  }
  g.setAttribute("position", new T.Float32BufferAttribute(pts, 3));
  g.setAttribute("color", new T.Float32BufferAttribute(cols, 3));
  return mesh(p, g, flat(0xffffff, { vertexColors: true, side: T.DoubleSide }));
}
function ship(p) {
  let b = group(p),
    a = [0, 1.05, 1.51],
    nose = [0, 0.97, -1.85],
    keel = [0, -0.17, 0.82],
    k2 = [0, -0.12, -1.1];
  for (let j of [-1, 1]) {
    let edge = [j * 1.12, 0.76, 0.29],
      low = [j * 0.58, 0.07, 0.45];
    folds(b, [
      [j === 1 ? 0xffe6d7 : 0xfffaeb, a, edge, keel],
      [j === 1 ? 0xc6b7cd : 0xe9e0db, edge, low, keel],
      [0xffecd4, low, nose, edge],
      [0x997d9f, low, nose, k2],
      [0xad96b0, edge, nose, a],
    ]);
  }
  tube(b, 0x75383b, 0, 1.81, 0, 0.033, 3.54, 0.04, 7);
  let tip = [0, 3.23, 0],
    foot = [0, 1.22, 0];
  folds(b, [
    [0xf42e37, tip, [-1.28, 1.48, -0.04], foot],
    [0xb6213a, tip, foot, [1.09, 1.27, -0.45]],
    [0xfa5c46, tip, [1.09, 1.27, -0.45], [0.62, 1.65, -0.67]],
    [0xffca53, [0, 3.52, 0], [0.85, 3.36, 0.1], [0, 3.23, 0]],
  ]);
  return b;
}
function crane(p) {
  let b = group(p),
    a = [0, 0, 0.92],
    c = [0, 0.05, -0.42],
    d = [0, -0.3, 0],
    head = [0.03, 0.82, -0.79],
    wings = [];
  folds(b, [
    [0xfffad6, a, c, d],
    [0xffdcad, c, d, head],
    [0xfff1cb, c, head, [0.15, 0.42, -0.57]],
    [0xffa156, head, [0.04, 0.67, -0.71], [0, 0.6, -1.12]],
  ]);
  for (let sign of [-1, 1]) {
    let wing = group(b),
      v = [sign * 1.41, 0.63, 0.24],
      edge = [sign * 0.43, 0.16, 0.28];
    folds(wing, [
      [0xffe7d4, c, v, edge],
      [0xfffbef, edge, v, a],
      [0xeab7aa, c, a, edge],
    ]);
    wings.push(wing);
  }
  return { b, wings };
}
function sky(c, w, h, stage) {
  let rng = { seed: 940 + stage },
    rand = () => random(rng),
    grad = c.createLinearGradient(0, 0, 0, h * 0.64);
  grad.addColorStop(
    0,
    ["#543875", "#255c87", "#46439a", "#533564", "#223d69"][stage % 5],
  );
  grad.addColorStop(
    0.64,
    ["#bf6692", "#ec907d", "#ac88be", "#ce658b", "#b86687"][stage % 5],
  );
  grad.addColorStop(0.88, "#ff9876");
  grad.addColorStop(1, "#ffcf95");
  c.fillStyle = grad;
  c.fillRect(0, 0, w, h);
  function poly(color, ...pts) {
    c.beginPath();
    for (let [x, y] of pts) c.lineTo(x, y);
    c.closePath();
    c.fillStyle = color;
    c.fill();
  }
  let cx = w * 0.481,
    cy = h * 0.526,
    r = h * 0.097;
  let sun = c.createRadialGradient(cx, cy, 30, cx, cy, r * 2.7);
  sun.addColorStop(0, "#ffea7dbb");
  sun.addColorStop(1, "#ff7b4311");
  c.fillStyle = sun;
  c.fillRect(0, 0, w, h);
  let fill = c.createLinearGradient(0, cy - r, 0, cy + r);
  fill.addColorStop(0, "#fff6ac");
  fill.addColorStop(1, "#ffb235");
  c.fillStyle = fill;
  c.beginPath();
  c.arc(cx, cy, r, 0, TAU);
  c.fill();
  for (let j = 0; j < 40; j++) {
    let x = rand() * w,
      y = h * (0.18 + rand() * 0.32),
      d = rand() * 140 + 35;
    poly(
      "#ffd7c844",
      [x - d, y],
      [x - d * 0.16, y - d * 0.21],
      [x + d * 0.64, y - d * 0.05],
      [x + d, y],
    );
    poly("#ffbca03b", [x - d, y], [x + d, y], [x, y + 6]);
  }
  for (let layer = 0; layer < 3; layer++) {
    let base = h * (0.6 + 0.012 * layer);
    for (let x = -100; x < w + 150; x += 60 + rand() * 120) {
      let height =
          (0.05 + rand() * 0.08) *
          h *
          (0.2 + 0.8 * Math.min(1, Math.abs(x - cx) / 435)),
        left = [x - height * 1.9, base],
        right = [x + height * 2.4, base],
        top = [x, base - height],
        fold = [x - height * 0.37, base];
      poly(["#c5728e", "#865486", "#434572"][layer], left, top, fold);
      poly(["#e7898f", "#a6608b", "#59457b"][layer], top, fold, right);
      poly("#ffc0a018", top, [x + height * 0.68, base], right);
    }
  }
}
function water(p) {
  let g = new T.PlaneGeometry(190, 130, 83, 67)
      .rotateX(-Math.PI / 2)
      .translate(0, 0, -52),
    pos = g.attributes.position,
    rng = { seed: 443 },
    co = [];
  for (let j = 0; j < pos.count; j++) {
    let x = pos.getX(j) + random(rng) * 1.5,
      z = pos.getZ(j) + random(rng) * 1.45;
    pos.setXYZ(j, x, 0, z);
    let color = new T.Color(0x006a83).lerp(
      new T.Color(0x2dceb7),
      random(rng) * 0.79,
    );
    color.lerp(
      new T.Color(0xffcd83),
      Math.max(0, 1 - Math.abs(x - z * 0.047) / (1 - z * 0.069)) *
        random(rng) *
        0.7,
    );
    co.push(color.r, color.g, color.b);
  }
  g.setAttribute("color", new T.Float32BufferAttribute(co, 3));
  let m = mesh(
    p,
    g,
    new T.MeshStandardMaterial({
      vertexColors: true,
      flatShading: true,
      roughness: 0.57,
      metalness: 0.015,
      side: T.DoubleSide,
    }),
  );
  m.frustumCulled = false;
  return pos;
}
function tower(p, map) {
  let b = group(p);
  for (let j = 0; j < 6; j++) {
    let r = 2.8 - j * 0.27;
    tube(
      b,
      j % 2 ? 0xce4345 : 0xfff1cd,
      0,
      2.4 + j * 2.28,
      0,
      r - 0.27,
      2.28,
      r,
      10,
    );
    box(b, 0x303052, 0, 2.65 + j * 2.28, r - 0.15, 0.6, 1, 0.28);
  }
  tube(b, 0x282344, 0, 15, 0, 2.2, 0.69);
  tube(b, flat(0xffdf7c), 0, 16.3, 0, 1.13, 2);
  tube(b, 0xbc3c45, 0, 18, 0, 0.15, 1.8, 1.94);
  for (let j = 0; j < 6; j++)
    tube(
      b,
      0x312c4d,
      Math.cos((j * TAU) / 6) * 1.17,
      16.3,
      Math.sin((j * TAU) / 6) * 1.17,
      0.08,
      2,
    );
  let light = glow(b, map, 0xffcb53, 0, 16.36, 1.4, 9),
    { add, build } = batch(b);
  for (let j = 0; j < 30; j++) {
    let x = Math.sin(j * 5) * 7,
      z = Math.cos(j * 5) * 4;
    add(
      "rock",
      j % 3 === 0 ? 0x967898 : 0x544860,
      x,
      -0.32,
      z,
      6,
      3 + Math.sin(j) * 1.5,
      6,
      j,
    );
    if (j % 3 === 0) add("cone", 0x24524c, x, 2.7, z, 1.7, 4 + j * 0.08, 1.6);
  }
  build();
  tube(b, 0xa48d69, 0, 0.18, 0, 8, 2, 9);
  return { b, light };
}
const gold = 0xffdb70;
export default class Tide extends BaseGame {
  setup() {
    this.s = create();
    this.world({
      fog: 0xffbd99,
      density: 0.006,
      sun: 0xffe1b5,
      power: 2.05,
      fill: 1.75,
    });
    this.sun.position.set(-3, 19, -40);
    this.sky.visible = false;
    let p = this.scene;
    this.map = glowMap();
    this.boat = ship(p);
    this.water = water(p);
    this.light = tower(p, this.map);
    this.stage = -1;
    this.back = mesh(
      p,
      new T.PlaneGeometry(368, 184),
      flat(0xffffff, { fog: false, map: paint(2560, 1280, () => {}) }),
      0,
      22,
      -116,
    );
    this.orbits = list(12, () => {
      let b = group(p),
        halo = ring(
          b,
          flat(gold, { side: T.DoubleSide }),
          0,
          0,
          0,
          1.49,
          0.175,
        ),
        inner = ring(b, flat(0xfff8b5), 0, 0.017, 0, 1.24, 0.052),
        flare = glow(b, this.map, gold, 0, 0.1, 0, 4, 0.5),
        bird = crane(b),
        rocks = list(3, () => {
          let m = group(b);
          gem(m, 0x4c3655, 0, 0.18, 0, 1.1).scale.set(0.8, 1.15, 0.8);
          tube(m, 0xe55753, 0.1, 1.11, 0, 0, 0.88, 0.33, 4);
          return m;
        });
      return { b, halo, inner, flare, bird, rocks };
    });
    this.birds = list(12, () => crane(p));
    this.halo = ring(
      p,
      flat(0xffea8a, { transparent: true }),
      0,
      0.18,
      0,
      1.48,
      0.055,
    );
    this.wake = list(62, (j) =>
      gem(p, flat(j % 3 ? 0xf9f8df : 0x87f4ed), 0, 0, 0, 0.094),
    );
    this.guides = list(5, (k) => {
      let m = box(
        p,
        flat(0xd3ffff, { transparent: true, opacity: 0.23, depthWrite: false }),
        px(k - 2),
        0.11,
        -19,
        0.025,
        0.02,
        43,
      );
      return m;
    });
    this.camera.fov = 55;
    this.camera.updateProjectionMatrix();
  }
  step(dt, i) {
    simulate(this.s, dt, i);
    sound(this);
  }
  draw() {
    let s = this.s,
      t = s.time,
      b = s.beat,
      w = this.water,
      x = s.x;
    if (this.stage !== s.stage) {
      this.stage = s.stage;
      let m = this.back.material.map;
      sky(m.image.getContext("2d"), 2560, 1280, s.stage);
      m.needsUpdate = true;
    }
    for (let j = 0; j < w.count; j++) {
      let z = w.getZ(j),
        x = w.getX(j);
      w.setY(
        j,
        0.145 * Math.sin(z * 0.81 - b * 2.5 + x * 0.48) +
          0.115 * Math.sin(z * 0.5 - b * 1.4 - x * 0.87),
      );
    }
    w.needsUpdate = true;
    this.boat.position.set(x, 0.17 + Math.sin(t * 3) * 0.075, 0);
    this.boat.rotation.set(
      Math.sin(t * 2.7) * 0.044,
      -(px(s.lane) - x) * 0.112,
      Math.sin(t * 2.4) * 0.053 - (px(s.lane) - x) * 0.075,
    );
    this.halo.position.x = x;
    this.halo.scale.setScalar(1 + Math.max(0, s.pulse) * 1.9);
    this.halo.material.opacity = s.guard ? 0.98 : Math.max(0.34, 1 - (b % 1));
    this.halo.material.color.setHex(s.guard ? 0x9ffffa : gold);
    this.camera.position.set(x * 0.59, 5.82, 10.2);
    this.camera.lookAt(x * 0.34, 0.73, -10.9);
    let l = this.light,
      near = clamp((b - 129) / 29, 0, 1);
    l.b.position.set(
      (s.stage % 2 ? -1 : 1) * (31 - 15 * near),
      0,
      -46 + near * 31,
    );
    l.b.scale.setScalar(0.78 - near * 0.16);
    l.light.material.opacity = 0.7 + 0.29 * Math.sin(t * 4);
    this.wake.forEach((v, j) => {
      let d = (j * 0.177 + b * 3.1) % 5;
      v.position.set(
        x + (j % 2 ? 1 : -1) * (0.68 + d * 0.36 + Math.sin(j * 62) * 0.13),
        0.16 + 0.1 * Math.sin(t * 12 + j),
        d - 0.17,
      );
      v.scale.set(1, 1, 3.6).multiplyScalar(1 - d / 5);
    });
    this.orbits.forEach(({ b: obj, halo, inner, flare, bird, rocks }, j) => {
      let n = s.route[j + s.at];
      obj.visible = !!n && n.at - b < 17;
      if (!obj.visible) return;
      let d = n.at - b;
      obj.position.set(px(n.lane), 0.29, -d * spacing);
      halo.visible = inner.visible = flare.visible = !n.hit;
      halo.material.color.setHex(
        n.rescue ? 0xff985b : n.verse === 4 ? 0xfff5ca : gold,
      );
      inner.scale.setScalar(1 + 0.045 * Math.sin(b * TAU));
      bird.b.visible = n.rescue && !n.hit;
      bird.b.position.set(0, 1.25 + 0.21 * Math.sin(t * 3), 0);
      bird.wings.forEach(
        (m, k) => (m.rotation.z = (k ? 1 : -1) * Math.sin(t * 5) * 0.49),
      );
      rocks.forEach((m, k) => {
        m.visible = k < n.reefs.length;
        if (m.visible) {
          m.position.x =
            px(n.reefs[k] - n.lane) + (n.moving ? Math.sin(d * 1.6) * 0.72 : 0);
          m.rotation.z = 0.17 * Math.sin(t * 3 + k);
        }
      });
    });
    this.birds.forEach(({ b: m, wings }, j) => {
      let far = j >= 8;
      m.visible = far || j < s.voices;
      if (!m.visible) return;
      let sign = j % 2 ? 1 : -1;
      m.position.set(
        far ? sign * (10 + j + 5 * Math.sin(t * 0.2 + j)) : s.flock[j].x,
        far ? 9 + Math.sin(t * 0.42 + j) * 2 : s.flock[j].y,
        far ? -24 - j * 2 : s.flock[j].z,
      );
      m.scale.setScalar(far ? 1.54 : 0.41);
      m.rotation.y = far ? sign * 0.51 : -Math.atan(s.flock[j].vx * 0.14);
      wings.forEach(
        (m, k) =>
          (m.rotation.z =
            (k ? 1 : -1) * Math.sin(t * (far ? 2 : 5) + j) * 0.63),
      );
    });
    let n = s.route[s.at],
      d = n ? (n.at - b) / s.speed : 100,
      delta = n ? n.lane - s.lane : 0,
      inTime = Math.abs(d) <= windowSize(s),
      note = n?.rescue ? "CRANE" : b > 129 ? "BEACON" : "RING";
    let cue = !n
      ? "DOCK"
      : n.hit
        ? "♪"
        : delta === 0
          ? "SPACE"
          : delta > 0
            ? "→".repeat(delta)
            : "←".repeat(-delta);
    this.ui(
      hud(
        "#ffde93",
        `<div class="top pane"><b>${s.stage + 1} / 10　${ports[s.stage]}</b>　 •　${tempos[s.stage]} BPM<br><span style="color:#ff9786">${"♥ ".repeat(Math.max(0, s.heart))}</span> ${s.guard ? "◇ SHIELD" : ""}　${s.chain} streak</div>
 <div class="mid" style="top:2%;font-size:1.18em;background:#473046aa;padding:.32em .8em;border-radius:6px"><b>CRANES ${s.voices}/${target(s)}　 •　 LIGHT ${s.reply}/${coda(s)}</b><div style="height:4px;background:#ffffff48;margin-top:6px"><div style="height:4px;width:${Math.min(100, Math.floor(b / 1.58))}%;background:#ffdf82"></div></div></div>
 <div class="mid" style="bottom:16%;font-size:1.4em;color:${s.flash === 1 ? "#fff9c9" : "#ffaf97"}">${s.feedback > 0 ? s.msg : ""}</div>
 <div class="mid low" style="display:flex;justify-content:center;align-items:center;gap:12px">${button("left", "A　←")} ${button("sing", `${note}　${cue}　${d < 99 && !n?.hit ? (inTime ? "NOW" : Math.ceil(d * s.speed) + " beats") : ""}`, inTime && !n?.hit)} ${button("right", "→　D")}<br></div>
 <div style="position:absolute;bottom:2.6%;left:2%;max-width:29%">A / D shift one lane<br>Space on gold rings to sing</div><div style="position:absolute;bottom:2.6%;right:2%;text-align:right;max-width:27%">Sing under cranes to rescue<br>Avoid red reefs · Echo final rings</div>
 ${
   s.phase === "upgrade"
     ? pop(
         "A light on the chart",
         `${s.voices} rescued • ${s.combo} best streak • Next: ${ports[s.stage + 1]}`,
         s.offer.map((k) => upgrades[k]),
       )
     : s.phase === "again"
       ? pop(s.why, `${s.lives} voyages remain. Return to this port.`, [
           "Refold the boat",
         ])
       : ""
 }`,
        ".cv{font-family:Georgia,serif;text-shadow:0 2px 6px #30204c,0 1px 3px #312343}.cv .pane,.cv button{background:#28224ddd;border-color:#ffc59772}.cv button{font-size:1.12em;border-radius:28px}.cv button[data-action=sing]{min-width:min(24vw,260px)}",
      ),
    );
  }
}
