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
  await p.goto("http://127.0.0.1:" + server.address().port + "/roina/");
  await p.waitForSelector("#strip .card");
  assert.equal(await p.locator("#tiles button").count(), 20);
  assert.equal(await p.locator("#third-party-notices").count(), 1);
  await p.click("#play");
  await p.waitForSelector("#hud[data-world=dune]");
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
  console.log("BlockCraft on subpath:", metrics.split("\n").slice(-2));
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
