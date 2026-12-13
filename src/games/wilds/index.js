import * as T from "three";
import { BaseGame } from "../../core/BaseGame.js";
import { Batch, walker, audio, hud, bar, btn } from "../atlas/view.js";
import { clamp, hash, noise, mix, tau, price } from "../atlas/math.js";
import {
  create,
  simulate,
  land,
  biome,
  target,
  size,
  hues,
  kinds,
  dist,
  recipe,
  equipment,
  unlit,
} from "./sim.js";

const ochre = 0xffbe48,
  light = 0xffeb98,
  stone = 0x69717d,
  trim = 0xc9bb9a;
function ground(a, b) {
  const g = new T.PlaneGeometry(size, size, 20, 20);
  g.rotateX(-Math.PI / 2);
  g.translate((a + 0.5) * size, 0, (b + 0.5) * size);
  const p = g.attributes.position,
    c = new T.Color(),
    cols = [];
  for (let j = 0; j < p.count; j++) {
    const x = p.getX(j),
      z = p.getZ(j),
      y = land(x, z),
      forest = biome(x, z, y) === "Cedar wood";
    p.setY(j, y);
    const slope = Math.hypot(y - land(x + 0.5, z), y - land(x, z + 0.5)),
      variation = noise(x * 0.14, z * 0.14);
    c.set(
      y < -0.1
        ? 0x237788
        : y < 0.8
          ? 0xebd2a3
          : y > 31
            ? 0xebefff
            : slope > 0.74
              ? 0x8b8995
              : forest
                ? 0x507846
                : y > 21
                  ? 0x999d88
                  : 0x9ca546,
    );
    if (y > 0.8 && y < 21 && !forest && slope < 0.74)
      c.lerp(new T.Color(0xf4b944), clamp(variation * 1.3, 0, 1));
    c.multiplyScalar(0.81 + 0.24 * variation);
    cols.push(c.r, c.g, c.b);
  }
  g.setAttribute("color", new T.Float32BufferAttribute(cols, 3));
  g.computeVertexNormals();
  const trees = [],
    grass = [];
  for (let j = 0; j < 68; j++) {
    const x = (a + hash(a, b, j + 26)) * size,
      z = (b + hash(a, b, j + 92)) * size,
      y = land(x, z);
    if (
      y < 0.94 ||
      y > 32 ||
      (Math.abs(x) < 6 && Math.abs(z) < 12) ||
      Math.hypot(x - 9, z + 17) < 6
    )
      continue;
    const dense = biome(x, z, y) === "Cedar wood";
    if (j > (dense ? 39 : 9) || Math.hypot(x, z) < 25) continue;
    trees.push({
      x,
      y,
      z,
      h: 3 + hash(j, b) * 7,
      gold: hash(j, a, b) > 0.76,
      snow: y > 22,
    });
  }
  for (let j = 0; j < 1850; j++) {
    const x = (a + hash(j, a, 77 + b)) * size,
      z = (b + hash(j, b, 80 + a)) * size,
      y = land(x, z);
    if (y < 0.63 || y > 24) continue;
    grass.push({ x, y, z, r: hash(j, 8 + a, b), flower: j % 8 === 0 });
  }
  if (!a && !b) trees.push({ x: 6.4, y: land(6.4, 1), z: 1, h: 9, gold: true });
  if (a === -1 && b === -1)
    trees.push(
      { x: -8.5, y: land(-8.5, -4), z: -4, h: 11 },
      { x: -9, y: land(-9, -7), z: -7, h: 7, gold: true },
    );
  return { g, trees, grass };
}
function grove(b, q, t) {
  const { x, y, z, h, gold, snow } = q;
  b.push(x, y - 0.34, z, 0, 0, 0, h * 0.14);
  b.put("cone", 0, 2.4, 0, 0.39, 6.6, 0.39, gold ? 0xddcdb6 : 0x684338);
  for (let n = 0; n < 4; n++) {
    const r = 1.97 - n * 0.335,
      k = 2.7 + n * 1.21;
    const c = gold
      ? [0xab5c1e, 0xd97518, 0xed9b22, 0xffc73a][n]
      : [0x1d4643, 0x236453, 0x2a7552, 0x499454][n];
    b.put(
      "cone",
      Math.sin(t * 0.8 + x) * n * 0.018,
      k,
      0,
      r,
      3.8 - n * 0.23,
      r,
      c,
      x + n * 0.27,
    );
    if (snow)
      b.put(
        "cone",
        0,
        k + 0.47,
        0,
        r * 0.86,
        3.4 - n * 0.23,
        r * 0.86,
        0xe9f3ff,
        x + n * 0.27,
      );
  }
  b.pop();
}
function shrine(b, a, t) {
  const y = land(a.x, a.z),
    glow = a.lit ? 0x5dffe9 : 0xffe185;
  b.push(a.x, y, a.z);
  for (let k = 0; k < 5; k++)
    b.cyl(0, -0.8 + k * 0.31, 0, 4.35 - k * 0.41, 0.43, k % 2 ? stone : trim);
  for (let j = 0; j < 7; j++) {
    const d = j - 3,
      x = d * 1.13,
      z = Math.abs(d) * 0.69,
      h = 8.25 - Math.sqrt(Math.abs(d)) * 2.35;
    b.box(x, h * 0.5, z, 1.04, h, 1.4, j % 2 ? stone : 0x8b8b88, 0, -0.036 * d);
    b.put("rock", x, h - 0.15, z, 0.68, 0.89, 0.85, 0xa69d8f, d);
    b.box(
      x,
      h * 0.78,
      z + 0.76,
      0.076,
      h * 0.27,
      0.074,
      goldColor(j),
      0,
      0,
      0,
      "lit",
    );
    for (let n = 0; n < 4; n++)
      b.box(x, h * 0.66 + n * 0.32, z + 0.82, 0.28, 0.046, 0.09, trim, 0, 0.34);
    b.box(x, 1.7, z + 0.72, 0.13, 2.31, 0.1, glow, 0, 0, 0, "lit");
  }
  b.put("ring", 0, 5.75, 1, 1.25, 1.25, 1.25, glow, 0, 0, 0, "lit");
  b.jewel(0, 5.76, 1, 1.53, t, glow);
  for (let n = 0; n < 32; n++) {
    const v = t * 0.11 + (n * tau) / 32;
    b.box(
      Math.sin(v) * 4.09,
      5.77 + Math.cos(v) * 4.09,
      0.92,
      0.11,
      n % 4 ? 0.38 : 0.66,
      0.16,
      glow,
      0,
      -v,
      0,
      "lit",
    );
  }
  b.box(0, 2.3, 1, 0.15, 3.6, 0.19, glow, 0, 0, 0, "lit");
  b.pop();
}
function goldColor(j) {
  return j % 2 ? 0xd59f54 : 0xffefb5;
}
function sky(b, s) {
  for (let n = 0; n < 52; n++) {
    const a = (n * tau) / 52,
      r = 122 + hash(n) * 38,
      x = s.x + r * Math.sin(a),
      z = s.z + r * Math.cos(a),
      h = 37 + hash(n, 3) * 36;
    b.put("cone", x, h * 0.5 - 17, z, 44, h, 36, 0x7d89a6, a);
    b.put("cone", x, h * 0.82 - 16, z, 16, h * 0.375, 13.3, 0xf4f5ff, a);
    const y = 31 + hash(n, 5) * 26;
    if (n % 2 === 0)
      for (let k = 0; k < 4; k++)
        b.put(
          "sphere",
          x * 0.7 + s.x * 0.3 + k * 3 + Math.sin(n + s.t * 0.027) * 4,
          y + hash(n, k),
          z * 0.7 + s.z * 0.3,
          8,
          1 + hash(k, n) * 3,
          5,
          0xfff9f3,
        );
  }
}
function water() {
  const mat = new T.MeshStandardMaterial({
    color: 0x3aaec5,
    transparent: true,
    opacity: 0.83,
    roughness: 0.27,
    metalness: 0.05,
  });
  mat.userData.phase = { value: 0 };
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.phase = mat.userData.phase;
    shader.vertexShader =
      "uniform float phase; varying vec2 lake;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
   lake=(modelMatrix*vec4(position,1.)).xz;transformed.y+=.072*sin(lake.x*.43+phase)*cos(lake.y+phase);`,
      );
    shader.fragmentShader =
      "uniform float phase; varying vec2 lake;\n" +
      shader.fragmentShader.replace(
        "#include <color_fragment>",
        `#include <color_fragment>
    float rip=sin(lake.y*11.+sin(lake.x*1.7+phase)*1.3+phase)*cos(lake.x*.81+lake.y*2.+phase*.87);
    diffuseColor.rgb+=.097*rip+smoothstep(.85,1.,rip)*vec3(.73,.78,.85);`,
      );
  };
  return new T.Mesh(
    new T.PlaneGeometry(290, 290, 90, 90).rotateX(-Math.PI / 2),
    mat,
  );
}
export default class Wilds extends BaseGame {
  setup() {
    this.s = create();
    this.b = new Batch(this.scene);
    this.geo = new Map();
    this.soil = new T.MeshLambertMaterial({
      vertexColors: true,
      flatShading: true,
    });
    this.water = water();
    this.scene.add(this.water);
    this.camera.fov = 58;
    this.camera.updateProjectionMatrix();
    this.look = new T.Vector3();
    this.luma = -1;
    this.follow = this.s.y;
    this.fire = new T.PointLight(0xffc875, 3, 7);
    this.scene.add(this.fire);
    this.world({
      sky: 0x3178de,
      horizon: 0xfff1de,
      fog: 0xc2dcf4,
      density: 0.007,
      sun: 0xffe4bc,
      power: 2.55,
      fill: 1.55,
    });
  }
  step(dt, i) {
    simulate(this.s, dt, i);
    audio(this);
  }
  chunks() {
    const s = this.s,
      x = Math.floor(s.x / size),
      z = Math.floor(s.z / size),
      pending = [];
    for (const [key, p] of this.geo)
      if (Math.hypot(p.a - x, p.b - z) > 4.4) {
        p.obj.removeFromParent();
        p.obj.geometry.dispose();
        this.geo.delete(key);
      }
    for (let a = x - 4; a <= x + 4; a++)
      for (let b = z - 4; b <= z + 4; b++) {
        const k = a + "," + b,
          d = Math.hypot(a - x, b - z);
        if (d <= 4.4 && !this.geo.has(k)) pending.push({ a, b, k, d });
      }
    pending.sort((a, b) => a.d - b.d);
    for (const { a, b, k } of pending.slice(0, this.geo.size ? 2 : 10)) {
      const q = ground(a, b),
        obj = new T.Mesh(q.g, this.soil);
      obj.receiveShadow = true;
      this.scene.add(obj);
      this.geo.set(k, { a, b, obj, ...q });
    }
  }
  draw(dt) {
    const b = this.b,
      s = this.s,
      t = s.t,
      dx = Math.sin(s.yaw),
      dz = -Math.cos(s.yaw),
      d = clamp(s.light * 1.4 + 0.49, 0, 1),
      tone = Math.round(64 * d) + 100 * s.weather;
    if (tone !== this.luma) {
      this.luma = tone;
      const col = (a, c) => new T.Color(a).lerp(new T.Color(c), d);
      this.world({
        sky: col(0x171744, s.weather ? 0x73859d : 0x2775da),
        horizon: col(0x714376, s.weather ? 0xcad3ec : 0xfff3e5),
        fog: col(0x262748, 0xbdd9f4),
        density: 0.007 + s.weather * 0.004,
        power: (0.32 + 2.18 * d) * (s.weather ? 0.52 : 1),
        fill: 0.65 + d,
        sun: col(0x829aff, 0xffedbb),
      });
    }
    this.chunks();
    this.water.position.set(s.x, 0, s.z);
    this.water.material.userData.phase.value = t;
    this.follow = mix(this.follow, s.y, 1 - Math.exp(-13 * (dt || 0.016)));
    const cx = s.x - 5.75 * dx - 1.06 * Math.cos(s.yaw),
      cz = s.z - 5.75 * dz - 1.06 * Math.sin(s.yaw);
    const cy = Math.max(
      land(cx, cz) + 1.2,
      this.follow + 2.15 + s.pitch * 5,
      0.7,
    );
    this.camera.position.set(cx, cy, cz);
    this.camera.lookAt(
      this.look.set(
        s.x + 3 * dx,
        this.follow + 1.78 - s.pitch * 2,
        s.z + 3 * dz,
      ),
    );
    this.fire.position.set(s.x, s.y + 2, s.z);
    this.fire.intensity = 2 + (1 - d) * 13;
    b.begin();
    sky(b, s);
    for (const q of this.geo.values()) {
      for (const a of q.trees) {
        const r = dist(a, s);
        if (
          r < 1.6 ||
          Math.hypot(a.x - cx, a.z - cz) < 3.2 ||
          (r < 7 && (a.x - s.x) * dx + (a.z - s.z) * dz < 0)
        )
          continue;
        if (r < 66) grove(b, a, t);
        else if (r < 129)
          b.put(
            "cone",
            a.x,
            a.y + a.h * 0.39,
            a.z,
            a.h * 0.21,
            a.h * 1.28,
            a.h * 0.21,
            a.gold ? 0xd9993a : 0x256056,
          );
      }
      if (Math.hypot(q.a * size + 18 - s.x, q.b * size + 18 - s.z) > 43)
        continue;
      for (const a of q.grass) {
        const { x, y, z, r } = a,
          l = (x - s.x) ** 2 + (z - s.z) ** 2;
        if (l > 255 || (x - cx) * dx + (z - cz) * dz < 0) continue;
        const sway = 0.23 * Math.sin(t * 2 + x + z * 0.44),
          h = 0.23 + r * 0.42;
        if (r < 0.018) b.put("rock", x, y, z, 0.77, 0.53, 0.74, 0x827a70, x);
        else {
          b.put(
            "tri",
            x,
            y + h * 0.32,
            z,
            0.096,
            h * 1.45,
            0.09,
            r < 0.34 ? 0xb39743 : 0xffdf7c,
            x,
            sway,
          );
          if (a.flower) {
            b.put(
              "rock",
              x - sway * 0.18,
              y + h * 0.92,
              z,
              0.138,
              0.07,
              0.124,
              0xfff9dc,
            );
            b.orb(x - sway * 0.18, y + h, z, 0.059, 0xffb822);
          } else if (l < 115)
            b.put(
              "tri",
              x + 0.19,
              y + h * 0.29,
              z,
              0.077,
              h * 1.32,
              0.08,
              0xffcf5d,
              z,
              sway - 0.34,
            );
        }
      }
    }
    for (const a of s.shrines) if (dist(a, s) < 116) shrine(b, a, t);
    const current = s.shrines[s.stage] || s.shrines.at(-1),
      need = unlit(s),
      goal = target(s);
    for (const [j, p] of need.entries())
      if (dist(p, s) < 99) {
        const y = land(p.x, p.z);
        b.put("rock", p.x, y + 0.6, p.z, 0.8, 1.3, 0.73, stone);
        b.jewel(p.x, y + 2.61, p.z, 1.17, t, j ? trim : ochre);
        if (!j)
          b.put(
            "ring",
            p.x,
            y + 2.61,
            p.z,
            1.1,
            1.1,
            1.1,
            light,
            s.yaw,
            0,
            0,
            "lit",
          );
      }
    for (const q of s.chunks)
      if (!(s.spent[q.id] > t) && dist(s, q) < 41) {
        b.push(q.x, q.y, q.z);
        for (let n = -1; n <= 1; n++)
          b.put(
            q.type === 2 ? "gem" : "tri",
            n * 0.18,
            0.4 - Math.abs(n) * 0.1,
            0,
            0.18,
            q.type === 2 ? 0.57 : 1.26,
            0.15,
            hues[q.type],
            0,
            -n * 0.48,
          );
        b.put(
          "gem",
          0,
          1.19 + 0.13 * Math.sin(t * 2 + q.x),
          0,
          0.139,
          0.23,
          0.139,
          hues[q.type],
          t,
          0,
          0,
          "lit",
        );
        b.pop();
      }
    for (const q of s.foes) {
      b.push(q.x, q.y, q.z, Math.atan2(s.x - q.x, s.z - q.z));
      b.orb(0, 0, 0, 0.48, q.mode === "flare" ? 0xff573a : 0x553657);
      for (const n of [-1, 1]) {
        b.orb(n * 0.17, 0.08, 0.438, 0.08, 0xffb04f);
        b.put(
          "gem",
          n * 0.72,
          0.17,
          0,
          0.61,
          0.29,
          0.12,
          0xb53754,
          0,
          n * Math.sin(t * 9),
        );
      }
      b.pop();
    }
    if (s.pulse > 1.17) {
      const r = (1.76 - s.pulse) * 12;
      b.put(
        "ring",
        s.x,
        s.y + 0.89,
        s.z,
        r,
        r,
        r,
        0x7affde,
        0,
        0,
        Math.PI / 2,
        "lit",
      );
    }
    walker(b, s, "hike");
    if (s.ground)
      b.put("sphere", s.x, s.y + 0.025, s.z, 0.51, 0.07, 0.38, 0x654831);
    if (s.glide) {
      b.push(s.x, s.y, s.z, s.face);
      for (const a of [-1, 1]) {
        b.box(a * 1.32, 1.89, 0, 2.8, 0.12, 1.37, 0xb5312f, 0, a * 0.26);
        b.box(a * 1.32, 1.96, -0.42, 2.81, 0.06, 0.17, 0xffd25c, 0, a * 0.26);
        b.box(a * 0.55, 1.48, 0, 0.066, 0.77, 0.076, stone, 0, -a * 0.52);
      }
      b.pop();
    }
    if (s.weather)
      for (let j = 0; j < 320; j++) {
        const snow = s.y > 21,
          v = snow ? 1.8 : 13;
        b.box(
          s.x + hash(j) * 24 - 12,
          s.y + 13 - ((hash(j, 2) * 16 + t * v) % 16),
          s.z + hash(j, 3) * 24 - 12,
          snow ? 0.06 : 0.018,
          snow ? 0.053 : 0.48,
          0.022,
          0xd2eaf5,
          0,
          0.18,
        );
      }
    for (let j = 0; j < 9; j++) {
      b.push(
        s.x + Math.sin(j * 0.22 + t * 0.12) * 31,
        s.y + 9 + hash(j) * 12,
        s.z + Math.cos(j * 0.22 + t * 0.12) * 34,
        t * 0.12 + j * 0.22,
      );
      for (const a of [-1, 1])
        b.box(
          a * 0.46,
          0,
          0,
          1,
          0.076,
          0.25,
          0x473b4b,
          0,
          a * Math.sin(t * 5 + j) * 0.47,
        );
      b.pop();
    }
    b.end();
    for (const [key, pool] of Object.entries(b.pools))
      if (!key.endsWith("lit") && key !== "tri") pool.castShadow = true;
    this.sun.position.set(s.x + 18, s.y + 25, s.z + 11);
    this.sun.target.position.set(s.x, s.y, s.z);
    const angle = Math.atan2(goal.x - s.x, s.z - goal.z) - s.yaw,
      delta = Math.atan2(Math.sin(angle), Math.cos(angle));
    const compass = `<div style="font-size:1.12em;position:absolute;top:3%;left:50%;transform:translateX(-50%);text-align:center;text-shadow:0 1px 5px #142b39;background:#102936a8;padding:5px 16px;border-radius:20px"><span style="display:inline-block;color:#ffe588;transform:rotate(${(delta - Math.PI / 2).toFixed(2)}rad)">➤</span> ${goal.label} · ${Math.round(dist(s, goal))} m</div>`;
    const tips = s.guide
      ? `<div>${equipment.map(([id, cost], j) => btn(id, j + 1 + " · " + id + " " + s[id] + " / " + price(cost))).join("")}<br>Wing improves glide · Boots add speed · Cloak resists cold and spirits · H balm: 1 reed + 1 resin</div>`
      : "";
    hud(
      this,
      `${biome(s.x, s.z)} · ${s.night ? "Night" : "Day"} · ${["Fair", "Mist", "Storm"][s.weather]}`,
      `♥ ${Math.ceil(s.hp)}　${bar(s.stamina, 100, "#92ffbe")}　${s.stage}/12 lit<br>${current.name} · ${s.seal ? "Seal ready" : "C · " + price(recipe(s))}<br>${kinds.map((k, j) => `<span style="color:#${hues[j].toString(16)}">◆ ${k} ${s.bag[k]}</span>`).join("　")}`,
      "WASD · Drag / ← → look · Q face target · Shift run · Hold Space glide · E interact · F forage · T track · R repel · H heal · G gear",
      tips +
        `<div><span style="background:#192d36cc;padding:5px 16px;border-radius:20px">${dist(s, goal) < 4 ? "E · " + goal.label : s.track >= 0 ? "Follow " + kinds[s.track] + " · T change target" : !s.charted ? "Seek the next shrine" : need.length ? "Bind the gold echo stones" : s.seal ? "Return to the shrine" : "C · craft the seal"}</span></div>`,
      compass,
    );
  }
}
