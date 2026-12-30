import { BaseGame } from "../../core/BaseGame.js";
import { createVision, layout, rows } from "./vision.js";
import { embeddedModule } from "../../../engine/blood/embedded.js";
import { makeSight } from "../../../engine/sight/kernel.js";
import sightBytes from "../../../engine/sight/sight.wasm?url&inline";
import * as T from "three";
import { Art, sound } from "../legends/art.js";
import { hud, btn, meter, radar, dot } from "../legends/hud.js";
import { random, dist } from "../legends/math.js";
import {
  create,
  simulate,
  stages,
  rules,
  yaw,
  forces,
  getHQ,
  seen,
  valid,
  names,
} from "./sim.js";
const sightModule = embeddedModule(sightBytes);
const charcoal = 0x293848,
  steel = 0x708094,
  bone = 0xf5ebca,
  yellow = 0xffaf21;
function quarry(p, n) {
  p.clear();
  const r = random(n + 503),
    ground = [0xca834a, 0xd18d67, 0x927472, 0xdfb286, 0xba674c][n];
  p.box(ground, 0, -0.24, 0, 180, 0.45, 160);
  // The ore yard stands on worn hex pavers. Split service lanes lead out to the mines.
  for (let row = -4; row <= 4; row++)
    for (let col = -5; col <= 5; col++) {
      if (row * row + col * col > 24) continue;
      const x = -35 + col * 1.35,
        z = 4 + row * 1.35;
      p.box(
        new T.Color(0x9c796a).multiplyScalar(0.78 + r() * 0.36),
        x,
        0.008,
        z,
        1.31,
        0.048,
        1.31,
      );
      if (col === 4 && !(row % 2))
        p.box(yellow, x, 0.044, z, 0.17, 0.025, 1.24);
    }
  for (let j = 0; j < 52; j++)
    for (const d of [-1, 1]) {
      const v = j * 0.081;
      p.box(
        0x9c5e40,
        -30 + v + d * 0.57,
        0.04,
        9 + Math.sin(v) * 0.65,
        0.24,
        0.013,
        0.13,
        0.45,
      );
      p.box(
        0x9c5e40,
        -32 + d * 0.64 + Math.sin(v) * 0.71,
        0.04,
        1 - v,
        0.24,
        0.013,
        0.13,
        0.8,
      );
    }
  for (let j = 0; j < 3900; j++) {
    const x = r() * 124 - 62,
      z = r() * 94 - 47;
    if (Math.abs(x) > 46 || Math.abs(z) > 32) {
      if (j % 6) continue;
      const k = 1 + r() * 3;
      p.shadow(x, z, k * 1.65);
      for (let h = 0; h < 4; h++)
        p.disk(
          [0x733b39, 0x9b4834, 0xb85b39, 0xe6884c][h],
          x,
          (h + 0.5) * k * 0.41,
          z,
          k * (1.15 - 0.12 * h),
          k * 0.43,
          "cap",
        );
      continue;
    }
    if (j % 3) {
      p.box(
        new T.Color(ground).multiplyScalar(0.78 + r() * 0.48),
        x,
        0.007,
        z,
        0.3 + r() * 0.9,
        0.014,
        0.08 + r() * 0.22,
        r() * 0.4,
      );
      continue;
    }
    p.rock(
      j % 2 ? 0x9d553c : 0xe5a267,
      x,
      0.035,
      z,
      0.13 + r() * 0.28,
      0.14,
      0.16,
      r() * 6,
    );
    if (j % 21 === 0)
      for (let k = -2; k <= 2; k++)
        p.add(
          "gem",
          0xc29946,
          x + k * 0.088,
          0.22,
          z,
          0.084,
          0.3,
          0.06,
          0,
          r() * 0.52,
          -k * 0.36,
        );
  }
  for (let x = -42; x < 44; x += 2)
    for (const z of [-31, 31]) p.box(0xffc457, x, 0.045, z, 1.3, 0.05, 0.18);
  p.end();
}
function foundry(p, a, t) {
  const hq = a.kind === "hq",
    plant = a.kind === "barracks",
    c = a.side < 0 ? 0x009faa : 0xbd3722,
    l = a.side < 0 ? 0x61ffff : 0xff6042;
  const k = hq ? 1.32 : plant ? 0.99 : 0.76,
    scale = a.build ? 0.28 + 0.72 * (1 - a.build / rules[a.kind][5]) : 1;
  p.origin(a.x, a.z, 0, k * scale);
  p.shadow(0, 0, 3.8, 3.46);
  p.box(charcoal, 0, 0.24, 0, 4, 0.43, 3.5);
  p.box(steel, 0, 0.52, 0, 3.78, 0.26, 3.37);
  for (const x of [-1.57, 1.57])
    for (const z of [-1.35, 1.35]) {
      p.box(charcoal, x, 0.92, z, 0.73, 1.64, 0.72);
      p.box(yellow, x, 1.34, z, 0.79, 0.24, 0.76);
      p.box(bone, x, 1.75, z, 0.8, 0.18, 0.81);
    }
  if (hq || plant) {
    p.box(bone, 0, 1.56, 0, 3.25, 1.83, 2.88);
    p.box(charcoal, 0, 1.53, 1.52, 1.96, 2.05, 0.23);
    p.box(c, 0, 2.53, 0, 3.48, 0.21, 3.1);
    p.box(steel, 0, 2.75, 0, 2.47, 0.34, 2.58);
    p.box(charcoal, 0, 3, 0, 2.07, 0.24, 2.11);
    for (let j = -2; j <= 2; j++)
      p.box(l, j * 0.31, 2, 1.67, 0.22, 0.36, 0.065, 0, 0, 0, true);
    for (let j = 0; j < 6; j++)
      p.box(
        j % 2 ? steel : charcoal,
        0,
        0.66 - j * 0.1,
        1.78 + j * 0.18,
        1.64,
        0.16,
        0.24,
      );
    for (const x of [-1, 1]) {
      p.disk(charcoal, x, 3, -0.87, 0.35, hq ? 2.54 : 1.55);
      p.disk(yellow, x, hq ? 3.92 : 3.47, -0.87, 0.378, 0.21);
      p.box(c, x, 2.02, 0.04, 0.57, 0.97, 2.99);
      if (hq)
        for (let j = 0; j < 4; j++) {
          const h = (t * 0.84 + j * 0.58) % 2.32;
          p.rock(
            0xb7ada2,
            x + 0.28 * h,
            4.36 + h,
            -0.87 + h * 0.12,
            0.25 + h * 0.12,
            0.32,
            0.31,
          );
        }
    }
    p.disk(steel, 0, 3.13, 0.14, 0.78, 0.26);
    p.disk(c, 0, 3.28, 0.14, 0.57, 0.1);
    p.gem(l, 0, 3.58, 0.14, 0.19, 0.34, t, true);
    for (const sign of [-1, 1]) {
      p.box(charcoal, sign * 1.55, 1.63, 0.02, 0.72, 1.43, 1.7);
      for (let j = -2; j <= 2; j++)
        p.box(
          j === 0 ? yellow : steel,
          sign * 1.88,
          1.69,
          j * 0.31,
          0.18,
          1.03,
          0.16,
        );
      p.box(yellow, sign * 0.91, 0.64, 2.22, 0.13, 0.24, 1.58, 0, 0.37);
      for (let j = -3; j <= 3; j++)
        p.box(
          j % 2 ? charcoal : yellow,
          sign * 1.35,
          2.68,
          0.64 + j * 0.2,
          0.36,
          0.15,
          0.18,
        );
    }
  } else {
    p.disk(charcoal, 0, 1.46, 0, 1.45, 1.5, "cap");
    p.disk(c, 0, 2.22, 0, 1.25, 0.25);
    p.disk(bone, 0, 2.58, 0, 0.91, 0.52);
    if (a.kind === "relay") {
      p.gem(l, 0, 3.63, 0, 0.53, 0.86, t, true);
      p.ring(l, 0, 0, 1.34, 3.4);
    } else {
      p.origin(a.x, a.z, a.angle, k * scale);
      p.box(charcoal, 0, 3, 0, 1.35, 0.77, 1.56);
      p.box(bone, 0, 3.4, 0, 1.53, 0.22, 1.61);
      p.box(l, 0, 3, 1, 0.95, 0.32, 0.68, 0, 0, 0, true);
    }
  }
  p.origin();
  if (a.hp < a.max || a.build || a.queue.length) p.bar(a, k * 4.7, 3, l);
}
function rover(p, a, selected) {
  const mine = a.kind === "worker",
    k = a.kind === "titan" ? 1.21 : 0.93,
    c = a.side < 0 ? 0x0cc1c6 : 0xe94f36;
  p.origin(a.x, a.z, a.angle, k);
  p.shadow(0, 0, 1.17);
  if (selected) p.ring(0x67ff72, 0, 0, 1.12);
  for (const x of [-0.61, 0.61]) {
    p.box(charcoal, x, 0.35, 0, 0.33, 0.56, 1.47);
    for (let j = -1; j < 2; j++)
      p.add(
        "disk",
        steel,
        x * 1.27,
        0.31,
        j * 0.47,
        0.207,
        0.13,
        0.207,
        0,
        0,
        1.57,
      );
    p.box(mine ? yellow : bone, x, 0.67, 0, 0.39, 0.19, 1.55);
  }
  p.box(c, 0, 0.63, 0, 1.04, 0.69, 1.48);
  p.box(charcoal, 0, 0.91, 0.36, 0.92, 0.35, 0.72);
  p.box(bone, 0, 1.17, 0.31, 1.05, 0.17, 0.84);
  for (const x of [-0.31, 0.31])
    p.box(0xfff099, x, 0.64, 0.76, 0.17, 0.14, 0.04, 0, 0, 0, true);
  if (mine) {
    p.box(yellow, 0, 0.91, -0.44, 0.94, 0.18, 0.64);
    if (a.load) p.gem(0x54f5ff, 0, 1.21, -0.44, 0.49, 0.48, 0, true);
  } else {
    p.disk(c, 0, 1.25, -0.32, 0.42, 0.34);
    p.box(charcoal, 0, 1.41, 0.2, 0.3, 0.26, 1);
    p.gem(0x83fbff, 0, 1.41, 0.75, 0.13, 0.13, 0, true);
  }
  p.origin();
  if (selected || a.hp < a.max) p.bar(a, 1.88 * k, 1.35, c);
}
export default class extends BaseGame {
  setup() {
    const js = new URLSearchParams(location.search).get("kernel") === "js";
    this.sight = createVision(js ? null : () => makeSight(sightModule()));
    this.s = create(undefined, this.sight.update);
    this.world({
      fog: 0xffca9b,
      density: 0.005,
      sun: 0xffe6c6,
      power: 2.86,
      fill: 1.45,
    });
    this.p = new Art(this);
    this.p.camera(this.s.cam, 17, yaw, 1.05);
    const tex = (this.fog = new T.DataTexture(
      new Uint8Array(layout.width * rows),
      layout.width,
      rows,
      T.RedFormat,
    ));
    tex.minFilter = tex.magFilter = T.LinearFilter;
    const mesh = new T.Mesh(
      new T.PlaneGeometry(96, 68).rotateX(-Math.PI / 2),
      new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        depthTest: false,
        uniforms: { mapFog: { value: tex } },
        vertexShader:
          "varying vec2 v;void main(){v=vec2(uv.x,1.-uv.y);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
        fragmentShader:
          "varying vec2 v;uniform sampler2D mapFog;void main(){float d=texture2D(mapFog,v).r;gl_FragColor=vec4(.008,.015,.045,.87*smoothstep(.02,1.,d));}",
      }),
    );
    mesh.renderOrder = 12;
    this.scene.add(mesh);
  }
  step(dt, i) {
    const start = this.s.drag;
    let box = [];
    if (start && i.up("Mouse0"))
      box = forces(this.s)
        .filter((a) => {
          const p = new T.Vector3(a.x, 0.65, a.z).project(this.camera);
          return (
            (p.x - i.x) * (p.x - start.x) <= 0 &&
            (p.y - i.y) * (p.y - start.y) <= 0
          );
        })
        .map((a) => a.id);
    sound(this, simulate, dt, i, this.ground(i), box, this.sight.update);
  }
  draw() {
    const { s, p, input: i } = this;
    if (this.stage !== s.stage) {
      this.stage = s.stage;
      quarry(p, s.stage);
    }
    p.camera(s.cam, s.height, yaw, 1.05);
    p.begin();
    // No all-visible flash at startup. Only re-upload changed simulation steps.
    if (this.uploaded !== this.sight.steps) {
      const a = this.fog.image.data;
      for (let j = 0; j < a.length; j++)
        a[j] = s.history[j] === 2 ? 0 : s.history[j] === 1 ? 134 : 255;
      this.fog.needsUpdate = true;
      this.uploaded = this.sight.steps;
    }
    for (const b of s.units)
      if (b.side < 0 || seen(s, b))
        b.fixed ? foundry(p, b, s.t) : rover(p, b, s.selected.includes(b.id));
    for (const n of s.nodes)
      if (n.stock) {
        p.shadow(n.x, n.z, 2.6);
        const r = random(n.id);
        for (let j = 0; j < 13; j++) {
          const h = 0.54 + r() * 1.14;
          p.add(
            "gem",
            j % 3 === 0 ? 0x04eaff : 0x1489ec,
            n.x + r() * 2.9 - 1.45,
            h * 0.45,
            n.z + r() * 2 - 1,
            0.37,
            h,
            0.36,
            r() * 2,
            r() - 0.5,
            r() - 0.5,
          );
        }
        p.glow(0x05dbff, n.x, 1, n.z, 2, true);
      }
    const aim = this.ground(i);
    if (s.mode && aim)
      p.ring(valid(s, aim) ? 0x63ff8f : 0xff492b, aim.x, aim.z, 2.3);
    p.effects(s);
    p.end();
    if (!s.drag && !this.dragging && s.t < this.next && !s.transition) return;
    this.dragging = !!s.drag;
    this.next = s.t + 0.13;
    const h = getHQ(s),
      relays = s.units.filter((v) => v.kind === "relay"),
      queue = s.units
        .filter((v) => v.queue.length)
        .map(
          (v) =>
            `${v.queue[0].kind} ${Math.ceil(v.queue[0].left)}s ×${v.queue.length}`,
        );
    let extra = radar(
      96,
      68,
      s.nodes
        .filter((n) => n.stock)
        .map((n) => dot(n, "#26abff", 2.1))
        .join("") +
        s.units
          .filter(
            (v) =>
              v.side < 0 || seen(s, v) || v.kind === "hq" || v.kind === "relay",
          )
          .map((v) =>
            dot(
              v,
              v.side < 0
                ? "#64ffd1"
                : v.kind === "relay"
                  ? "#ffbf3f"
                  : "#ff5533",
              v.fixed ? 2.15 : 1,
            ),
          )
          .join("") +
        `<rect x="${s.cam.x - s.height * 0.85}" y="${s.cam.z - s.height * 0.54}" width="${s.height * 1.7}" height="${s.height * 1.08}" fill="none" stroke="white" stroke-width=".6"/>`,
    );
    if (s.drag) {
      const a = s.drag;
      extra += `<div style="position:absolute;left:${50 + 50 * Math.min(i.x, a.x)}%;top:${50 - 50 * Math.max(i.y, a.y)}%;width:${50 * Math.abs(i.x - a.x)}%;height:${50 * Math.abs(i.y - a.y)}%;border:1px solid #9effd0;background:#53ffae29"></div>`;
    }
    if (s.transition)
      extra += `<div class="panel lgmenu"><b>Sector clear · choose doctrine</b><br>${["1 · +110 opening ore", "2 · +20% assembly", "3 · +16% armor"].map((l, j) => btn("tech" + j, l, true)).join("")}</div>`;
    hud(
      this,
      "iron",
      `${s.stage + 1}/5  ${stages[s.stage]}`,
      meter(h.hp, h.max, "#27b7bc", "HQ") +
        `<b>◆ ${s.ore} ore</b> · Fleet ${forces(s).length}/38<br>Pulse Mk ${s.rank + 1} · ${s.selected.length} selected` +
        (queue.length ? "<br>" + queue.join(" · ") : ""),
      `<b>${relays.length ? `Break ${relays.length} gold relays` : "Destroy red HQ"}</b> · Raid ${s.wave + 1} in ${Math.ceil(s.waveT)}s<br>` +
        btn("home", "Home") +
        btn("front", "Red HQ") +
        btn("army", "F Army") +
        btn("miners", "Workers"),
      names
        .map((k, j) =>
          btn(
            k,
            `${j + 1} ${k} ${rules[k]?.[4] ?? (j === 5 ? 180 + s.rank * 90 : 85)}`,
            s.mode === k,
          ),
        )
        .join(""),
      s.mode
        ? "Left click in clear ring to build · Right click cancels"
        : "Drag select · Right click order / mine · WASD pan · Wheel zoom · Space HQ · Build barracks to train",
      extra,
    );
  }
}
