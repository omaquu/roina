// Exercise the downloadable files together. No server, local storage or fixtures.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { createHash } from "node:crypto";
import { chromium } from "playwright";

const editor = "dist-atelier/atelier.html";
const game = "dist-forge/index.html";
const browser = await chromium.launch({
  args:
    process.platform === "win32"
      ? ["--enable-gpu"]
      : ["--enable-unsafe-swiftshader"],
});
const errors = [];
const file = (name, buffer) => ({ name, mimeType: "application/json", buffer });

// Compare geometry and actual paint, including the vertex colours of the hair.
// Hash the same ordered buffers in both pages, not the recipe or a screenshot.
async function appearance() {
  const a = window.atelier?.actor ?? window.roina.game.hero.actor;
  const buffers = [];
  a.root.traverse((o) => {
    if (!o.isMesh) return;
    const g = o.geometry;
    for (const attr of [
      g.attributes.position,
      g.attributes.normal,
      g.attributes.uv,
      g.attributes.color,
      g.index,
    ])
      if (attr) buffers.push(attr.array);
  });
  const bytes = await new Blob(buffers).arrayBuffer();
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return {
    hash: Array.from(hash, (b) => b.toString(16).padStart(2, "0")).join(""),
    iris: "#" + a.portrait.uniforms.irisDye.value.getHexString(),
    hair: a.root.getObjectByName("Crown lining").material.color.getHexString(),
    scale: a.root.scale.toArray(),
    triangles: a.triangles,
    recipe: a.recipe,
  };
}

try {
  const p = await browser.newPage({
    offline: true,
    viewport: { width: 720, height: 540 },
    reducedMotion: "reduce",
  });
  p.setDefaultTimeout(90000);
  p.on("pageerror", (e) => errors.push(e.message));
  p.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
  });
  p.on("request", (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url());
  });
  await p.goto(pathToFileURL(editor).href + "?qa");
  await p.locator("#presets button").last().click();
  await p.fill("#name", "Merituuli");
  await p.locator("#name").blur();
  await p.evaluate(() => {
    for (const [key, value] of Object.entries({
      iris: "#7e40c3",
      hair: "#d86e31",
      height: "1.81",
    })) {
      const el = document.getElementById("edit-" + key);
      el.value = value;
      el.dispatchEvent(new Event("input", { bubbles: true }));
    }
  });
  await p.waitForFunction(() => atelier.actor.recipe.height === 1.81);
  const reference = await p.evaluate(appearance);
  assert.equal(reference.iris, "#7e40c3");
  assert.equal(reference.recipe.hair, "#d86e31");
  assert.equal(reference.scale[0], 1.81 / 1.72);
  const [save] = await Promise.all([
    p.waitForEvent("download"),
    p.click("#save"),
  ]);
  const data = await readFile(await save.path());
  assert.deepEqual(JSON.parse(data), reference.recipe);
  const upload = file(save.suggestedFilename(), data);
  console.log("Atelier", upload.name, reference.triangles, reference.hash);

  const visit = async (options = "") => {
    await p.goto(pathToFileURL(game).href + "?qa&view=2" + options);
    await p.waitForSelector("#hud[data-world=dune]");
    assert.deepEqual(errors, []);
  };
  const memory = () =>
    p.evaluate(async () => {
      for (let i = 0; i < 2; i++) await new Promise(requestAnimationFrame);
      const info = roina.renderer.info;
      return { ...info.memory, programs: info.programs.length };
    });
  const importActor = async (backend) => {
    await p.click("#forgeOpen");
    const [chooser] = await Promise.all([
      p.waitForEvent("filechooser"),
      p.click("#forgeLoad"),
    ]);
    await chooser.setFiles(upload);
    await p.waitForFunction(
      () => roina.game.hero.actor?.recipe.name === "Merituuli",
    );
    assert.deepEqual(await p.evaluate(appearance), reference);
    const stats = await p.evaluate(() => {
      const { actor, traveller } = roina.game.hero;
      return {
        backend: actor.loft.backend,
        calls: actor.loft.calls,
        blood: actor.loft.bloodCalls,
        hidden: !traveller.root.visible,
      };
    });
    assert.ok(stats.hidden && stats.calls > 0);
    assert.equal(stats.backend, backend);
    assert.equal(stats.blood, backend === "Blood" ? stats.calls : 0);
    console.log("Dune", stats);
  };
  await visit();
  const original = await memory();
  await importActor("Blood");
  const imported = await memory();
  assert.ok(imported.geometries > original.geometries);
  const paused = await p.evaluate(() => JSON.stringify(roina.game.s));
  await p.setInputFiles(
    "#forgeFile",
    file("bad.json", Buffer.from('{"schema":2}')),
  );
  await p.waitForSelector('#forgePicker output[data-error="true"]');
  assert.deepEqual(await p.evaluate(appearance), reference);
  // Force draws between swaps so the renderer has to release real GPU objects.
  for (const name of ["Aila", "Otso", "Säde"]) {
    await p
      .locator(".forgePresets")
      .getByRole("button", { name, exact: true })
      .click();
    await memory();
    assert.equal(
      await p.evaluate(() => roina.game.hero.actor.recipe.name),
      name,
    );
  }
  await p.setInputFiles("#forgeFile", upload);
  await p.waitForFunction(
    () => roina.game.hero.actor?.recipe.name === "Merituuli",
  );
  assert.deepEqual(await memory(), imported);
  await p.click("#forgeReset");
  assert.deepEqual(await memory(), original);
  assert.equal(await p.evaluate(() => JSON.stringify(roina.game.s)), paused);
  assert.equal(
    await p.evaluate(() => roina.game.hero.traveller.root.visible),
    true,
  );
  console.log("Restored", original, "after swaps", imported);
  await p.click(".forgePresets button");
  await p.click("#resume");
  await p.keyboard.down("w");
  await p.waitForFunction(
    () => roina.game.s.speed > 2 && roina.game.tracks.footfalls > 0,
  );
  await p.keyboard.up("w");
  assert.ok(
    await p.evaluate(() => {
      const { hero, s } = roina.game;
      return (
        hero.root.position.z === -s.z &&
        hero.actor.root.parent === hero.root &&
        !!hero.actor.root
          .getObjectByName("Ankle L")
          .matrixWorld.elements.every(Number.isFinite)
      );
    }),
  );
  await p.click("#homeBtn");
  await p.waitForSelector("#home:visible");
  assert.equal(await p.locator("#forgeOpen, #forgePicker").count(), 0);
  const hub = await memory();
  await p.click("#play");
  await p.click("#forgeOpen");
  await p.click(".forgePresets button");
  await memory();
  await p.click("#retry");
  assert.equal(await p.evaluate(() => roina.game.hero.actor), null);
  assert.equal(await p.locator("#forgePicker").count(), 1);
  await p.click("#homeBtn");
  assert.deepEqual(await memory(), hub);
  await visit("&forge=0");
  assert.equal(await p.locator("#forgeOpen, #forgePicker").count(), 0);
  assert.equal(
    await p.evaluate(() => roina.game.hero.root.name),
    "Sun cartographer",
  );
  await p.click("#homeBtn");
  assert.equal(await p.locator("#tiles button").count(), 20);
  await p.setViewportSize({ width: 320, height: 568 });
  await visit("&kernel=js&lang=en");
  assert.ok(
    await p.locator("#forgeOpen").evaluate((el) => {
      const { x, y, width, height } = el.getBoundingClientRect();
      const target = document.elementFromPoint(x + width / 2, y + height / 2);
      return x >= 0 && x + width <= innerWidth && el.contains(target);
    }),
  );
  await importActor("JS");
  await p.setViewportSize({ width: 720, height: 540 });
  await p.addInitScript(() =>
    Object.defineProperty(window, "WebAssembly", { value: undefined }),
  );
  await visit();
  await importActor("JS fallback");
  assert.deepEqual(errors, []);
  console.log(
    "Forge OK",
    createHash("sha256")
      .update(await readFile(game))
      .digest("hex"),
  );
} finally {
  await browser.close();
  if (errors.length) console.error(errors);
}
