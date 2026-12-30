// Exercise the real packaged controls. The full tour never enables the QA port.
import { chromium, firefox } from "playwright";
import { once } from "node:events";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { trials } from "../src/lab/specs.js";
import { Tape } from "../engine/lab/session.js";
import { testControls } from "./lab-controls.mjs";

const html = "dist/index.html";
const hash = () =>
  createHash("sha256").update(readFileSync(html)).digest("hex");
const sha256 = hash();
const flags = new Set(process.argv.slice(2));
for (const f of flags)
  assert.ok(
    ["--smoke", "--software", "--firefox", "--tour-only", "--js"].includes(f),
    `Unknown argument ${f}`,
  );
assert.ok(!flags.has("--tour-only") || !flags.has("--smoke"));
const ff = flags.has("--firefox");
const software =
  flags.has("--software") || (!ff && process.platform !== "win32");
assert.ok(!(ff && software), "The --software switch only supports Chromium");
const browser = await (ff ? firefox : chromium).launch(
  ff
    ? {}
    : software
      ? { args: ["--enable-unsafe-swiftshader"] }
      : { channel: "chromium", args: ["--enable-gpu", "--use-angle=d3d11"] },
);
const errors = [];
const warnings = [];
let active;
async function open(query = "", width = 1100, height = 700, noWasm = false) {
  await active?.close();
  const p = (active = await browser.newPage({
    offline: true,
    viewport: { width, height },
    acceptDownloads: true,
  }));
  p.setDefaultTimeout(software ? 90000 : 30000);
  p.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
    if (m.type() === "warning") warnings.push(m.text());
  });
  p.on("pageerror", (e) => errors.push(String(e)));
  p.on("request", (r) => {
    if (/^https?:/.test(r.url())) errors.push("Network: " + r.url());
  });
  p.on("websocket", () => errors.push("WebSocket request"));
  await p.addInitScript((disable) => {
    Object.defineProperty(Element.prototype, "requestPointerLock", {
      value: undefined,
      writable: false,
    });
    if (disable)
      Object.defineProperty(window, "WebAssembly", { value: undefined });
    window.lostContext = false;
    document.addEventListener(
      "webglcontextlost",
      () => (window.lostContext = true),
      true,
    );
  }, noWasm);
  await p.goto(pathToFileURL(html).href + query);
  await p.waitForFunction(
    () =>
      !!document.querySelector("#hud")?.dataset.world ||
      !document.querySelector("#error")?.hidden,
  );
  assert.ok(await p.isHidden("#error"), await p.textContent("#error"));
  assert.ok(
    await p.evaluate(
      () => !document.querySelector("#screen").requestPointerLock,
    ),
  );
  return p;
}
async function download(p) {
  const [file] = await Promise.all([
    p.waitForEvent("download"),
    p.click("#exportResults"),
  ]);
  assert.equal(file.suggestedFilename(), "roina-tests.json");
  const stream = await file.createReadStream();
  const parts = [];
  for await (const part of stream) parts.push(part);
  const data = Buffer.concat(parts).toString("utf8");
  assert.doesNotMatch(data, /file:\/|https?:|[a-z]:\\\\|userAgent/i);
  const report = JSON.parse(data);
  assert.equal(report.schema, 1);
  assert.equal(report.fixedHz, 60);
  assert.equal(report.total, 20);
  assert.equal(report.passed + report.failed, report.rows.length);
  assert.equal(new Set(report.rows.map((r) => r.id)).size, report.rows.length);
  assert.deepEqual(errors, []);
  await file.delete();
  return report;
}
async function tour(js) {
  const p = await open(
    js ? "?lang=en&kernel=js&jobs=4&refill=1" : "",
    software ? 720 : 1280,
    software ? 480 : 720,
  );
  const lanes = [];
  p.on("worker", (w) => lanes.push(once(w, "close")));
  assert.equal(await p.evaluate(() => typeof window.roina), "undefined");
  const ids = await p
    .locator("#tiles [data-game]")
    .evaluateAll((nodes) => nodes.map((b) => b.dataset.game));
  assert.equal(ids.length, 20);
  assert.equal(new Set(ids).size, 20);
  const locale = js ? "en" : "fi";
  assert.equal(await p.getAttribute("html", "lang"), locale);
  await p.evaluate(() => {
    const bench = document.querySelector("#bench");
    window.observed = [];
    const text = (id) => document.getElementById(id).textContent;
    new MutationObserver(() => {
      if (bench.hidden || bench.dataset.state !== "passed") return;
      const id = document.getElementById("hud").dataset.world;
      observed.push({
        id,
        feature: text("trialFeature"),
        value: text("trialValue"),
        state: text("trialState"),
        progress: document.getElementById("trialProgress").value,
        visible: bench.getBoundingClientRect().height > 0,
        how: text("trialHow"),
      });
    }).observe(bench, { attributes: true, attributeFilter: ["data-state"] });
  });
  await p.click("#runAll");
  await p.waitForSelector("#scoreboard[open]", {
    timeout: software ? 600000 : 240000,
  });
  const report = await download(p);
  assert.equal(report.status, "complete");
  assert.deepEqual(
    report.rows.map((r) => r.id),
    ids,
  );
  assert.deepEqual(
    report.rows.filter((r) => r.status !== "passed"),
    [],
  );
  assert.equal(report.passed, ids.length);
  assert.equal(
    await p.locator('#scoreList [data-result="passed"]').count(),
    20,
  );
  const observed = await p.evaluate(() => observed);
  assert.deepEqual(
    observed.map((r) => r.id),
    ids,
  );
  const backend = js ? "JS" : "Blood";
  for (const [k, r] of report.rows.entries()) {
    const spec = trials[r.id];
    assert.equal(r.example, true, r.id);
    assert.ok(r.ticks > 0 && r.ticks <= new Tape(spec.demo).length, r.id);
    assert.equal(r.feature, spec.feature.en);
    assert.equal(r.metric, spec.metric.en);
    assert.ok(r.game && r.value && r.value !== "—" && r.pipeline, r.id);
    assert.equal(r.reason, null);
    assert.deepEqual(observed[k], {
      id: r.id,
      feature: spec.feature[locale],
      value: r.value,
      state: js ? "Passed" : "Läpäisty",
      progress: 1,
      visible: true,
      how: spec.proves[locale],
    });
    assert.equal(r.options.kernel, js ? "js" : "blood");
    assert.equal(r.options.refill, js);
    assert.equal(r.pacing.backend, backend);
    const v = r.pacing;
    assert.ok(
      v.frames > 0 &&
        v.frames <= 240 &&
        v.p50Ms > 0 &&
        v.p50Ms <= v.p95Ms &&
        v.p95Ms <= v.p99Ms &&
        v.p99Ms <= v.maxMs,
      r.id,
    );
    assert.equal(v.fps, (1000 * v.frames) / v.elapsedMs);
    assert.ok(v.over33 >= v.over50 && v.over50 >= 0 && v.over33 <= v.frames);
  }
  const { sight } = report.rows.find((r) => r.id === "iron");
  const { sand } = report.rows.find((r) => r.id === "dune");
  assert.equal(sand.backend, backend);
  assert.ok(sand.footfalls >= 12);
  assert.ok(js ? sand.bloodStamps === 0 : sand.bloodStamps >= sand.marks);
  const { slide } = sand;
  assert.equal(slide.backend, backend);
  assert.equal(slide.bloodSteps, js ? 0 : slide.solverSteps);
  assert.ok(slide.solverSteps >= slide.carved && slide.carved >= 120);
  assert.ok(
    slide.distance >= 70 &&
      slide.distance < 70.4 &&
      slide.drop >= 16 &&
      slide.peak > 11 &&
      slide.gain > 3 &&
      slide.rutMM >= 5,
  );
  assert.equal(sand.bloodSteps, js ? 0 : sand.steps);
  assert.ok(
    sand.steps > sand.footfalls &&
      sand.downhillL > 0 &&
      sand.retainedMM >= 10 &&
      sand.rimMM > 0 &&
      sand.releasedFlowL > 0,
  );
  assert.equal(sand.balance, 0);
  assert.equal(report.rows.filter((r) => r.sand).length, 1);
  assert.equal(sight.backend, backend);
  assert.equal(sight.bloodSteps, js ? 0 : sight.steps);
  assert.ok(sight.steps > 1 && sight.explored > sight.visible);
  const { terrain } = report.rows.find((r) => r.id === "block");
  assert.equal(terrain.kernel, backend);
  assert.equal(terrain.policy, js ? "refill" : "draw");
  assert.ok(
    terrain.workers > 0 &&
      terrain.accepted > 52 &&
      !terrain.failed &&
      terrain.tiles === 61,
    JSON.stringify(terrain),
  );
  if (!ff) {
    assert.equal(lanes.length, terrain.workers);
    await Promise.race([
      Promise.all(lanes),
      new Promise((_, reject) => {
        const timer = setTimeout(
          () => reject(new Error("Workers left on hub return")),
          15000,
        );
        timer.unref();
      }),
    ]);
    assert.equal(p.workers().length, 0);
  }
  assert.ok(
    await p.evaluate(() => {
      const gl = document.querySelector("#screen").getContext("webgl2");
      return (
        !window.lostContext &&
        !gl.isContextLost() &&
        !gl.getError() &&
        !document.pointerLockElement
      );
    }),
  );
  await p.click('#scoreList [data-test="skybound"]');
  await p.waitForSelector('#bench[data-state="passed"]');
  assert.equal(await p.getAttribute("#hud", "data-world"), "skybound");
  await p.click("#homeBtn");
  await p.waitForSelector("#home:visible");
  assert.deepEqual(errors, []);
  console.log(
    "Offline examples",
    backend,
    report.rows.map((r) => `${r.id}:${r.ticks}`).join(" "),
  );
  console.log("Live kernels", JSON.stringify({ sand, sight, terrain }));
  return report;
}
try {
  const controls = flags.has("--tour-only")
    ? null
    : await testControls(open, download, flags.has("--smoke"));
  const report = flags.has("--smoke") ? null : await tour(flags.has("--js"));
  await active.close();
  assert.deepEqual(errors, []);
  assert.equal(hash(), sha256, "HTML changed during playback");
  const out = `checks/lab/${new Date().toISOString().replaceAll(":", "-")}.json`;
  mkdirSync("checks/lab", { recursive: true });
  writeFileSync(
    out,
    JSON.stringify(
      {
        sha256,
        browser: ff ? "firefox" : "chromium",
        version: browser.version(),
        software,
        controls,
        report,
        errors,
        warningCount: warnings.length,
      },
      null,
      2,
    ) + "\n",
    { flag: "wx" },
  );
  console.log("Lab OK", out, sha256, `warnings: ${warnings.length}`);
  if (warnings.length)
    console.log([...new Set(warnings)].slice(0, 3).map((s) => s.slice(0, 130)));
} catch (err) {
  console.error(
    "During:",
    await active
      ?.evaluate(() => [
        document.title,
        document.querySelector("#bench")?.innerText,
        document.querySelector("#error")?.textContent?.slice(0, 250),
      ])
      .catch(() => null),
    errors.slice(0, 3),
  );
  throw err;
} finally {
  await browser.close();
}
