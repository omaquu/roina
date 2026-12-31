import * as T from "three";
import { Input } from "./Input.js";
import { FixedClock } from "./Clock.js";
import { AudioEngine } from "./AudioEngine.js";
import { RenderPipeline, styles } from "./RenderPipeline.js";
import { catalog } from "../catalog.js";
import { Hub } from "../Hub.js";
import { GameLab } from "../lab/lab.js";
const el = (id) => document.getElementById(id);
const hub = { id: "hub", title: "Portal Hub", style: "pbr", index: -1 };
const params = new URLSearchParams(location.search);
// An optional standalone showcase uses the normal game and Trial, not a
// second scene or a recording. The standard build still opens the hub.
if (import.meta.env.MODE === "dune" && !params.has("game")) {
  params.set("game", "dune");
  if (!params.has("demo")) params.set("demo", "1");
}
if (import.meta.env.MODE === "forge" && !params.has("game"))
  params.set("game", "dune");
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
    this.options = new URLSearchParams(params);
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
    if (params.get("lab") !== "0" && params.get("hud") !== "0")
      this.lab = new GameLab(this, catalog, params);
    this.bind();
    if (this.lab && params.get("demo") === "all") this.lab.runAll();
    else
      this.switch(
        this.games.has(params.get("game")) ? params.get("game") : "hub",
        params.get("demo") === "1" ? "demo" : "manual",
      );
    if (params.has("qa")) window.roina = this;
    if (params.has("cam") || params.get("hud") === "0") this.review();
    this.renderer.setAnimationLoop(() => this.frame());
  }
  get library() {
    return el("grid").open || el("scoreboard").open || el("settings").open;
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
    this.on(window, "resize", () => this.resize());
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
    const home = () => (this.lab ? this.lab.exit() : this.switch("hub"));
    click("homeBtn", home);
    click("resume", () => this.pause(false));
    click("retry", () =>
      this.switch(
        this.game.meta.id,
        this.lab?.suite
          ? "batch"
          : this.lab?.trial?.example
            ? "demo"
            : "manual",
      ),
    );
    click("back", home);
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
  resize(switching = false) {
    const w = Math.max(1, this.canvas.clientWidth),
      h = Math.max(1, this.canvas.clientHeight);
    this.input.resize();
    this.aspect = w / h;
    if (!switching) {
      for (const c of [this.game.camera, this.free])
        if (c) {
          c.aspect = this.aspect;
          c.updateProjectionMatrix();
        }
      // An aspect-dependent orbit must agree with the projection before the
      // next input sample, not just once the next draw has finished.
      this.game.viewportChanged?.();
      if (this.atHub) this.rail();
    }
    if (this.width === w && this.height === h) return;
    this.width = w;
    this.height = h;
    this.renderer.setSize(w, h, false);
    this.pipeline.resize();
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
    this.lab?.view.card(b, full);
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
    this.lab?.view.select(m);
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
  switch(id, mode = "manual") {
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
    this.lab?.layout(this.atHub);
    this.resize(true);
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
    this.lab?.enter(this.game, mode);
    this.timer.reset();
    this.audio.sfx(this.atHub ? "click" : "chime");
  }
  pause(value) {
    const terminal =
      !!this.game?.s?.result && !(this.lab?.hold && this.lab.suite);
    if (this.atHub || (!value && terminal)) return;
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
    this.lab?.pause(result);
    el("resume").hidden = terminal;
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
    if (!this.paused && !this.lab?.hold) {
      this.clock.advance(dt, (step) => {
        let proceed = true;
        if (this.free) this.flyStep(step);
        else if (this.lab?.trial) proceed = this.lab.step(this.game, step);
        else this.game.fixedUpdate(step);
        this.input.consume();
        return proceed && !this.request && !this.game.s?.result;
      });
      if (this.request) this.switch(this.request);
      this.game.update(dt);
      if (this.override) this.weather();
      const s = this.game.s;
      this.audio.update(s.intensity ?? (s.hp < 30 ? 0.8 : 0.2));
    }
    this.game.render(dt);
    this.lab?.afterDraw(dt);
    if (!this.paused && this.game.s.result && !this.lab?.suite)
      this.pause(true);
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
      if (this.game.diagnostics)
        el("metrics").textContent += "\n" + this.game.diagnostics();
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
      cameras: this.game.reviewShots
        ? Object.keys(this.game.reviewShots)
        : Object.keys(shots),
      setCamera: (key) => {
        const shot = this.game.reviewShots?.[key];
        if (Number.isInteger(shot)) {
          this.game.lens.set(shot);
          this.game.update(0);
          return;
        }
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
