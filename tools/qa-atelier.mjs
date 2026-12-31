import { chromium } from "playwright";
import { pathToFileURL } from "node:url";
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
const file = "dist-atelier/atelier.html";
const sha = createHash("sha256")
  .update(await readFile(file))
  .digest("hex");
const b = await chromium.launch(
  process.platform === "win32"
    ? { channel: "chromium", args: ["--enable-gpu", "--use-angle=d3d11"] }
    : { args: ["--enable-unsafe-swiftshader"] },
);
const errors = [];
try {
  const p = await b.newPage({
    offline: true,
    viewport: { width: 1366, height: 768 },
    reducedMotion: "reduce",
  });
  p.setDefaultTimeout(7500);
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("request", (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url());
  });
  p.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  const visit = async (opt) => {
    await p.goto(pathToFileURL(file).href + "?qa" + opt);
    assert.deepEqual(errors, []);
    await p.waitForSelector("#model[data-ready=true]");
  };
  const state = () =>
    p.evaluate(() => {
      const a = atelier.actor;
      atelier.draw();
      const r = atelier.renderer,
        gl = r.getContext();
      const w = gl.drawingBufferWidth,
        h = gl.drawingBufferHeight,
        v = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, v);
      let n = 0,
        sum = 0;
      for (let i = 3; i < v.length; i += 4)
        if (v[i] > 100) {
          n++;
          sum = (sum + v[i - 3] + v[i - 2] + v[i - 1]) >>> 0;
        }
      return {
        n,
        sum,
        w,
        h,
        recipe: a.recipe,
        tri: a.triangles,
        kernel: a.loft.backend,
        calls: a.loft.calls,
        blood: a.loft.bloodCalls,
        err: gl.getError(),
        geo: r.info.memory.geometries,
      };
    });
  const get = async (id) => {
    const [dl] = await Promise.all([
      p.waitForEvent("download"),
      p.click("#" + id),
    ]);
    return readFile(await dl.path());
  };
  await visit("");
  const first = await state();
  console.log("Initial", first);
  assert.equal(first.kernel, "Blood");
  assert.ok(
    first.n > 5000 &&
      first.calls >= 3 &&
      first.calls === first.blood &&
      first.err === 0,
  );
  for (let k = 0; k < 3; k++) {
    await p.locator("#presets button").nth(k).click();
    await p.locator("#cuts button").nth(k).click();
    for (const id of ["bust", "side", "back", "full"]) {
      await p.click("#" + id);
      const s = await state();
      assert.equal(s.err, 0);
      assert.ok(s.n > 2800 && s.tri > 500 && s.calls === s.blood);
    }
  }
  await p.fill("#name", "Kajo");
  await p.locator("#name").blur();
  for (const k of ["height", "build", "head", "eye", "length", "coat"]) {
    await p.locator("#edit-" + k).press("End");
  }
  await p.locator("#edit-iris").evaluate((o) => {
    o.value = "#af2166";
    o.dispatchEvent(new Event("input", { bubbles: true }));
  });
  await p.waitForFunction(() => atelier.actor.recipe.iris === "#af2166");
  const save = await get("save"),
    raw = JSON.parse(save);
  assert.equal(raw.name, "Kajo");
  assert.equal(raw.height, 1.92);
  assert.equal(raw.eye, 1.2);
  assert.equal(raw.coat, 1.23);
  await p.locator("#presets button").first().click();
  await p.setInputFiles("#file", {
    name: "recipe.json",
    mimeType: "application/json",
    buffer: save,
  });
  await p.waitForFunction(() => atelier.actor.recipe.name === "Kajo");
  assert.deepEqual((await state()).recipe, raw);
  await p.setInputFiles("#file", {
    name: "bad.json",
    mimeType: "application/json",
    buffer: Buffer.from('{"name":"x"}'),
  });
  await p.waitForSelector("#message[data-error=true]");
  assert.deepEqual((await state()).recipe, raw);
  const png = await get("png");
  assert.equal(png.toString("hex", 0, 8), "89504e470d0a1a0a");
  const glb = await get("glb");
  assert.equal(glb.toString("ascii", 0, 4), "glTF");
  assert.equal(glb.readUInt32LE(8), glb.length);
  const doc = JSON.parse(glb.toString("utf8", 20, 20 + glb.readUInt32LE(12)));
  assert.ok(doc.meshes.length > 4 && doc.nodes.length > 5);
  const face = doc.nodes.find((node) => node.name?.startsWith("Jaw"));
  const mat = doc.materials[doc.meshes[face.mesh].primitives[0].material];
  const tex = doc.textures[mat.pbrMetallicRoughness.baseColorTexture.index];
  const img = doc.bufferViews[doc.images[tex.source].bufferView];
  const start = 28 + glb.readUInt32LE(12) + (img.byteOffset ?? 0);
  const image = glb.subarray(start, start + img.byteLength);
  const { default: sharp } = await import("sharp");
  const { data: rgba, info } = await sharp(image)
    .ensureAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });
  assert.equal(info.width, 1024);
  assert.equal(info.height, 1024);
  const eyes = [];
  for (const x0 of [445, 579]) {
    let ink = 0,
      paper = 0;
    for (let y = 410; y < 510; y++)
      for (let x = x0 - 51; x < x0 + 51; x++) {
        const n = (x + y * info.width) * 4;
        if (rgba[n] < 80 && rgba[n + 1] < 65 && rgba[n + 2] < 85) ink++;
        if (rgba[n] > 228 && rgba[n + 1] > 228 && rgba[n + 2] > 210) paper++;
      }
    eyes.push({ ink, paper });
    assert.ok(
      ink > 35 && paper > 12,
      `No painted eye at ${x0}: ${ink} / ${paper}`,
    );
  }
  console.log("GLB baked ink / paper", eyes);
  assert.ok(!doc.nodes.some((n) => n.name === "Portrait contour"));
  console.log(
    "Export",
    glb.length,
    doc.meshes.length,
    "meshes, PNG",
    png.length,
  );
  await p.locator("#poses button").nth(2).click();
  await p.waitForFunction(() => atelier.age > 0.25);
  await p.setViewportSize({ width: 390, height: 844 });
  assert.equal(
    await p.evaluate(() => document.documentElement.scrollWidth),
    390,
  );
  await visit("&kernel=js");
  const js = await state();
  assert.equal(js.kernel, "JS");
  assert.equal(js.blood, 0);
  await p.addInitScript(() =>
    Object.defineProperty(window, "WebAssembly", { value: undefined }),
  );
  await visit("");
  assert.equal((await state()).kernel, "JS fallback");
  assert.deepEqual(errors, []);
  console.log("Atelier OK:", sha);
} finally {
  await b.close();
  if (errors.length) console.error(errors);
}
