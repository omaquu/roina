// Offline showcase verification. Use normal keyboard and pointer input before
// the diagnostic pass; renderer readbacks are a separate, untimed fixture.
import { chromium, firefox } from "playwright";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { probeSand } from "./dune-pixels.mjs";

const html = "dist/index.html";
const hash = () =>
  createHash("sha256").update(readFileSync(html)).digest("hex");
const sha256 = hash();
const args = process.argv.slice(2);
for (const arg of args)
  assert.ok(["--firefox", "--software"].includes(arg), arg);
const ff = args.includes("--firefox");
const software =
  args.includes("--software") || (!ff && process.platform !== "win32");
assert.ok(!ff || !software);
const browser = await (ff ? firefox : chromium).launch(
  ff
    ? {}
    : software
      ? { args: ["--enable-unsafe-swiftshader"] }
      : { channel: "chromium", args: ["--enable-gpu", "--use-angle=d3d11"] },
);
const results = [],
  errors = [],
  warnings = new Set();
function evidence(v, backend, sliding = true) {
  assert.equal(v.backend, backend);
  assert.equal(v.enabled, true);
  assert.equal(v.balance, 0);
  assert.ok(
    v.footfalls >= 12 && v.retainedMM >= 10 && v.rimMM > 0 && v.depthMM > 0,
    JSON.stringify(v),
  );
  assert.ok(v.pressedL > 0 && v.releasedFlowL > 0 && v.downhillL > 0);
  assert.ok(v.steps > v.marks && v.marks >= v.footfalls && v.pages > 0);
  assert.equal(v.bloodSteps, backend === "Blood" ? v.steps : 0);
  assert.ok(
    backend === "Blood" ? v.bloodStamps >= v.marks : v.bloodStamps === 0,
  );
  const { slide } = v;
  assert.equal(slide.backend, backend);
  assert.equal(slide.bloodSteps, backend === "Blood" ? slide.solverSteps : 0);
  if (sliding) {
    assert.ok(
      slide.firstSteps >= 12 &&
        slide.carved >= 120 &&
        slide.solverSteps >= slide.carved,
    );
    assert.ok(
      slide.distance >= 70 &&
        slide.drop >= 16 &&
        slide.rutMM >= 5 &&
        slide.gain > 3 &&
        slide.peak > 11,
      JSON.stringify(slide),
    );
  } else assert.equal(slide.solverSteps, 0);
}
function verifyPixels(v) {
  const { pixels, print, pom, relief, lights } = v;
  assert.ok(
    v.contact.changed > pixels * 0.00008 &&
      v.contact.local > 8 &&
      v.contact.peak >= 12,
    "Boot shading detached from ground contacts",
  );
  assert.ok(
    v.wakeCount > 0 && v.wake.changed > pixels * 0.0006,
    "Invisible sand wake",
  );
  assert.ok(
    v.running.slide.bloodSteps > 160 &&
      v.running.slide.distance > 25 &&
      v.running.balance === 0,
  );
  assert.ok(
    v.running.slide.rutMM >= 5 && v.grooves.changed > pixels * 0.001,
    "Missing physical carve",
  );
  assert.ok(
    v.glints.some((d) => d.peak >= 12 && d.changed > pixels * 0.0005),
    "Invisible glints",
  );
  for (const d of v.glints)
    assert.ok(
      d.halfPixel.mean < d.control.mean * 1.65 + 1.0,
      "Glints dominate subpixel motion",
    );
  assert.equal(v.roundtrip.changed, 0, "POM changed upon return");
  assert.equal(v.returned.changed, 0, "Geometry changed upon return");
  assert.ok(v.changed > 100, "A decal cannot count as a print");
  assert.ok(
    print.local > 20 && print.changed > pixels * 0.0006,
    "Undetectable change at actual footprint",
  );
  assert.ok(
    pom.changed > pixels * 0.01 && pom.peak >= 12,
    "Parallax did not shift samples",
  );
  assert.ok(
    relief.changed > pixels * 0.03 && relief.peak >= 12,
    "Missing micro-normal response",
  );
  for (const delta of [v.dawnNoon, v.noonDusk, v.dawnDusk])
    assert.ok(delta.changed > pixels * 0.3, "Missing daylight change");
  assert.ok(
    v.casters > 5 &&
      lights[1].shadow.changed > pixels * 0.0005 &&
      lights[1].shadow.local > 10,
    "No actor shadow under noon sun",
  );
  assert.ok(
    lights[0].direction[0] > 0 &&
      lights[2].direction[0] < 0 &&
      lights[1].direction[1] > 0.7,
  );
  assert.ok(
    lights[0].shadow.changed + lights[2].shadow.changed > pixels * 0.0004,
    "No low-angle shadow",
  );
  assert.deepEqual(v.styles, ["cel", "analog", "toy", "voxel", "pbr"]);
}
try {
  for (const backend of ["Blood", "JS", "JS fallback"]) {
    const p = await browser.newPage({
      offline: true,
      viewport: software
        ? { width: 640, height: 464 }
        : { width: 1200, height: 750 },
    });
    p.setDefaultTimeout(software ? 120000 : 35000);
    p.on("pageerror", (err) => errors.push(err.message));
    p.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
      if (m.type() === "warning")
        warnings.add(
          m
            .text()
            .replace(/0x[0-9a-f]+/gi, "#")
            .slice(0, 120),
        );
    });
    p.on("request", (r) => {
      if (/^https?:/.test(r.url())) errors.push(r.url());
    });
    p.on("websocket", () => errors.push("WebSocket"));
    await p.addInitScript((disable) => {
      Object.defineProperty(Element.prototype, "requestPointerLock", {
        value: undefined,
        writable: false,
      });
      if (disable)
        Object.defineProperty(window, "WebAssembly", { value: undefined });
      document.addEventListener(
        "webglcontextlost",
        () => (window.duneLost = true),
        true,
      );
    }, backend === "JS fallback");
    const query = new URLSearchParams({
      qa: "1",
      game: "dune",
      lang: backend === "JS" ? "en" : "fi",
    });
    if (backend === "JS") query.set("kernel", "js");
    await p.goto(pathToFileURL(html).href + "?" + query);
    await p.waitForFunction(
      () =>
        window.roina?.game?.tracks || !document.querySelector("#error").hidden,
    );
    assert.ok(await p.isHidden("#error"), await p.textContent("#error"));
    await p.waitForSelector("#sandTools");
    assert.equal(await p.locator("#sandTools button").count(), 4);
    assert.equal(await p.evaluate(() => roina.game.tracks.surface.marks), 0);
    await p.keyboard.down("w");
    try {
      await p.locator("#trialValue").filter({ hasText: "SHIFT" }).waitFor();
      await p.keyboard.down("Shift");
      await p.waitForFunction(
        () =>
          roina.game.tracks.slide.distance > 30 &&
          roina.game.wake.count > 0 &&
          roina.game.s.glide > 0.95,
      );
      await p.waitForSelector('#bench[data-state="passed"]');
    } finally {
      await p.keyboard.up("Shift");
      await p.keyboard.up("w");
    }
    const passed = await p.evaluate(() => roina.lab.report().rows[0]);
    evidence(passed.sand, backend);
    assert.equal(passed.example, false);
    assert.ok(passed.value.includes(`${passed.sand.retainedMM} mm`));
    await p.waitForFunction(
      () =>
        roina.game.tracks.surface.active === 0 &&
        !roina.game.spray.count &&
        !roina.game.wake.count &&
        Math.abs(roina.game.s.speed) < 0.01,
    );
    const mark = await p.evaluate(() => roina.game.tracks.reading());
    await p.click("[data-action=sand-view]");
    await p.waitForFunction(() => roina.game.lens.index === 1);
    await p.keyboard.press("v");
    await p.waitForFunction(() => roina.game.controls.detail === 1);
    await p.click("[data-action=sand-detail]");
    await p.waitForFunction(() => roina.game.controls.detail === 2);
    await p.keyboard.press("l");
    await p.waitForFunction(() => roina.game.lightingRig.index === 1);
    await p.click("[data-action=sand-physical]");
    await p.waitForFunction(
      () => !roina.game.tracks.enabled && !roina.game.sheet.physical,
    );
    assert.equal(
      await p.evaluate(() => roina.game.sheet.displacement.array.some(Boolean)),
      false,
    );
    await p.keyboard.press("g");
    await p.waitForFunction(
      () =>
        roina.game.sheet.physical &&
        roina.game.sheet.displacement.array.some((v) => v < 0),
    );
    assert.deepEqual(await p.evaluate(() => roina.game.tracks.reading()), mark);
    await p.keyboard.press("Backquote");
    await p
      .locator("#metrics")
      .filter({ hasText: "Sand: " + backend })
      .waitFor();
    await p.keyboard.press("Backquote");
    await p.keyboard.press("p");
    await p.click("#retry");
    await p.waitForFunction(() => roina.lab.trial?.status === "waiting");
    assert.deepEqual(
      await p.evaluate(() => {
        const g = roina.game;
        return [
          g.tracks.surface.store.size,
          g.tracks.footfalls,
          g.spray.count,
          g.wake.count,
          g.tracks.descent.steps,
          g.controls.detail,
          g.lens.index,
          g.lightingRig.index,
        ];
      }),
      [0, 0, 0, 0, 0, 0, 0, 0],
    );
    if (backend === "Blood") {
      await p.keyboard.down("Shift");
      try {
        await p.waitForFunction(() => roina.game.tracks.carves >= 30);
      } finally {
        await p.keyboard.up("Shift");
      }
      await p.keyboard.down("Space");
      try {
        await p.waitForFunction(() => {
          const g = roina.game;
          return g.s.y - g.tracks.height(g.s.x, g.s.z) > 2.0;
        });
      } finally {
        await p.keyboard.up("Space");
      }
      await p.waitForFunction(() => roina.game.tracks.landings === 1);
      console.log(
        "Slide and landing",
        JSON.stringify(await p.evaluate(() => roina.game.tracks.reading())),
      );
    }
    const result = { backend, manual: passed.sand };
    if (backend === "Blood") {
      const pixels = await p.evaluate(probeSand);
      console.log("Frozen sand A/B", JSON.stringify(pixels));
      verifyPixels(pixels);
      evidence(pixels.readings, backend, false);
      result.comparison = pixels;
    }
    const guard = await p.evaluate(() => {
      const e = roina;
      e.switch("hub");
      e.game.render(0);
      return [
        e.atHub,
        document.querySelector("#sandTools") === null,
        Boolean(window.duneLost),
        e.renderer.getContext().getError(),
        !!document.pointerLockElement,
      ];
    });
    assert.deepEqual(guard, [true, true, false, 0, false]);
    await p.close();
    assert.deepEqual(errors, []);
    results.push(result);
    console.log(
      backend,
      passed.value,
      passed.sand.bloodSteps,
      passed.sand.bloodStamps,
    );
  }
  assert.equal(hash(), sha256);
  const dir = "checks/dune";
  mkdirSync(dir, { recursive: true });
  const file =
    dir + "/" + new Date().toISOString().replaceAll(":", "-") + ".json";
  writeFileSync(
    file,
    JSON.stringify(
      {
        sha256,
        browser: ff ? "firefox" : "chromium",
        version: browser.version(),
        software,
        results,
        errors,
        warningKinds: [...warnings],
      },
      null,
      2,
    ) + "\n",
    { flag: "wx" },
  );
  console.log("Dune OK", file, sha256, "warning kinds", warnings.size);
} finally {
  await browser.close();
}
