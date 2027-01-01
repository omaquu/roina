// Exercise the exported file offline. Only the test page owns a manual clock.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

const url = pathToFileURL("dist-web/prism.html").href;
const native = (await readFile("checks/prism.jsonl", "utf8"))
  .trim()
  .split("\n")
  .map(JSON.parse);
const browser = await chromium.launch({
  args: ["--enable-unsafe-swiftshader"],
});
const errors = [];
const rows = (data, type) => data.filter((r) => r.type === type);

async function open(manual) {
  const page = await browser.newPage({
    offline: true,
    viewport: { width: 640, height: 360 },
  });
  page.setDefaultTimeout(90000);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (!r.url().startsWith(url)) errors.push(r.url());
  });
  if (manual)
    await page.addInitScript(() => {
      window.requestAnimationFrame = (fn) => {
        window.advanceGame = fn;
        return 7;
      };
      // Force the individual indexed draw fallback on this page.
      const proto = WebGL2RenderingContext.prototype;
      const get = proto.getExtension;
      proto.getExtension = function (name) {
        return name === "WEBGL_multi_draw" ? null : get.call(this, name);
      };
    });
  await page.goto(url + (manual ? "?qa" : "?qa&benchmark"));
  await page.waitForFunction(
    () => window.roina || document.body.dataset.state === "error",
    null,
    { polling: 100 },
  );
  assert.notEqual(
    await page.getAttribute("body", "data-state"),
    "error",
    await page.textContent("#status"),
  );
  return page;
}

try {
  const run = await open(false);
  await run.waitForFunction(() =>
    ["complete", "error"].includes(document.body.dataset.state),
  );
  const web = await run.evaluate(() => roinaProfile.rows);
  const cuts = rows(web, "asset");
  assert.equal(cuts.length, 96);
  assert.deepEqual(cuts, rows(native, "asset"));
  assert.deepEqual(rows(web, "result"), rows(native, "result"));
  assert.equal(rows(web, "result").length, 1);
  assert.ok(cuts.some((r) => r.all));
  assert.ok(cuts.some((r) => !r.all && r.triangles < r.full));
  for (const r of cuts) {
    assert.equal(r.total, 48);
    assert.equal(r.full, 764);
    assert.ok(r.ids.length > 0 && r.triangles <= r.full);
    assert.ok(
      r.ids.every((id, i) => id >= 8 && id < 56 && (!i || r.ids[i - 1] < id)),
    );
    if (r.all) {
      assert.equal(r.triangles, r.full);
      assert.equal(r.ids.length, r.total);
    }
  }
  await run.close();

  const game = await open(true);
  const steps = async (count, key) => {
    if (key) await game.keyboard.down(key);
    const metric = await game.evaluate((count) => {
      for (let i = 0; i < count; i++) {
        window.nowMs = (window.nowMs ?? 0) + 1000 / 60;
        window.advanceGame(window.nowMs);
        if (document.body.dataset.state !== "running")
          throw Error(document.querySelector("#status").textContent);
      }
      return roina.metric();
    }, count);
    if (key) await game.keyboard.up(key);
    return metric;
  };
  const capture = async (reference) =>
    game.evaluate((reference) => {
      const gl = document.querySelector("canvas").getContext("webgl2");
      const w = gl.drawingBufferWidth,
        h = gl.drawingBufferHeight;
      window.advanceGame((window.nowMs += 1000 / 60));
      const pixels = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      if (gl.getError()) throw Error("Prism readback failed");
      if (!reference) {
        window.before = pixels;
        return;
      }
      const scale = Math.max(1, Math.floor(Math.min(w / 430, h / 270)));
      let label = 0,
        scene = 0;
      for (let i = 0; i < pixels.length; i += 4) {
        if (
          pixels[i] === before[i] &&
          pixels[i + 1] === before[i + 1] &&
          pixels[i + 2] === before[i + 2]
        )
          continue;
        const x = (i / 4) % w,
          y = h - 1 - Math.floor(i / 4 / w);
        if (
          x >= 90 * scale &&
          x < 116 * scale &&
          y >= 36 * scale &&
          y < 46 * scale
        )
          label++;
        else scene++;
      }
      return { label, scene };
    }, reference);
  await steps(4);
  await game.screenshot({ path: "checks/prism.png" });
  for (const angle of [0, 38, 101]) {
    await game.keyboard.press("r");
    assert.equal(await steps(3), 0);
    if (angle) await steps(angle, "d");
    assert.ok((await steps(39, "w")) >= 36);
    await capture(false);
    await game.keyboard.press("c");
    await steps(2);
    const { label, scene } = await capture(true);
    assert.ok(label > 0, "CULL label did not change to ALL");
    assert.equal(scene, 0, "visible pixels lost by cluster culling");
  }
  assert.deepEqual(errors, []);
  console.log(
    "96 matching native and web selections. Minimum triangles:",
    Math.min(...cuts.map((r) => r.triangles)),
    "of 764. Three pixel comparisons passed.",
  );
} finally {
  await browser.close();
}
