// Real localized field guide. Keep layout probes outside gameplay evidence.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
const sizes = [
  [1920, 1080],
  [1366, 768],
  [1280, 720],
  [1231, 680],
  [1081, 620],
  [1024, 620],
  [900, 600],
  [821, 522],
  [800, 520],
  [720, 450],
  [641, 600],
  [640, 360],
  [576, 360],
  [390, 844],
  [360, 740],
  [320, 568],
];
const browser = await chromium.launch(
  process.platform === "win32"
    ? { channel: "chromium", args: ["--enable-gpu", "--use-angle=d3d11"] }
    : { args: ["--enable-unsafe-swiftshader"] },
);
function inspect() {
  const g = roina.game;
  roina.resize();
  const q = (s) => document.querySelector(s);
  const bounds = (s) => q(s).getBoundingClientRect();
  const display = ({ width, height }) => width > 0 && height > 0;
  const issues = new Set();
  const controls = [
    ".duneCompass",
    "#sandTools",
    "#sandStats",
    ".duneGoal",
    ".duneControls",
    "#quick",
    "#bench",
  ];
  const viewport = bounds("#screen");
  const area = { left: 0, top: 0, bottom: innerHeight, right: innerWidth };
  function check() {
    const rects = [];
    for (const s of controls) {
      const r = bounds(s);
      if (!display(r)) continue;
      const frame = s === "#quick" || s === "#bench" ? area : viewport;
      if (
        r.left < frame.left - 1 ||
        r.right > frame.right + 1 ||
        r.top < frame.top - 1 ||
        r.bottom > frame.bottom + 1
      )
        issues.add(s + " outside viewport");
      for (const [k, v] of rects) {
        if (s === "#bench" && k === "#quick") continue;
        const overlap = Math.min(
          Math.min(r.right, v.right) - Math.max(r.left, v.left),
          Math.min(r.bottom, v.bottom) - Math.max(r.top, v.top),
        );
        if (overlap > 1) issues.add(`${s} x ${k} (${Math.ceil(overlap)} px)`);
      }
      rects.push([s, r]);
    }
    for (const item of document.querySelectorAll("#sandTools button")) {
      const b = item.getBoundingClientRect();
      if (
        b.height < 34 ||
        b.width < 42 ||
        !item.contains(
          document.elementFromPoint(
            (b.left + b.right) / 2,
            (b.top + b.bottom) / 2,
          ),
        )
      )
        issues.add("blocked " + item.dataset.action);
    }
    for (const s of [
      "#sandStats",
      "#sandTools",
      "#trialValue",
      "#trialHow",
      ".duneCompass",
    ]) {
      const el = q(s);
      if (el.clientWidth && el.scrollWidth - el.clientWidth > 2)
        issues.add(s + " clipping width");
    }
    if (!display(bounds("#sandStats")) || !display(bounds("#sandTools")))
      issues.add("missing field guide");
  }
  // Switch only presentation controls. A representative long reading covers
  // cases that a waiting-state-only layout test cannot expose.
  const original = q("#trialValue").textContent;
  for (let k = 0; k < 4; k++) {
    g.lens.set(k);
    g.controls.surface(k % 3);
    g.lightingRig.set(k % 3);
    g.guide();
    q("#trialValue").textContent = [
      "W · 11/12 · 39 mm",
      "SHIFT · 0/70 m",
      "61/70 m · 50 km/h",
      "39 mm · 70 m · 50 km/h",
    ][k];
    check();
  }
  q("#trialValue").textContent = original;
  return [...issues];
}
try {
  const errors = [],
    issues = [];
  const page = await browser.newPage({
    offline: true,
    reducedMotion: "reduce",
  });
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url());
  });
  await page.addInitScript(() =>
    Object.defineProperty(Element.prototype, "requestPointerLock", {
      value: undefined,
      writable: false,
    }),
  );
  for (const lang of ["fi", "en"]) {
    await page.goto(
      pathToFileURL("dist/index.html").href + `?qa&game=dune&lang=${lang}`,
    );
    await page.waitForSelector("#sandTools");
    await page.evaluate(async () => {
      roina.renderer.setAnimationLoop(null);
      await document.fonts.ready;
    });
    assert.equal(await page.getAttribute(".duneHud", "lang"), lang);
    for (const [width, height] of sizes) {
      await page.setViewportSize({ width, height });
      for (const fold of [false, true]) {
        await page.evaluate((fold) => {
          if (document.body.classList.contains("compactLab") !== fold)
            roina.lab.fold();
        }, fold);
        const problems = await page.evaluate(inspect);
        if (problems.length) issues.push([lang, width, height, fold, problems]);
      }
    }
    assert.equal(await page.evaluate(() => roina.lab.trial.done), false);
  }
  assert.deepEqual(errors, []);
  if (issues.length) console.error(JSON.stringify(issues));
  assert.equal(issues.length, 0, "Dune layout problems");
  console.log(
    "Dune layout OK:",
    sizes.length,
    "viewports, FI / EN, open and folded, 4 camera and status combinations",
  );
} finally {
  await browser.close();
}
