// Exercise the packaged offline file without manipulating game state.
// Delay the file API, inspect real GPU uploads and force device loss.
import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

const url = pathToFileURL("dist-web/atlas.html").href;
const pack = await readFile("dist-native/atlas/atlas.rsvt");
const html = await readFile("dist-web/atlas.html", "utf8");
assert.ok(
  html.includes('const vtEncoded = "' + pack.toString("base64") + '";'),
);
const browser = await chromium.launch({
  args: ["--enable-unsafe-swiftshader"],
});
const errors = [];
const tile = 69696;
const cap = tile * 48;

async function open(mode, intercept = false) {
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
  await page.goto(url + "?qa&" + mode);
  return page;
}

async function route() {
  const page = await open("benchmark");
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
    assert.ok(s.patches > 0 && s.patches < 32);
    assert.equal(s.bytes, s.uploads * tile);
    assert.equal(s.misses, s.fallback + s.uncovered);
    resident += s.bytes - s.evicted * tile;
    assert.equal(s.resident_bytes, resident);
    assert.ok(resident <= cap);
  }
  const summary = rows.at(-2);
  assert.ok(summary.p99_us >= summary.p95_us && summary.p95_us > 0);
  const native = (await readFile("checks/profiles/atlas-full.jsonl", "utf8"))
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
  assert.deepEqual(rows.at(-1), native.at(-1));
  assert.deepEqual(
    samples.map((s) => s.patches),
    native.filter((r) => r.type === "svt").map((s) => s.patches),
  );
  await writeFile(
    "checks/profiles/atlas-web.jsonl",
    rows.map((r) => JSON.stringify(r)).join("\n") + "\n",
  );
  console.log("96-frame Atlas replay", summary, rows.at(-1));
  await page.close();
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
  await page.keyboard.press("c");
  await page.waitForFunction(() => atlasQA.cleared > 0);
  const counts = await page.evaluate(() => ({ ...atlasQA }));
  assert.equal(counts.uploaded, counts.mappings);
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
  await route();
  await faultChecks();
  const page = await open("normal");
  await page.waitForFunction(() => window.roina?.frames >= 38);
  assert.equal(await page.evaluate(() => window.roina.test()), 1);
  await page.screenshot({ path: "checks/atlas.png" });
  await page.close();
  assert.deepEqual(errors, []);
  console.log("Offline Atlas, corrupted reads, reset, loss, restart passed");
} finally {
  await browser.close();
}
