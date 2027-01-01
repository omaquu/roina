// Run after the Kinetic, Silk and Shoal native --benchmark traces have been written.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
import sharp from "sharp";

const browser = await chromium.launch({
  args: ["--enable-unsafe-swiftshader"],
});
const errors = [];

async function open(name, replay) {
  const url = pathToFileURL("dist-web/" + name + ".html").href;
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

async function matchNative(name) {
  const native = (await readFile("checks/" + name + ".jsonl", "utf8"))
    .trim()
    .split("\n")
    .map(JSON.parse);
  const page = await open(name, true);
  const web = await page.evaluate(() => roinaProfile.rows);
  const frames = (rows) =>
    rows
      .filter((r) => r.type === "frame")
      .map((r) => [r.ticks, r.draws, r.upload_bytes]);
  assert.equal(frames(web).length, 96);
  assert.deepEqual(frames(web), frames(native));
  // Compare a moving point or the Shoal weighted vertex sums across backends.
  const path = (rows) =>
    rows.filter((r) => r.type === "position").map((r) => r.xyz);
  const a = path(native),
    b = path(web);
  assert.equal(a.length, 96);
  assert.equal(b.length, a.length);
  assert.ok(
    a.some(
      ([x, y, z]) => Math.hypot(x - a[0][0], y - a[0][1], z - a[0][2]) > 0.001,
    ),
  );
  for (const [i, point] of a.entries()) {
    for (let k = 0; k < 3; k++)
      assert.ok(
        Math.abs(point[k] - b[i][k]) < 1e-5,
        name + " position mismatch at frame " + i,
      );
  }
  assert.equal(web.at(-1).type, "result");
  assert.deepEqual(web.at(-1), native.at(-1));
  if (name === "kinetic")
    assert.ok(
      (await page.textContent("main")).includes(
        "Copyright (c) 2026 tuzumi minami",
      ),
    );
  if (name === "shoal") {
    assert.ok((await page.textContent("main")).includes("Bloodlathe authors"));
    const rows = (r) =>
      r.filter((x) => x.type === "position").map((x) => x.far_row);
    assert.deepEqual(rows(web), rows(native));
    // Independent glTF reference, computed directly from the source fish
    // using SciPy Slerp and its original joint order and inverse binds.
    for (const [i, expected] of [
      [20, [-69.793012, 1082.427309, -690.086336]],
      [45, [0.051874, 1108.961478, -695.688812]],
    ]) {
      expected.forEach((v, k) => assert.ok(Math.abs(a[i][k] - v) < 0.001));
    }
  }
  console.log(name, "96 matching native and browser frames", web.at(-1));
  await page.close();
}

async function play(name) {
  const game = await open(name, false);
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
  const initial = await advance(3);
  assert.equal(await game.evaluate(() => roina.test()), 1);
  const pixels = async (path) =>
    sharp(await game.screenshot({ path }))
      .extract({ left: 80, top: 60, width: 480, height: 240 })
      .removeAlpha()
      .raw()
      .toBuffer();
  const base = await pixels("checks/" + name + ".png");
  const reset = async () => {
    await advance(1, "r");
    assert.equal(await advance(2), initial);
  };
  if (name === "kinetic") {
    assert.equal(initial, 50004420);
    assert.ok((await advance(12, "d")) > initial);
    await reset();
    assert.ok((await advance(12, "a")) < initial);
    await reset();
    assert.ok((await advance(8, "s")) > initial);
    await reset();
    const hit = await advance(28, "w");
    assert.equal(Math.floor(hit / 100000000), 1, "First bumper did not light");
    assert.equal(
      Math.floor((await advance(15, "w")) / 100000000),
      1,
      "Duplicate contact scored",
    );
  } else if (name === "shoal") {
    assert.equal(initial, 4800);
    await advance(16);
    const swimming = await pixels();
    assert.ok(
      base.filter((v, k) => Math.abs(v - swimming[k]) > 8).length > 500,
      "static rig",
    );
    assert.ok((await advance(12, "d")) > initial);
    await reset();
    assert.ok((await advance(8, "w")) > initial);
  } else {
    assert.equal(initial, 110);
    assert.ok((await advance(8, "w")) > initial);
    await reset();
    assert.ok((await advance(8, "s")) < initial);
    await reset();
    assert.ok((await advance(8, "a")) > 60000);
    await reset();
    const turn = await advance(8, "d");
    assert.ok(turn > initial && turn < 60000);
  }
  await reset();
  await advance(1, "c");
  const changedMode = await advance(8);
  if (name === "silk") assert.equal(Math.floor(changedMode / 100000), 1);
  const changed = await pixels();
  let count = 0;
  for (let i = 0; i < base.length; i += 3)
    if (Math.abs(base[i + 1] - changed[i + 1]) > 5) count++;
  assert.ok(count > 250, "No visible response in the 3D viewport");
  const frozen = await advance(1, "p");
  assert.equal(await advance(8, "w"), frozen);
  await reset();
  await game.close();
  assert.deepEqual(errors, []);
  console.log(
    name,
    "movement, mode, pause and reset passed",
    count,
    "changed pixels",
  );
}

try {
  const names =
    process.argv.length > 2
      ? process.argv.slice(2)
      : ["kinetic", "silk", "shoal"];
  for (const name of names) {
    assert.ok(["kinetic", "silk", "shoal"].includes(name));
    await matchNative(name);
    await play(name);
  }
} finally {
  await browser.close();
}
