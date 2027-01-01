// Compare the native benchmark with its WebGL replay and check shadows in isolation.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
import sharp from "sharp";

const browser = await chromium.launch({
  args: ["--enable-unsafe-swiftshader"],
});
const errors = [];

async function open(replay) {
  const url = pathToFileURL("dist-web/lantern.html").href;
  const page = await browser.newPage({
    offline: true,
    viewport: { width: 640, height: 360 },
  });
  page.setDefaultTimeout(90000);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (!r.url().startsWith(url)) errors.push(r.url());
  });
  if (!replay)
    await page.addInitScript(() => {
      window.requestAnimationFrame = (fn) => {
        window.advanceGame = fn;
        return 7;
      };
    });
  await page.goto(url + (replay ? "?qa&benchmark" : "?qa"));
  await page.waitForFunction(
    (replay) =>
      (!replay && window.roina) ||
      ["complete", "error"].includes(document.body.dataset.state),
    replay,
    { polling: 100 },
  );
  assert.notEqual(
    await page.getAttribute("body", "data-state"),
    "error",
    await page.textContent("#status"),
  );
  return page;
}

async function compare() {
  const native = (await readFile("checks/lantern.jsonl", "utf8"))
    .trim()
    .split("\n")
    .map(JSON.parse);
  const page = await open(true);
  const web = await page.evaluate(() => roinaProfile.rows);
  const frames = (rows) =>
    rows
      .filter((r) => r.type === "frame")
      .map((r) => [r.ticks, r.draws, r.upload_bytes]);
  assert.equal(frames(web).length, 96);
  assert.deepEqual(frames(web), frames(native));
  assert.ok(
    frames(web).filter(([, , n]) => n === 512).length >= 90,
    "Unexpected per-frame uploads",
  );
  const path = (rows) => rows.filter((r) => r.type === "lighting");
  const a = path(native),
    b = path(web);
  assert.equal(a.length, 96);
  assert.equal(b.length, a.length);
  for (const key of ["light", "caster"]) {
    assert.ok(a.some((row) => Math.abs(row[key][0] - a[0][key][0]) > 0.1));
  }
  assert.ok(a.some((r) => r.direct === 0) && a.some((r) => r.direct === 1));
  assert.ok(a.some((r) => r.direct > 0 && r.direct < 1));
  const pose = (r) => [...r.light, ...r.caster, r.direct, r.mode];
  for (const [i, row] of a.entries()) {
    const expected = pose(row),
      actual = pose(b[i]);
    assert.equal(expected.length, 8);
    assert.equal(actual.length, 8);
    assert.ok(
      actual.every((x, k) => Math.abs(x - expected[k]) < 1e-5),
      "Lighting mismatch at frame " + i,
    );
  }
  assert.equal(web.at(-1).type, "result");
  assert.deepEqual(web.at(-1), native.at(-1));
  await page.close();
  console.log(
    "lantern",
    a.length,
    "matching native and WebGL frames",
    web.at(-1),
  );
}

// Compare the actual rendered floor and caster. Average over neighbourhoods
// to allow differences in pixel centres, edge coverage and render resolution.
async function compareImage(web) {
  const ppm = await readFile("dist-native/lantern/roina.ppm");
  const header = /^P6\n(\d+) (\d+)\n255\n/.exec(ppm.toString("ascii", 0, 40));
  assert.ok(header);
  const width = Number(header[1]),
    height = Number(header[2]);
  const native = ppm.subarray(header[0].length);
  assert.equal(native.length, width * height * 3);
  const shrink = async (data, width, height) =>
    sharp(data, { raw: { width, height, channels: 3 } })
      .resize(80, 45)
      .extract({ left: 10, top: 8, width: 60, height: 29 })
      .raw()
      .toBuffer();
  const a = await shrink(native, width, height);
  const b = await shrink(web, 640, 360);
  const mae = a.reduce((sum, c, i) => sum + Math.abs(c - b[i]), 0) / a.length;
  assert.ok(
    mae < 2.5,
    "Lighting drift between GL and WebGL, mean byte error " + mae,
  );
  console.log("lantern mean absolute channel error", mae);
}

async function play() {
  const game = await open(false);
  const advance = async (count, key) => {
    if (key) await game.keyboard.down(key);
    const metric = await game.evaluate((count) => {
      for (let i = 0; i < count; i++) {
        window.advanceGame((window.nowMs = (window.nowMs ?? 0) + 1000 / 60));
        if (document.body.dataset.state !== "running")
          throw Error(document.querySelector("#status").textContent);
      }
      return roina.metric();
    }, count);
    if (key) await game.keyboard.up(key);
    return metric;
  };
  // Crop out all HUD labels, which also change with the active mode.
  const scene = async () =>
    sharp(await game.screenshot())
      .extract({ left: 80, top: 60, width: 480, height: 240 })
      .removeAlpha()
      .raw()
      .toBuffer();
  const changed = (a, b) => {
    let n = 0;
    for (let i = 0; i < a.length; i += 3) {
      if (
        Math.abs(a[i] - b[i]) +
          Math.abs(a[i + 1] - b[i + 1]) +
          Math.abs(a[i + 2] - b[i + 2]) >
        12
      )
        n++;
    }
    return n;
  };
  const initial = await advance(3);
  assert.equal(initial, 10000);
  assert.equal(await game.evaluate(() => roina.test()), 1);
  // Reset gives us exactly the same tick-zero pose as desktop --capture.
  await advance(1, "r");
  const shot = await game.screenshot({ path: "checks/lantern.png" });
  await compareImage(await sharp(shot).removeAlpha().raw().toBuffer());
  await advance(1, "p");
  const soft = await scene();
  assert.equal(await advance(3, "d"), initial);
  const cycle = async () => {
    await advance(1, "c");
    await advance(1); // The runtime samples key releases once per frame.
    return scene();
  };
  const hard = await cycle();
  const off = await cycle();
  assert.equal(
    changed(soft, await cycle()),
    0,
    "Paused light drifted or mode did not wrap",
  );
  const penumbra = changed(soft, hard);
  const shadow = changed(hard, off);
  assert.ok(penumbra > 120, "Missing variable penumbra");
  assert.ok(shadow > 800, "No visible cast shadows");
  assert.ok(penumbra < shadow / 2, "Soft shadows darkened the whole floor");
  // Two floor patches behind the east pillar and the orb respectively.
  const lostRed = (x, y) => {
    let total = 0;
    for (let i = y - 2; i < y + 2; i++)
      for (let j = x - 2; j < x + 2; j++) {
        const k = ((i - 60) * 480 + j - 80) * 3;
        total += off[k] - hard[k];
      }
    return total / 16;
  };
  assert.ok(lostRed(398, 182) > 70, "Missing pillar shadow");
  assert.ok(lostRed(362, 180) > 30, "Missing orb shadow");
  assert.ok(
    off.every((value, i) => value + 1 >= hard[i] && value + 1 >= soft[i]),
    "Shadows should only attenuate radiance",
  );
  await advance(1, "p");
  assert.equal(await advance(12), initial);
  assert.ok(changed(soft, await scene()) > 2000, "Light failed to move");
  assert.ok((await advance(8, "d")) > initial);
  assert.ok((await advance(16, "a")) < initial);
  await advance(1, "r");
  assert.equal(await advance(2), initial);
  assert.ok((await advance(8, "s")) > initial);
  assert.ok((await advance(16, "w")) < initial);
  await game.close();
  console.log("lantern controls passed", { penumbra, shadow });
}

try {
  await compare();
  await play();
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
