// Deterministic lifecycle probes in the real built client. Unlike qa:lab's tour,
// these intentionally force timing and terminal edge conditions via ?qa.
import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
const b = await chromium.launch(
  process.platform === "win32"
    ? { channel: "chromium", args: ["--enable-gpu", "--use-angle=d3d11"] }
    : { args: ["--enable-unsafe-swiftshader"] },
);
try {
  const p = await b.newPage({
    offline: true,
    viewport: { width: 990, height: 540 },
  });
  const errors = [];
  p.on("pageerror", (e) => errors.push(String(e)));
  p.on("request", (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url());
  });
  p.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  await p.addInitScript(() =>
    Object.defineProperty(Element.prototype, "requestPointerLock", {
      value: undefined,
      writable: false,
    }),
  );
  await p.goto(pathToFileURL("dist/index.html").href + "?qa&game=grid&demo=1");
  await p.waitForFunction(() => window.roina?.lab);
  await p.evaluate(() => {
    const e = roina;
    e.renderer.setAnimationLoop(null);
    e.switch("grid", "demo");
    for (let n = 0; n < 40; n++) e.lab.step(e.game, 1 / 60);
  });
  await p.setViewportSize({ width: 380, height: 820 });
  const cell = await p.evaluate(() => {
    const e = roina;
    e.resize();
    e.lab.step(e.game, 1 / 60);
    return [e.game.s.hover, e.game.s.map[9 + 15 * 9]?.t];
  });
  await p.setViewportSize({ width: 960, height: 540 });
  const trial = await p.evaluate(() => {
    const e = roina;
    e.lab.runAll();
    e.lab.step(e.game, 1 / 60);
    e.fly(true);
    return e.lab.trial.ticks;
  });
  const canvas = await p.locator("#screen").boundingBox();
  await p.mouse.move(canvas.x + 60, canvas.y + 80);
  await p.mouse.down();
  await p.mouse.move(canvas.x + 100, canvas.y + 120);
  await p.mouse.up();
  await p.mouse.wheel(0, 30);
  await p.keyboard.press("w");
  const suspended = await p.evaluate(() => {
    const e = roina;
    e.fly(false);
    return [e.lab.suite, e.lab.trial.ticks, e.lab.trial.status];
  });
  const held = await p.evaluate(() => {
    const e = roina,
      l = e.lab;
    function loss() {
      l.runAll();
      e.game.s.result = "loss";
      l.step(e.game, 1 / 60);
      l.afterDraw(1 / 60);
    }
    loss();
    const first = l.log.report().rows[0];
    const initial = l.meter.snapshot()?.frames ?? 0;
    l.takeOver();
    l.meter.push(performance.now() + 840);
    const after = l.meter.snapshot()?.frames ?? 0;
    loss();
    e.pause(true);
    const canResume = !document.getElementById("resume").hidden;
    e.pause(false);
    for (let j = 0; j < 90 && e.game.meta.id === "dune"; j++)
      l.afterDraw(1 / 60);
    const next = e.game.meta.id;
    e.switch("dune");
    e.game.s.result = "loss";
    e.pause(true);
    e.pause(false);
    return {
      status: first.status,
      initial,
      after,
      canResume,
      next,
      terminal: e.paused,
    };
  });
  console.log("Grid / free camera / hold", cell, suspended, held);
  assert.deepEqual(errors, []);
  assert.deepEqual(cell, [144, 1]);
  assert.deepEqual(suspended, [true, trial, "running"]);
  assert.deepEqual(held, {
    status: "failed",
    initial: 0,
    after: 0,
    canResume: true,
    next: "temple",
    terminal: true,
  });
} finally {
  await b.close();
}
