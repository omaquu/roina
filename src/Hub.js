import * as T from "three";
import { BaseGame } from "./core/BaseGame.js";
import { ProceduralFactory as F, random } from "./core/ProceduralFactory.js";
import { catalog } from "./catalog.js";
import plate from "./art/observatory.webp";
const TAU = Math.PI * 2;
const plain = (color, options = {}) =>
  new T.MeshBasicMaterial({ color, toneMapped: false, ...options });
function mesh(parent, geo, mat, x = 0, y = 0, z = 0) {
  const m = new T.Mesh(geo, mat);
  parent.add(m);
  m.position.set(x, y, z);
  return m;
}
function texture(url) {
  const t = new T.TextureLoader().load(url);
  t.colorSpace = T.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
function glyphTexture() {
  const c = document.createElement("canvas");
  c.width = c.height = 1536;
  const ctx = c.getContext("2d");
  ctx.translate(768, 768);
  const r = random(890);
  function line(x, y, a, b) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(a, b);
    ctx.stroke();
  }
  ctx.strokeStyle = "#ffebae";
  ctx.lineWidth = 2;
  for (const radius of [633, 643, 689, 707, 738]) {
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, TAU);
    ctx.stroke();
  }
  for (let k = 0; k < 360; k++) {
    ctx.save();
    ctx.rotate((k * TAU) / 360);
    ctx.lineWidth = k % 5 ? 1.8 : 3;
    line(0, 710, 0, k % 5 ? 720 : 737);
    if (k % 30 === 0) {
      ctx.strokeRect(-11, 690, 22, 17);
      line(0, 739, 0, 766);
    }
    if (k % 5 === 0) {
      ctx.translate(0, 666);
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(0, -14);
      ctx.lineTo(0, 14);
      ctx.stroke();
      for (const d of [-1, 1]) {
        let y = Math.round(r() * 2) * 11 - 11;
        line(0, y, 11 * d, y + (y >= 0 ? -11 : 11));
        if (r() > 0.65) line(11 * d, -10, 11 * d, 10);
      }
    }
    ctx.restore();
  }
  return new T.CanvasTexture(c);
}
function portal(meta) {
  const gate = new T.Group(),
    map = texture(meta.image);
  const art = mesh(
    gate,
    new T.CircleGeometry(2.61, 112),
    plain(0xffffff, { map, fog: false }),
  );
  const uv = art.geometry.attributes.uv;
  for (let i = 0; i < uv.count; i++)
    uv.setX(i, 0.5 + (uv.getX(i) - 0.5) * 0.55);
  const stone = new T.MeshStandardMaterial({
      color: 0x544d46,
      metalness: 0.64,
      roughness: 0.48,
      flatShading: true,
    }),
    metal = new T.MeshStandardMaterial({
      color: 0xd9a368,
      metalness: 0.66,
      roughness: 0.38,
    }),
    shine = plain(meta.color),
    hot = plain(0xffedb5);
  const torus = (r, t, z, m) =>
    mesh(gate, new T.TorusGeometry(r, t, 8, 112), m, 0, 0, z);
  torus(2.73, 0.19, -0.04, stone);
  torus(2.565, 0.046, 0.085, shine);
  torus(2.556, 0.025, 0.123, hot);
  torus(2.89, 0.044, 0.08, metal);
  torus(2.963, 0.013, 0.15, shine);
  const rim = [],
    facets = [],
    studs = [];
  for (let j = 0; j < 64; j++) {
    const a = (j * TAU) / 64,
      b = Math.cos(a),
      c = Math.sin(a);
    rim.push([2.776 * b, 2.776 * c, 0.13, 0.31, 0.257, 0.185, 0, 0, a]);
    if (j % 4 === 0) {
      facets.push([
        b * 2.99,
        c * 2.99,
        0.23,
        0.33,
        0.33,
        0.15,
        0,
        0,
        a + Math.PI * 0.25,
      ]);
      studs.push([
        b * 2.99,
        c * 2.99,
        0.33,
        0.115,
        0.115,
        0.06,
        0,
        0,
        a + Math.PI * 0.25,
      ]);
    }
  }
  const cube = new T.BoxGeometry();
  gate.add(
    F.instances(cube, stone, rim),
    F.instances(cube, metal, facets),
    F.instances(cube, hot, studs),
  );
  gate.userData = { art, map };
  return gate;
}
function water(parent) {
  const m = new T.ShaderMaterial({
    uniforms: {
      backdrop: { value: parent.background },
      crop: { value: new T.Vector4() },
      clock: { value: 0 },
      ink: { value: new T.Color() },
      anchor: { value: new T.Vector3() },
    },
    vertexShader: `varying vec3 w; varying vec4 clip; void main(){w=(modelMatrix*vec4(position,1.)).xyz;clip=gl_Position=projectionMatrix*viewMatrix*vec4(w,1.);}`,
    fragmentShader: `varying vec3 w; varying vec4 clip; uniform vec4 crop;uniform sampler2D backdrop;uniform vec3 ink,anchor;uniform float clock;
 float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
 float noise(vec2 p){vec2 i=floor(p),u=fract(p);u=u*u*(3.-2.*u);return mix(mix(hash(i),hash(i+vec2(1.,0.)),u.x),mix(hash(i+vec2(0.,1.)),hash(i+1.),u.x),u.y);}
 void main(){vec3 v=w-cameraPosition;vec3 p=cameraPosition+v*(anchor.z-cameraPosition.z)/v.z;
 vec2 uv=w.xz*vec2(3.,43.);float n=noise(uv+clock*.45)*.55+noise(uv*.35-clock*.39)*.45;
 float d=distance(vec2(p.x,p.y)+vec2((n-.5)*3.,(noise(uv*.47)-.5)*3.),vec2(anchor.x,-anchor.y));
 vec2 ndc=clip.xy/clip.w*.5+.5;
 vec2 mirrored=vec2(ndc.x,.78-ndc.y+.016*(n-.5));
 vec3 ref=texture2D(backdrop,crop.xy+crop.zw*mirrored).rgb;
 vec3 c=mix(vec3(.006,.021,.035),vec3(.048,.15,.19),pow(clamp(-w.z*.02,0.,1.),.6)+.25*n*n)+ref*(.48+n*.35);
 c+=ink*(.16+.75*n)*((1.-smoothstep(1.,3.2,d))*.65+exp(-abs(d-2.7)*3.))*(.2+.8*step(.39,n));
 gl_FragColor=vec4(c,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`,
  });
  let lake = mesh(parent, new T.PlaneGeometry(200, 88), m, 0, 0, -34);
  lake.rotation.x = -Math.PI * 0.5;
  return m.uniforms;
}
export class Hub extends BaseGame {
  setup() {
    this.s = { index: this.engine.selected };
    this.cursor = this.s.index;
    this.real = this.cursor;
    this.camera.fov = 43;
    this.camera.updateProjectionMatrix();
    this.sky.visible = false;
    this.sun.castShadow = false;
    this.world({
      power: 2.5,
      fill: 1.55,
      density: 0.013,
      fog: 0x355366,
      sun: 0xffe6c6,
    });
    this.sun.position.set(6, 7, 4);
    this.scene.background = texture(plate);
    this.gates = catalog.map((m) => portal(m));
    this.scene.add(...this.gates);
    this.lake = water(this.scene);
    this.stage = new T.Group();
    this.scene.add(this.stage);
    const glow = plain(0xffbd62),
      rock = new T.MeshStandardMaterial({
        ...F.stone(),
        color: 0x6a7479,
        metalness: 0.31,
        roughness: 0.7,
        flatShading: true,
      });
    for (let i = 0; i < 4; i++) {
      const radius = 4.2 - i * 0.47;
      mesh(
        this.stage,
        new T.CylinderGeometry(radius, radius + 0.12, 0.18, 56),
        rock,
        0,
        0.03 + i * 0.136,
        0,
      );
      mesh(
        this.stage,
        new T.CylinderGeometry(radius + 0.028, radius + 0.028, 0.016, 56),
        glow,
        0,
        0.105 + i * 0.136,
        0,
      );
    }
    this.runes = mesh(
      this.stage,
      new T.PlaneGeometry(6.26, 6.26),
      plain(0xffba57, {
        transparent: true,
        map: glyphTexture(),
        blending: T.AdditiveBlending,
        depthWrite: false,
      }),
      0,
      3.32,
      0.361,
    );
    this.light = new T.PointLight(0xff9525, 52, 10, 2);
    this.stage.add(this.light);
    this.light.position.set(0, 1.3, 1);
    const r = random(1134),
      rows = [],
      grass = [];
    for (let k = 0; k < 240; k++) {
      let side = k % 2 ? -1 : 1,
        x = side * (4.4 + r() * 8),
        z = -5 + r() * 12,
        h = 0.12 + r() ** 3 * 1.35;
      rows.push([x, -0.08, z, 0.4 + r(), h, 0.32 + r(), r() * 0.3, r() * 6, 0]);
      if (z > 0)
        for (let j = 0; j < 9; j++)
          grass.push([
            x + r(),
            h * 0.63,
            z + r(),
            0.025,
            r() * 0.58 + 0.12,
            0.024,
            0,
            r() * 4,
            r() - 0.5,
            r() > 0.4 ? 0x495448 : 0xaf7941,
          ]);
    }
    this.stage.add(
      F.instances(new T.DodecahedronGeometry(1), rock, rows),
      F.instances(
        new T.ConeGeometry(1, 1, 3),
        new T.MeshLambertMaterial(),
        grass,
      ),
    );
    this.lanterns = [];
    for (const side of [-1, 1]) {
      const x = side * 3.86;
      for (let j = 0; j < 3; j++) {
        const z = -0.8 - j * 0.7,
          h = 1.8 + r() * 2;
        mesh(
          this.stage,
          new T.BoxGeometry(0.37, h, 0.43),
          rock,
          x + j * side * 0.48,
          h / 2,
          z,
        ).rotation.z = side * -0.035;
        mesh(
          this.stage,
          new T.BoxGeometry(0.038, h * 0.54, 0.04),
          glow,
          x + j * side * 0.48,
          h * 0.69,
          z + 0.23,
        );
      }
    }
    this.dust = glow;
    const points = [];
    for (let i = 0; i < 950; i++)
      points.push((r() - 0.5) * 26, r() * 13 - 4, r() * 8 - 5);
    let geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(points, 3));
    this.sparks = new T.Points(
      geo,
      new T.PointsMaterial({
        color: 0xffd079,
        transparent: true,
        size: 0.027,
        opacity: 0.88,
        depthWrite: false,
        blending: T.AdditiveBlending,
      }),
    );
    this.stage.add(this.sparks);
    this.sparks.frustumCulled = false;
    this.sync();
    this.draw(0);
  }
  sync() {
    const meta = catalog[this.s.index];
    this.engine.selectCard(meta);
    for (const c of [
      this.light.color,
      this.runes.material.color,
      this.dust.color,
      this.sparks.material.color,
      this.lake.ink.value,
    ])
      c.set(meta.color);
  }
  select(index) {
    const step = ((index - this.s.index + 30) % 20) - 10;
    if (!step) return;
    this.cursor += step;
    this.s.index = (index + 20) % 20;
    this.audio.sfx("click");
    this.sync();
  }
  step(dt, i) {
    if (this.engine.library) return;
    const d =
      Number(i.tap("ArrowRight") || i.tap("KeyD")) -
      Number(i.tap("ArrowLeft") || i.tap("KeyA"));
    if (d) this.select(this.s.index + d);
    if (i.tap("Mouse0")) {
      this.ray.setFromCamera(i, this.camera);
      const hit = this.ray.intersectObjects(
        this.gates.filter((g) => g.visible).map((g) => g.userData.art),
        false,
      )[0];
      if (hit) {
        const j = this.gates.indexOf(hit.object.parent);
        if (j === this.s.index) this.engine.request = catalog[j].id;
        else this.select(j);
      }
    }
  }
  draw(dt) {
    const cam = this.camera,
      ar = cam.aspect,
      compact = ar < 0.98;
    this.real += (this.cursor - this.real) * (1 - Math.exp(-11 * dt));
    const x = compact ? 0 : Math.min(6.7, ar * 1.84),
      s = compact ? Math.min(0.67, ar * 1.26) : Math.min(1, ar * 0.72),
      y = compact ? 3.32 * s : 3.32 * s;
    this.stage.position.x = x;
    this.stage.scale.setScalar(s);
    const parallax = this.engine.reduce ? 0 : 0.19;
    cam.position.set(
      this.input.x * parallax,
      y - (compact ? 1.9 : 0.93) + parallax * this.input.y * 0.45,
      13,
    );
    cam.lookAt(0, y - (compact ? 1.9 : 0.93), 0);
    cam.updateMatrixWorld();
    this.lake.anchor.value.set(x, y, 0);
    this.lake.clock.value = this.t;
    const bg = this.scene.background;
    bg.repeat.set(Math.min(1, ar / 2.42), Math.min(1, 2.42 / ar));
    bg.offset.set(
      (1 - bg.repeat.x) * 0.5 + this.input.x * parallax * 0.018,
      (1 - bg.repeat.y) * 0.45,
    );
    this.lake.crop.value.set(
      bg.offset.x,
      bg.offset.y,
      bg.repeat.x,
      bg.repeat.y,
    );
    this.gates.forEach((g, k) => {
      const a = ((((k - this.real) % 20) + 30) % 20) - 10,
        b = Math.abs(a),
        size = s / (1 + b * 1.87);
      g.position.set(
        x + Math.sin(a * 0.314) * (a < 0 ? 17.4 : 23.8) * s,
        y - (1 - size / s) * 1.21 * s,
        -b * 4.85,
      );
      g.scale.setScalar(size);
      g.rotation.y = -Math.sign(a) * Math.min(0.55, b * 0.55);
      g.visible = b < 1.6;
      g.userData.art.material.color.setScalar(0.23 + 0.77 * Math.max(0, 1 - b));
      g.updateMatrixWorld();
    });
    this.runes.rotation.z = this.t * 0.041;
    this.runes.visible = Math.abs(this.cursor - this.real) < 0.055;
    this.light.intensity = 39 + Math.sin(this.t * 3) * 3;
    this.sparks.rotation.z = this.t * 0.021;
    this.sparks.position.y = Math.sin(this.t * 0.34) * 0.6;
  }
}
