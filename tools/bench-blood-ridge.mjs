// Alternate all three packages on one device. Save the original profiler
// rows so a frame-time change can be investigated beyond the medians.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdir, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

const names = ["atlas-ridge-control", "atlas-ridge-full", "atlas-ridge"];
const order = [0, 1, 2, 2, 1, 0, 1, 2, 0, 0, 2, 1];
const dir = "checks/ridge-bench";
await mkdir(dir, { recursive: true });

function native(name) {
  const exe = process.platform === "win32" ? "Roina.exe" : "Roina";
  const text = execFileSync(`dist-native/${name}/${exe}`, ["--benchmark"], {
    encoding: "utf8",
    timeout: 150000,
    stdio: ["ignore", "pipe", "inherit"],
  });
  return text
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line));
}

async function web(browser, name) {
  const page = await browser.newPage({
    offline: true,
    viewport: { width: 640, height: 360 },
  });
  try {
    await page.goto(
      pathToFileURL(`dist-web/${name}.html`).href + "?qa&benchmark",
    );
    await page.waitForSelector(
      'body[data-state="complete"],body[data-state="error"]',
      { timeout: 120000 },
    );
    assert.equal(
      await page.locator("body").getAttribute("data-state"),
      "complete",
    );
    return await page.evaluate(() => window.roinaProfile.rows);
  } finally {
    await page.close();
  }
}

function median(samples) {
  const sorted = samples.sort((a, b) => a - b);
  assert.equal(sorted.length, 4);
  return (sorted[1] + sorted[2]) / 2;
}

async function measure(target, run) {
  const samples = names.map(() => []);
  let result;
  for (const [index, mode] of order.entries()) {
    const rows = await run(names[mode]);
    await writeFile(
      `${dir}/${target}-${index}-${names[mode]}.jsonl`,
      rows.map((r) => JSON.stringify(r)).join("\n") + "\n",
    );
    const cuts = rows.filter((r) => r.type === "occlusion");
    const summary = rows.at(-2);
    assert.equal(summary.type, "summary");
    assert.equal(summary.frames, 96);
    assert.equal(cuts.length, 96);
    assert.ok(cuts.every((r) => r.mode === mode));
    assert.ok(rows.every((r) => !r.errors));
    assert.equal(rows.at(-1).type, "result");
    result ??= rows.at(-1);
    assert.deepEqual(rows.at(-1), result);
    const sum = (key) => cuts.reduce((n, r) => n + r[key], 0);
    samples[mode].push({
      mask_us: sum("cpu_us"),
      tests: sum("tests"),
      reused: sum("reused"),
      skipped: sum("skipped"),
      saved: sum("triangles_before") - sum("triangles_after"),
      p50_us: summary.p50_us,
      p95_us: summary.p95_us,
      p99_us: summary.p99_us,
    });
  }
  for (const [mode, series] of samples.entries()) {
    const medians = Object.fromEntries(
      Object.keys(series[0]).map((k) => [k, median(series.map((s) => s[k]))]),
    );
    console.log(JSON.stringify({ target, game: names[mode], ...medians }));
  }
}
await measure("native", native);
const browser = await chromium.launch({
  args: ["--enable-unsafe-swiftshader"],
});
try {
  await measure("web", (name) => web(browser, name));
} finally {
  await browser.close();
}
