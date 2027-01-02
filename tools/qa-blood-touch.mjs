// Exercise the real offline packages. The QA port only reads the running Blood
// simulation. CDP supplies actual multi-pointer input in Chromium.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

const browser = await chromium.launch({
  args: ["--enable-unsafe-swiftshader"],
});
const errors = [];
const portrait = { width: 320, height: 568 };
const landscape = { width: 568, height: 320 };
const codes = [
  "KeyW",
  "KeyA",
  "KeyS",
  "KeyD",
  "KeyC",
  "KeyP",
  "KeyR",
  "Escape",
];

async function open(id, viewport, touch = true, query = "") {
  const page = await browser.newPage({
    offline: true,
    viewport,
    hasTouch: touch,
    deviceScaleFactor: touch ? 2 : 1,
    isMobile: touch,
  });
  const url = pathToFileURL("dist-web/" + id + ".html").href + "?qa" + query;
  page.setDefaultTimeout(30000);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (r.url() !== url && !/^(data:|blob:)/.test(r.url()))
      errors.push(r.url());
  });
  await page.goto(url);
  await ready(page);
  return page;
}

async function ready(page) {
  await page.waitForFunction(
    () => window.roina?.frames >= 2 || document.body.dataset.state === "error",
  );
  assert.equal(
    await page.getAttribute("body", "data-state"),
    "running",
    await page.textContent("#status"),
  );
  assert.deepEqual(errors, []);
}

const metric = (page) => page.evaluate(() => roina.metric());

async function frames(page, count = 3) {
  const target = await page.evaluate((n) => roina.frames + n, count);
  await page.waitForFunction((n) => roina.frames >= n, target);
}

const button = (page, code) =>
  page.locator('#touch button[data-code="' + code + '"]');

async function layout(page) {
  const { width, height } = page.viewportSize();
  const canvas = await page.locator("#screen").boundingBox();
  assert.ok(canvas.height > 0 && canvas.width > 0);
  const target = page.locator("#touch button");
  const boxes = await target.evaluateAll((buttons) =>
    buttons.map((b) => {
      const { x, y, width, height } = b.getBoundingClientRect();
      const hit = document.elementFromPoint(x + width / 2, y + height / 2);
      return {
        code: b.dataset.code || b.id,
        x,
        y,
        width,
        height,
        usable: b.contains(hit),
      };
    }),
  );
  assert.deepEqual(
    boxes.map((b) => b.code).sort(),
    [...codes, "quality"].sort(),
  );
  for (const { code, x, y, width: w, height: h, usable } of boxes) {
    assert.ok(w >= 44 && h >= 44, code + " target too small");
    assert.ok(
      x >= 0 && y >= 0 && x + w <= width && y + h <= height,
      code + " outside " + width + "x" + height,
    );
    assert.ok(usable, code + " obstructed");
    assert.ok(y >= canvas.y + canvas.height, code + " covers the game");
  }
}

async function fingers(page) {
  const session = await page.context().newCDPSession(page);
  const send = (type, touchPoints) =>
    session.send("Input.dispatchTouchEvent", { type, touchPoints });
  return {
    async down(...keys) {
      const points = [];
      for (const code of keys) {
        const { x, y, width, height } = await button(page, code).boundingBox();
        points.push({
          id: points.length + 1,
          x: x + width / 2,
          y: y + height / 2,
        });
      }
      await send("touchStart", points);
    },
    up: () => send("touchEnd", []),
    cancel: () => send("touchCancel", []),
  };
}

async function exerciseRelay() {
  const page = await open("relay", portrait);
  await layout(page);
  const hand = await fingers(page);
  const tap = (code) => button(page, code).tap();
  const start = await metric(page);

  await tap("KeyP");
  await frames(page);
  const view = () => page.locator("#screen").screenshot();
  const paused = await view();
  await tap("KeyC");
  await frames(page);
  assert.ok(!(await view()).equals(paused), "camera tap did not change view");
  await hand.down("KeyW");
  await frames(page);
  await hand.up();
  assert.equal(await metric(page), start, "paused game moved");
  await tap("KeyP");
  await frames(page);

  // The straight path passes the first gate. Steering while accelerating misses
  // it and stops progress just short of the gate. Both contacts must reach Blood.
  await hand.down("KeyW", "KeyD");
  await page.waitForFunction(() => roina.metric() >= 6);
  await frames(page, 5);
  assert.ok((await metric(page)) < 7, "second finger did not steer");
  await hand.cancel();
  await tap("KeyR");
  await frames(page, 5);
  assert.equal(await metric(page), start, "cancel left a held direction");

  // A held keyboard key survives a matching touch that starts and ends.
  await page.keyboard.down("w");
  await hand.down("KeyW");
  await hand.up();
  await page.keyboard.press("r");
  await frames(page, 5);
  assert.ok(
    (await metric(page)) > start,
    "touch release erased keyboard input",
  );
  await page.keyboard.up("w");
  await frames(page);
  await tap("KeyR");
  await frames(page);
  assert.equal(await metric(page), start, "released finger still moving");

  await hand.down("KeyW");
  await page.waitForFunction(() => roina.metric() > 0);
  await page.setViewportSize(landscape);
  await frames(page);
  await page.keyboard.press("r");
  await frames(page, 5);
  assert.equal(await metric(page), start, "rotation left a held direction");
  await hand.cancel();
  await frames(page);
  await layout(page);
  await hand.down("KeyW");
  await page.waitForFunction(() => roina.metric() > 7);
  await hand.up();
  await frames(page);
  const position = await metric(page);
  const width = () => page.locator("#screen").evaluate((c) => c.width);
  assert.equal(await width(), landscape.width);
  await page.tap("#quality");
  await frames(page);
  assert.equal(await width(), landscape.width * 2);
  assert.equal(await metric(page), position, "HD changed game progress");
  await page.tap("#quality");
  await frames(page);
  assert.equal(await width(), landscape.width);
  assert.equal(await metric(page), position, "Eco changed game progress");
  await tap("KeyR");
  await frames(page);
  assert.equal(await metric(page), start);

  await hand.down("KeyW");
  await page.waitForFunction(() => roina.metric() > 0);
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await frames(page);
  await page.keyboard.press("r");
  await frames(page, 5);
  assert.equal(await metric(page), start, "lost focus left a held direction");
  await hand.up();

  // Hold through scene teardown. A compatibility click can hit controls
  // in the stopped menu after the original exit button disappears.
  const playingURL = page.url();
  await page.evaluate(() => {
    window.exitClicks = 0;
    document.addEventListener("click", () => window.exitClicks++, {
      capture: true,
    });
  });
  await hand.down("Escape");
  await page.waitForSelector('body[data-state="stopped"] #restart');
  await hand.up();
  await page.evaluate(() => new Promise(requestAnimationFrame));
  assert.equal(await page.evaluate(() => window.exitClicks), 0, "ghost click");
  assert.equal(page.url(), playingURL, "touch release activated a menu link");
  assert.equal(await page.locator("#touch button:visible").count(), 0);
  await page.tap("#restart");
  await ready(page);
  await layout(page);
  assert.equal(await metric(page), start);
  await hand.down("KeyW");
  await page.waitForFunction(() => roina.metric() > 0);
  await hand.up();

  // At tablet sizes both quality modes should hit their pixel budgets.
  await page.setViewportSize({ width: 1366, height: 850 });
  for (const budget of [921600, 2073600]) {
    if (budget === 2073600) await page.tap("#quality");
    await frames(page);
    const pixels = await page
      .locator("#screen")
      .evaluate((c) => c.width * c.height);
    assert.ok(
      Math.abs(pixels - budget) < 2000,
      "incorrect rounded pixel budget " + pixels,
    );
  }
  await page.close();
}

try {
  const desktop = await open("relay", landscape, false);
  assert.equal(await desktop.locator("#touch button:visible").count(), 0);
  await desktop.keyboard.down("w");
  await desktop.waitForFunction(() => roina.metric() > 0);
  await desktop.keyboard.up("w");
  await desktop.close();
  const forced = await open(
    "relay",
    { width: 529, height: 340 },
    false,
    "&touch=1",
  );
  await layout(forced);
  await forced.setViewportSize({ width: 530, height: 340 });
  await frames(forced);
  await layout(forced);
  await forced.close();

  for (const query of ["&touch=0", "&touch=1&benchmark"]) {
    const hidden = await open("relay", landscape, true, query);
    assert.equal(
      await hidden.locator("#touch button:visible").count(),
      0,
      query,
    );
    await hidden.close();
  }
  await exerciseRelay();

  const sund = await open("sund", { width: 844, height: 390 });
  await layout(sund);
  const boat = await fingers(sund);
  await boat.down("KeyW");
  await sund.waitForFunction(() => roina.metric() > 0);
  await boat.up();
  await sund.close();
  assert.deepEqual(errors, []);
  console.log(
    "Offline touch passed · Relay and Sund · two fingers, cancel, blur, pause, reset, rotate, restart, Eco/HD and keyboard",
  );
} finally {
  await browser.close();
}
