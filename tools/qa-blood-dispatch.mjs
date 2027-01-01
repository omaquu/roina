// Run after qa-blood-dispatch.py. Both tapes use real browser workers and
// the same packaged renderer offline. No fake timers or generated results.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

const browser = await chromium.launch({
  args: ["--enable-unsafe-swiftshader"],
});
async function run(tape, game, workers, replay = false, cores = 4) {
  const page = await browser.newPage({
    offline: true,
    viewport: { width: 400, height: 240 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (req) => {
    if (!/^(blob:|file:|data:)/.test(req.url())) errors.push(req.url());
  });
  try {
    await page.addInitScript(
      ({ allowed, cores }) => {
        Object.defineProperty(navigator, "hardwareConcurrency", {
          value: cores,
        });
        if (!allowed) window.Worker = undefined;
      },
      { allowed: workers, cores },
    );
    const dir = tape === "standard" ? "" : "checks/dispatch/";
    const url = pathToFileURL(dir + "dist-web/" + game + ".html").href;
    await page.goto(url + (replay ? "?replay" : "?benchmark"));
    await page.waitForFunction(
      () => ["complete", "error"].includes(document.body.dataset.state),
      null,
      { timeout: 120000 },
    );
    assert.equal(
      await page.getAttribute("body", "data-state"),
      "complete",
      await page.textContent("#status"),
    );
    assert.deepEqual(errors, []);
    const rows = await page.evaluate(() => roinaProfile.rows);
    const result = rows.at(-1);
    assert.equal(result.type, "result");
    assert.equal(result.terrain_missing, 0);
    if (replay) {
      assert.equal(rows.length, 1);
    } else {
      const mode = cores === 1 ? "single" : workers ? "workers" : "blocked";
      const label = [tape, game, "web", mode].join("-");
      const frames = rows.filter((r) => r.type === "frame");
      assert.equal(frames.length, 96);
      assert.equal(
        frames.some((r) => r.backend === "web"),
        workers && cores > 1,
      );
      if (cores === 1) assert.ok(frames.every((r) => r.stream.inflight === 0));
      assert.equal(frames.at(-1).stream.digest, result.terrain_digest);
      await writeFile(
        "checks/profiles/dispatch-" + label + ".jsonl",
        rows.map((r) => JSON.stringify(r)).join("\n") + "\n",
      );
      console.log(label, result.terrain_digest, rows.at(-2));
    }
    return result;
  } finally {
    await page.close();
  }
}

try {
  await mkdir("checks/profiles", { recursive: true });
  for (const tape of ["standard", "stress"]) {
    let reference;
    for (const game of ["probe", "probe-adaptive"]) {
      for (const enabled of [false, true]) {
        const result = await run(tape, game, enabled);
        reference ??= result;
        assert.deepEqual(result, reference);
        if (game === "probe-adaptive" && tape === "standard")
          assert.deepEqual(await run(tape, game, enabled, true), reference);
      }
    }
    assert.deepEqual(
      await run(tape, "probe-adaptive", true, false, 1),
      reference,
    );
  }
} finally {
  await browser.close();
}
