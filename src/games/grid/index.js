import * as T from "three";
import { BaseGame } from "../../core/BaseGame.js";
import {
  create,
  simulate,
  N,
  index,
  islands,
  goals,
  tools,
  policies,
  cost,
  reason,
} from "./sim.js";
import { list, random, clamp } from "../carnival/math.js";
import {
  TAU,
  box,
  tube,
  flat,
  batch,
  disposeBatch,
  group,
  sound,
  hud,
  button,
  pop,
} from "../carnival/art.js";
const X = (a) => (a % N) - 7,
  Z = (a) => Math.floor(a / N) - 7,
  cream = 0xffecc4,
  red = 0xe3623f,
  ink = 0x344564;
const palettes = [
  [0x94c963, 0x168d99, 0x308453],
  [0xdfbd58, 0x359eac, 0x998539],
  [0x97ce80, 0x1d94b6, 0x287a5b],
  [0xe0efea, 0x3e7796, 0x4a8296],
  [0xb1cc5f, 0x259c93, 0x317559],
];
function rebuild(g) {
  let s = g.s,
    p = g.town,
    [grass, sea, pine] = palettes[s.stage];
  g.water.material.color.setHex(sea);
  disposeBatch(p);
  let { add, build } = batch(p, true),
    rng = { seed: 4123 + s.stage },
    rand = () => random(rng);
  g.mills = [];
  g.rev = s.revision;
  function fir(x, z, h) {
    add("cyl", 0x704739, x, 0.12, z, 0.065, 0.24, 0.065);
    add("cone", pine, x, 0.11 + h * 0.34, z, 0.48 * h, 0.72 * h, 0.48 * h);
    add(
      "cone",
      s.stage === 3 ? 0xfff9ea : 0x61ae58,
      x,
      0.11 + h * 0.71,
      z,
      0.37 * h,
      0.59 * h,
      0.37 * h,
    );
  }
  s.map.forEach((b, a) => {
    if (s.land[a] < 0) return;
    let x = X(a),
      z = Z(a),
      h = 1 + rand() * 0.22;
    add("box", 0x7d8794, x, -0.52, z, 0.996, 0.9, 0.996);
    add("box", grass, x, -0.08, z, 0.979, 0.16, 0.979);
    if (
      Math.hypot(x, z) > 6 ||
      [-1, 1, -N, N].some((k) => s.land[a + k] === -1)
    ) {
      add("rock", 0x99a3ae, x, -0.62, z, h, 0.85, h, rand() * TAU);
      add("cylLight", 0x5bcac1, x, -0.753, z, 1.58, 0.045, 1.58);
    }
    if (!b) {
      if (s.land[a] === 1) {
        for (let j = 0; j < 3; j++)
          fir(
            x + (rand() - 0.5) * 0.8,
            z + (rand() - 0.5) * 0.75,
            0.48 + rand() * 0.72,
          );
      } else if (s.land[a] === 2) {
        for (let j = 0; j < 6; j++)
          add(
            "rock",
            j % 2 ? 0x67718b : 0x9297a2,
            x + rand() * 0.65 - 0.32,
            0.17,
            z + rand() * 0.6 - 0.3,
            0.38,
            0.35 + rand() * 0.38,
            0.41,
            rand() * TAU,
          );
      } else if (rand() < 0.43) {
        for (let j = 0; j < 4; j++)
          add(
            "cone",
            0x639846,
            x + rand() * 0.67 - 0.3,
            0.045,
            z + rand() * 0.72 - 0.35,
            0.05,
            0.1,
            0.07,
          );
      }
      return;
    }
    const t = b.t,
      L = b.level;
    if (!b.online && t !== 0) {
      add("boxLight", 0xff4733, x, 1.65, z, 0.25, 0.25, 0.25, 0, 0, 0.785);
      add("boxLight", 0xfff4b4, x, 1.65, z + 0.14, 0.12, 0.045, 0.02);
    }
    if (t === 0) {
      add("box", 0xb7bdad, x, 0.01, z, 0.97, 0.027, 0.97);
      add(
        "box",
        b.online ? 0x555d70 : 0x8e6060,
        x,
        0.031,
        z,
        0.68,
        0.022,
        0.68,
      );
      for (let [dx, dz] of [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ]) {
        let b = s.map[index(x + 7 + dx, z + 7 + dz)];
        if (!b) continue;
        let w = dx ? 0.36 : 0.68,
          d = dz ? 0.36 : 0.68;
        add(
          "box",
          b.t === 0 || b.t === 11 ? 0x565e70 : 0xb8ab94,
          x + dx * 0.33,
          0.035,
          z + dz * 0.33,
          w,
          0.028,
          d,
        );
        if (b.t === 0)
          add(
            "box",
            0xffefb4,
            x + dx * 0.33,
            0.054,
            z + dz * 0.33,
            dx ? 0.27 : 0.034,
            0.012,
            dz ? 0.27 : 0.034,
          );
      }
      return;
    }
    add("box", t === 6 ? 0x72ad51 : 0xd9c899, x, 0.019, z, 0.925, 0.04, 0.925);
    if (t === 1 || t === 11) {
      let height = t === 11 ? 1.27 : 0.66 + (L - 1) * 0.68,
        roof = t === 11 ? 0x378193 : [red, 0xcb4941, 0xda8043][a % 3];
      add("box", cream, x, height / 2, z, 0.69, height, 0.65);
      add("roof", roof, x, height + 0.17, z, 0.86, 0.38, 0.81);
      add("box", 0xccb197, x + 0.19, height + 0.25, z - 0.11, 0.09, 0.38, 0.1);
      for (let k = 0; k < Math.round(height / 0.32); k++) {
        for (let side of [-1, 1]) {
          for (let off of [-0.21, 0, 0.21]) {
            let y = 0.21 + k * 0.3;
            add("box", ink, x + off, y, z + side * 0.33, 0.1, 0.155, 0.022);
            add("box", ink, x + side * 0.35, y, z + off, 0.02, 0.155, 0.1);
          }
        }
      }
      add("box", 0x8d4737, x, 0.17, z + 0.34, 0.15, 0.29, 0.035);
      fir(x - 0.35, z + 0.31, 0.39);
      if (t === 11) {
        add("cyl", cream, x, 1.72, z, 0.32, 0.6, 0.32);
        add("cone", 0x398980, x, 2.1, z, 0.46, 0.39, 0.46);
        add("cyl", ink, x, 2.39, z, 0.025, 0.5, 0.025);
        add("box", red, x + 0.11, 2.57, z, 0.22, 0.11, 0.04);
      }
    }
    if (t === 2) {
      let y = 1.17 + 0.28 * L;
      add("cyl", cream, x, y * 0.5, z, 0.17, y, 0.2);
      add("cyl", red, x, y - 0.3, z, 0.18, 0.1, 0.18);
      add("box", ink, x, y, z, 0.19, 0.16, 0.33);
      g.mills.push({ x, y, z: z + 0.19, spin: b.online });
    }
    if (t === 3) {
      for (let j = -3; j <= 3; j++)
        add(
          "box",
          j % 2 ? 0xe88e27 : 0xf5c238,
          x + j * 0.12,
          0.063 + 0.025 * L,
          z,
          0.089,
          0.125 * L,
          0.86,
        );
      add("cyl", cream, x + 0.26, 0.33, z - 0.24, 0.26, 0.56, 0.26);
      add("cone", red, x + 0.26, 0.67, z - 0.24, 0.33, 0.2, 0.33);
    }
    if (t === 4 || t === 7 || t === 8) {
      let dark = t === 7 ? ink : 0xae6041;
      add("box", dark, x, 0.27, z, 0.74, 0.5, 0.67);
      for (let j = -1; j <= 1; j++) {
        add("roof", 0x444d65, x + j * 0.23, 0.59, z, 0.27, 0.25, 0.79);
        add("box", 0xfed17c, x + j * 0.21, 0.33, z + 0.34, 0.13, 0.14, 0.026);
      }
      for (let j = 0; j < L; j++) {
        let cx = x - 0.23 + j * 0.43;
        add("cyl", dark, cx, 0.71, z - 0.19, 0.18, 1.14, 0.2);
        add("cyl", cream, cx, 1.13, z - 0.19, 0.19, 0.12, 0.19);
        add("cyl", ink, cx, 1.3, z - 0.19, 0.21, 0.08, 0.21);
      }
      if (t === 7)
        add("rock", 0x536179, x + 0.27, 0.35, z + 0.2, 0.36, 0.78, 0.39);
    }
    if (t === 5) {
      add("box", cream, x, 0.26, z, 0.78, 0.47, 0.6);
      for (let j = -3; j <= 3; j++)
        add(
          "box",
          j % 2 ? 0xfffadc : 0xd53c3b,
          x + j * 0.12,
          0.52,
          z + 0.05,
          0.12,
          0.1,
          0.8,
          0,
          0.16,
        );
      for (let j = -1; j <= 1; j++)
        add(
          "box",
          [red, 0x568f49, 0xf5af28][j + 1],
          x + j * 0.22,
          0.19,
          z + 0.34,
          0.19,
          0.2,
          0.18,
        );
    }
    if (t === 6) {
      add("cyl", cream, x, 0.09, z, 0.58, 0.15, 0.58);
      add("cylLight", 0x1ebcc9, x, 0.175, z, 0.51, 0.049, 0.51);
      add("cyl", cream, x, 0.29, z, 0.08, 0.25, 0.08);
      add("cyl", 0x56dcea, x, 0.43, z, 0.24, 0.04, 0.24);
      fir(x + 0.3, z - 0.3, 0.7);
      fir(x - 0.32, z + 0.26, 0.52);
      if (L === 2) fir(x - 0.32, z - 0.32, 0.92);
    }
  });
  for (let j = 0; j < 520; j++)
    add(
      "boxLight",
      j % 3 === 0 ? 0x75d3cc : 0x56bdc0,
      rand() * 42 - 21,
      -0.765,
      rand() * 36 - 18,
      0.1 + rand() * 0.55,
      0.017,
      0.025,
    );
  for (let j = 0; j < 14; j++) {
    add("box", 0xab6d3b, 0.3, -0.48, 7.4 + j * 0.185, 0.97, 0.09, 0.16);
    if (j % 4 === 0)
      for (let k of [-0.43, 0.43])
        add(
          "cyl",
          0x614738,
          0.3 + k,
          -0.54,
          7.4 + j * 0.185,
          0.097,
          0.65,
          0.097,
        );
  }
  build();
}
export default class Grid extends BaseGame {
  setup() {
    this.s = create();
    this.world({
      sky: 0x9fe0f8,
      horizon: 0xffe6bc,
      fog: 0xe1ffff,
      density: 0.003,
      sun: 0xfff3d9,
      power: 2.55,
      fill: 1.75,
    });
    this.sun.position.set(-7, 12, 6);
    this.town = group(this.scene);
    this.water = box(this.scene, flat(0x169890), 0, -0.94, 0, 180, 0.32, 180);
    this.cursor = box(
      this.scene,
      flat(0xffcd54, { transparent: true, opacity: 0.6, depthWrite: false }),
      0,
      0.18,
      0,
      0.96,
      0.08,
      0.96,
    );
    this.blades = new T.InstancedMesh(
      new T.BoxGeometry(0.091, 0.72, 0.044),
      flat(0xfff7df),
      N * N * 3,
    );
    this.trucks = new T.InstancedMesh(
      new T.BoxGeometry(0.22, 0.15, 0.15),
      flat(0xffffff),
      N * N * 4,
    );
    this.scene.add(this.blades, this.trucks);
    this.o = new T.Object3D();
    this.zoom = 0.77;
    this.yaw = 0.5;
    this.cx = 0;
    this.cz = 0.52;
    this.orbit();
    rebuild(this);
    this.ships = list(6, (j) => {
      let b = group(this.scene);
      tube(b, 0x763e36, 0, 0, 0, 0.51, 0.29, 0.31, 8).scale.z = 0.56;
      box(b, 0xe9d694, 0, 0.53, 0, 0.032, 1.2, 0.032);
      let m = tube(
        b,
        j % 2 ? 0xfff4ce : 0xffaf68,
        -0.14,
        0.65,
        0,
        0,
        0.86,
        0.34,
        4,
      );
      m.scale.z = 0.18;
      return b;
    });
  }
  viewportChanged() {
    this.orbit();
  }
  orbit() {
    let c = this.camera;
    c.fov = 31;
    c.position
      .set(28 * Math.sin(this.yaw), 30, 28 * Math.cos(this.yaw))
      .multiplyScalar(this.zoom * Math.max(1, 1.16 / c.aspect));
    c.position.x += this.cx;
    c.position.z += this.cz;
    c.lookAt(this.cx, 0, this.cz);
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
  }
  step(dt, i) {
    this.zoom = clamp(this.zoom + (i.wheel || 0) * 0.00065, 0.48, 1.34);
    this.yaw += (i.down("KeyE") - i.down("KeyQ")) * dt;
    let x = (i.down("KeyD") - i.down("KeyA")) * dt * 7,
      z = (i.down("KeyS") - i.down("KeyW")) * dt * 7;
    this.cx = clamp(
      this.cx + x * Math.cos(this.yaw) + z * Math.sin(this.yaw),
      -7,
      7,
    );
    this.cz = clamp(
      this.cz + z * Math.cos(this.yaw) - x * Math.sin(this.yaw),
      -7,
      7,
    );
    if (i.tap("KeyF")) {
      this.cx = 0;
      this.cz = 0.52;
      this.zoom = 0.77;
      this.yaw = 0.5;
    }
    this.orbit();
    let p = this.ground(i, 0.06);
    simulate(
      this.s,
      dt,
      i,
      p ? index(Math.round(p.x) + 7, Math.round(p.z) + 7) : -1,
    );
    sound(this);
  }
  draw() {
    let s = this.s,
      a = s.hover,
      b = s.map[a],
      o = this.o;
    if (this.rev !== s.revision) rebuild(this);
    this.cursor.visible = a >= 0;
    this.cursor.position.set(X(a), b ? 1.42 : 0.15, Z(a));
    this.cursor.material.color.setHex(reason(s, a) ? 0xf94e4e : 0xfcea69);
    let j = 0;
    for (let m of this.mills)
      for (let k = 0; k < 3; k++) {
        let theta = (k * TAU) / 3 + (m.spin ? s.time * 1.35 : 0) + m.x;
        o.position.set(
          m.x - Math.sin(theta) * 0.34,
          m.y + Math.cos(theta) * 0.34,
          m.z,
        );
        o.rotation.set(0, 0, theta);
        o.updateMatrix();
        this.blades.setMatrixAt(j++, o.matrix);
      }
    this.blades.count = j;
    this.blades.instanceMatrix.needsUpdate = true;
    this.blades.frustumCulled = false;
    s.trucks.forEach((t, k) => {
      let path = [t.from, ...t.path, t.to],
        n = Math.floor(t.progress),
        u = path[n],
        v = path[n + 1],
        f = t.progress - n,
        dx = X(v) - X(u),
        dz = Z(v) - Z(u);
      o.position.set(
        X(u) + dx * f + 0.13 * dz,
        0.16,
        Z(u) + dz * f - 0.13 * dx,
      );
      o.rotation.set(0, dx ? 0 : Math.PI / 2, 0);
      o.updateMatrix();
      this.trucks.setMatrixAt(k, o.matrix);
      this.trucks.setColorAt(
        k,
        new T.Color([0xffc20e, 0xffece0, 0x81dffa, 0xf14343][t.item]),
      );
    });
    this.trucks.count = s.trucks.length;
    this.trucks.instanceMatrix.needsUpdate = true;
    if (this.trucks.instanceColor) this.trucks.instanceColor.needsUpdate = true;
    this.trucks.frustumCulled = false;
    this.ships.forEach((b, j) => {
      let t = j * 1.4 + s.time * 0.041,
        r = 10.4 + (j % 3);
      b.position.set(
        r * Math.sin(t),
        -0.65 + 0.04 * Math.sin(t * 82),
        r * Math.cos(t),
      );
      b.rotation.y = t;
    });
    let info = b
      ? `${tools[b.t][0]} L${b.level} • ${b.online ? "Online" : b.connected ? "No power" : "No road"}${b.feed || b.stock ? ` • In ${b.feed} / Out ${b.stock}` : ""}`
      : s.land[a] === 2
        ? "Ore deposit"
        : tools[s.tool][3];
    let alert =
      s.supply < s.need
        ? "Power shortfall • add Wind"
        : s.disconnected
          ? `${s.disconnected} isolated • link to Hall`
          : s.jobs + 18 < s.capacity
            ? "Add jobs • industry or parks"
            : s.joy < 55
              ? "Lower taxes or add parks"
              : "Farm → Mill → Market　·　Mine → Works → Hall";
    this.ui(
      hud(
        "#ffe392",
        `<div class="top pane"><b>${islands[s.stage]}　${s.stage + 1}/5</b>　 $${s.cash} (${s.flow >= 0 ? "+" : ""}${s.flow}/day)　 ⚡ ${s.need}/${s.supply}　 People ${s.pop}/${s.capacity}　 Jobs ${s.jobs}　 ♥ ${s.joy}%</div>
 <div class="pane" style="position:absolute;left:1.6%;top:10%"><b>CHARTER ${s.task + 1} / 3</b><br>${goals(
   s,
 )
   .map(([k, a, b]) => `${a >= b ? "✓" : "◇"} ${k}　${a}/${b}`)
   .join("<br>")}</div>
 <div style="position:absolute;right:2%;top:12%;text-align:right">${button("speed", `Day ${s.day} · ${s.speed ? s.speed + "×" : "Paused"}`)} ${button("tax", `Tax ${s.tax}`)}<br><div class="pane" style="margin-top:5px">${s.trucks.length} trucks　 •　${info}</div></div>
 <div class="mid low"><div class="pane" style="display:inline-block;margin-bottom:5px">${s.tipTime > 0 ? s.tip : alert}</div><div style="display:flex;justify-content:center;gap:3px;flex-wrap:wrap">${tools
   .slice(0, 11)
   .map(([name], k) =>
     button(
       "tool" + k,
       `${k === 10 ? "U" : (k + 1) % 10} ${name}<br>$${cost(s, k)}`,
       s.tool === k,
     ),
   )
   .join(
     "",
   )}</div><div class="help">Click to build • Drag roads • WASD pan • Q/E orbit • Wheel zoom • F reset • Space speed • T tax</div></div>
 ${
   s.phase === "policy"
     ? pop(
         "Port charter ratified",
         `Take a permanent policy to ${islands[s.stage + 1]}. A new island, a new council.`,
         s.offer.map((k) => policies[k]),
       )
     : ""
 }`,
        ".cv .pane,.cv button{background:#053644ec;border-color:#95dacf82}.cv button{padding:.32em min(1.05vw,1.1em)}.cv .help{margin-top:5px;background:#043749b8;padding:2px 6px;border-radius:4px}",
      ),
    );
  }
}
