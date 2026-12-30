import * as T from "three";
import { Input } from "./Input.js";
import { FixedClock } from "./Clock.js";
import { AudioEngine } from "./AudioEngine.js";
import { RenderPipeline, styles } from "./RenderPipeline.js";
import { catalog } from "../catalog.js";
import { Hub } from "../Hub.js";
const el = (id) => document.getElementById(id);
const hub = { id: "hub", title: "Portal Hub", style: "pbr", index: -1 };
const params = new URLSearchParams(location.search);
export class CoreEngine {
  selected = 0;
  scale = 1;
  fps = 60;
  paused = false;
  free = null;
  last = 0;
  request = "";
  controller = new AbortController();
  constructor(games) {
    this.games = games;
    this.reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.hud = el("hud");
    this.canvas = el("screen");
    this.input = new Input(this.canvas, this.controller.signal);
    this.audio = new AudioEngine();
    this.clock = new FixedClock();
    this.renderer = new T.WebGLRenderer({
      canvas: this.canvas,
      antialias: true,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(1.75, Math.max(1, devicePixelRatio)));
    this.renderer.setSize(innerWidth, innerHeight, false);
    this.pipeline = new RenderPipeline(this.renderer);
    this.timer = new T.Timer();
    this.timer.connect(document);
    if (params.get("hud") === "0") el("interface").hidden = true;
    this.bind();
    this.switch(
      this.games.has(params.get("game")) ? params.get("game") : "hub",
    );
    if (params.has("qa")) window.roina = this;
    if (params.has("cam") || params.get("hud") === "0") this.review();
    this.renderer.setAnimationLoop(() => this.frame());
  }
  get library() {
    return el("grid").open;
  }
  on(o, name, fn) {
    o.addEventListener(name, fn, { signal: this.controller.signal });
  }
  bind() {
    const click = (id, fn) =>
      this.on(el(id), "click", (e) => {
        e.currentTarget.blur();
        fn();
      });
    this.on(window, "pointerdown", () => {
      if (!this.paused) this.audio.start();
    });
    this.on(window, "keydown", (e) => {
      if (!this.paused) this.audio.start();
      if (e.repeat) return;
      if (e.code === "Backquote" || e.key === "~" || e.key === "`") {
        e.preventDefault();
        this.toggleDev();
        return;
      }
      if (e.code === "Escape" && !el("dev").hidden) {
        this.toggleDev();
        return;
      }
      if (e.target.matches("select,input,textarea") || this.library) return;
      if (e.code === "KeyM") this.mute();
      if (this.atHub) {
        if (e.code === "Enter" && !e.target.closest("button"))
          this.switch(catalog[this.selected].id);
        return;
      }
      if (e.code === "KeyP" || (e.code === "Escape" && !el("menu").open)) {
        e.preventDefault();
        this.pause(!this.paused);
      }
    });
    this.on(this.canvas, "click", () => {
      if (
        this.game.lockPointer &&
        !this.input.locked &&
        !this.free &&
        !this.paused &&
        el("dev").hidden
      )
        this.canvas.requestPointerLock?.()?.catch(() => {});
    });
    this.on(window, "resize", () => {
      const ar = innerWidth / innerHeight;
      for (const c of [this.game.camera, this.free])
        if (c) {
          c.aspect = ar;
          c.updateProjectionMatrix();
        }
      this.renderer.setSize(innerWidth, innerHeight, false);
      this.pipeline.resize();
      if (this.atHub) this.rail();
    });
    this.on(document, "visibilitychange", () => {
      this.input.reset();
      if (document.hidden) {
        if (!this.atHub) this.pause(true);
        this.audio.ctx?.suspend();
      } else if (!this.paused) this.audio.ctx?.resume();
    });
    click("play", () => this.switch(catalog[this.selected].id));
    click("prev", () => this.game.select(this.selected - 1));
    click("next", () => this.game.select(this.selected + 1));
    click("library", () => el("grid").showModal());
    click("close", () => el("grid").close());
    click("sound", () => this.mute());
    click("full", async () => {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await document.documentElement.requestFullscreen?.().catch(() => {});
    });
    click("pause", () => this.pause(true));
    click("homeBtn", () => this.switch("hub"));
    click("resume", () => this.pause(false));
    click("retry", () => this.switch(this.game.meta.id));
    click("back", () => this.switch("hub"));
    this.on(el("menu"), "cancel", (e) => {
      e.preventDefault();
      this.pause(false);
    });
    this.on(el("grid"), "close", () => this.input.reset());
    this.on(el("grid"), "click", (e) => {
      if (e.target === el("grid")) el("grid").close();
    });
    this.on(this.canvas, "wheel", (e) => {
      if (this.atHub && performance.now() - this.last > 200) {
        this.game.select(this.selected + Math.sign(e.deltaY));
        this.last = performance.now();
      }
    });
    for (const m of catalog) el("tiles").append(this.card(m, true));
    for (const m of [hub, ...catalog])
      el("travel").add(new Option(m.title, m.id));
    for (const name of styles)
      el("pipeline").add(new Option(name.toUpperCase(), name));
    click("hideDev", () => this.toggleDev());
    this.on(el("travel"), "change", (e) => {
      this.switch(e.target.value);
      e.target.blur();
    });
    this.on(el("pipeline"), "change", (e) => {
      this.pipeline.set(e.target.value, this.game);
      e.target.blur();
    });
    this.on(el("free"), "change", (e) => {
      this.fly(e.target.checked);
      e.target.blur();
    });
    for (const id of ["day", "weather"])
      this.on(el(id), "input", () => {
        this.override = true;
        this.weather();
      });
    this.on(window, "pagehide", (e) => {
      if (!e.persisted) this.dispose();
    });
  }
  weather() {
    this.game.environment(+el("day").value, +el("weather").value);
    if (this.atHub)
      this.game.scene.backgroundIntensity =
        0.25 +
        0.85 * Math.max(0, Math.sin((Math.PI * (+el("day").value - 6)) / 12));
  }
  mute() {
    this.audio.toggle();
    el("sound").classList.toggle("muted", this.audio.muted);
    el("sound").setAttribute(
      "aria-label",
      this.audio.muted ? "Unmute" : "Mute",
    );
  }
  toggleDev() {
    if (el("menu").open || this.library) return;
    el("dev").hidden = !el("dev").hidden;
    if (this.input.locked) document.exitPointerLock();
    this.input.reset();
    document.activeElement?.blur();
  }
  fly(enabled) {
    if (this.input.locked) document.exitPointerLock();
    this.input.reset();
    this.free = enabled ? this.game.camera.clone(false) : null;
    if (enabled) this.free.rotation.reorder("YXZ");
  }
  flyStep(dt) {
    const i = this.input,
      c = this.free,
      v = dt * (i.down("ShiftLeft") ? 30 : 8);
    if (i.down("Mouse0")) {
      c.rotation.y -= i.dx * 0.004;
      c.rotation.x = T.MathUtils.clamp(
        c.rotation.x - i.dy * 0.004,
        -1.55,
        1.55,
      );
    }
    c.translateX((i.down("KeyD") - i.down("KeyA")) * v);
    c.translateZ((i.down("KeyS") - i.down("KeyW")) * v);
    c.position.y += (i.down("KeyE") - i.down("KeyQ")) * v;
  }
  card(m, full = false) {
    const b = document.createElement("button");
    b.className = "card";
    b.innerHTML = `<img alt="" src="${m.image}"><span>${m.number}</span>${m.title}`;
    b.setAttribute("aria-label", m.title);
    b.dataset.game = m.id;
    b.onclick = () => {
      b.blur();
      if (full) {
        el("grid").close();
        this.switch(m.id);
      } else if (m.index === this.selected) this.switch(m.id);
      else this.game.select(m.index);
    };
    return b;
  }
  rail() {
    const n = innerWidth / innerHeight < 0.98 ? 3 : innerWidth < 950 ? 5 : 7;
    const start = Math.min(
      20 - n,
      Math.max(0, this.selected - Math.floor(n / 2)),
    );
    el("strip").style.setProperty("--n", n);
    el("strip").replaceChildren(
      ...catalog.slice(start, start + n).map((m) => this.card(m)),
    );
    document
      .querySelectorAll(".shell .card")
      .forEach((b) =>
        b.setAttribute(
          "aria-current",
          String(b.dataset.game === catalog[this.selected].id),
        ),
      );
  }
  selectCard(m) {
    this.selected = m.index;
    el("genre").textContent = m.genre;
    el("blurb").textContent = m.blurb;
    el("title").textContent = m.title;
    el("title").className =
      m.title.length > 20 ? "small" : m.title.length > 15 ? "long" : "";
    el("count").innerHTML = `<b>${m.number}</b> / 20`;
    this.rail();
    if (!this.reduce)
      el("intro").animate(
        [
          { opacity: 0.3, translate: "-8px 0" },
          { opacity: 1, translate: "0 0" },
        ],
        { duration: 240 },
      );
  }
  switch(id) {
    const meta = id === "hub" ? hub : catalog.find((m) => m.id === id);
    const Class = id === "hub" ? Hub : this.games.get(id);
    if (!Class) throw new Error("Missing game module " + id);
    this.request = "";
    this.paused = false;
    this.override = false;
    this.fly(false);
    this.game?.dispose();
    this.clock.reset();
    this.audio.reset(meta.index + 1);
    this.audio.ctx?.resume().catch(() => {});
    this.atHub = id === "hub";
    if (!this.atHub) this.selected = meta.index;
    el("menu").close();
    el("grid").close();
    el("home").hidden = !this.atHub;
    el("quick").hidden = this.atHub;
    el("travel").value = id;
    el("pipeline").value = meta.style;
    el("free").checked = false;
    el("day").value = 14;
    el("weather").value = 0;
    this.canvas.style.cursor = "";
    this.canvas.focus();
    document.title = `ROINA ENGINE · ${meta.title}`;
    this.hud.dataset.world = id;
    this.game = new Class(this, meta);
    this.game.init();
    this.game.update(0);
    this.timer.reset();
    this.audio.sfx(this.atHub ? "click" : "chime");
  }
  pause(value) {
    if (this.atHub || (!value && this.game.s?.result)) return;
    this.paused = value;
    this.input.reset();
    if (!value) {
      el("menu").close();
      this.canvas.focus();
      this.audio.ctx?.resume().catch(() => {});
      this.timer.reset();
      return;
    }
    if (this.input.locked) document.exitPointerLock();
    const { result, summary } = this.game.s;
    el("status").textContent =
      result === "win" ? "Victory" : result === "loss" ? "Defeat" : "Paused";
    el("subtitle").textContent = this.game.meta.title;
    el("summary").textContent = result ? summary || "" : "";
    el("resume").hidden = !!result;
    el("menu").showModal();
    if (result) this.audio.sfx(result);
    else this.audio.ctx?.suspend().catch(() => {});
    window.speechSynthesis?.cancel();
  }
  frame() {
    this.timer.update();
    const elapsed = Math.max(0, this.timer.getDelta());
    const dt = Math.min(0.12, elapsed) * this.scale;
    if (elapsed > 0) this.fps += (Math.min(300, 1 / elapsed) - this.fps) * 0.06;
    if (!this.paused) {
      this.clock.advance(dt, (step) => {
        if (this.free) this.flyStep(step);
        else this.game.fixedUpdate(step);
        this.input.consume();
        return !this.request && !this.game.s?.result;
      });
      if (this.request) this.switch(this.request);
      this.game.update(dt);
      if (this.override) this.weather();
      const s = this.game.s;
      this.audio.update(s.intensity ?? (s.hp < 30 ? 0.8 : 0.2));
      if (s.result) this.pause(true);
    }
    this.game.render(dt);
    if (!el("dev").hidden) {
      const { render, memory } = this.renderer.info;
      el("metrics").textContent =
        `${this.fps.toFixed(0)} FPS   ${render.calls} calls\n${render.triangles.toLocaleString()} triangles\n${memory.geometries} meshes · ${memory.textures} textures\n${this.pipeline.style} · ${this.clock.ticks} ticks`;
      const jobs = this.game.jobStats;
      if (jobs)
        el("metrics").textContent +=
          `\n${jobs.kernel} · ${jobs.workers} workers · ${jobs.policy}\n${jobs.accepted} chunks · ${jobs.stale} stale${jobs.failed ? " · fallback" : ""}`;
      const sight = this.game.sight;
      if (sight)
        el("metrics").textContent +=
          `\nSight: ${sight.backend} · ${sight.bloodSteps}/${sight.steps} Blood\n${sight.visible} visible · ${sight.explored} explored`;
    }
  }
  review() {
    const shots = {
      hero: [0, 2.39, 13, 0, 2.39, 0],
      wide: [-2, 4, 17, 1, 2.9, 0],
      ground: [4, 0.95, 9, 3.2, 3.3, 0],
      away: [-8, 3, 7, -4, 2, -5],
      motion: [2, 2.7, 10, 3.3, 3.4, 0],
    };
    window.__worldTaste = {
      ready: new Promise((r) =>
        requestAnimationFrame(() => requestAnimationFrame(r)),
      ),
      cameras: Object.keys(shots),
      setCamera: (key) => {
        if (!this.atHub || !shots[key]) return;
        this.fly(true);
        let [x, y, z, a, b, c] = shots[key];
        this.free.position.set(x, y, z);
        this.free.lookAt(a, b, c);
      },
      setTimeScale: (s) => (this.scale = s),
    };
    if (params.has("cam")) window.__worldTaste.setCamera(params.get("cam"));
  }
  dispose() {
    this.controller.abort();
    this.renderer.setAnimationLoop(null);
    this.timer.dispose();
    this.game?.dispose();
    this.audio.dispose();
    this.pipeline.dispose();
    this.renderer.dispose();
  }
}
