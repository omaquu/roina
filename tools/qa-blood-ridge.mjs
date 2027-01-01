// Compare the offline builds. Run the uninstrumented timing routes
// separately from the deterministic pixel checks and fault injection.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

const browser = await chromium.launch({
  args: ["--enable-unsafe-swiftshader"],
});
const errors = [];
const OFF = 0,
  FULL = 1,
  ADAPTIVE = 2,
  HIZ = 3;
const suffix = ["-control", "-full", "", "-hiz"];
const rowsOf = (rows, type) => rows.filter((r) => r.type === type);
const sum = (rows, key) => rows.reduce((total, row) => total + row[key], 0);
const triangles = (id) => (id < 8 ? 704 : id < 40 ? 576 : 512);
const cost = (ids) => ids.reduce((n, id) => n + triangles(id), 0);
const visible = (o) => o.ids.filter((id) => !o.hidden.includes(id));

// Use the common leaf grid for disocclusion even when a patch changes LOD.
function cells(ids) {
  const covered = new Set();
  for (const id of ids) {
    const [first, side] = id < 8 ? [0, 4] : id < 40 ? [8, 2] : [40, 1];
    const col = ((id - first) * side) % 16;
    const row = Math.floor(((id - first) * side) / 16) * side;
    for (let y = row; y < row + side; ++y)
      for (let x = col; x < col + side; ++x) covered.add(y * 16 + x);
  }
  return covered;
}

async function open(variant, mode, inspect = false) {
  const page = await browser.newPage({
    offline: true,
    viewport: { width: 640, height: 360 },
  });
  const url = pathToFileURL(`dist-web/atlas-ridge${suffix[variant]}.html`).href;
  page.setDefaultTimeout(120000);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (!r.url().startsWith(url)) errors.push(r.url());
  });
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  if (inspect) await page.addInitScript(inspectPasses);
  await page.goto(url + "?qa&" + mode);
  return page;
}

function checkCut(o, variant) {
  assert.equal(o.mode, variant);
  assert.equal(o.enabled, Number(variant !== OFF));
  assert.equal(o.bytes, variant === OFF ? 0 : 4160);
  for (const key of ["cpu_us", "tests", "reused", "skipped", "deferred"]) {
    assert.ok(Number.isInteger(o[key]) && o[key] >= 0, `Invalid ${key}`);
  }
  assert.equal(o.tests + o.reused + o.skipped, o.before);
  assert.ok(o.deferred <= 16);
  if (variant !== ADAPTIVE) assert.equal(o.deferred, 0);
  if (variant === OFF) assert.equal(o.reason, 3);
  if (variant === FULL) {
    assert.equal(o.reason, 0);
    assert.equal(o.tests, o.before);
  }
  if (variant === ADAPTIVE) assert.ok([0, 1, 2].includes(o.reason));
  if (o.reason !== 0) {
    assert.equal(o.skipped, o.before);
    assert.equal(o.culled, 0);
  }
  assert.equal(o.before, o.ids.length);
  assert.ok(o.before <= 32 && o.after > 0);
  assert.ok(
    o.ids.every(
      (id, i) =>
        Number.isInteger(id) &&
        id >= 0 &&
        id < 168 &&
        (!i || o.ids[i - 1] < id),
    ),
  );
  assert.equal(o.culled, o.hidden.length);
  assert.equal(o.after, o.before - o.culled);
  assert.equal(o.after, visible(o).length);
  assert.equal(o.triangles_before, cost(o.ids));
  assert.equal(o.triangles_after, cost(visible(o)));
  assert.ok(o.culled <= o.tests + o.reused);
}

// Test-only readbacks, outside the measured pair. Use the actual packed
// assets but let every outstanding read finish before the next presentation.
// Deliberately keep both geometry tickets pending for the first six frames.
function inspectPasses() {
  const pending = [];
  const delayed = new WeakSet();
  const files = FileReader.prototype;
  const { readAsArrayBuffer } = files;
  const state = Object.getOwnPropertyDescriptor(files, "readyState").get;
  files.readAsArrayBuffer = function (blob) {
    if (blob.size === 12288) delayed.add(this);
    pending.push(
      new Promise((done) =>
        this.addEventListener("loadend", done, { once: true }),
      ),
    );
    return readAsArrayBuffer.call(this, blob);
  };
  Object.defineProperty(files, "readyState", {
    get() {
      if (delayed.has(this) && window.roina?.frames < 6)
        return FileReader.LOADING;
      return state.call(this);
    },
  });
  // A readPixels snapshot does not guarantee that the browser has exposed
  // the PBO fence as signalled. Yield to the browser until its real fence
  // completes so neither run skips feedback or consumes different VT pages.
  const proto = WebGL2RenderingContext.prototype;
  const { fenceSync } = proto;
  let capture;
  proto.fenceSync = function (...args) {
    const fence = fenceSync.apply(this, args);
    if (feedback && fence) capture = { gl: this, fence };
    return fence;
  };
  const raf = window.requestAnimationFrame.bind(window);
  window.requestAnimationFrame = (cb) =>
    raf(async (now) => {
      await Promise.all(pending.splice(0));
      if (capture) {
        const { gl, fence } = capture;
        capture = undefined;
        while (gl.clientWaitSync(fence, 0, 0) === gl.TIMEOUT_EXPIRED)
          now = await new Promise(raf);
      }
      cb(now);
    });

  // Deny batching so every physical range in both passes is observable.
  // Infer the logical IDs from actual writes, including recycled slots.
  const { getExtension, bufferSubData, drawElements, clear, bindFramebuffer } =
    proto;
  const ids = new Map();
  let end = 0;
  for (let id = 0; id < 40; ++id) {
    ids.set(end, id);
    end += (id < 8 ? 704 : 576) * 6;
  }
  proto.getExtension = function (name) {
    return name === "WEBGL_multi_draw" ? null : getExtension.call(this, name);
  };
  proto.bufferSubData = function (target, offset, data, ...rest) {
    if (target === this.ELEMENT_ARRAY_BUFFER && offset >= end) {
      const first = Math.min(...data);
      const base =
        40 + (Math.floor(first / 257) / 16) * 16 + (first % 257) / 16;
      for (const [i, child] of [0, 1, 16, 17].entries())
        ids.set(offset + i * 3072, base + child);
    }
    return bufferSubData.call(this, target, offset, data, ...rest);
  };

  const frames = [];
  const hashes = [];
  let row,
    feedback = false;
  function sample(gl, key) {
    const [, , w, h] = gl.getParameter(gl.VIEWPORT);
    const pixels = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    if (gl.getError() !== gl.NO_ERROR)
      throw Error("Ridge pixel readback failed");
    if (key === "requests") row.nonempty = pixels.some((b) => b !== 255);
    const target = row;
    hashes.push(
      crypto.subtle.digest("SHA-256", pixels).then((digest) => {
        target[key] = Array.from(new Uint8Array(digest)).join(".");
      }),
    );
  }
  proto.clear = function (mask) {
    if (mask & this.COLOR_BUFFER_BIT) {
      row = { main: [], feedback: [] };
      frames.push(row);
    }
    return clear.call(this, mask);
  };
  proto.drawElements = function (mode, count, type, offset) {
    row[feedback ? "feedback" : "main"].push([ids.get(offset), count]);
    return drawElements.call(this, mode, count, type, offset);
  };
  proto.bindFramebuffer = function (target, buffer) {
    // At entry to the feedback pass, the main terrain is complete but the
    // HUD has not been painted. At exit, the pixel pack buffer is unbound.
    if (row && !!buffer !== feedback)
      sample(this, buffer ? "colour" : "requests");
    feedback = !!buffer;
    return bindFramebuffer.call(this, target, buffer);
  };
  window.ridgePixels = async () => {
    await Promise.all(hashes);
    return frames;
  };
}

async function route(variant, inspect = false) {
  const page = await open(variant, "benchmark", inspect);
  await page.waitForSelector(
    'body[data-state="complete"],body[data-state="error"]',
  );
  const mode = await page.locator("body").getAttribute("data-state");
  assert.equal(mode, "complete", await page.locator("#status").textContent());
  const rows = await page.evaluate(() => window.roinaProfile.rows);
  const pixels = inspect ? await page.evaluate(() => window.ridgePixels()) : [];
  const grouped = await page.evaluate(
    () =>
      !!document
        .querySelector("canvas")
        .getContext("webgl2")
        .getExtension("WEBGL_multi_draw"),
  );
  await page.close();
  const cuts = rowsOf(rows, "occlusion");
  if (variant === HIZ) {
    const samples = rowsOf(rows, "hiz");
    assert.equal(samples.length, 96);
    for (const [i, h] of samples.entries()) {
      assert.equal(h.mode, "ridge");
      assert.equal(h.saved, cuts[i].triangles_before - cuts[i].triangles_after);
      assert.equal(h.culled, cuts[i].culled);
      assert.equal(h.bytes, cuts[i].reason === 0 ? 78660 : 0);
      if (i >= 45) assert.equal(h.bytes, 0);
    }
  }
  const frames = rowsOf(rows, "frame");
  const geo = rowsOf(rows, "geometry");
  const vt = rowsOf(rows, "svt");
  for (const series of [cuts, frames, geo, vt]) assert.equal(series.length, 96);
  if (inspect) assert.equal(pixels.length, 96);
  let submittedTriangles = 0;
  for (const [i, o] of cuts.entries()) {
    checkCut(o, variant);
    if (variant === ADAPTIVE && o.frame >= 46) {
      assert.equal(o.reason, 1, `High view at frame ${o.frame}`);
      assert.equal(o.tests, 0);
      assert.equal(o.deferred, 0);
    }
    for (const row of [o, geo[i], vt[i], frames[i]])
      assert.equal(row.frame, i + 1);
    assert.equal(o.before, geo[i].draws);
    assert.equal(o.triangles_before, geo[i].triangles);
    assert.equal(o.after, vt[i].patches);
    assert.equal(geo[i].errors + vt[i].errors, 0);
    // Sky and HUD use two calls. A busy feedback fence may skip the
    // second terrain pass in an uninstrumented run.
    const passes = (frames[i].draws - 2) / (grouped ? 1 : o.after);
    assert.ok(passes === 1 || passes === 2);
    submittedTriangles += o.triangles_after * passes;
    if (inspect) {
      const submitted = visible(o).map((id) => [id, triangles(id) * 3]);
      assert.deepEqual(pixels[i].main, submitted, `main frame ${o.frame}`);
      assert.deepEqual(
        pixels[i].feedback,
        submitted,
        `feedback frame ${o.frame}`,
      );
      assert.equal(frames[i].draws, 2 + o.after * 2);
    }
  }
  if (variant !== OFF) assert.ok(sum(cuts, "culled") > 0);
  if (variant === ADAPTIVE) assert.ok(sum(cuts, "reused") > 0);
  if (inspect) {
    assert.ok(geo.slice(0, 6).every((g) => !g.fine && !g.uploads));
    assert.ok(geo.some((g) => g.pending && !g.fine));
    assert.ok(geo.some((g) => g.fine));
    assert.ok(pixels.some((p) => p.nonempty));
    for (const key of ["colour", "requests"]) {
      assert.ok(pixels.every((p) => p[key]));
      assert.ok(new Set(pixels.map((p) => p[key])).size > 1);
    }
  } else {
    await writeFile(
      `checks/profiles/atlas-ridge-web${suffix[variant]}.jsonl`,
      rows.map((r) => JSON.stringify(r)).join("\n") + "\n",
    );
  }
  const summary = rows.at(-2);
  const result = rows.at(-1);
  assert.equal(result.type, "result");
  assert.equal(result.ticks, 90);
  assert.equal(result.view, 1);
  assert.equal(summary.type, "summary");
  assert.ok(summary.p99_us >= summary.p95_us && summary.p95_us > 0);
  return {
    result,
    targets: geo.map((g) => g.target),
    cuts,
    pixels,
    stats: {
      before: sum(cuts, "triangles_before"),
      triangles: sum(cuts, "triangles_after"),
      withFeedback: submittedTriangles,
      culled: sum(cuts, "culled"),
      tests: sum(cuts, "tests"),
      reused: sum(cuts, "reused"),
      skipped: sum(cuts, "skipped"),
      deferred: sum(cuts, "deferred"),
      cpu_us: sum(cuts, "cpu_us"),
      draws: sum(frames, "draws"),
      bytes: cuts[0].bytes,
      p95_us: summary.p95_us,
      p99_us: summary.p99_us,
    },
  };
}

function compareRoutes(control, full, adaptive) {
  for (const candidate of [full, adaptive]) {
    assert.deepEqual(candidate.result, control.result);
    assert.deepEqual(candidate.targets, control.targets);
  }
  assert.ok(adaptive.stats.tests < full.stats.tests);
}

async function comparePixels() {
  const control = await route(OFF, true);
  const full = await route(FULL, true);
  const adaptive = await route(ADAPTIVE, true);
  const depth = await route(HIZ, true);
  compareRoutes(control, full, adaptive);
  const hidden = new Set();
  const returned = new Set();
  for (const [i, cut] of adaptive.cuts.entries()) {
    for (const candidate of [full, adaptive, depth]) {
      assert.deepEqual(
        candidate.cuts[i].ids,
        control.cuts[i].ids,
        `resident cut at frame ${i + 1}`,
      );
      for (const key of ["colour", "requests"])
        assert.equal(
          candidate.pixels[i][key],
          control.pixels[i][key],
          `${key} for mode ${candidate.cuts[i].mode} at frame ${i + 1}`,
        );
    }
    // The policy may keep a patch, but can never hide one without proof.
    assert.ok(cut.hidden.every((id) => full.cuts[i].hidden.includes(id)));
    if (cut.frame < 46) {
      for (const cell of cells(cut.hidden)) hidden.add(cell);
    } else {
      for (const cell of cells(visible(cut)))
        if (hidden.has(cell)) returned.add(cell);
    }
  }
  assert.ok(returned.size > 0, "No hidden patch reappeared");
  for (const candidate of [full, adaptive, depth]) {
    assert.ok(candidate.stats.triangles < control.stats.triangles);
    assert.ok(candidate.stats.draws < control.stats.draws);
  }
  const variants = [control, full, adaptive, depth];
  console.log("96 colour and feedback frames matched across all four builds", {
    revealedCells: returned.size,
    fallbackDraws: variants.map((v) => v.stats.draws),
    triangles: variants.map((v) => v.stats.triangles),
    tests: variants.map((v) => v.stats.tests),
  });
}

async function live() {
  const page = await open(ADAPTIVE, "normal");
  await page.waitForFunction(() => window.roina?.frames >= 40);
  await page.screenshot({ path: "checks/atlas-ridge.png" });
  await page.goto(page.url().replace("&normal", "&profile"));
  const revision = () =>
    page.evaluate(
      () => roinaProfile.rows.findLast((r) => r.type === "svt").revision,
    );
  // Inspect the first cut at a transition, even if a later frame has
  // already repopulated the cache by the time Playwright resumes.
  const firstCut = async (after = 0) => {
    const handle = await page.waitForFunction((prev) => {
      const rows = roinaProfile.rows;
      const frame = prev
        ? rows.find((r) => r.type === "svt" && r.revision > prev)?.frame
        : 1;
      return rows.findLast((r) => r.type === "occlusion" && r.frame === frame);
    }, after);
    const cut = await handle.jsonValue();
    checkCut(cut, ADAPTIVE);
    assert.equal(cut.reused, 0);
    return cut;
  };
  assert.ok((await firstCut()).tests > 0);
  const stationary = await page.waitForFunction(() => {
    const rows = roinaProfile.rows;
    const g = rows.findLast((r) => r.type === "geometry");
    const cut = rows.findLast((r) => r.type === "occlusion");
    if (g?.settled && cut?.reused === cut.before && cut.culled) return cut;
  });
  const cached = await stationary.jsonValue();
  checkCut(cached, ADAPTIVE);
  assert.equal(cached.tests, 0);
  // A small movement changes the eye before the next 8 m streaming
  // revision. Make sure a settled proof cannot survive that movement.
  await page.keyboard.press("w");
  await page.waitForFunction(() => window.roina.metric() < -0.1);
  const moved = await page.evaluate(
    (base) =>
      roinaProfile.rows.find(
        (r) => r.type === "occlusion" && r.frame > base && r.tests > 0,
      ),
    cached.frame,
  );
  assert.ok(moved, "No fresh tests after low camera motion");
  checkCut(moved, ADAPTIVE);
  assert.equal(moved.reused, 0);
  const first = await revision();
  await page.setViewportSize({ width: 420, height: 560 });
  assert.ok((await firstCut(first)).tests > 0);
  const second = await revision();
  await page.keyboard.press("c");
  assert.equal((await firstCut(second)).reason, 1);
  await page.keyboard.press("r");
  await page.waitForFunction(
    () => roinaProfile.rows.findLast((r) => r.type === "svt")?.revision === 1,
  );
  assert.ok((await firstCut()).tests > 0);
  await page.evaluate(() =>
    document
      .querySelector("canvas")
      .getContext("webgl2")
      .getExtension("WEBGL_lose_context")
      .loseContext(),
  );
  await page.waitForSelector('body[data-state="error"]');
  await page.click("#restart");
  await page.waitForSelector('body[data-state="running"]');
  assert.ok((await firstCut()).tests > 0);
  await page.close();
}

try {
  await mkdir("checks/profiles", { recursive: true });
  const control = await route(OFF);
  const full = await route(FULL);
  const adaptive = await route(ADAPTIVE);
  const depth = await route(HIZ);
  assert.deepEqual(depth.result, control.result);
  assert.deepEqual(depth.targets, control.targets);
  compareRoutes(control, full, adaptive);
  console.table({
    web_control: control.stats,
    web_full: full.stats,
    web_adaptive: adaptive.stats,
    web_hiz: depth.stats,
  });
  await comparePixels();
  await live();
  assert.deepEqual(errors, []);
  console.log(
    "Offline ridge reuse, movement, resize, reset and restart passed",
  );
} finally {
  await browser.close();
}
