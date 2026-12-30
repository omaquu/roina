import { Vector3 } from "three";
import { Trial } from "../../engine/lab/session.js";
import { Ledger } from "../../engine/lab/ledger.js";
import { readOptions } from "../../engine/lab/options.js";
import { FrameWindow } from "../../engine/pacing/window.js";
import { makePacing } from "../../engine/pacing/kernel.js";
import { embeddedModule } from "../../engine/blood/embedded.js";
import bytes from "../../engine/pacing/pacing.wasm?url&inline";
import { trials } from "./specs.js";
import { LabView } from "./view.js";
import { Settings } from "./settings.js";
import "./lab.css";
import "./settings.css";

const load = embeddedModule(bytes);
const el = (id) => document.getElementById(id);
const finished = {
  fi: "Peli päättyi ennen tavoitetta.",
  en: "Game ended before the goal.",
};
const invalid = { fi: "Mittaus epäonnistui.", en: "Could not read the trial." };
const reserved = new Set([
  "Tab",
  "Escape",
  "KeyP",
  "KeyM",
  "Backquote",
  "F2",
  "F8",
]);

// A removable adapter between our input-driven tests and the normal renderer.
// A batch owns one active game at a time, never an extra animation loop.
export class GameLab {
  point = new Vector3();
  trial = null;
  suite = false;
  hold = 0;
  constructor(engine, catalog, params) {
    this.engine = engine;
    this.catalog = catalog;
    this.log = new Ledger(catalog.map((m) => m.id));
    this.view = new LabView(catalog, this.log, params.get("lang"));
    this.settings = new Settings(engine, this.view.lang);
    const click = (id, fn) =>
      engine.on(el(id), "click", (e) => {
        e.currentTarget.blur();
        fn();
      });
    const selected = () => catalog[engine.selected];
    click("language", () => {
      this.view.toggle(selected());
      this.settings.labels(this.view.lang);
      engine.rail();
    });
    click("results", () => this.scores());
    click("closeScores", () => el("scoreboard").close());
    engine.on(el("scoreboard"), "close", () => engine.input.reset());
    click("example", () => engine.switch(selected().id, "demo"));
    for (const id of ["runAll", "allExamples", "again"])
      click(id, () => this.runAll());
    click("exportResults", () => this.save());
    click("rerun", () =>
      engine.switch(selected().id, this.trial.example ? "manual" : "demo"),
    );
    click("fold", () => this.fold());
    // Human input cancels a script, never contaminates its evidence. A manual
    // retest starts fresh via the bar, rather than inheriting half a success.
    engine.on(window, "keydown", (e) => {
      if (
        engine.paused ||
        engine.library ||
        !el("dev").hidden ||
        e.repeat ||
        e.altKey ||
        e.ctrlKey ||
        e.metaKey
      )
        return;
      if (e.code === "F8") {
        e.preventDefault();
        engine.switch(selected().id, "demo");
        return;
      }
      if (e.code === "F2" && !engine.atHub) {
        e.preventDefault();
        this.fold();
        return;
      }
      if (!reserved.has(e.code) && !e.target.closest("button")) this.takeOver();
    });
    engine.on(window, "pointerdown", (e) => {
      if (e.target === engine.canvas || e.target.closest("[data-action]"))
        this.takeOver();
    });
    // Buttons activated by Enter, Space or assistive technology have no pointerdown.
    engine.on(window, "click", (e) => {
      if (!e.detail && e.target.closest("[data-action]")) this.takeOver();
    });
    engine.on(engine.canvas, "wheel", () => this.takeOver());
  }
  fold() {
    this.view.fold(!document.body.classList.contains("compactLab"));
    this.engine.resize();
  }
  takeOver() {
    if (this.engine.free || this.engine.paused) return;
    if (!this.trial?.auto && !this.hold) return;
    this.trial.cancel();
    this.hold = 0;
    this.suite = false;
    this.log.stop();
    this.engine.game.input = this.engine.input;
    this.view.enter(this.engine.game.meta, this.trial, false);
    this.engine.resize();
  }
  runAll() {
    this.log.begin();
    this.engine.switch(this.log.next, "batch");
  }
  scores() {
    this.view.scores((id) => this.engine.switch(id, "demo"));
  }
  exit() {
    const batch = this.suite;
    this.engine.switch("hub");
    if (batch) this.scores();
  }
  // Switch the viewport before constructing cameras, even for direct links.
  layout(atHub) {
    document.body.classList.toggle("testing", !atHub);
    document.body.classList.remove("compactLab");
    el("scoreboard").close();
    el("settings").close();
  }
  enter(game, mode) {
    const meta = game.meta;
    this.trial?.cancel();
    this.suite = mode === "batch";
    if (!this.suite) this.log.stop();
    else if (this.log.next !== meta.id) this.log.repeat(meta.id);
    this.hold = 0;
    this.recorded = false;
    this.sampledSand = null;
    this.nextReading = 0;
    this.nextPace = 0;
    this.trial =
      meta.id === "hub"
        ? null
        : new Trial(trials[meta.id], game.s, this.suite || mode === "demo");
    if (this.trial) {
      const { kernel, profile } = readOptions(this.engine.options);
      if (this.activeKernel !== kernel || !profile) this.meter = null;
      this.activeKernel = kernel;
      if (profile) {
        this.meter ??= new FrameWindow(
          kernel === "js" ? null : () => makePacing(load()),
        );
        this.meter.reset();
      }
    }
    this.view.enter(meta, this.trial, this.suite);
  }
  project = (world) => {
    const camera = this.engine.game.camera;
    camera.updateMatrixWorld();
    this.point.fromArray(world).project(camera);
    if (Math.abs(this.point.z) > 1) return null;
    return [this.point.x, this.point.y];
  };
  step(game, dt) {
    const t = this.trial,
      manual = this.engine.input;
    const part = t.auto ? t.tape.segments[t.tape.index] : null;
    const controls = t.input(manual, this.project);
    if (part && t.auto) this.view.pressed(part, controls, performance.now());
    // Some game draws visualize the active cursor. Never overwrite the physical inbox.
    game.input = controls;
    game.fixedUpdate(dt, controls);
    if (!t.done) {
      try {
        t.observe(game.s, controls, game);
        // A manual catch-up frame can continue after the pass. Save the
        // witness at the measuring tick, not several steps later at draw.
        if (t.done && game.tracks?.reading)
          this.sampledSand = game.tracks.reading();
      } catch (error) {
        t.fail(invalid);
        console.error("Trial error", game.meta.id, error);
      }
      if (game.s.result && !t.done) t.fail(finished);
    }
    // Do not feed real controls into the last catch-up frame of an example.
    return !part || !t.done;
  }
  pause(result) {
    this.meter?.pause();
    this.view.pause(result, this.trial);
  }
  afterDraw(dt) {
    const t = this.trial;
    if (!t) return;
    const { game, paused, free, pipeline } = this.engine;
    if (paused || free) {
      this.meter?.pause();
      return;
    }
    if (this.hold > 0) {
      this.hold = Math.max(0, this.hold - dt);
      if (!this.hold) {
        if (this.log.next) this.engine.switch(this.log.next, "batch");
        else this.exit();
      }
      return;
    }
    const now = performance.now();
    this.meter?.push(now);
    const settled = t.done && !this.recorded;
    if (now >= this.nextReading || settled) {
      this.view.reading(t, now);
      this.nextReading = now + 66;
    }
    if (now < this.nextPace && !settled) return;
    const pacing = this.meter?.snapshot() ?? null;
    this.view.telemetry(game, pipeline.style, pacing);
    this.nextPace = now + 250;
    if (!settled) return;
    this.recorded = true;
    if (t.status === "cancelled") return;
    const { id, title } = game.meta;
    const spec = trials[id];
    const details = {
      game: title,
      feature: spec.feature.en,
      metric: spec.metric.en,
      options: readOptions(this.engine.options),
      pipeline: pipeline.style,
      pacing,
    };
    if (game.sight) {
      const { backend, bloodSteps, steps, explored, visible } = game.sight;
      details.sight = { backend, bloodSteps, steps, explored, visible };
    }
    if (game.jobStats)
      details.terrain = { ...game.jobStats, tiles: game.tiles.size };
    if (this.sampledSand) details.sand = this.sampledSand;
    this.log.record(id, t, details);
    if (this.suite) {
      this.meter?.pause();
      this.hold = 1.15;
    }
  }
  report() {
    return {
      checkpoint: "Roina Gen 2 / R-006",
      fixedHz: 60,
      measurement: "Last 240 or fewer submitted-frame gaps (ms); not GPU time",
      ...this.log.report(),
    };
  }
  save() {
    const href = URL.createObjectURL(
      new Blob([JSON.stringify(this.report(), null, 2) + "\n"], {
        type: "application/json",
      }),
    );
    const a = document.createElement("a");
    a.download = "roina-tests.json";
    a.href = href;
    a.click();
    setTimeout(() => URL.revokeObjectURL(href), 1000);
  }
}
