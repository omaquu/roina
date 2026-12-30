import { chromium } from "playwright";
import http from "node:http";
import { createReadStream } from "node:fs";
import assert from "node:assert/strict";
const paths = [];
const server = http.createServer((req, res) => {
  paths.push(req.url);
  if (req.url === "/roina/") {
    res.setHeader("content-type", "text/html");
    createReadStream("dist/index.html").pipe(res);
  } else {
    res.writeHead(404);
    res.end();
  }
});
await new Promise((r) => server.listen(0, "127.0.0.1", r));
const b = await chromium.launch(
  process.platform === "win32"
    ? { channel: "chromium", args: ["--enable-gpu", "--use-angle=d3d11"] }
    : { args: ["--enable-unsafe-swiftshader"] },
);
try {
  const p = await b.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.addInitScript(() =>
    Object.defineProperty(Element.prototype, "requestPointerLock", {
      value: undefined,
      writable: false,
    }),
  );
  await p.goto("http://127.0.0.1:" + server.address().port + "/roina/");
  await p.waitForSelector("#strip .card");
  assert.equal(await p.locator("#tiles button").count(), 20);
  assert.equal(await p.locator("#tiles button small").count(), 20);
  assert.equal(await p.locator("#third-party-notices").count(), 1);
  await p.click("#play");
  await p.waitForSelector("#hud[data-world=dune]");
  await p.waitForSelector("#sandTools");
  await p.keyboard.down("w");
  try {
    await p
      .locator("#trialValue")
      .filter({ hasText: "SHIFT" })
      .waitFor({ timeout: 90000 });
    await p.keyboard.down("Shift");
    await p.waitForSelector('#bench[data-state="passed"]', { timeout: 90000 });
  } finally {
    await p.keyboard.up("Shift");
    await p.keyboard.up("w");
  }
  await p.keyboard.press("Backquote");
  const sand = p.locator("#metrics").filter({ hasText: "Sand: Blood" });
  await sand.waitFor();
  const line = await sand.textContent();
  const m = /Sand: Blood · (\d+)\/(\d+) Blood\n(\d+) imprints/.exec(line);
  assert.ok(m && +m[1] > 18 && m[1] === m[2] && +m[3] >= 18, line);
  const v = /Slide: Blood · (\d+)\/(\d+) Blood/.exec(line);
  assert.ok(v && +v[1] >= 120 && v[1] === v[2], line);
  console.log("Sand on subpath:", line.split("\n").slice(-3));
  await p.keyboard.press("Backquote");
  await p.click("#homeBtn");
  await p.keyboard.press("Backquote");
  // No ?qa state or cross-origin isolation: exercise the shipped workers from
  // the same nested URL a static Pages host would serve.
  await p.selectOption("#travel", "block");
  await p
    .locator("#metrics")
    .filter({ hasText: "52 chunks" })
    .waitFor({ timeout: 60000 });
  const metrics = await p.locator("#metrics").textContent();
  const width = await p.evaluate(() => {
    if (window.roina || window.crossOriginIsolated)
      throw Error("Expected a normal static page");
    return Math.max(1, Math.min(4, (navigator.hardwareConcurrency || 2) - 1));
  });
  assert.ok(metrics.includes(`Blood · ${width} workers`));
  assert.ok(metrics.endsWith("52 chunks · 0 stale"));
  assert.equal(p.workers().length, width);
  const pace = p.locator("#pace").filter({ hasText: "Pacing: Blood" });
  await pace.waitFor({ timeout: 60000 });
  assert.match(await pace.textContent(), /Pacing: Blood · n=[1-9]\d*/);
  console.log("BlockCraft on subpath:", metrics.split("\n").slice(-2));
  await p.selectOption("#travel", "iron");
  const sight = p.locator("#metrics").filter({ hasText: "Sight: Blood" });
  await sight.waitFor({ timeout: 60000 });
  const text = await sight.textContent();
  const step =
    /Sight: Blood · (\d+)\/(\d+) Blood\n(\d+) visible · (\d+) explored/.exec(
      text,
    );
  assert.ok(step && Number(step[1]) > 0 && step[1] === step[2], text);
  assert.ok(Number(step[3]) > 0 && Number(step[4]) >= Number(step[3]), text);
  console.log("Iron on subpath:", text.split("\n").slice(-2));
  await p.selectOption("#travel", "frontier");
  await p.keyboard.press("Backquote");
  await p.keyboard.press("v");
  await p.waitForTimeout(500);
  console.log(
    "Frontier after V:",
    (await p.locator("#hud").innerText()).slice(0, 200),
  );
  if (!process.argv.includes("--memory"))
    await p.screenshot({ path: "checks/outlaw.png" });
  assert.deepEqual(paths, ["/roina/"]);
  assert.deepEqual(errors, []);
  console.log("Pages subpath OK:", paths);
} finally {
  await b.close();
  server.close();
}
