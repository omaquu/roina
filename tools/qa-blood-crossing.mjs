// Compare offline packaged clients. Keep the readback run separate from timing.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

const browser = await chromium.launch({
  args: ["--enable-unsafe-swiftshader"],
});
const errors = [];

function observe() {
  const request = window.requestAnimationFrame.bind(window);
  const frames = [];
  window.requestAnimationFrame = (fn) =>
    request((now) => {
      fn(now);
      const gl = document.querySelector("#screen").getContext("webgl2");
      const w = gl.drawingBufferWidth,
        h = gl.drawingBufferHeight;
      const rgba = new Uint8Array(w * h * 4);
      gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, rgba);
      if (gl.getError() !== gl.NO_ERROR)
        throw Error("Crossing pixel read failed");
      frames.push(
        crypto.subtle
          .digest("SHA-256", rgba)
          .then((b) => Array.from(new Uint8Array(b)).join(".")),
      );
    });
  window.frameHashes = () => Promise.all(frames);
}

async function open(game, query, init) {
  const url = pathToFileURL("dist-web/" + game + ".html").href;
  const page = await browser.newPage({
    offline: true,
    viewport: { width: 640, height: 360 },
  });
  page.setDefaultTimeout(120000);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (!r.url().startsWith(url) && !r.url().startsWith("blob:"))
      errors.push(r.url());
  });
  if (init) await page.addInitScript(init);
  await page.goto(url + query);
  return page;
}

async function replay(mode, capture) {
  const game = mode === "lod" ? "crossing" : "crossing-full";
  const page = await open(
    game,
    capture ? "?qa&replay" : "?qa&benchmark",
    capture && observe,
  );
  await page.waitForFunction(
    () => ["complete", "error"].includes(document.body.dataset.state),
    null,
    { polling: 50 },
  );
  assert.equal(
    await page.getAttribute("body", "data-state"),
    "complete",
    await page.textContent("#status"),
  );
  const rows = await page.evaluate(() => roinaProfile.rows);
  const hashes = capture ? await page.evaluate(() => frameHashes()) : [];
  await page.close();
  assert.equal(rows.at(-1).type, "result");
  if (capture) {
    assert.equal(hashes.length, 96);
    assert.ok(new Set(hashes).size > 32);
  } else {
    assert.equal(rows.filter((r) => r.type === "crossing").length, 96);
    await writeFile(
      "checks/profiles/crossing-web-" + mode + ".jsonl",
      rows.map((r) => JSON.stringify(r)).join("\n") + "\n",
    );
  }
  return { hashes, result: rows.at(-1) };
}

// Hold S through the gate change to close the north crossing as well.
// Drive the real game with live keys and a deterministic presentation clock.
async function play(mode) {
  const game = mode === "lod" ? "crossing" : "crossing-full";
  const page = await open(game, "?qa&profile", () => {
    window.requestAnimationFrame = (fn) => {
      window.renderCrossing = fn;
      return 7;
    };
  });
  const ready = () =>
    page.waitForFunction(() => !!window.roina, null, { polling: 20 });
  const states = [];
  const at = async (frame) => {
    const row = await page.evaluate((t) => {
      window.renderCrossing((t * 1000) / 60);
      return window.roinaProfile?.rows.findLast((r) => r.type === "crossing");
    }, frame);
    if (row)
      states.push([
        row.tick,
        row.digest,
        row.x_mm,
        row.z_mm,
        row.arrived,
        row.gate,
        row.marked,
        row.drawn,
      ]);
    return row;
  };
  await ready();
  const start = await at(0);
  await page.keyboard.down("s");
  const detour = await at(12);
  await page.keyboard.up("s");
  assert.deepEqual(
    [detour.tick, detour.gate, detour.bridge_z, detour.x_mm],
    [12, 3, 4000, -4400],
  );
  await at(23);
  const bank = await at(34);
  assert.deepEqual([bank.tick, bank.x_mm, bank.z_mm], [34, -2000, 4000]);
  await page.keyboard.down("p");
  assert.deepEqual(await at(35), bank);
  await page.keyboard.up("p");
  assert.deepEqual(await at(41), bank);
  await page.keyboard.down("c");
  assert.equal((await at(42)).tick, 34);
  await page.keyboard.up("c");
  await page.keyboard.down("p");
  assert.equal((await at(43)).tick, 35);
  await page.keyboard.up("p");
  const far = await at(56);
  assert.deepEqual([far.tick, far.x_mm, far.z_mm], [48, 2000, 4000]);
  await at(67);
  await at(78);
  const goal = await at(90);
  assert.deepEqual(
    [goal.tick, goal.arrived, goal.marked, goal.x_mm, goal.z_mm],
    [82, 1, 0, 8000, 0],
  );
  await page.keyboard.down("c");
  const visible = await at(91);
  await page.keyboard.up("c");
  assert.deepEqual(
    [visible.tick, visible.marked, visible.x_mm, visible.z_mm],
    [83, 1, 8000, 0],
  );
  await page.keyboard.down("r");
  assert.deepEqual(await at(92), start);
  await page.keyboard.up("r");
  if (mode === "lod") {
    await page.setViewportSize({ width: 960, height: 540 });
    await page.goto(pathToFileURL("dist-web/crossing.html").href + "?qa");
    await ready();
    for (const t of [0, 12, 24, 36]) await at(t);
    await page.screenshot({ path: "checks/crossing.png" });
  }
  await page.close();
  return states;
}

try {
  await mkdir("checks/profiles", { recursive: true });
  const full = await replay("full", false);
  const lod = await replay("lod", false);
  assert.deepEqual(lod.result, full.result);
  const reference = await replay("full", true);
  const actual = await replay("lod", true);
  assert.deepEqual(reference.result, full.result);
  assert.deepEqual(actual.result, lod.result);
  for (const [i, hash] of reference.hashes.entries()) {
    assert.equal(
      actual.hashes[i],
      hash,
      "Crossing image mismatch at frame " + (i + 1),
    );
  }
  assert.deepEqual(await play("full"), await play("lod"));
  assert.deepEqual(errors, []);
  console.log(
    "Crossing matched 96 offline frames and the alternate live detour, pause, camera reveal and reset",
  );
} finally {
  await browser.close();
}
