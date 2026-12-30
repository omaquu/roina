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
const software =
  process.platform !== "win32" || process.argv.includes("--software");
const browser = await chromium.launch(
  !software
    ? { channel: "chromium", args: ["--enable-gpu", "--use-angle=d3d11"] }
    : { args: ["--enable-unsafe-swiftshader"] },
);
try {
  const cases = ["4", "1", "js", "0", "blocked", "crash", "empty"];
  for (const [mode, refill] of cases.flatMap((mode) => [
    [mode, false],
    [mode, true],
  ])) {
    // A single lane needs at least 52 render ticks (twice per case). Keep the
    // client and the 14-case matrix intact; reduce only software pixel cost.
    const p = await browser.newPage({
      offline: true,
      viewport: software
        ? { width: 320, height: 200 }
        : { width: 576, height: 360 },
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
    await p.addInitScript(() =>
      Object.defineProperty(Element.prototype, "requestPointerLock", {
        value: undefined,
        writable: false,
      }),
    );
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
        "?qa&game=block&lab=0&jobs=" +
        (mode === "js" ? "4&kernel=js" : mode) +
        (refill ? "&refill=1" : ""),
    );
    await p.waitForFunction(() => window.roina?.game.tiles?.size === 61, null, {
      timeout: 60000,
    });
    const info = await p.evaluate(() => {
      if (
        roina.lab ||
        roina.canvas.requestPointerLock ||
        !roina.renderer.info.render.triangles
      )
        throw Error(
          "Expected the full game viewport without instruments or cursor capture",
        );
      return roina.game.jobStats;
    });
    console.log(mode, refill ? "candidate" : "control", JSON.stringify(info));
    assert.ok(info, "no terrain job diagnostics");
    assert.equal(info.policy, healthy ? (refill ? "refill" : "draw") : "sync");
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
      const credit = await p.evaluate(
        () => roina.game.jobs.refill?.stats ?? null,
      );
      if (refill) {
        assert.equal(credit.issued, 52);
        assert.ok(credit.refilled > 0 && credit.highWater <= 2 * info.workers);
      } else assert.equal(credit, null);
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
    if (refill && healthy) {
      // Move, pause and exit before a single worker can deliver its reply.
      // Capture the original instances' close signals before the switch.
      const signal = AbortSignal.timeout(60000);
      const closed = Promise.all(
        p.workers().map((w) => once(w, "close", { signal })),
      );
      const pending = await p.evaluate(() => {
        const g = roina.game;
        g.s.x += 36;
        g.stream();
        const outstanding = g.pool.pending.size;
        roina.pause(true);
        document.querySelector("#back").click();
        if (g.pool.pending.size || g.pool.lanes.length)
          throw Error("Pool survived hub return");
        return outstanding;
      });
      assert.equal(pending, info.workers);
      await closed;
    } else await switchAndClose(p, "#homeBtn");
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
