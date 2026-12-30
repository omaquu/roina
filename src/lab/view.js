import { trials } from "./specs.js";

const el = (id) => document.getElementById(id);
function label(id, text) {
  const node = el(id);
  if (node.textContent !== text) node.textContent = text;
}
function description(id, text) {
  el(id).setAttribute("aria-label", text);
  el(id).title = text;
}
const strings = {
  fi: {
    allTitle: "Moottoritestit",
    libraryTitle: "Kaikki testit",
    shelfLabel: "Testit",
    playLabel: "Testaa itse",
    example: "Näytä koe",
    runAll: "Aja kaikki",
    results: "Tulokset",
    scoreTitle: "Testitulokset",
    allExamples: "Aja kaikki",
    exportResults: "Tallenna JSON",
    again: "Aja kaikki uudelleen",
    resume: "Jatka",
    retry: "Aloita alusta",
    back: "Palaa valikkoon",
    homeBtn: "← Valikko",
    waiting: "Oma testi",
    running: "Testataan",
    passed: "Läpäisty",
    failed: "Ei läpäisty",
    cancelled: "Keskeytetty",
    stop: "Lopeta",
    try: "Kokeile itse",
    recording: "Esimerkki",
    watch: "Katso koe",
    replay: "Aja uudelleen",
    next: "Seuraava testi",
    prev: "Edellinen testi",
    close: "Sulje",
    pause: "Tauko (P)",
    full: "Koko näyttö",
    sound: "Äänet (M)",
    pauseTitle: "Tauko",
    win: "Voitto",
    loss: "Tappio",
    hide: "Pienennä testipalkki",
    show: "Näytä testipalkki",
    scoreNote:
      "Valitse rivi nähdäksesi kokeen uudelleen. P95 on ruutuväli, jota 95 % viimeisistä enintään 240 ruutuvälistä ei ylittänyt. Tulokset säilyvät tässä istunnossa.",
    noResults:
      "Yhtään koetta ei ole vielä viety loppuun. Voit pelata itse tai katsoa kaikki kokeet peräkkäin.",
    stopped: "Ajo keskeytetty",
    manual: "Oma testi",
    present: "Nyt",
  },
  en: {
    allTitle: "Engine tests",
    libraryTitle: "All tests",
    shelfLabel: "Tests",
    playLabel: "Try it yourself",
    example: "Run example",
    runAll: "Run all",
    results: "Results",
    scoreTitle: "Test results",
    allExamples: "Run all",
    exportResults: "Save JSON",
    again: "Run all again",
    resume: "Resume",
    retry: "Restart",
    back: "Return to hub",
    homeBtn: "← Hub",
    waiting: "Manual test",
    running: "Testing",
    passed: "Passed",
    failed: "Not passed",
    cancelled: "Cancelled",
    stop: "Stop",
    try: "Try it yourself",
    recording: "Example",
    watch: "Run example",
    replay: "Run again",
    next: "Next test",
    prev: "Previous test",
    close: "Close",
    pause: "Pause (P)",
    full: "Fullscreen",
    sound: "Sound (M)",
    pauseTitle: "Paused",
    win: "Victory",
    loss: "Defeat",
    hide: "Collapse test bar",
    show: "Expand test bar",
    scoreNote:
      "Choose a row to replay the example. P95 is the interval not exceeded by 95% of the last up to 240 frame gaps. Results are kept for this session.",
    noResults:
      "No finished trials yet. Play a test yourself or run all examples in sequence.",
    stopped: "Run stopped",
    manual: "Manual test",
    present: "Now",
  },
};
function preference(code) {
  if (!["fi", "en"].includes(code)) {
    try {
      code = localStorage.getItem("roina.lab.language");
    } catch {
      /* Sandboxed preview */
    }
  }
  return code === "en" ? "en" : "fi";
}
function text(tag, value) {
  const n = document.createElement(tag);
  n.textContent = value;
  return n;
}
const names = {
  Space: "Space",
  ShiftLeft: "Shift",
  Mouse0: "LMB",
  Mouse2: "RMB",
};
const controls = (part) =>
  part.action ||
  (part.keys ?? [])
    .map((k) => names[k] ?? k.replace(/^(Key|Digit)/, ""))
    .join(" + ");

export class LabView {
  constructor(catalog, log, lang) {
    this.catalog = catalog;
    this.log = log;
    document.body.classList.add("lab");
    this.language(preference(lang));
  }
  language(lang) {
    this.lang = lang;
    document.documentElement.lang = lang;
    const t = (this.t = strings[lang]);
    for (const id of [
      "allTitle",
      "libraryTitle",
      "shelfLabel",
      "playLabel",
      "example",
      "runAll",
      "scoreTitle",
      "allExamples",
      "exportResults",
      "again",
      "resume",
      "retry",
      "back",
      "homeBtn",
    ])
      label(id, t[id]);
    for (const id of [
      "prev",
      "next",
      "pause",
      "full",
      "close",
      "sound",
      "library",
      "closeScores",
    ])
      description(
        id,
        id === "library"
          ? t.libraryTitle
          : id === "closeScores"
            ? t.close
            : t[id],
      );
    for (const id of [
      "language",
      "results",
      "runAll",
      "example",
      "how",
      "allExamples",
      "rerun",
      "fold",
    ])
      el(id).hidden = false;
    label("language", lang === "fi" ? "EN" : "FI");
    description("language", lang === "fi" ? "English" : "Suomi");
    label("runAll", `${t.runAll} ${this.catalog.length}`);
    label("allExamples", `${t.runAll} ${this.catalog.length}`);
    this.refresh();
  }
  toggle(meta) {
    const lang = this.lang === "fi" ? "en" : "fi";
    try {
      localStorage.setItem("roina.lab.language", lang);
    } catch {
      /* Optional setting */
    }
    this.language(lang);
    this.select(meta);
  }
  refresh() {
    const n = `${this.log.passed}/${this.log.total}`;
    label("results", `${this.t.results} ${n}`);
    description("results", `${this.t.results} · ${this.t.passed} ${n}`);
    for (const button of document.querySelectorAll("#tiles [data-game]"))
      this.card(button, true);
  }
  card(b, full) {
    const id = b.dataset.game,
      feature = trials[id].feature[this.lang];
    const title = this.catalog.find((m) => m.id === id).title;
    const status = this.log.result(id);
    b.dataset.result = status || "";
    const detail = `${title} · ${feature}${status ? " · " + this.t[status] : ""}`;
    b.title = detail;
    b.setAttribute("aria-label", detail);
    if (full) {
      let field = b.querySelector("small");
      if (!field) {
        field = document.createElement("small");
        b.append(field);
      }
      field.textContent = feature;
    }
  }
  select(meta) {
    const spec = trials[meta.id];
    label(
      "genre",
      `${this.lang === "fi" ? "Koe" : "Test"} ${meta.number}  /  ${spec.feature[this.lang]}`,
    );
    label("blurb", spec.proves[this.lang]);
    label("how", spec.how[this.lang]);
    this.refresh();
  }
  enter(meta, trial, suite) {
    this.suite = suite;
    this.meta = meta;
    this.keys = "";
    this.keyUntil = 0;
    this.targetUntil = 0;
    el("bench").hidden = !trial;
    el("ghost").hidden = true;
    el("pace").hidden = true;
    document.body.classList.toggle("testing", !!trial);
    this.fold(false);
    if (!trial) {
      this.refresh();
      return;
    }
    const spec = trials[meta.id],
      t = this.t;
    label("trialIndex", meta.number + " / " + this.catalog.length);
    label("trialGame", meta.title);
    label("trialFeature", spec.feature[this.lang]);
    label("trialMetric", spec.metric[this.lang]);
    el("trialProgress").setAttribute("aria-label", spec.feature[this.lang]);
    label("trialBackend", "");
    label("held", "");
    label("homeBtn", suite ? t.stop : t.homeBtn);
    label("rerun", trial.example ? t.try : t.example);
    el("rerun").title = trial.example ? t.try : `${t.example} (F8)`;
    this.reading(trial);
  }
  fold(value) {
    document.body.classList.toggle("compactLab", value);
    label("fold", value ? "⌄" : "⌃");
    description("fold", `${value ? this.t.show : this.t.hide} (F2)`);
    el("fold").setAttribute("aria-expanded", String(!value));
  }
  pressed(part, controlsNow, now) {
    const keys = controls(part);
    if (keys) {
      this.keys = keys;
      this.keyUntil = now + 260;
    }
    if (part.world) {
      const target = el("ghost");
      target.style.left = `${(1 + controlsNow.x) * 50}%`;
      target.style.top = `calc(var(--bar) + (100% - var(--bar)) * ${(1 - controlsNow.y) * 0.5})`;
      target.classList.toggle(
        "hit",
        !!part.keys?.some((k) => k.startsWith("Mouse")),
      );
      this.targetUntil = now + 260;
    }
  }
  reading(trial, now = 0) {
    const t = this.t,
      spec = trials[this.meta.id];
    if (el("bench").dataset.state !== trial.status)
      el("bench").dataset.state = trial.status;
    label("trialState", trial.auto ? t.recording : t[trial.status]);
    label(
      "trialHow",
      (trial.reason ?? (trial.status === "passed" ? spec.proves : spec.how))[
        this.lang
      ],
    );
    label("trialValue", trial.value);
    if (el("trialProgress").value !== trial.progress)
      el("trialProgress").value = trial.progress;
    label(
      "held",
      trial.auto && this.keyUntil > now ? `${t.present}: ${this.keys}` : "",
    );
    el("ghost").hidden = !(trial.auto && now < this.targetUntil);
  }
  telemetry(game, style, pace) {
    const stats = game.jobStats;
    const hint = stats
      ? `${stats.kernel}${stats.workers ? " × " + stats.workers : ""}`
      : (game.sight?.backend ??
        (game.tracks?.enabled
          ? game.tracks.surface.backend
          : style.toUpperCase()));
    label(
      "trialBackend",
      hint + (pace ? ` · ${Math.round(pace.fps)} FPS` : ""),
    );
    el("pace").hidden = !pace;
    if (pace)
      label(
        "pace",
        `Pacing: ${pace.backend} · n=${pace.frames}\nP95 ${pace.p95Ms.toFixed(1)} ms · P99 ${pace.p99Ms.toFixed(1)} ms\n>33 ${pace.over33} · >50 ${pace.over50} · max ${pace.maxMs.toFixed(1)} ms`,
      );
  }
  pause(result, trial) {
    label("status", this.t[result] || this.t.pauseTitle);
    el("pausedTrial").hidden = !trial;
    if (trial)
      label(
        "pausedTrial",
        `${trials[this.meta.id].feature[this.lang]} · ${trial.value}\n${el("trialHow").textContent}`,
      );
  }
  scores(replay) {
    const report = this.log.report(),
      t = this.t;
    label(
      "scoreSummary",
      `${report.status === "stopped" ? t.stopped + " · " : ""}${report.passed} / ${report.total} ${t.passed.toLowerCase()}${report.failed ? " · " + t.failed + ": " + report.failed : ""}`,
    );
    label("scoreNote", report.rows.length ? t.scoreNote : t.noResults);
    const list = el("scoreList");
    list.replaceChildren();
    for (const r of report.rows) {
      const m = this.catalog.find((v) => v.id === r.id),
        spec = trials[m.id];
      const b = document.createElement("button");
      b.dataset.result = r.status;
      b.dataset.test = r.id;
      const caption = text("div", spec.feature[this.lang]);
      caption.append(text("small", m.title));
      const reading = text("div", r.value);
      reading.append(
        text("small", r.reason?.[this.lang] ?? spec.metric[this.lang]),
      );
      const state = text(
        "div",
        r.status === "passed" ? "✓ " + t.passed : "! " + t.failed,
      );
      state.append(text("small", r.example ? t.recording : t.manual));
      const pace = text(
        "div",
        r.pacing ? `P95 ${r.pacing.p95Ms.toFixed(1)} ms` : "—",
      );
      pace.append(
        text(
          "small",
          r.pacing ? `${r.pacing.backend} · n=${r.pacing.frames}` : "—",
        ),
      );
      b.append(
        text("b", m.number),
        caption,
        reading,
        state,
        pace,
        text("i", "↻"),
      );
      b.title = t.replay + " · " + m.title;
      b.onclick = () => replay(m.id);
      list.append(b);
    }
    el("exportResults").disabled = !report.rows.length;
    label(
      "again",
      report.rows.length ? t.again : `${t.runAll} ${report.total}`,
    );
    el("scoreboard").showModal();
    el("scoreboard").scrollTop = 0;
  }
}
