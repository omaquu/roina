import { chromium } from "playwright";
import assert from "node:assert/strict";
import { once } from "node:events";
import { pathToFileURL } from "node:url";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { verifyTerrain, readTerrain } from "./stream/terrain.mjs";
import { staleWitness } from "./stream/stale.mjs";
import { installWorkerAudit } from "./stream/workers.mjs";
import { checkLanes } from "./stream/integrity.mjs";
const html = "dist/index.html";
const hash = () =>
  createHash("sha256").update(readFileSync(html)).digest("hex");
const sha = hash();
// Listen before switching. A replacement pool can have the same size without
// being the same workers; a fixed sleep can't prove which ones went away.
async function switchAndClose(page, button) {
  const signal = AbortSignal.timeout(60000);
  const closed = page.workers().map((w) => once(w, "close", { signal }));
  await Promise.all([...closed, page.click(button)]);
}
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
    const healthy = ["4", "1", "js"].includes(mode);
    if (healthy) await p.addInitScript(installWorkerAudit);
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
    const pristine = verifyTerrain(await p.evaluate(readTerrain), {});
    if (healthy) {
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
      const before = await p.evaluate(() => window.__streamWorkers());
      // Separate fault probe, never used to time the fixed-input traversal.
      const witness = await p.evaluate(staleWitness);
      assert.equal(
        witness.rejected,
        true,
        `Stale reply committed: ${JSON.stringify(witness)}`,
      );
      await p.waitForFunction(
        () => roina.game.tiles.size === 61 && !roina.game.pool.pending.size,
      );
      const { audit, stats } = await p.evaluate(() => ({
        audit: window.__streamWorkers(),
        stats: roina.game.jobStats,
      }));
      const lanes = checkLanes(
        { width: info.workers, kernel: mode === "js" ? "JS" : "Blood" },
        before,
        audit,
        info,
        stats,
      );
      assert.ok(lanes.stale > 0);
      verifyTerrain(await p.evaluate(readTerrain), witness.edits);
      assert.ok(
        await p.evaluate((key) => {
          const { obj } = roina.game.tiles.get(key);
          const { boundingSphere, attributes } = obj.geometry;
          return (
            obj.parent === roina.game.scene &&
            obj.visible &&
            attributes.tile.array.includes(9) &&
            Number.isFinite(boundingSphere?.radius) &&
            boundingSphere.radius > 0
          );
        }, witness.key),
        `Replacement did not reach the scene: ${witness.key}`,
      );
      console.log(
        "Rejected stale job",
        witness.id,
        "and verified replacement at",
        witness.key,
      );
    } else {
      assert.equal(info.workers, 0);
      assert.equal(info.accepted, 0);
      assert.equal(info.failed, mode !== "0");
      if (mode === "empty") assert.ok(await p.evaluate(() => window.sawEmpty));
    }
    await p.keyboard.press("p");
    await switchAndClose(p, "#retry");
    await p.waitForFunction(
      () =>
        !roina.paused &&
        roina.game.tiles.size === 61 &&
        !roina.game.pool.pending.size,
    );
    assert.deepEqual(await p.evaluate(() => roina.game.jobStats), info);
    assert.equal(verifyTerrain(await p.evaluate(readTerrain), {}), pristine);
    assert.equal(p.workers().length, info.workers);
    await switchAndClose(p, "#homeBtn");
    await p.waitForFunction(() => roina.atHub && roina.game.meta.id === "hub");
    assert.equal(p.workers().length, 0);
    if (healthy) {
      const audit = await p.evaluate(() => window.__streamWorkers());
      assert.equal(audit.failed, 0);
      assert.equal(audit.live, 0);
      assert.equal(audit.created, 2 * info.workers);
      assert.equal(audit.terminated, audit.created);
    }
    assert.deepEqual(errors, []);
    await p.close();
  }
  assert.equal(hash(), sha);
  console.log("offline job QA passed", sha);
} finally {
  await browser.close();
}
