// Compare the native crowd replay with the offline HTML build, then play.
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

  const crowd = (rows) => rows.filter((r) => r.type === "crowd");
  const a = crowd(native);
  const draws = frames(native);
  const b = crowd(web);
  assert.equal(a.length, 96);
  assert.equal(b.length, a.length);
  for (const [i, row] of a.entries()) {
    const { npc_x: x, ...counts } = row;
    const { npc_x: wx, ...wc } = b[i];
    assert.deepEqual(wc, counts, "crowd frame " + i);
    // ID 2015 follows lane 31 west. No wrap occurs during this replay.
    assert.ok(Math.abs(x - (-699 - 16 * row.tick) * 0.001) < 1e-8);
    assert.ok(Math.abs(wx - x) < 1e-8);
    assert.ok(
      row.visible > 0 &&
        row.visible <= row.hits &&
        row.hits <= row.tested &&
        row.tested < 4096,
    );
    assert.ok(
      row.uploads <= row.lanes && row.lanes > 0 && row.lanes < row.visible,
    );
    assert.equal(draws[i][1], row.lanes + 3);
  }
  assert.ok(
    a.some((row, i) => i > 0 && row.tick > a[i - 1].tick && row.uploads === 0),
    "Every moving lane restaged",
  );
  assert.ok(a.some((row) => row.score > 0));
  assert.equal(web.at(-1).type, "result");
  assert.deepEqual(web.at(-1), native.at(-1));
  console.log("96 matching crowd frames", web.at(-1));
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
  await pixels("checks/" + name + ".png");
  const reset = async () => {
    await advance(1, "r");
    assert.equal(await advance(2), initial);
  };

  assert.equal(initial, 12000060000);
  assert.ok((await advance(6, "d")) > initial);
  await reset();
  assert.ok((await advance(6, "a")) < initial);
  await reset();
  assert.ok((await advance(6, "s")) > initial);
  await reset();
  assert.equal(Math.floor((await advance(12, "w")) / 1e11), 1);
  await reset();
  // Freeze NPC motion so the camera alone can explain viewport changes.
  const frozen = await advance(1, "p");
  const base = await pixels();
  assert.equal(await advance(8, "w"), frozen);
  assert.deepEqual(await pixels(), base);
  let previous = base;
  let count = 0;
  for (let view = 1; view <= 3; view++) {
    await advance(1, "c");
    assert.equal(await advance(1), frozen);
    const changed = await pixels();
    let delta = 0;
    for (let i = 0; i < base.length; i += 3)
      if (Math.abs(previous[i + 1] - changed[i + 1]) > 5) delta++;
    assert.ok(delta > 10000, "No visible camera change at step " + view);
    count += delta;
    previous = changed;
  }
  assert.deepEqual(previous, base);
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
  await matchNative("crowd");
  await play("crowd");
} finally {
  await browser.close();
}
