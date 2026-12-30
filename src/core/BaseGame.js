import * as T from "three";
export function disposeTree(root) {
  const assets = new Set();
  const take = (t) => {
    if (t?.isTexture) assets.add(t);
  };
  take(root.background);
  take(root.environment);
  root.traverse((o) => {
    if (o.geometry) assets.add(o.geometry);
    if (o.isInstancedMesh || o.isLight || o.isBatchedMesh) assets.add(o);
    if (o.skeleton) assets.add(o.skeleton);
    for (const m of [].concat(o.material || [])) {
      if (assets.has(m)) continue;
      assets.add(m);
      Object.values(m).forEach(take);
      Object.values(m.uniforms || {}).forEach((u) => take(u.value));
    }
  });
  for (const asset of assets) asset.dispose?.();
  root.clear();
}
function skyDome() {
  return new T.Mesh(
    new T.SphereGeometry(640, 36, 20),
    new T.ShaderMaterial({
      side: T.BackSide,
      depthWrite: false,
      uniforms: {
        zenith: { value: new T.Color() },
        horizon: { value: new T.Color() },
        sunDir: { value: new T.Vector3() },
        light: { value: new T.Color() },
      },
      vertexShader: `varying vec3 dir;void main(){dir=position;gl_Position=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.);}`,
      fragmentShader: `varying vec3 dir;uniform vec3 zenith,horizon,sunDir,light;
 void main(){vec3 v=normalize(dir);float s=max(dot(v,sunDir),0.);vec3 col=mix(horizon,zenith,pow(max(v.y,0.),.47));
 col+=light*(pow(s,14.)*.19+pow(s,500.)*.48+smoothstep(.9994,.99955,s)*2.);
 gl_FragColor=vec4(col,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
 }`,
    }),
  );
}
export class BaseGame {
  constructor(engine, meta) {
    this.engine = engine;
    this.meta = meta;
    this.audio = engine.audio;
    this.input = engine.input;
    this.hud = engine.hud;
    this.scene = new T.Scene();
    this.camera = new T.PerspectiveCamera(
      55,
      engine.aspect ?? innerWidth / innerHeight,
      0.06,
      900,
    );
    this.scene.add(this.camera);
    this.handlers = [];
    this.s = {};
    this.ray = new T.Raycaster();
    this.plane = new T.Plane(new T.Vector3(0, 1, 0), 0);
    this.hit = new T.Vector3();
    this.t = 0;
  }
  init() {
    this.sky = skyDome();
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -100;
    this.sun = new T.DirectionalLight();
    this.sun.position.set(13, 21, 9);
    this.hemi = new T.HemisphereLight(0xe4f0ff, 0xa6a0ad);
    this.scene.add(this.sky, this.sun, this.sun.target, this.hemi);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(1024, 1024);
    Object.assign(this.sun.shadow.camera, {
      left: -26,
      right: 26,
      top: 26,
      bottom: -26,
      near: 0.1,
      far: 110,
    });
    this.sun.shadow.normalBias = 0.035;
    this.sun.shadow.bias = -0.00032;
    this.world({
      sky: 0x5386ba,
      horizon: 0xffe6c6,
      fog: 0xa9bbc7,
      density: 0.012,
      sun: 0xffebce,
      power: 2.4,
      fill: 1.55,
    });
    this.setup();
    this.engine.pipeline.set(this.meta.style, this);
  }
  world(opts) {
    const p = (this.lighting = { ...this.lighting, ...opts }),
      u = this.sky.material.uniforms;
    u.zenith.value.set(p.sky);
    u.horizon.value.set(p.horizon);
    u.light.value.set(p.sun).multiplyScalar(p.power / 2.4);
    u.sunDir.value.copy(this.sun.position).normalize();
    this.sun.color.set(p.sun);
    this.sun.intensity = p.power;
    this.hemi.intensity = p.fill;
    this.scene.fog = new T.FogExp2(p.fog, p.density);
  }
  environment(hour, weather) {
    const a = (Math.PI * (hour - 6)) / 12,
      b = Math.max(0, Math.sin(a));
    const p = this.lighting;
    this.sun.position.set(22 * Math.cos(a), 25 * Math.sin(a), -9);
    const night = new T.Color(0x101634),
      mix = (c) => night.clone().lerp(new T.Color(c), b * (1 - weather * 0.48));
    this.world({
      sky: mix(p.sky),
      horizon: mix(p.horizon),
      fog: mix(p.fog),
      power: p.power * b * (1 - weather * 0.6),
      fill: p.fill * (0.25 + b * 0.75),
      density: p.density + weather * 0.044,
    });
    this.lighting = p;
  }
  mat(color, options = {}) {
    return this.meta.style === "cel"
      ? new T.MeshToonMaterial({ color, ...options })
      : new T.MeshStandardMaterial({ color, ...options });
  }
  listen(o, type, fn, opts) {
    o.addEventListener(type, fn, opts);
    this.cleanup(() => o.removeEventListener(type, fn, opts));
  }
  cleanup(fn) {
    this.handlers.push(fn);
  }
  ground(i, y = 0) {
    this.camera.updateMatrixWorld();
    this.ray.setFromCamera(i, this.camera);
    this.plane.constant = -y;
    return this.ray.ray.intersectPlane(this.plane, this.hit)
      ? { x: this.hit.x, z: this.hit.z }
      : null;
  }
  ui(html) {
    if (this.html !== html) {
      this.hud.innerHTML = html;
      this.html = html;
    }
  }
  fixedUpdate(dt, controls = this.input) {
    this.step(dt, controls);
  }
  update(dt) {
    this.t += dt;
    this.draw(dt);
  }
  render(dt) {
    this.engine.pipeline.draw(this.scene, this.engine.free || this.camera, dt);
  }
  dispose() {
    for (const f of this.handlers.reverse()) f();
    disposeTree(this.scene);
    this.hud.replaceChildren();
    this.hud.removeAttribute("style");
    this.hud.className = "";
    this.engine.renderer.renderLists.dispose();
    this.handlers = [];
  }
}
