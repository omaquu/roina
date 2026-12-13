import * as T from "three";
import { disposeTree } from "../../core/BaseGame.js";
import { Batch, ground, random } from "./batch.js";
import { plaza, yard, ward } from "./districts.js";
import { jungle, town } from "../frontier/range.js";
import { animate, device } from "./actors.js";
import { bearing, dist } from "./kernel.js";
const worlds = {
  cyber: [
    plaza,
    0x08122a,
    0x43637c,
    0x253951,
    0.015,
    0x93d9ff,
    1.77,
    1.18,
    0x56fafa,
  ],
  extraction: [
    yard,
    0x7284ac,
    0xffd5a5,
    0xc1b8c0,
    0.009,
    0xffbc8a,
    3.8,
    1.78,
    0xffcf57,
  ],
  hollow: [
    ward,
    0x101715,
    0x091510,
    0x091713,
    0.064,
    0xaab4a1,
    0.12,
    0.43,
    0x93ff79,
  ],
  dino: [
    jungle,
    0x459ad3,
    0xffefb7,
    0xb7d2a3,
    0.014,
    0xffedb2,
    3.2,
    1.67,
    0xbffc65,
  ],
  dust: [
    town,
    0x9a7281,
    0xffc67f,
    0xe39a63,
    0.009,
    0xffbc71,
    3.39,
    1.65,
    0xffc96a,
  ],
};
export function audio(g) {
  for (let { name, pan } of g.s.events) {
    if (name === "shot")
      g.audio.tone(
        g.s.mode === "dust" ? 320 : 570,
        0.14,
        0.12,
        "triangle",
        pan,
        97,
      );
    else g.audio.sfx(name, pan);
  }
  g.s.events = [];
}
export function build(g, kind) {
  let s = g.s;
  g.lockPointer = true;
  if (g.root) {
    for (let node of [g.root, g.hand]) {
      node.removeFromParent();
      disposeTree(node);
    }
  }
  let [create, sky, horizon, fog, density, sun, power, fill, tint] =
    worlds[kind];
  g.kind = kind;
  g.layout = s.layout;
  g.tint = "#" + tint.toString(16).padStart(6, "0");
  g.sun.position.set(
    17,
    kind === "dust" || kind === "extraction" ? 9 : 24,
    -22,
  );
  g.sun.target.position.set(0, 0, 0);
  g.world({ sky, horizon, fog, density, sun, power, fill });
  g.sun.castShadow = kind !== "hollow";
  let root = (g.root = new T.Group());
  g.scene.add(root);
  ground(root, kind, s.r + 4);
  let r = random(413 + s.stage * 7),
    b = new Batch(root, kind);
  create(b, s, r);
  b.flush();
  g.live = new Batch(root, kind, true);
  g.hand = new T.Group();
  g.camera.add(g.hand);
  g.hand.scale.setScalar(kind === "hollow" ? 0.62 : 0.72);
  const gear = new Batch(g.hand, kind);
  device(gear, kind, tint);
  gear.flush();
  g.hand.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = o.receiveShadow = false;
      o.renderOrder = 10;
      o.material.depthTest = true;
      o.material.depthWrite = true;
    }
  });
  if (kind === "hollow") {
    let light = (g.lamp = new T.SpotLight(0xfff8cf, 84, 24, 0.46, 0.39, 1.49));
    root.add(light, light.target);
    light.castShadow = false;
    g.red = new T.PointLight(0xff2420, 6, 6);
    g.red.position.set(0, 2.52, 16);
    root.add(g.red);
  }
  if (kind === "cyber") {
    g.mag = new T.PointLight(0xff139b, 210, 14);
    root.add(g.mag);
    for (let z of [21, -7]) {
      let l = new T.PointLight(0x20ddff, 130, 17);
      l.position.set(-4, 4, z);
      root.add(l);
    }
  }
  let partic = new T.BufferGeometry(),
    pts = [];
  for (let i = 0; i < 1650; i++)
    pts.push(r() * 88 - 44, r() * 20, r() * 88 - 44);
  partic.setAttribute("position", new T.Float32BufferAttribute(pts, 3));
  g.air = new T.Points(
    partic,
    new T.PointsMaterial({
      color: tint,
      size: kind === "extraction" ? 0.071 : 0.038,
      transparent: true,
      opacity: 0.66,
      depthWrite: false,
    }),
  );
  root.add(g.air);
}
export function sync(g, kind) {
  let { s, camera: c } = g,
    p = s.p;
  if (g.kind !== kind || g.layout !== s.layout) build(g, kind);
  let bob = Math.sin(s.travel * (s.ride ? 1.9 : 3.37)),
    t = s.time;
  c.position.set(p.x, (s.eye || 1.62) + bob * (s.ride ? 0.055 : 0.025), p.z);
  c.rotation.set(p.pitch + s.kick, -p.yaw, 0, "YXZ");
  let f = s.zoom ? 37 : 67;
  if (c.fov !== f) {
    c.fov = f;
    c.updateProjectionMatrix();
  }
  g.sun.position.set(
    p.x + 17,
    kind === "dust" || kind === "extraction" ? 9 : 24,
    p.z - 22,
  );
  g.sun.target.position.set(p.x, 0, p.z);
  g.air.position.set(
    Math.sin(t * 0.29) * 4,
    -(t * (kind === "cyber" ? 4.5 : 0.94)) % 10,
    Math.cos(t * 0.17) * 5,
  );
  if (kind === "hollow") {
    g.lamp.position.copy(c.position);
    g.lamp.target.position.copy(c.position).add(c.getWorldDirection(g.hit));
    g.lamp.intensity = s.light
      ? (110 + 6 * Math.sin(t * 37)) *
        (s.charge < 14 && Math.sin(t * 14) > 0.7 ? 0.3 : 1)
      : 0;
  }
  if (kind === "cyber") g.mag.position.set(s.goal.x, 3, s.goal.z);
  g.hand.visible = !s.zoom && !g.engine.free;
  g.hand.position.set(
    Math.min(0.31, c.aspect * 0.18) + 0.007 * bob,
    -0.194 +
      Math.sin(t * 2) * 0.004 +
      Math.abs(bob) * 0.007 -
      (s.reload > 0 ? 0.14 : 0),
    -0.514 + s.kick * 0.74,
  );
  g.hand.rotation.set(-0.21 + s.kick * 2, 0.24, -0.14 + 0.025 * bob);
  g.live.reset();
  animate(g.live, s, kind);
  g.live.flush();
}
export const nearest = (s, list) =>
  list.reduce((q, a) => (!q || dist(s.p, a) < dist(s.p, q) ? a : q), null);
export const btn = (id, label) =>
  `<button data-action="${id}" style="padding:7px 12px;color:var(--ink);background:#162125;border:1px solid currentColor;font:inherit;pointer-events:auto;cursor:pointer;margin:4px">${label}</button>`;
export const modal = (html) =>
  `<div style="position:absolute;left:50%;top:48%;transform:translate(-50%,-50%);background:#081217f2;border-top:3px solid var(--ink);padding:20px;max-width:90%;width:max-content;text-align:center;line-height:1.75">${html}</div>`;
export const bar = (n, max = 100, c = "var(--ink)") =>
  `<span style="display:inline-block;width:clamp(54px,8vw,164px);height:6px;vertical-align:middle;background:#6c797866"><span style="display:block;background:${c};width:${Math.round((100 * Math.max(0, n)) / max)}%;height:100%"></span></span>`;
function map(s, points) {
  let r = s.r;
  return modal(
    `<svg style="width:min(55vw,52vh);display:block" viewBox="${-r} ${-r} ${r * 2} ${r * 2}">${s.walls.map((o) => `<rect x="${o.x - o.w / 2}" y="${o.z - o.d / 2}" width="${o.w}" height="${o.d}" fill="#52636b"/>`).join("")}${points.map(([a, c]) => `<circle cx="${a.x}" cy="${a.z}" r="${r * 0.025}" fill="${c || "#ffe64d"}"/>`).join("")}<path fill="white" transform="translate(${s.p.x} ${s.p.z}) rotate(${(s.p.yaw * 180) / Math.PI}) scale(${r * 0.025})" d="M0 -3L1.45 1L0 0L-1.45 1Z"/></svg>▲ You　 • Objective　 <span style="color:#ff7359">• Threat</span>　 <span style="color:#6beec1">• Supply / Exit</span>`,
  );
}
export function hud(
  g,
  {
    title,
    sectors,
    perks,
    task,
    sub,
    goal,
    caption,
    points = [],
    stats,
    hint,
    prompt = "",
    panel = "",
    extra = "",
  },
) {
  let s = g.s,
    c = g.tint,
    retro = g.kind === "hollow",
    v = s.hurt
      ? "#b01521aa"
      : s.slow
        ? "#cd662b66"
        : retro
          ? "#030608cc"
          : "#05112244";
  const diff = goal ? bearing(s.p, goal) - s.p.yaw : 0;
  let indicator = goal
    ? `<span style="color:${c}"><span style="display:inline-block;transform:rotate(${Math.round(diff * 57.296)}deg)">▲</span> ${caption}　${Math.ceil(dist(goal, s.p))}m</span>`
    : "";
  let center = s.choose
    ? modal(
        `<b style="font-size:1.4em;color:${c}">${sectors[s.stage - 1]} complete</b><br>Choose a lasting upgrade<br>${perks.map((k, j) => btn("perk" + (j + 1), `${j + 1}  ${k}`)).join("")}`,
      )
    : s.map
      ? map(s, points)
      : panel;
  g.ui(`<div style="position:absolute;inset:0;--ink:${c};box-shadow:inset 0 0 12vmin ${v};font:500 clamp(11px,1vw,16px)/1.52 'IBM Plex Mono',monospace;text-shadow:0 1px 3px #000;color:white;letter-spacing:.01em">
 <div style="position:absolute;top:3%;left:2%;max-width:min(65%,calc(100% - 205px));background:linear-gradient(90deg,#051116dc,#05111691 78%,transparent);padding:8px 26px 8px 12px;border-left:3px solid ${c}"><b style="font-size:1.12em;color:${c};letter-spacing:.09em">${title}</b><br><span style="opacity:.8">0${s.stage} / 0${sectors.length}　${sectors[s.stage - 1]}</span><br>${task}<br>${sub}<br>${indicator}</div>
 ${extra}<div style="position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);color:${s.hit ? "#ffbf6a" : "#fff"};font-size:22px">${s.hit ? "✕" : retro ? "·" : "⌖"}</div>
 ${s.hurt && s.source ? `<div style="position:absolute;left:50%;top:50%;color:#ff6043;font-size:30px;transform:translate(-50%,-50%) rotate(${bearing(s.p, s.source) - s.p.yaw}rad) translateY(-12vh)">▲</div>` : ""}
 <div style="position:absolute;left:50%;bottom:21%;transform:translateX(-50%);text-align:center;max-width:94%;background:#030e16bc;color:${c};font-weight:bold">${prompt}${s.notice ? "<br>" + s.msg : ""}</div>
 <div style="position:absolute;bottom:0;left:0;right:0;padding:16px 2% 12px;background:linear-gradient(transparent,#030b12d9 35%);text-align:center"><div style="display:flex;justify-content:space-between;align-items:center;gap:7px;flex-wrap:wrap;font-weight:bold"><span>+ ${Math.ceil(s.hp)} ${bar(s.hp, s.max, s.hp < 35 ? "#ff6458" : c)}　⚡ ${bar(retro ? s.charge : s.energy)}</span><span>${stats}</span></div><div style="color:#e2ebec;margin-top:6px">WASD move · Shift run · Mouse / ↑↓←→ look · B map · ${hint}</div></div>${center}</div>`);
}
