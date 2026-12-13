import * as T from "three";
import { clamp, angle, dist, wrap, rand } from "./math.js";
export function group(p, x = 0, y = 0, z = 0) {
  const g = new T.Group();
  p.add(g);
  g.position.set(x, y, z);
  return g;
}
export function kit(root) {
  const shapes = {
    box: new T.BoxGeometry(),
    rock: new T.DodecahedronGeometry(1),
    gem: new T.OctahedronGeometry(),
    ball: new T.IcosahedronGeometry(1, 1),
    post: new T.CylinderGeometry(1, 1, 1, 10),
    spire: new T.ConeGeometry(1, 1, 7),
    robe: new T.CylinderGeometry(0.56, 1, 1, 10),
    ring: new T.TorusGeometry(1, 0.044, 6, 36),
    coin: new T.CircleGeometry(1, 48),
  };
  const mats = new Map(),
    sets = {},
    tmp = new T.Object3D();
  function mat(c, lit) {
    let key = c + "_" + lit;
    if (!mats.has(key))
      mats.set(
        key,
        lit
          ? new T.MeshBasicMaterial({ color: c, toneMapped: false })
          : new T.MeshStandardMaterial({
              color: c,
              roughness: 0.79,
              flatShading: true,
            }),
      );
    return mats.get(key);
  }
  function add(p, k, c, x, y, z, w, h = w, d = w, lit = false) {
    const m = new T.Mesh(shapes[k] || k, c.isMaterial ? c : mat(c, lit));
    m.scale.set(w, h, d);
    m.position.set(x, y, z);
    p.add(m);
    m.castShadow = !lit;
    m.receiveShadow = !lit;
    return m;
  }
  function batch(k, c, x, y, z, w, h = w, d = w, rx = 0, ry = 0, rz = 0) {
    tmp.position.set(x, y, z);
    tmp.rotation.set(rx, ry, rz);
    tmp.scale.set(w, h, d);
    tmp.updateMatrix();
    (sets[k] ??= []).push([tmp.matrix.clone(), new T.Color(c)]);
  }
  function flush(parent = root, cast = false) {
    for (const [k, list] of Object.entries(sets)) {
      const mesh = new T.InstancedMesh(
        shapes[k],
        mat(0xffffff, false),
        list.length,
      );
      mesh.receiveShadow = true;
      mesh.castShadow = cast;
      list.forEach(([m, c], j) => {
        mesh.setMatrixAt(j, m);
        mesh.setColorAt(j, c);
      });
      parent.add(mesh);
      delete sets[k];
    }
  }
  let pixels = new Uint8Array(64 * 64 * 4);
  for (let j = 0; j < 4096; j++) {
    const v = Math.max(
      0,
      1 - Math.hypot((j % 64) - 31.5, (j >> 6) - 31.5) / 32,
    );
    pixels.set([255, 255, 255, 255 * v * v], j * 4);
  }
  let texture = new T.DataTexture(pixels, 64, 64);
  texture.magFilter = T.LinearFilter;
  texture.needsUpdate = true;
  function glow(p, c, x, y, z, size, a = 0.72) {
    const g = new T.Sprite(
      new T.SpriteMaterial({
        map: texture,
        color: c,
        depthWrite: false,
        transparent: true,
        opacity: a,
        blending: T.AdditiveBlending,
      }),
    );
    p.add(g);
    g.scale.set(size, size, 1);
    g.position.set(x, y, z);
    return g;
  }
  function shadow(p, size = 1.28) {
    const m = add(
      p,
      "coin",
      new T.MeshBasicMaterial({
        color: 0x160e25,
        map: texture,
        transparent: true,
        depthWrite: false,
        opacity: 0.78,
      }),
      0,
      0.043,
      0,
      size,
      size,
      1,
      true,
    );
    m.rotation.x = -Math.PI / 2;
    return m;
  }
  function flame(p, x, y, z, size = 1) {
    let f = group(p, x, y, z);
    f.scale.setScalar(size);
    for (let i = 0; i < 7; i++)
      add(
        f,
        "gem",
        [0xff8a15, 0xffcb37, 0xffef99][i % 3],
        0.24 * Math.sin(i * 4),
        0.27 + i * 0.05,
        0.2 * Math.cos(i * 4),
        0.16,
        0.33 + i * 0.055,
        0.16,
        true,
      ).rotation.z = Math.sin(i * 3) * 0.28;
    glow(f, 0xff8826, 0, 0.7, 0, 4, 0.9);
    return f;
  }
  return { add, batch, flush, glow, shadow, flame };
}
export function dust(parent, n, c, range, h, size = 0.065, seed = 19) {
  let list = [],
    r = rand(seed);
  for (let i = 0; i < n; i++)
    list.push((r() - 0.5) * range, r() * h, (r() - 0.5) * range);
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(list, 3));
  const p = new T.Points(
    geo,
    new T.PointsMaterial({
      color: c,
      size,
      transparent: true,
      opacity: 0.84,
      depthWrite: false,
    }),
  );
  parent.add(p);
  return p;
}
export function segment(m, x, y, z, X, Y, Z) {
  let v = new T.Vector3(X - x, Y - y, Z - z);
  m.position.set((x + X) / 2, (y + Y) / 2, (z + Z) / 2);
  m.scale.y = v.length();
  m.quaternion.setFromUnitVectors(new T.Vector3(0, 1, 0), v.normalize());
}
export function sound(g) {
  for (const e of g.s.events) {
    if (typeof e === "number") {
      for (let j of [1, 1.5, 2, 3])
        g.audio.tone(e * j, 3 / j, 0.15 / j, "sine", Math.sin(j) * 0.42);
    } else if (e[0] === ":") g.audio.say(e.slice(1));
    else if (e.includes(" ")) g.audio.say(e);
    else g.audio.sfx(e);
  }
  g.s.events.length = 0;
}
export const bar = (f, c, w = "100%") =>
  `<div style="width:${w};height:8px;box-shadow:0 0 0 1px #dcc99980;background:#0b0b16;margin:6px 0"><div style="height:100%;width:${Math.round(clamp(f, 0, 1) * 100)}%;background:${c}"></div></div>`;
export const compass = (s, t, yaw = 0) =>
  `<span style="color:var(--ink);display:inline-block;font-size:21px;line-height:18px;transform:rotate(${Math.round(wrap(angle(s, t) - yaw) * 57.296)}deg)">↑</span> ${Math.round(dist(s, t))} m`;
export function hud(g, ink, icon, title, info, goal, controls, extra = "") {
  g.ui(`<div style="--ink:${ink};position:absolute;inset:0;color:#fffbef;font:600 clamp(12px,1.08vw,17px)/1.44 system-ui;text-shadow:0 2px 3px #0009;background:linear-gradient(0deg,#08070dc9,transparent 17%)">
 <div style="position:absolute;left:2%;top:3%;max-width:min(53vw,450px);display:flex;align-items:flex-start;gap:12px;padding:8px 26px 10px 9px;background:linear-gradient(96deg,#110d1dd9,#151421aa 73%,transparent);border-radius:34px 0 0 34px"><span style="text-align:center;flex:none;width:47px;height:47px;border-radius:50%;border:1px solid var(--ink);box-shadow:inset 0 0 0 4px #18141c, inset 0 0 0 5px #ffe6bf55;font:29px/47px Georgia;color:var(--ink)">${icon}</span><div><div style="letter-spacing:.13em;color:var(--ink);text-transform:uppercase;font-size:.84em">${title}</div>${info}</div></div>
 <div style="position:absolute;bottom:2.1%;width:100%;text-align:center"><div style="margin:0 auto 10px;width:fit-content;max-width:92%;background:#121220b8;padding:5px 18px;border-bottom:1px solid var(--ink);font-size:1.12em">${g.s.notice > 0 ? g.s.msg : goal}</div>${controls
   .split("|")
   .map((v) => {
     let [k, ...rest] = v.split(" ");
     return `<span style="display:inline-block;margin:2px .62em"><span style="border:1px solid #fff9;border-radius:3px;padding:1px 5px;margin-right:5px;font-size:.87em">${k}</span>${rest.join(" ")}</span>`;
   })
   .join("")}</div>${extra}</div>`);
}
export function panel(inside) {
  return `<div style="position:absolute;top:44%;left:50%;transform:translate(-50%,-50%);background:#100f1deb;border:1px solid var(--ink);text-align:center;min-width:min(390px,85vw);padding:22px;line-height:1.8">${inside}</div>`;
}
export function label(g, obj, text, color = "#ffeda5", dy = 0) {
  let a = new T.Vector3(...obj).project(g.camera);
  if (a.z > 1 || a.z < -1 || Math.abs(a.x) > 0.95 || Math.abs(a.y) > 0.9)
    return "";
  return `<div style="position:absolute;left:${(50 + 50 * a.x).toFixed(1)}%;top:${(50 - 50 * a.y + dy).toFixed(1)}%;transform:translate(-50%,-50%);color:${color};padding:1px 6px;background:#13111dad;border-bottom:1px solid;white-space:nowrap">${text}</div>`;
}
