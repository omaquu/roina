// The exported WASM client drives prediction. The server alone can award tags.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
const errors = [];
try {
  const pages = [];
  for (const width of [704, 360]) {
    const page = await browser.newPage({ viewport: { width, height: 610 } });
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(pathToFileURL("dist-web/squad.html").href + "?qa");
    await page.waitForFunction(() => window.roina?.frames >= 2);
    assert.equal(await page.evaluate(() => roina.net(322)), -1);
    await page.click("#netplay summary");
    assert.equal(await page.isVisible("#net-host"), false);
    await page.click("#net-connect");
    await page.waitForFunction((id) => roina.net(322) === id && roina.net(1) > 0, pages.length);
    pages.push(page);
  }
  const [pilot, other] = pages;
  await pilot.waitForFunction(() => roina.net(5) > 0);
  await other.waitForFunction(() => roina.net(5) > 0);
  await pilot.keyboard.down("d");
  await pilot.waitForFunction(() => roina.net(323) > 110 && roina.net(324) > 6);
  await pilot.keyboard.up("d");
  await other.waitForFunction(() => roina.net(3) > 110);
  await pilot.click("#netplay summary");
  await pilot.click("#net-leave");
  await pilot.waitForFunction(() => roina.net(322) === -1);
  await other.waitForFunction(() => roina.net(2) === 0);
  assert.deepEqual(errors, []);
  console.log("Squad browser clients tagged, moved and disconnected.");
} finally {
  await browser.close();
}
