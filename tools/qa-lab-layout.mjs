// Geometry-only QA. Reflow the actual localized text without simulating passes,
// writing the ledger, creating game instances per case or claiming gameplay QA.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { trials } from "../src/lab/specs.js";

const viewportPairs = [
  [1920, 1080],
  [1366, 768],
  [1280, 720],
  [1231, 680],
  [1024, 620],
  [900, 600],
  [800, 520],
  [720, 450],
  [640, 360],
  [576, 360],
  [390, 844],
  [360, 740],
  [320, 568],
];
const cases = Object.fromEntries(
  Object.entries(trials).map(([id, t]) => [
    id,
    { feature: t.feature, how: t.how, proves: t.proves, metric: t.metric },
  ]),
);
function inspect({ cases, atHub }) {
  const el = (id) => document.getElementById(id);
  const box = (id) => el(id).getBoundingClientRect();
  const visible = (r) => r.width > 0 && r.height > 0;
  let key = "";
  const findings = new Map();
  function note(why, amount = 1) {
    if (amount > (findings.get(why)?.amount ?? 0))
      findings.set(why, { key, amount: Math.ceil(amount) });
  }
  function bounds(
    id,
    parent = { top: 0, left: 0, right: innerWidth, bottom: innerHeight },
  ) {
    const b = box(id);
    if (!visible(b)) return;
    const px = Math.max(
      b.right - parent.right,
      b.bottom - parent.bottom,
      parent.left - b.left,
      parent.top - b.top,
    );
    if (px > 1) note("outside " + id, px);
    const overflow = el(id).scrollWidth - el(id).clientWidth;
    if (overflow > 2 && el(id).clientWidth > 0)
      note("too wide " + id, overflow);
  }
  function separate(a, b) {
    const r = box(a),
      s = box(b);
    if (!visible(r) || !visible(s)) return;
    const overlap = Math.min(
      Math.min(r.right, s.right) - Math.max(r.left, s.left),
      Math.min(r.bottom, s.bottom) - Math.max(r.top, s.top),
    );
    if (overlap > 1) note(`${a} x ${b}`, overlap);
  }
  function accessible(id) {
    const b = box(id);
    if (!visible(b)) return note("hidden " + id);
    if (
      !el(id).contains(
        document.elementFromPoint(
          (b.left + b.right) / 2,
          (b.top + b.bottom) / 2,
        ),
      )
    )
      note("blocked " + id);
  }
  const { view, catalog } = roina.lab;
  for (const lang of ["fi", "en"]) {
    view.language(lang);
    if (atHub) {
      for (const m of catalog) {
        key = lang + ":" + m.id;
        roina.selectCard(m);
        for (const id of [
          "language",
          "results",
          "library",
          "tune",
          "sound",
          "play",
          "example",
          "runAll",
          "next",
          "prev",
        ]) {
          bounds(id);
          accessible(id);
        }
        for (const id of [
          "intro",
          "title",
          "blurb",
          "how",
          "genre",
          "shelf",
          "strip",
        ])
          bounds(id);
        separate("intro", "shelf");
        separate("intro", "library");
        separate("intro", "language");
        const brand = document.querySelector(".brand").getBoundingClientRect();
        if (brand.right > box("language").left + 1)
          note("header collision", brand.right - box("language").left);
      }
      el("grid").showModal();
      for (const id of ["close", "allExamples"]) {
        bounds(id);
        accessible(id);
      }
      const grid = el("grid");
      if (grid.scrollWidth > grid.clientWidth + 1)
        note("library overflow", grid.scrollWidth - grid.clientWidth);
      for (const b of grid.querySelectorAll("[data-game]")) {
        key = lang + ":" + b.dataset.game;
        const detail = b.querySelector("small").getBoundingClientRect(),
          card = b.getBoundingClientRect();
        if (
          detail.left < card.left ||
          detail.right > card.right + 1 ||
          detail.bottom > card.bottom + 1
        )
          note("tile caption clips");
      }
      grid.close();
      roina.lab.settings.labels(lang);
      el("tune").click();
      for (const id of ["settings", "kernelChoice", "workers"]) {
        if (el(id).scrollWidth > el(id).clientWidth + 2)
          note("settings overflow " + id);
      }
      el("settings").close();
    } else {
      for (const m of catalog) {
        const spec = cases[m.id];
        key = lang + ":" + m.id;
        el("trialFeature").textContent = spec.feature[lang];
        el("trialGame").textContent = m.title;
        el("trialMetric").textContent = spec.metric[lang];
        for (const field of ["how", "proves"]) {
          el("trialHow").textContent = spec[field][lang];
          el("held").textContent = field === "how" ? "Shift + W + A" : "";
          const bar = box("bench");
          for (const id of [
            "trialFeature",
            "trialHow",
            "held",
            "trialMetric",
            "trialValue",
            "trialState",
            "trialBackend",
            "quick",
          ])
            bounds(id, bar);
          for (const id of ["rerun", "fold", "pause", "homeBtn"])
            accessible(id);
          for (const id of [
            "trialFeature",
            "trialHow",
            "held",
            "trialValue",
            "trialState",
            "trialBackend",
          ])
            separate(id, "quick");
          separate("trialHow", "trialState");
          separate("trialFeature", "trialMetric");
          separate("trialHow", "trialMetric");
          separate("trialHow", "trialBackend");
          separate("trialHow", "trialFeature");
          separate("trialFeature", "trialState");
          separate("trialHow", "trialValue");
          separate("trialValue", "trialState");
          if (
            Math.abs(box("screen").top - bar.bottom) > 1 ||
            Math.abs(box("hud").top - bar.bottom) > 1
          )
            note("HUD / canvas offset");
        }
      }
    }
  }
  return [...findings.entries()];
}
const browser = await chromium.launch(
  process.platform === "win32"
    ? { channel: "chromium", args: ["--enable-gpu", "--use-angle=d3d11"] }
    : { args: ["--enable-unsafe-swiftshader"] },
);
const errors = [];
try {
  const p = await browser.newPage({ offline: true, reducedMotion: "reduce" });
  p.on("pageerror", (err) => errors.push(err.message));
  await p.addInitScript(() =>
    Object.defineProperty(Element.prototype, "requestPointerLock", {
      value: undefined,
      writable: false,
    }),
  );
  await p.goto(pathToFileURL("dist/index.html").href + "?qa");
  await p.waitForFunction(() => window.roina?.atHub);
  await p.evaluate(() => document.fonts.ready.then(() => true));
  let count = 0;
  for (const atHub of [true, false]) {
    if (!atHub) {
      await p.click("#play");
      await p.waitForSelector("#bench:visible");
    }
    for (const [width, height] of viewportPairs) {
      await p.setViewportSize({ width, height });
      await p.waitForFunction(
        () =>
          roina.canvas.clientWidth === roina.width &&
          roina.canvas.clientHeight === roina.height,
      );
      const issues = await p.evaluate(inspect, { cases, atHub });
      if (issues.length) {
        count += issues.length;
        console.error(
          atHub ? "Hub" : "Bar",
          `${width}x${height}`,
          issues
            .map(([why, r]) => `${why} (${r.key},${r.amount}px)`)
            .join("; "),
        );
      }
    }
  }
  assert.deepEqual(errors, []);
  assert.equal(count, 0, "Layout problems");
  console.log(
    "Lab layout OK:",
    viewportPairs.length,
    "viewports, 2 languages,",
    Object.keys(cases).length,
    "hub titles and trial captions",
  );
} finally {
  await browser.close();
}
