// Compare the packaged deterministic recording with timing on, off and with
// workers denied. Hash what actually reaches the upload boundary.
import assert from "node:assert/strict";
import { readFile, mkdir, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

const browser = await chromium.launch({
  args: ["--enable-unsafe-swiftshader"],
});
const bytes = { probe: 1744800, sand: 983040, echo: 0 };
async function run(game, mode) {
  const page = await browser.newPage({
    offline: true,
    viewport: { width: 400, height: 240 },
  });
  page.setDefaultTimeout(120000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (!/^(blob:|file:|data:)/.test(r.url())) errors.push(r.url());
  });
  const url = pathToFileURL("dist-web/" + game + ".html").href;
  await page.addInitScript(
    ({ game, mode }) => {
      Object.defineProperty(navigator, "hardwareConcurrency", { value: 6 });
      if (mode === "blocked") window.Worker = undefined;
      window.panelUploads = 0;
      WebAssembly.Instance = new Proxy(WebAssembly.Instance, {
        construct(target, args) {
          const env = args[1].env;
          const upload = env.roina_mesh;
          env.roina_mesh = (id, ptr, n) => {
            if (id === 255) {
              window.panelUploads++;
              const panel = new Float32Array(
                instance.exports.memory.buffer,
                ptr,
                n,
              );
              const { height } = document.querySelector("canvas");
              window.panel = {
                height,
                top: Math.round(((1 - panel[1]) * height) / 2),
                bottom: Math.round(((1 - panel[11]) * height) / 2),
              };
            }
            if (id === (game === "sand" ? 3 : 0)) {
              window.finalMesh = instance.exports.memory.buffer.slice(
                ptr,
                ptr + 4 * n,
              );
            }
            return upload(id, ptr, n);
          };
          const instance = Reflect.construct(target, args);
          return instance;
        },
      });
    },
    { game, mode },
  );
  try {
    if (mode === "live") {
      await page.goto(url + "?qa&profile");
      await page.waitForFunction(() => window.roina?.frames >= 4);
      assert.ok(await page.evaluate(() => panelUploads > 0));
      await page.keyboard.press("r");
      await page.waitForFunction(() =>
        roinaProfile.rows.some(
          (r) => r.type === "frame" && r.ticks === 0 && r.frame > 1,
        ),
      );
      for (const [width, height, readings] of [
        [900, 600, 128],
        [1920, 1080, 192],
      ]) {
        await page.setViewportSize({ width, height });
        await page.waitForFunction((h) => window.panel?.height === h, height);
        const { top, bottom } = await page.evaluate(() => window.panel);
        assert.ok(top >= readings && bottom < height / 2);
      }
      await page.screenshot({ path: "checks/profile-" + game + ".png" });
      await page.keyboard.press("Escape");
      await page.waitForSelector('body[data-state="stopped"] #save');
      const rows = await page.evaluate(() => roinaProfile.rows);
      const frames = rows.filter((r) => r.type === "frame");
      assert.deepEqual(
        frames.map((r) => r.frame),
        frames.map((_, i) => i + 1),
      );
      assert.ok(frames.some((r) => r.ticks === 0 && r.frame > 1));
      assert.equal(rows.at(-1).type, "summary");
      const [download] = await Promise.all([
        page.waitForEvent("download"),
        page.click("#save"),
      ]);
      const json = await readFile(await download.path(), "utf8");
      assert.deepEqual(
        json
          .trim()
          .split("\n")
          .map((line) => JSON.parse(line)),
        rows,
      );
      assert.equal(download.suggestedFilename(), "roina-profile.jsonl");
      await page.click("#restart");
      await page.waitForFunction(() => window.roina?.frames >= 1);
      assert.equal(
        await page.evaluate(
          () => roinaProfile.rows.filter((r) => r.type === "startup").length,
        ),
        1,
      );
      await page.keyboard.press("Escape");
      await page.click("#normal");
      await page.waitForSelector('body[data-state="running"]');
      assert.equal(
        await page.evaluate(() => typeof window.roinaProfile),
        "undefined",
      );
      assert.deepEqual(errors, []);
      return;
    }
    await page.goto(url + (mode === "plain" ? "?replay" : "?profile&replay"));
    await page.waitForFunction(() =>
      ["complete", "error"].includes(document.body.dataset.state),
    );
    assert.equal(
      await page.getAttribute("body", "data-state"),
      "complete",
      await page.textContent("#status"),
    );
    const { rows, mesh, panels } = await page.evaluate(async () => ({
      rows: roinaProfile.rows,
      panels: panelUploads,
      mesh: Array.from(
        new Uint8Array(await crypto.subtle.digest("SHA-256", finalMesh)),
      ),
    }));
    assert.equal(panels, 0);
    assert.deepEqual(errors, []);
    const deadline = Date.now() + 5000;
    while (page.workers().length && Date.now() < deadline)
      await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(page.workers().length, 0);
    if (mode !== "plain")
      await writeFile(
        "checks/profiles/web-" + game + "-" + mode + ".jsonl",
        rows.map((r) => JSON.stringify(r)).join("\n") + "\n",
      );
    const result = rows.pop();
    assert.equal(result.type, "result");
    assert.equal(result.ticks, 90);
    assert.equal(result.paused, 1);
    assert.equal(result.view, 1);
    if (game === "probe") {
      assert.equal(result.terrain_missing, 0);
      assert.ok(Number.isInteger(result.terrain_digest));
    }
    if (mode === "plain") {
      assert.equal(rows.length, 0);
    } else {
      const first = rows.shift(),
        summary = rows.pop();
      assert.equal(first.type, "startup");
      assert.equal(first.frame, 0);
      assert.equal(summary.type, "summary");
      assert.equal(summary.frames, 96);
      assert.equal(summary.peak_buffered_bytes, bytes[game]);
      assert.equal(rows.length, 96);
      const ordered = rows.map((r) => r.total_us).sort((a, b) => a - b);
      for (const q of [50, 95, 99])
        assert.equal(
          summary["p" + q + "_us"],
          ordered[Math.ceil(q * 0.96) - 1],
        );
      let batches = 0;
      for (const [i, r] of [first, ...rows].entries()) {
        assert.equal(r.frame, i);
        assert.equal(r.pool_width, 1);
        assert.equal(typeof r.gpu_timer, "boolean");
        if (r.gpu_us == null) assert.equal(r.gpu_frame, null);
        else
          assert.ok(
            r.gpu_timer && r.gpu_frame > 0 && r.gpu_frame < i && r.gpu_us >= 0,
          );
        if (r.backend === "web") {
          batches++;
          if (game === "probe" && i) {
            assert.equal(r.lanes, r.jobs);
            assert.ok(r.jobs >= 2 && r.jobs <= 3 && r.buffered_bytes > 0);
          } else {
            assert.equal(r.lanes, 4);
            assert.equal(r.jobs, game === "probe" ? 9 : 8);
            assert.equal(r.buffered_bytes, bytes[game]);
          }
          assert.ok(r.jobs_us >= r.dispatch_us && r.dispatch_us >= 0);
        } else {
          assert.equal(r.dispatch_us, null);
          assert.equal(r.lanes, r.jobs ? 1 : 0);
        }
        assert.ok(r.upload_bytes >= r.buffered_bytes && r.total_us >= 0);
        if (i) {
          assert.equal(r.type, "frame");
          assert.equal(r.steps, (i >= 40 && i <= 44) || i === 96 ? 0 : 1);
          assert.ok(r.draws > 0);
        }
      }
      if (mode === "blocked" || game === "echo") assert.equal(batches, 0);
      else if (game === "probe") assert.ok(batches >= 2);
      else assert.ok(batches > 0);
      if (game === "probe") {
        const last = rows.at(-1).stream;
        assert.equal(last.digest, result.terrain_digest);
        assert.deepEqual(
          [last.x, last.z, last.missing, last.inflight],
          [0, -2, 0, 0],
        );
        assert.ok(rows.some((r) => r.stream.evicted > 0));
        for (const { stream: s, jobs } of rows) {
          assert.ok(s.resident_bytes <= 7864320 && s.inflight <= 3);
          assert.ok(s.uploads === jobs && jobs <= s.budget && s.budget === 3);
        }
      }
      console.log(
        game,
        mode,
        "worker batches",
        batches,
        "GPU timer",
        first.gpu_timer,
        summary,
      );
    }
    return { result, mesh };
  } finally {
    await page.close();
  }
}

try {
  await mkdir("checks/profiles", { recursive: true });
  for (const game of ["probe", "sand", "echo"]) {
    const ref = await run(game, "plain");
    assert.deepEqual(await run(game, "profiled"), ref);
    if (game !== "echo") assert.deepEqual(await run(game, "blocked"), ref);
  }
  await run("sand", "live");
  console.log(
    "Offline replay, mesh, JSONL and live profiler passed",
    browser.version(),
  );
} finally {
  await browser.close();
}
