import { chromium } from "playwright";
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
const html = "dist/index.html";
const hash = () =>
  createHash("sha256").update(readFileSync(html)).digest("hex");
const sha = hash();
const browser = await chromium.launch(
  process.platform === "win32" && !process.argv.includes("--software")
    ? { channel: "chromium", args: ["--enable-gpu", "--use-angle=d3d11"] }
    : { args: ["--enable-unsafe-swiftshader"] },
);
try {
  for (const mode of ["4", "1", "js", "0", "blocked", "crash", "empty"]) {
    // A single lane needs at least 52 render ticks. Software rasterization on
    // shared CI is not a speed test; keep all paths and all tile assertions.
    const p = await browser.newPage({
      offline: true,
      viewport: { width: 720, height: 450 },
    });
    p.setDefaultTimeout(60000);
    const errors = [];
    p.on("pageerror", (e) => errors.push(String(e)));
    p.on("request", (r) => {
      if (/^https?:/.test(r.url())) errors.push(r.url());
    });
    p.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    if (mode === "blocked")
      await p.addInitScript(() => {
        window.Worker = undefined;
      });
    if (mode === "empty")
      await p.addInitScript(() => {
        // Corrupt the first real reply before it reaches the pool.
        window.Worker = class extends Worker {
          constructor(...args) {
            super(...args);
            this.addEventListener(
              "message",
              ({ data }) => {
                delete data.packet;
                window.sawEmpty = true;
              },
              { once: true },
            );
          }
        };
      });
    if (mode === "crash")
      await p.addInitScript(() => {
        window.Worker = class extends Worker {
          postMessage() {
            throw Error("test failure");
          }
        };
      });
    await p.goto(
      pathToFileURL(html).href +
        "?qa&game=block&jobs=" +
        (mode === "js" ? "4&kernel=js" : mode),
    );
    await p.waitForFunction(() => window.roina?.game.tiles?.size === 61, null, {
      timeout: 60000,
    });
    const info = await p.evaluate(() => roina.game.jobStats);
    console.log(mode, info);
    assert.ok(info, "no terrain job diagnostics");
    if (["4", "1", "js"].includes(mode)) {
      await p.keyboard.press("Backquote");
      await p.waitForFunction(
        () => document.querySelector("#metrics").textContent.includes("chunks"),
        null,
        { timeout: 10000 },
      );
      assert.ok(
        (await p.locator("#metrics").textContent()).includes(
          mode === "js" ? "JS" : "Blood",
        ),
      );
      await p.keyboard.press("Backquote");
      assert.equal(info.workers, mode === "js" ? 4 : +mode);
      assert.equal(info.accepted, 52);
      assert.equal(info.failed, false);
      // Force a new streaming region, then change revision before the event loop can deliver a result.
      await p.evaluate(() => {
        const g = roina.game;
        g.s.x += 36;
        g.stream();
        g.s.edits["84,0"] = { 42: 9 };
        g.s.revision++;
        g.s.dirty.push([84, 0]);
        g.stream();
      });
      await p.waitForFunction(
        () => roina.game.tiles.size === 61 && roina.game.jobStats.stale > 0,
      );
      assert.ok(
        await p.evaluate(() => {
          const g = roina.game.tiles.get("7,0").obj.geometry;
          return (
            g.attributes.tile.array.includes(9) && g.boundingSphere.radius > 0
          );
        }),
      );
    } else {
      assert.equal(info.workers, 0);
      assert.equal(info.accepted, 0);
      assert.equal(info.failed, mode !== "0");
      if (mode === "empty") assert.ok(await p.evaluate(() => window.sawEmpty));
    }
    await p.keyboard.press("p");
    await p.click("#retry");
    await p.click("#homeBtn");
    await p.waitForFunction(() => roina.atHub);
    await p.waitForTimeout(100);
    assert.equal(p.workers().length, 0);
    assert.deepEqual(errors, []);
    await p.close();
  }
  assert.equal(hash(), sha);
  console.log("offline job QA passed", sha);
} finally {
  await browser.close();
}
