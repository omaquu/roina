import * as T from "three";
import { list } from "./math.js";
export const TAU = Math.PI * 2;
export function put(parent, obj, x = 0, y = 0, z = 0) {
  parent.add(obj);
  obj.position.set(x, y, z);
  return obj;
}
export const group = (p, ...xyz) => put(p, new T.Group(), ...xyz);
export const flat = (color, props = {}) =>
  new T.MeshBasicMaterial({ color, toneMapped: false, ...props });
export const lit = (color, props = {}) =>
  new T.MeshStandardMaterial({
    color,
    roughness: 0.72,
    flatShading: true,
    ...props,
  });
export function mesh(p, g, c, ...xyz) {
  return put(p, new T.Mesh(g, c.isMaterial ? c : lit(c)), ...xyz);
}
export function box(p, c, x, y, z, w, h, d) {
  return mesh(p, new T.BoxGeometry(w, h, d), c, x, y, z);
}
export function tube(p, c, x, y, z, r, h, b = r, n = 16) {
  return mesh(p, new T.CylinderGeometry(r, b, h, n), c, x, y, z);
}
export function gem(p, c, x, y, z, r) {
  return mesh(p, new T.IcosahedronGeometry(r, 0), c, x, y, z);
}
export function ring(p, c, x, y, z, r, w) {
  let m = mesh(p, new T.RingGeometry(r - w, r, 64), c, x, y, z);
  m.rotation.x = -Math.PI / 2;
  return m;
}
export function paint(w, h, draw) {
  let c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d"), w, h);
  let t = new T.CanvasTexture(c);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
export function floor(p, map, x, y, z, w, d) {
  let m = mesh(p, new T.PlaneGeometry(w, d), flat(0xffffff, { map }), x, y, z);
  m.rotation.x = -Math.PI / 2;
  return m;
}
export function glowMap() {
  return paint(128, 128, (c) => {
    let g = c.createRadialGradient(64, 64, 0, 64, 64, 64);
    for (let [n, v] of [
      [0, 1],
      [0.12, 0.8],
      [0.45, 0.18],
      [1, 0],
    ])
      g.addColorStop(n, `rgba(255,255,255,${v})`);
    c.fillStyle = g;
    c.fillRect(0, 0, 128, 128);
  });
}
export function glow(p, map, color, x, y, z, r, opacity = 0.65) {
  let m = put(
    p,
    new T.Sprite(
      new T.SpriteMaterial({
        map,
        color,
        transparent: true,
        opacity,
        depthWrite: false,
        blending: T.AdditiveBlending,
        toneMapped: false,
      }),
    ),
    x,
    y,
    z,
  );
  m.scale.setScalar(r);
  return m;
}
// Static coloured shapes with one instance buffer per primitive. Batches belong to their scene.
export function batch(parent, shadows = false) {
  let data = {};
  function add(type, c, x, y, z, w, h, d, ry = 0, rx = 0, rz = 0) {
    (data[type] ??= []).push([c, x, y, z, w, h, d, ry, rx, rz]);
  }
  return {
    add,
    build() {
      let geom = {
        box: () => new T.BoxGeometry(),
        rock: () => new T.DodecahedronGeometry(0.5),
        cone: () => new T.ConeGeometry(0.5, 1, 7),
        cyl: () => new T.CylinderGeometry(0.5, 0.5, 1, 10),
        roof: () => new T.ConeGeometry(0.707, 1, 4, 1, false, Math.PI / 4),
      };
      for (let [key, items] of Object.entries(data)) {
        let shape = key.replace("Light", ""),
          g = geom[shape](),
          m = put(
            parent,
            new T.InstancedMesh(
              g,
              key === shape ? lit(0xffffff) : flat(0xffffff),
              items.length,
            ),
          ),
          o = new T.Object3D();
        m.castShadow = m.receiveShadow = shadows && key === shape;
        items.forEach(([c, x, y, z, w, h, d, ry, rx, rz], i) => {
          o.position.set(x, y, z);
          o.scale.set(w, h, d);
          o.rotation.set(rx, ry, rz, "YXZ");
          o.updateMatrix();
          m.setMatrixAt(i, o.matrix);
          m.setColorAt(i, new T.Color(c));
        });
      }
      data = {};
    },
  };
}
export function disposeBatch(p) {
  p.traverse((m) => {
    if (m.isInstancedMesh) {
      m.dispose();
      m.geometry.dispose();
      m.material.dispose();
    }
  });
  p.clear();
}
export function sound(g) {
  for (let e of g.s.events.splice(0)) {
    if (typeof e === "string") g.audio.sfx(e);
    else if (e.say) g.audio.say(e.say);
    else g.audio.tone(...e);
  }
}
export function hud(tint, html, extra = "") {
  return `<style>.cv{position:absolute;inset:0;--c:${tint};color:#fffaf0;font:600 clamp(12px,1.9vh,18px)/1.35 'Barlow Condensed',Arial,sans-serif;letter-spacing:.035em;text-shadow:0 1px 3px #081529}.cv .pane,.cv button{background:#09162aeb;color:inherit;border:1px solid color-mix(in srgb,var(--c) 48%,transparent);border-radius:8px;box-shadow:0 3px 14px #0003;padding:.45em .78em}.cv button{font:inherit;letter-spacing:inherit;cursor:pointer;min-height:34px;pointer-events:auto}.cv button:hover,.cv button.on{color:#141931;background:var(--c);text-shadow:none}.cv b{color:var(--c);font-weight:700}.cv .top{position:absolute;left:1.6%;top:2%;max-width:calc(97% - 190px)}.cv .mid{position:absolute;left:50%;transform:translateX(-50%);text-align:center}.cv .low{bottom:2%;width:max-content;max-width:96%}.cv .pop{top:50%;transform:translate(-50%,-50%);width:min(580px,88%);padding:1.3em;background:#09152af7;font-size:1.16em}.cv .pop button{width:95%;margin:.3em auto;display:block}.cv .pop h2{color:var(--c);margin:.1em auto .4em;font-size:1.6em}.cv .pop p{margin:.5em 0 1em}${extra}</style><div class="cv">${html}</div>`;
}
export const button = (id, label, on = false) =>
  `<button data-action="${id}" class="${on ? "on" : ""}">${label}</button>`;
export const pop = (title, desc, options) =>
  `<section class="pane mid pop"><h2>${title}</h2><p>${desc}</p>${list(options.length, (k) => button("pick" + k, `${k + 1}　${options[k]}`)).join("")}</section>`;
