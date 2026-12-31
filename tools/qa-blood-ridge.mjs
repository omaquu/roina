// Compare the shipped offline builds. Run the uninstrumented timing pair
// separately from the deterministic pixel checks and fault injection.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

const browser = await chromium.launch({
  args: ["--enable-unsafe-swiftshader"],
});
const errors = [];
const suffix = (enabled) => (enabled ? "" : "-control");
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

async function open(enabled, mode, inspect = false) {
  const page = await browser.newPage({
    offline: true,
    viewport: { width: 640, height: 360 },
  });
  const url = pathToFileURL(`dist-web/atlas-ridge${suffix(enabled)}.html`).href;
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

function checkCut(o, enabled) {
  assert.equal(o.enabled, Number(enabled));
  assert.equal(o.bytes, enabled ? 4160 : 0);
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
  if (!enabled) assert.equal(o.culled, 0);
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

async function route(enabled, inspect = false) {
  const page = await open(enabled, "benchmark", inspect);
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
  const frames = rowsOf(rows, "frame");
  const geo = rowsOf(rows, "geometry");
  const vt = rowsOf(rows, "svt");
  for (const series of [cuts, frames, geo, vt]) assert.equal(series.length, 96);
  if (inspect) assert.equal(pixels.length, 96);
  let submittedTriangles = 0;
  for (const [i, o] of cuts.entries()) {
    checkCut(o, enabled);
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
  if (enabled) assert.ok(sum(cuts, "culled") > 0);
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
      `checks/profiles/atlas-ridge-web${suffix(enabled)}.jsonl`,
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
      draws: sum(frames, "draws"),
      bytes: cuts[0].bytes,
      p95_us: summary.p95_us,
      p99_us: summary.p99_us,
    },
  };
}

async function comparePixels() {
  const a = await route(false, true);
  const b = await route(true, true);
  assert.deepEqual(a.result, b.result);
  const hidden = new Set();
  const returned = new Set();
  for (const [i, cut] of b.cuts.entries()) {
    assert.deepEqual(cut.ids, a.cuts[i].ids, `resident cut at frame ${i + 1}`);
    if (cut.frame < 46) {
      for (const cell of cells(cut.hidden)) hidden.add(cell);
    } else {
      for (const cell of cells(visible(cut)))
        if (hidden.has(cell)) returned.add(cell);
    }
    for (const key of ["colour", "requests"])
      assert.equal(
        b.pixels[i][key],
        a.pixels[i][key],
        `${key} at frame ${i + 1}`,
      );
  }
  assert.ok(returned.size > 0, "No hidden patch reappeared");
  assert.ok(
    b.stats.triangles < a.stats.triangles && b.stats.draws < a.stats.draws,
  );
  console.log("96 colour and feedback pairs matched", {
    revealedCells: returned.size,
    fallbackDraws: [a.stats.draws, b.stats.draws],
    triangles: [a.stats.triangles, b.stats.triangles],
  });
}

async function live() {
  const page = await open(true, "normal");
  await page.waitForFunction(() => window.roina?.frames >= 40);
  await page.screenshot({ path: "checks/atlas-ridge.png" });
  await page.goto(page.url().replace("&normal", "&profile"));
  const revision = () =>
    page.evaluate(
      () => roinaProfile.rows.findLast((r) => r.type === "svt").revision,
    );
  const changed = (last) =>
    page.waitForFunction(
      (prev) =>
        roinaProfile.rows.findLast((r) => r.type === "svt")?.revision > prev,
      last,
    );
  const lastCut = () =>
    page.evaluate(() =>
      roinaProfile.rows.findLast((r) => r.type === "occlusion"),
    );
  await page.waitForFunction(() => window.roina?.frames >= 8);
  const first = await revision();
  await page.keyboard.press("c");
  await changed(first);
  checkCut(await lastCut(), true);
  const second = await revision();
  await page.setViewportSize({ width: 420, height: 560 });
  await changed(second);
  checkCut(await lastCut(), true);
  await page.keyboard.press("r");
  await page.waitForFunction(
    () => roinaProfile.rows.findLast((r) => r.type === "svt")?.revision === 1,
  );
  checkCut(await lastCut(), true);
  await page.evaluate(() =>
    document
      .querySelector("canvas")
      .getContext("webgl2")
      .getExtension("WEBGL_lose_context")
      .loseContext(),
  );
  await page.waitForSelector('body[data-state="error"]');
  await page.click("#restart");
  await page.waitForFunction(() => window.roina?.frames >= 8);
  checkCut(await lastCut(), true);
  await page.close();
}

try {
  await mkdir("checks/profiles", { recursive: true });
  const a = await route(false);
  const b = await route(true);
  assert.deepEqual(a.result, b.result);
  assert.deepEqual(a.targets, b.targets);
  console.table({ web_control: a.stats, web_occlusion: b.stats });
  await comparePixels();
  await live();
  assert.deepEqual(errors, []);
  console.log("Offline ridge resize, reset and restart passed");
} finally {
  await browser.close();
}
