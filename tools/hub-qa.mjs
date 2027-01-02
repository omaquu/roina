// Verify the exact distribution from disk and under the Pages project prefix.
import { chromium } from "playwright";
import { readFile, readdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { once } from "node:events";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";

const manifest = JSON.parse(await readFile("dist/manifest.json", "utf8"));
const clients = JSON.parse(await readFile("hub/catalog.json", "utf8"));
const expected = clients.map((g) => "games/" + g.id + ".html").sort();
assert.deepEqual(
  (await readdir("dist/games")).map((n) => "games/" + n).sort(),
  expected,
);
assert.deepEqual(manifest.files.map((g) => g.path).sort(), expected);
const allowed = new Set([
  "index.html",
  "gallery.css",
  "gallery.js",
  ...expected,
]);
for (const { id, path, sha256 } of manifest.files) {
  const game = await readFile("dist/" + path);
  assert.equal(createHash("sha256").update(game).digest("hex"), sha256);
  assert.ok(game.equals(await readFile("dist-web/" + id + ".html")));
  allowed.add("images/" + id + ".webp");
}
const server = createServer(async (req, res) => {
  const path = new URL(req.url, "http://localhost").pathname;
  const name = path === "/roina/" ? "index.html" : path.slice(7);
  if (!path.startsWith("/roina/") || !allowed.has(name))
    return res.writeHead(404).end();
  const type = {
    html: "text/html",
    js: "text/javascript",
    css: "text/css",
    webp: "image/webp",
  }[name.split(".").pop()];
  try {
    const data = await readFile("dist/" + name);
    res.writeHead(200, { "Content-Type": type }).end(data);
  } catch {
    res.writeHead(500).end();
  }
});
const browser = await chromium.launch({
  args: ["--enable-unsafe-swiftshader"],
});
const errors = [];
try {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port + "/roina/";
  const root = pathToFileURL("dist/index.html").href;
  for (const [url, width] of [
    [root, 390],
    [base, 1366],
  ]) {
    const p = await browser.newPage({
      offline: url === root,
      viewport: { width, height: 800 },
    });
    p.setDefaultTimeout(60000);
    p.on("pageerror", (e) => errors.push(String(e)));
    p.on("request", (r) => {
      if (
        !r.url().startsWith(new URL(".", url).href) &&
        !/^(blob|data):/.test(r.url())
      )
        errors.push(r.url());
    });
    p.on("response", (r) => {
      if (r.status() >= 400) errors.push(r.url());
    });
    await p.goto(url);
    const badge = p.locator(".version");
    assert.ok(await badge.isVisible(), "SDK version visible on mobile and desktop");
    assert.equal(await badge.textContent(), manifest.version);
    assert.ok(await badge.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return r.left >= 0 && r.right < document.querySelector("nav").getBoundingClientRect().left;
    }), "The release label fits before the navigation");
    const cards = p.locator("#gallery article");
    assert.equal(await cards.count(), clients.filter((g) => !g.parent).length);
    assert.deepEqual(
      await p
        .locator("#gallery a")
        .evaluateAll((links) =>
          links.map((a) => a.getAttribute("href")).sort(),
        ),
      expected,
    );
    assert.equal(
      await p.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
      true,
    );
    await p.evaluate(() =>
      Promise.all(
        Array.from(document.images, (img) => {
          img.loading = "eager";
          return img.decode();
        }),
      ),
    );
    const featured = await p.locator("#launch").getAttribute("href");
    await p.click("#next");
    assert.equal(featured, "games/city.html");
    assert.equal(await p.locator("#launch").getAttribute("href"), "games/squad.html");
    await p.click("#next");
    assert.equal(await p.locator("#launch").getAttribute("href"), "games/helio.html");
    await p.click("#prev");
    await p.click("#prev");
    assert.equal(await p.locator("#launch").getAttribute("href"), featured);
    await p.click("#language");
    assert.equal(await p.locator("html").getAttribute("lang"), "en");
    await p.click('#filters [data-category="audio"]');
    assert.equal(
      await cards.count(),
      clients.filter((g) => g.category === "audio" && !g.parent).length,
    );
    await p.fill("#search", "nonexistent-123");
    assert.equal(await cards.count(), 0);
    await p.click("#clear");
    await p.fill("#search", "quarry-hiz-control");
    assert.ok(
      await p.locator('a[href="games/quarry-hiz-control.html"]').isVisible(),
    );
    await p.fill("#search", "meshtree");
    assert.equal(await cards.count(), 1);
    const facets = clients.find((game) => game.id === "quarry-tree");
    assert.ok(await p.locator('a[href="games/quarry-tree.html"]').isVisible());
    const commands = await cards.locator(".commands").innerText();
    assert.ok(commands.includes(facets.controlsEn));
    assert.ok(commands.includes(facets.modules.join(", ")));
    await p.fill("#search", "ocean");
    assert.equal(await cards.first().getAttribute("data-id"), "sund");
    await p.click('#gallery a[href="games/sund.html"]');
    await p.waitForSelector('body[data-state="running"]');
    await p.keyboard.press("Escape");
    await p.waitForSelector('body[data-state="stopped"]');
    await p.goBack();
    await p.waitForSelector("#gallery article");
    if (url === base) assert.equal(await p.inputValue("#search"), "ocean");
    await p.close();
  }
  assert.deepEqual(errors, []);
  console.log(
    "Verified",
    expected.length,
    "standalone games, Finnish and English, mobile, desktop, search, filters, launch, exit and return",
  );
} finally {
  server.close();
  await browser.close();
}
