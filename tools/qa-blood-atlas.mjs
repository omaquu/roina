// Exercise the packaged offline file without manipulating game state.
// Delay the file API, inspect real GPU uploads and force device loss.
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

const pack = await readFile("dist-native/atlas/atlas.rsvt");
for (const name of ["atlas", "atlas-reference"]) {
  const html = await readFile(`dist-web/${name}.html`, "utf8");
  assert.ok(
    html.includes('const vtEncoded = "' + pack.toString("base64") + '";'),
  );
}
const browser = await chromium.launch({
  args: ["--enable-unsafe-swiftshader"],
});
const errors = [];
const tile = 69696;
const cap = tile * 48;

// Instrument live play only. Feedback must replay exactly the same ordered
// vertex arrays and element ranges as the main pass, with or without batching.
function observeTerrain(forceFallback) {
  const qa = (window.terrainQA = {
    requested: false,
    batched: false,
    groups: 0,
    singles: 0,
    paired: 0,
    mismatches: 0,
  });
  const proto = WebGL2RenderingContext.prototype;
  const {
    clear,
    bindFramebuffer,
    bindVertexArray,
    drawElements,
    getExtension,
  } = proto;
  let vao,
    feedback = false,
    cursor = 0;
  const main = [];
  // The bank is packed in tier order. Reject a byte offset inside a mesh
  // even when a draw starting there would still fit in the element buffer.
  const ranges = new Map();
  let next = 0;
  for (const [nodes, triangles] of [
    [8, 704],
    [32, 576],
    [128, 512],
  ]) {
    for (let i = 0; i < nodes; i++) {
      ranges.set(next, triangles * 3);
      next += triangles * 6;
    }
  }
  proto.clear = function (mask) {
    if (mask & this.COLOR_BUFFER_BIT) main.length = 0;
    return clear.call(this, mask);
  };
  proto.bindVertexArray = function (array) {
    vao = array;
    return bindVertexArray.call(this, array);
  };
  proto.bindFramebuffer = function (target, buffer) {
    if (feedback && !buffer && cursor) {
      if (cursor !== main.length) qa.mismatches++;
      qa.paired++;
    }
    feedback = !!buffer;
    cursor = 0;
    return bindFramebuffer.call(this, target, buffer);
  };
  function range(mode, count, type, offset) {
    if (
      mode !== proto.TRIANGLES ||
      type !== proto.UNSIGNED_SHORT ||
      !vao ||
      !count ||
      ranges.get(offset) !== count
    )
      qa.mismatches++;
    if (feedback) {
      const expected = main[cursor++];
      if (
        !expected ||
        expected.vao !== vao ||
        expected.count !== count ||
        expected.offset !== offset
      )
        qa.mismatches++;
    } else main.push({ vao, count, offset });
  }
  proto.drawElements = function (mode, count, type, offset) {
    qa.singles++;
    range(mode, count, type, offset);
    return drawElements.call(this, mode, count, type, offset);
  };
  const wrapped = new WeakSet();
  proto.getExtension = function (name) {
    if (name !== "WEBGL_multi_draw") return getExtension.call(this, name);
    qa.requested = true;
    if (forceFallback) return null;
    const ext = getExtension.call(this, name);
    if (!ext || wrapped.has(ext)) return ext;
    wrapped.add(ext);
    qa.batched = true;
    const draw = ext.multiDrawElementsWEBGL;
    ext.multiDrawElementsWEBGL = function (...args) {
      const [mode, counts, ci, type, offsets, oi, n] = args;
      qa.groups++;
      if (
        n < 1 ||
        n > 128 ||
        ci < 0 ||
        oi < 0 ||
        ci + n > counts.length ||
        oi + n > offsets.length
      )
        qa.mismatches++;
      for (let i = 0; i < n; i++)
        range(mode, counts[ci + i], type, offsets[oi + i]);
      return draw.apply(this, args);
    };
    return ext;
  };
}

async function checkTerrain(page, fallback) {
  const stats = await page.evaluate(() => window.terrainQA);
  assert.ok(
    stats.requested && stats.paired > 0 && stats.mismatches === 0,
    JSON.stringify(stats),
  );
  if (fallback) assert.equal(stats.batched, false);
  if (stats.batched) assert.ok(stats.groups > 0 && stats.singles === 0);
  else assert.ok(stats.singles > 0 && stats.groups === 0);
  console.log("Paired terrain passes", stats);
}

async function open(
  mode,
  intercept = false,
  name = "atlas",
  dropMedium = false,
) {
  const url = pathToFileURL(`dist-web/${name}.html`).href;
  const page = await browser.newPage({
    offline: true,
    viewport: { width: 640, height: 360 },
  });
  page.setDefaultTimeout(120000);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (!r.url().startsWith(url)) errors.push(r.url());
  });
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  if (intercept || mode === "normal")
    await page.addInitScript(observeTerrain, intercept);
  if (intercept)
    await page.addInitScript(() => {
      window.atlasQA = {
        hold: true,
        fail: false,
        delayed: 0,
        closed: 0,
        uploaded: 0,
        mappings: 0,
        cleared: 0,
      };
      const qa = window.atlasQA;
      const read = FileReader.prototype.readAsArrayBuffer;
      const abort = FileReader.prototype.abort;
      const state = Object.getOwnPropertyDescriptor(
        FileReader.prototype,
        "readyState",
      ).get;
      const pages = new WeakSet();
      FileReader.prototype.readAsArrayBuffer = function (blob) {
        if (blob.size === 69696) {
          pages.add(this);
          if (qa.fail) blob = blob.slice(0, 5);
        }
        return read.call(this, blob);
      };
      Object.defineProperty(FileReader.prototype, "readyState", {
        get() {
          if (qa.hold && pages.has(this)) {
            qa.delayed++;
            return FileReader.LOADING;
          }
          return state.call(this);
        },
      });
      FileReader.prototype.abort = function () {
        if (pages.has(this)) qa.closed++;
        return abort.call(this);
      };
      const proto = WebGL2RenderingContext.prototype;
      const upload = proto.texSubImage2D;
      proto.texSubImage2D = function (...args) {
        const bytes = args[8];
        if (args[4] === 132 && args[5] === 132 && bytes?.byteLength === 69696)
          qa.uploaded++;
        if (args[6] === this.RED_INTEGER && bytes?.length === 1) {
          if (bytes[0] === 0) qa.cleared++;
          else qa.mappings++;
        }
        return upload.apply(this, args);
      };
    });
  if (dropMedium)
    await page.addInitScript(() => {
      // Fail exactly the 32 medium-level index writes. Fine detail still
      // uploads, but it must never be reached through a missing parent.
      const proto = WebGL2RenderingContext.prototype;
      const { bufferSubData, getError } = proto;
      let failed = false;
      window.dropped = 0;
      proto.bufferSubData = function (target, offset, data, ...rest) {
        if (target === this.ELEMENT_ARRAY_BUFFER && data.length === 576 * 3) {
          window.dropped++;
          failed = true;
          return;
        }
        return bufferSubData.call(this, target, offset, data, ...rest);
      };
      proto.getError = function () {
        if (!failed) return getError.call(this);
        failed = false;
        return this.OUT_OF_MEMORY;
      };
    });
  await page.goto(url + "?qa&" + mode);
  return page;
}

function metrics(rows, grouped) {
  const pages = rows.filter((r) => r.type === "svt");
  const geometry = rows.filter((r) => r.type === "geometry");
  const frames = rows.filter((r) => r.type === "frame");
  const summary = rows.at(-2);
  const sum = (values, key) => values.reduce((n, r) => n + r[key], 0);
  const draws = sum(pages, "patches");
  // Sky and HUD each draw once. The depth-tested feedback pass can skip a
  // frame while the previous readback is busy, even on the same route.
  let submitted = 0;
  assert.equal(frames.length, pages.length);
  for (const [i, frame] of frames.entries()) {
    const patches = pages[i].patches;
    const passes = (frame.draws - 2) / (grouped ? 1 : patches);
    assert.ok(passes === 1 || passes === 2);
    submitted += passes * (geometry[i]?.triangles ?? patches * 2048);
  }
  return {
    logical_patches: draws,
    terrain_triangles: geometry.length
      ? sum(geometry, "triangles")
      : draws * 2048,
    terrain_with_feedback: submitted,
    draw_calls: sum(frames, "draws"),
    mesh_bytes: rows[0].upload_bytes - 36 * 40,
    peak_tile_bytes: Math.max(...pages.map((r) => r.resident_bytes)),
    page_misses: sum(pages, "misses"),
    p95_us: summary.p95_us,
    p99_us: summary.p99_us,
  };
}

async function route(reference) {
  const page = await open(
    "benchmark",
    false,
    reference ? "atlas-reference" : "atlas",
  );
  await page.waitForSelector('body[data-state="complete"]');
  const rows = await page.evaluate(() => window.roinaProfile.rows);
  const samples = rows.filter((r) => r.type === "svt");
  assert.equal(samples.length, 96);
  assert.equal(samples[0].feedback, 0);
  assert.ok(samples.some((s) => s.feedback && s.fallback > 0));
  assert.ok(samples.some((s) => s.resident_bytes >= tile * 10));
  let resident = 0;
  for (const s of samples) {
    assert.equal(s.errors, 0);
    assert.ok(s.pending >= 0 && s.pending <= 4 && s.uploads <= 2);
    assert.ok(s.patches > 0 && s.patches <= (reference ? 31 : 128));
    assert.equal(s.bytes, s.uploads * tile);
    assert.equal(s.misses, s.fallback + s.uncovered);
    resident += s.bytes - s.evicted * tile;
    assert.equal(s.resident_bytes, resident);
    assert.ok(resident <= cap);
  }
  const summary = rows.at(-2);
  assert.ok(summary.p99_us >= summary.p95_us && summary.p95_us > 0);
  const prefix = "checks/profiles/atlas-";
  const native = (
    await readFile(
      prefix + (reference ? "reference" : "full") + ".jsonl",
      "utf8",
    )
  )
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  assert.deepEqual(rows.at(-1), native.at(-1));
  assert.equal(rows[0].upload_bytes, native[0].upload_bytes);
  const geometry = rows.filter((r) => r.type === "geometry");
  assert.equal(geometry.length, reference ? 0 : 96);
  assert.deepEqual(
    geometry,
    native.filter((r) => r.type === "geometry"),
  );
  assert.deepEqual(
    samples.map((s) => s.patches),
    native.filter((r) => r.type === "svt").map((s) => s.patches),
  );
  await writeFile(
    prefix + (reference ? "web-reference" : "web") + ".jsonl",
    rows.map((r) => JSON.stringify(r)).join("\n") + "\n",
  );
  const grouped =
    !reference &&
    (await page.evaluate(
      () =>
        !!document
          .querySelector("canvas")
          .getContext("webgl2")
          .getExtension("WEBGL_multi_draw"),
    ));
  await page.close();
  return {
    desktop: metrics(native, !reference),
    web: metrics(rows, grouped),
    result: rows.at(-1),
  };
}

async function faultChecks() {
  const page = await open("profile", true);
  await page.waitForFunction(
    () =>
      atlasQA.delayed > 0 &&
      roinaProfile.rows.some((r) => r.type === "svt" && r.pending === 4),
  );
  await page.keyboard.press("c");
  await page.waitForFunction(() =>
    roinaProfile.rows.some((r) => r.type === "svt" && r.revision >= 2),
  );
  await page.evaluate(() => {
    atlasQA.hold = false;
  });
  await page.waitForFunction(() =>
    roinaProfile.rows.some((r) => r.type === "svt" && r.stale >= 2),
  );
  await page.waitForFunction(() => atlasQA.uploaded >= 8);
  await page.keyboard.down("d");
  await page.waitForFunction(() => window.roina.metric() > 3800);
  await page.keyboard.up("d");
  const right = await page.evaluate(() =>
    roinaProfile.rows.findLast((r) => r.type === "geometry"),
  );
  await page.keyboard.down("a");
  await page.waitForFunction(() => window.roina.metric() < -3800);
  await page.keyboard.up("a");
  const left = await page.evaluate(() =>
    roinaProfile.rows.findLast((r) => r.type === "geometry"),
  );
  assert.notEqual(left.selection, right.selection);
  const previous = await page.evaluate(
    () => roinaProfile.rows.findLast((r) => r.type === "svt").revision,
  );
  await page.setViewportSize({ width: 420, height: 560 });
  await page.waitForFunction(
    (revision) =>
      document.querySelector("canvas").width === 420 &&
      roinaProfile.rows.findLast((r) => r.type === "svt").revision > revision,
    previous,
  );
  const resized = await page.evaluate(() =>
    roinaProfile.rows.findLast((r) => r.type === "geometry"),
  );
  assert.ok(resized.triangles > 0 && resized.triangles <= resized.budget);
  assert.notEqual(resized.selection, left.selection);
  await page.keyboard.press("c");
  await page.waitForFunction(() => atlasQA.cleared > 0);
  const counts = await page.evaluate(() => ({ ...atlasQA }));
  assert.equal(counts.uploaded, counts.mappings);
  await checkTerrain(page, true);
  console.log("Delayed camera jump and evictions", counts);

  // The next reset opens a new pack. Every page is short but the header
  // is good. Keep the relief material and do not publish a single bad tile.
  await page.evaluate(() => {
    atlasQA.fail = true;
  });
  await page.keyboard.press("r");
  await page.waitForFunction(() =>
    roinaProfile.rows.some(
      (r) => r.type === "svt" && r.errors > 0 && r.status === 2,
    ),
  );
  const failed = await page.evaluate(() =>
    roinaProfile.rows.filter((r) => r.type === "svt" && r.errors > 0),
  );
  assert.ok(failed.every((r) => r.resident_bytes === 0 && r.uploads === 0));
  const released = await page.evaluate(() => window.roina.frames);
  await page.waitForFunction((f) => window.roina.frames > f, released);
  await page.evaluate(() => {
    atlasQA.fail = false;
    atlasQA.hold = true;
    atlasQA.delayed = 0;
  });
  await page.keyboard.press("r");
  await page.waitForFunction(() => atlasQA.delayed > 0);
  const before = await page.evaluate(() => atlasQA.closed);
  await page.evaluate(() =>
    document
      .querySelector("canvas")
      .getContext("webgl2")
      .getExtension("WEBGL_lose_context")
      .loseContext(),
  );
  await page.waitForSelector('body[data-state="error"]');
  assert.ok((await page.evaluate(() => atlasQA.closed)) > before);
  await page.evaluate(() => {
    atlasQA.hold = false;
  });
  await page.click("#restart");
  await page.waitForFunction(() =>
    roinaProfile.rows.some(
      (r) => r.type === "svt" && r.resident_bytes >= 69696 * 5,
    ),
  );
  await page.keyboard.press("Escape");
  await page.waitForSelector('body[data-state="stopped"]');
  await page.close();
}

try {
  await mkdir("checks/profiles", { recursive: true });
  const baseline = await route(true);
  const current = await route(false);
  assert.deepEqual(current.result, baseline.result);
  console.table({
    native_reference: baseline.desktop,
    native_clusters: current.desktop,
    web_reference: baseline.web,
    web_clusters: current.web,
  });
  assert.ok(current.web.terrain_triangles < baseline.web.terrain_triangles);
  assert.ok(current.web.mesh_bytes < baseline.web.mesh_bytes);
  const missing = await open("profile", false, "atlas", true);
  await missing.waitForFunction(() => window.roina?.frames >= 10);
  const hidden = await missing.evaluate(() => ({
    dropped: window.dropped,
    rows: roinaProfile.rows.filter((r) => r.type === "geometry"),
  }));
  assert.equal(hidden.dropped, 32);
  assert.ok(hidden.rows.length >= 10);
  for (const r of hidden.rows) {
    assert.ok(r.coarse > 0 && r.coarse === r.draws);
    assert.equal(r.fine + r.medium, 0);
    assert.equal(r.allocated_bytes - r.resident_bytes, 32 * 576 * 6);
  }
  await missing.close();
  await faultChecks();
  const page = await open("normal");
  await page.waitForFunction(() => window.roina?.frames >= 38);
  assert.equal(await page.evaluate(() => window.roina.test()), 1);
  await checkTerrain(page, false);
  await page.screenshot({ path: "checks/atlas.png" });
  await page.close();
  assert.deepEqual(errors, []);
  console.log("Offline Atlas, corrupted reads, reset, loss, restart passed");
} finally {
  await browser.close();
}
