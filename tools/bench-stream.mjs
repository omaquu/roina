import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { once } from "node:events";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { cpus } from "node:os";
import { pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { chromium, firefox } from "playwright";
import { create, simulate } from "../src/games/block/sim.js";
import { installReplay } from "./stream/probe.mjs";
import { checkLanes, checkTrace } from "./stream/integrity.mjs";
import { makeRoute } from "./stream/route.mjs";
import { expectedKeys, readTerrain, verifyTerrain } from "./stream/terrain.mjs";
import { frameMetrics, summarize } from "./stream/metrics.mjs";
import { installWorkerAudit } from "./stream/workers.mjs";
import { modesFor, checkSchedule } from "./stream/schedule.mjs";

const { values: options } = parseArgs({
  options: {
    runs: { type: "string", default: "3" },
    reverse: { type: "boolean" },
    "compare-refill": { type: "boolean" },
    software: { type: "boolean" },
    firefox: { type: "boolean" },
    help: { type: "boolean" },
  },
});
if (options.help) {
  console.log(
    "Build first. npm run bench:stream -- [--runs 3] [--compare-refill] [--reverse] [--software | --firefox]\nOne cold launch + one untallied traversal + N warm runs per mode. Raw JSON under checks/stream/.",
  );
  process.exit(0);
}
const count = Number(options.runs);
assert.ok(
  Number.isInteger(count) && count >= 3 && count <= 30,
  "Use 3 to 30 warm runs per mode",
);
assert.ok(
  !(options.firefox && options.software),
  "--software selects Chromium SwiftShader",
);

const html = "dist/index.html";
const hash = (data) => createHash("sha256").update(data).digest("hex");
const sha256 = hash(readFileSync(html));
const browserType = options.firefox ? firefox : chromium;
const viewport = options.software
  ? { width: 720, height: 450 }
  : { width: 1280, height: 720 };
const compareRefill = !!options["compare-refill"];
const modes = modesFor(compareRefill);
if (options.reverse) modes.reverse();
const route = makeRoute();
const plan = reference(route);
const { x, y, z, value } = plan.edit;
const edits = { [`${x},${z}`]: { [y]: value } };
const created = new Date().toISOString();
const report = {
  schema: 3,
  compareRefill,
  created,
  sha256,
  viewport,
  browser: browserType.name(),
  cpu: cpus()[0]?.model.trim(),
  platform: process.platform,
  node: process.version,
  route: {
    id: route.id,
    seed: route.seed,
    tapeSha256: hash(JSON.stringify(route.tape)),
    ticks: plan.ticks,
    edit: plan.edit,
    crossings: plan.crossings,
    streamed: plan.streamed,
    finish: plan.finish,
  },
  count,
  modes: [],
  passed: false,
};
const folder = `checks/stream/${created.replaceAll(":", "-")}`;
mkdirSync(folder, { recursive: true });
const save = () =>
  writeFileSync(
    `${folder}/report.json`,
    JSON.stringify(report, null, 2) + "\n",
  );
console.log(
  `BlockCraft • ${plan.ticks} ticks • ${plan.crossings.length} crossings • ${folder}`,
);
try {
  for (const mode of modes) {
    assert.equal(
      hash(readFileSync(html)),
      sha256,
      "HTML changed during comparison",
    );
    await measure(mode);
    save();
  }
  assert.equal(
    hash(readFileSync(html)),
    sha256,
    "HTML changed during comparison",
  );
  const all = report.modes.flatMap((row) => [row.prime, ...row.warm]);
  assert.equal(
    new Set(all.map((r) => r.digest)).size,
    1,
    "Final mesh divergence",
  );
  assert.equal(
    new Set(report.modes.map((row) => row.cold.digest)).size,
    1,
    "Cold mesh divergence",
  );
  assert.equal(
    new Set(report.modes.map((row) => JSON.stringify(row.device))).size,
    1,
    "Renderer changed between modes",
  );
  assert.notEqual(
    all[0].digest,
    report.modes[0].cold.digest,
    "No final geometry change",
  );
  report.passed = true;
  console.table(
    report.modes.map((row) => {
      const m = row.summary.median;
      return {
        mode: row.query,
        coldMs: row.cold.completeMs.toFixed(1),
        workers: row.warm[0].lanes.used,
        p50: m.p50Ms.toFixed(2),
        p95: m.p95Ms.toFixed(2),
        p99: m.p99Ms.toFixed(2),
        over33Total: row.warm.reduce((n, r) => n + r.metrics.over33, 0),
        over50Total: row.warm.reduce((n, r) => n + r.metrics.over50, 0),
        worst: row.summary.worstMs.toFixed(2),
        meanSettle: m.meanSettleMs.toFixed(1),
      };
    }),
  );
  console.log(
    "All routes, worker lifetimes and terrain digests matched.",
    sha256,
  );
} finally {
  save();
}

// Derive the boundary sequence from the simulation, not the benchmarked browser.
function reference({ tape, finish, edit }) {
  const s = create();
  const spawnKeys = expectedKeys(s.x, s.z),
    centers = { "0,0": spawnKeys },
    crossings = [];
  let last = "0,0",
    streamed = 0;
  for (const [index, { down, tap, dx, dy }] of tape.entries()) {
    simulate(s, 1 / 60, {
      locked: true,
      wheel: 0,
      dx,
      dy,
      down: (k) => down.includes(k),
      tap: (k) => tap.includes(k),
    });
    const cx = Math.floor(s.x / 12),
      cz = Math.floor(s.z / 12),
      key = `${cx},${cz}`;
    if (key !== last) {
      centers[key] ??= expectedKeys(s.x, s.z);
      streamed += centers[key].filter((k) => !centers[last].includes(k)).length;
      crossings.push({ cx, cz, tick: index + 1 });
      last = key;
    }
  }
  assert.equal(last, "0,0");
  assert.ok(Object.keys(centers).length >= 3);
  assert.equal(s.revision, 1);
  assert.equal(s.edits[`${edit.x},${edit.z}`]?.[edit.y], edit.value);
  assert.deepEqual({ x: s.x, y: s.y, z: s.z }, finish);
  return {
    ticks: tape.length,
    finish,
    edit,
    crossings,
    spawnKeys,
    centers,
    streamed,
  };
}

async function bounded(promise, ms, label) {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(Error(`Timed out: ${label}`)), ms);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

async function measure(mode) {
  const row = { ...mode, errors: [], warnings: [], warm: [] };
  report.modes.push(row);
  const launch = options.firefox
    ? {}
    : options.software
      ? { args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader"] }
      : {
          channel: "chromium",
          args: [
            "--enable-gpu",
            ...(process.platform === "win32" ? ["--use-angle=d3d11"] : []),
          ],
        };
  const browser = await browserType.launch({ headless: true, ...launch });
  try {
    const page = await browser.newPage({
      offline: true,
      viewport,
      deviceScaleFactor: 1,
    });
    page.setDefaultTimeout(90000);
    page.on("pageerror", (err) => row.errors.push(err.message));
    page.on("request", (req) => {
      if (/^(https?|wss?):/.test(req.url()))
        row.errors.push("Network: " + new URL(req.url()).origin);
    });
    page.on("websocket", () => row.errors.push("Unexpected WebSocket"));
    page.on("console", (message) => {
      if (message.type() === "error")
        row.errors.push(message.text().slice(0, 300));
      if (message.type() === "warning")
        row.warnings.push(message.text().slice(0, 300));
    });
    await page.addInitScript(installWorkerAudit);
    await page.addInitScript(() =>
      Object.defineProperty(Element.prototype, "requestPointerLock", {
        value: undefined,
        writable: false,
      }),
    );
    await page.addInitScript(installReplay, plan.spawnKeys);
    await page.goto(
      `${pathToFileURL(html).href}?qa&game=block&lab=0&${mode.query}`,
    );
    assert.equal(await page.evaluate(() => !!roina.lab), false);
    await page.waitForFunction(
      () =>
        window.__roinaStream?.error || window.__roinaStream?.cold.completeMs,
    );
    const state = await page.evaluate((isFirefox) => {
      const gl = roina.renderer.getContext(),
        // Firefox reports the same masked name via RENDERER and deprecates
        // the extension. Chromium needs the extension to identify software.
        debug = !isFirefox && gl.getExtension("WEBGL_debug_renderer_info");
      const renderer = gl.getParameter(
        debug ? debug.UNMASKED_RENDERER_WEBGL : gl.RENDERER,
      );
      return {
        error: window.__roinaStream.error,
        cold: window.__roinaStream.cold,
        device: {
          renderer,
          api: gl.getParameter(gl.VERSION),
          hardwareConcurrency: navigator.hardwareConcurrency,
          style: roina.pipeline.style,
          width: gl.drawingBufferWidth,
          height: gl.drawingBufferHeight,
          dpr: devicePixelRatio,
        },
      };
    }, !!options.firefox);
    assert.equal(state.error, null);
    assert.deepEqual(row.errors, []);
    const software =
      /swiftshader|llvmpipe|softpipe|software|basic render|lavapipe/i.test(
        state.device.renderer,
      );
    if (options.software) assert.ok(software, "Software adapter not confirmed");
    row.device = {
      ...state.device,
      browserVersion: browser.version(),
      adapter: software
        ? "software"
        : /or similar|^WebKit|^Mozilla/i.test(state.device.renderer)
          ? "masked"
          : "hardware-reported",
    };
    row.cold = state.cold;
    row.cold.digest = await verifyTerrain(await page.evaluate(readTerrain), {});
    assert.equal(row.cold.jobs.accepted, mode.width ? 52 : 0);
    assert.equal(row.cold.workers.live, mode.width);
    const args = { tape: route.tape, centers: plan.centers };
    for (let n = 0; n <= count; n++) {
      await page.evaluate(() => window.__roinaStream.prepare());
      await page.waitForFunction(
        () => window.__roinaStream.ready || window.__roinaStream.error,
      );
      const spawnDigest = await verifyTerrain(
        await page.evaluate(readTerrain),
        {},
      );
      assert.equal(
        spawnDigest,
        row.cold.digest,
        "Previous run left edited geometry at spawn",
      );
      const r = await bounded(
        page.evaluate((input) => window.__roinaStream.run(input), args),
        Math.max(120000, plan.ticks * 200),
        mode.query,
      );
      if (n === 0) row.prime = r;
      else row.warm.push(r);
      r.spawnDigest = spawnDigest;
      r.settleMs = checkTrace(r, plan, viewport);
      assert.ok(Number.isInteger(r.minTerrainDraws) && r.minTerrainDraws > 0);
      assert.ok(r.missingTileFrames >= r.incompleteFrames);
      assert.ok(
        r.evicted && r.reloaded,
        "Edited tile was not evicted and reloaded",
      );
      r.lanes = checkLanes(
        mode,
        r.workersBefore,
        r.workersAfter,
        r.before,
        r.after,
      );
      assert.equal(
        r.lanes.accepted,
        mode.width ? plan.streamed : 0,
        "Worker tasks bypassed or replayed",
      );
      r.metrics = frameMetrics(r.intervals);
      checkSchedule(mode, r);
      r.digest = await verifyTerrain(await page.evaluate(readTerrain), edits);
      assert.deepEqual(row.errors, []);
      console.log(
        mode.query,
        n ? `warm ${n}/${count}` : "prime",
        r.metrics.frames,
        "frames • p99",
        r.metrics.p99Ms.toFixed(2),
        "ms •",
        r.lanes.used,
        "workers",
      );
      save();
    }
    row.summary = summarize(row.warm);
    const workers = page.workers();
    assert.equal(workers.length, mode.width);
    const closed = Promise.all(workers.map((w) => once(w, "close")));
    await page.click("#homeBtn");
    await page.waitForFunction(
      () => roina.atHub && roina.game.meta.id === "hub",
    );
    await bounded(closed, 10000, "worker shutdown");
    assert.equal(page.workers().length, 0);
    row.shutdown = await page.evaluate(() => window.__streamWorkers());
    assert.equal(row.shutdown.live, 0);
    assert.equal(row.shutdown.terminated, mode.width);
    assert.equal(row.shutdown.failed, 0);
    await page.close();
    assert.deepEqual(row.errors, []);
  } finally {
    await browser.close();
  }
}
