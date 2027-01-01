// Compare the packaged targets. Faults and material controls are injected
// only into a separate offline test page. No test hooks ship in the game.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
import sharp from "sharp";

const url = pathToFileURL("dist-web/relay.html").href;
const native = (await readFile("checks/relay.jsonl", "utf8"))
  .trim()
  .split("\n")
  .map(JSON.parse);
const browser = await chromium.launch({
  args: ["--enable-unsafe-swiftshader"],
});
const errors = [];
const rows = (data, type) => data.filter((row) => row.type === type);

async function open(mode, probe) {
  const page = await browser.newPage({
    offline: true,
    viewport: { width: 640, height: 360 },
  });
  page.setDefaultTimeout(90000);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (!r.url().startsWith(url)) errors.push(r.url());
  });
  if (probe) await page.addInitScript(probe);
  await page.goto(url + "?qa&" + mode);
  await page.waitForFunction(() => document.body.dataset.state !== "loading");
  assert.notEqual(
    await page.getAttribute("body", "data-state"),
    "error",
    await page.textContent("#status"),
  );
  return page;
}

function inspect() {
  const log = (window.probe = { frames: [], failed: false, matte: false });
  const proto = WebGL2RenderingContext.prototype;
  const upload = proto.bufferSubData;
  proto.bufferSubData = function (target, offset, data, start, count) {
    if (target === this.UNIFORM_BUFFER && count === 48 && log.matte) {
      // Override just the metallic gold palette entry in the device copy.
      const copy = data.slice(start, start + count);
      copy[28] = 1;
      copy[29] = 0;
      return upload.call(this, target, offset, copy);
    }
    return upload.apply(this, arguments);
  };
  WebAssembly.Instance = new Proxy(WebAssembly.Instance, {
    construct(target, args) {
      const imports = args[1].env;
      const { roina_mesh, roina_draw, roina_begin } = imports;
      imports.roina_mesh = (id, ...rest) => {
        // Fail the third quarter once, after two successful device writes.
        if (id === 13 && !log.failed) {
          log.failed = true;
          return 0;
        }
        return roina_mesh(id, ...rest);
      };
      imports.roina_begin = (...args) => {
        log.frames.push([]);
        return roina_begin(...args);
      };
      imports.roina_draw = (id, ...args) => {
        log.frames.at(-1).push(id);
        return roina_draw(id, ...args);
      };
      return new target(...args);
    },
  });
}

try {
  const run = await open("benchmark");
  await run.waitForFunction(() =>
    ["complete", "error"].includes(document.body.dataset.state),
  );
  const web = await run.evaluate(() => roinaProfile.rows);
  const cuts = rows(web, "mesh");
  assert.equal(cuts.length, 96);
  assert.deepEqual(cuts, rows(native, "mesh"));
  assert.deepEqual(rows(web, "result"), rows(native, "result"));
  assert.equal(rows(web, "result").length, 1);
  assert.deepEqual(
    cuts.filter((c) => c.loaded).map((c) => c.request),
    [4, 5],
  );
  assert.ok(cuts.every((c) => c.detail <= 2 && c.triangles <= 4032));
  assert.deepEqual(
    rows(web, "frame").map((f) => [f.draws, f.upload_bytes]),
    rows(native, "frame").map((f) => [f.draws, f.upload_bytes]),
  );
  await run.close();

  const game = await open("profile", inspect);
  await game.waitForFunction(() => window.roina?.frames >= 4);
  const first = await game.evaluate(() => probe.frames.slice(0, 3));
  assert.ok(first[0].includes(4) && first[0].includes(5));
  assert.ok(first[0].every((id) => id < 11 || id === 255));
  assert.ok(first[1].includes(4) && !first[1].includes(5));
  assert.ok(!first[2].includes(4) && !first[2].includes(5));
  for (let id = 11; id <= 18; id++) assert.ok(first[2].includes(id));
  assert.equal(await game.evaluate(() => roina.test()), 1);
  await game.keyboard.down("w");
  await game.waitForFunction(() => roina.metric() > 8);
  await game.keyboard.up("w");
  await game.waitForFunction(() =>
    roinaProfile.rows.some(
      (r) => r.type === "mesh" && r.request === 6 && r.loaded,
    ),
  );
  await game.keyboard.press("r");
  await game.waitForFunction(() => roina.metric() === 0);
  await game.keyboard.press("p");
  await game.waitForFunction(
    () =>
      roinaProfile.rows.filter(
        (r) => r.type === "mesh" && r.request === 4 && r.loaded,
      ).length >= 2,
  );
  const snap = async (matte) => {
    const frame = await game.evaluate((flag) => {
      probe.matte = flag;
      return roina.frames;
    }, matte);
    await game.waitForFunction((n) => roina.frames >= n + 3, frame);
    const png = await game.screenshot();
    // Exclude the live profiler, clock and UI.
    return sharp(png)
      .extract({ left: 145, top: 65, width: 310, height: 195 })
      .removeAlpha()
      .raw()
      .toBuffer();
  };
  const metal = await snap(false);
  const matte = await snap(true);
  let changed = 0;
  for (let i = 0; i < metal.length; i += 3)
    if (Math.abs(metal[i] - matte[i]) > 12) changed++;
  assert.ok(
    changed > 250,
    "the rendered metallic and rough nonmetallic materials look identical",
  );
  await game.close();
  const play = await open("");
  await play.waitForFunction(() => window.roina?.frames >= 3);
  await play.screenshot({ path: "checks/relay.png" });
  assert.deepEqual(errors, []);
  console.log(
    "96 matching cuts, draws, uploads and final state. Partial upload, retry, eviction, motion and reset passed. Changed pixels:",
    changed,
  );
} finally {
  await browser.close();
}
