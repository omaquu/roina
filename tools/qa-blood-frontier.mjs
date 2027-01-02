// Run the three packaged variants with actual browser workers and without
// a Worker API. Save complete profiler traces for the native comparison.
import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
import sharp from "sharp";

const browser = await chromium.launch({
  args: ["--enable-unsafe-swiftshader"],
});
const errors = [];

async function open(game, tape, workers, query, instrument) {
  const page = await browser.newPage({
    offline: true,
    viewport:
      query === "?benchmark"
        ? { width: 400, height: 240 }
        : { width: 640, height: 360 },
  });
  const dir = tape === "standard" ? "" : "checks/frontier/";
  const url = pathToFileURL(dir + "dist-web/" + game + ".html").href;
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (req) => {
    if (!req.url().startsWith(url) && !/^(data:|blob:)/.test(req.url()))
      errors.push(req.url());
  });
  await page.addInitScript((enabled) => {
    Object.defineProperty(navigator, "hardwareConcurrency", { value: 4 });
    if (!enabled) window.Worker = undefined;
  }, workers);
  if (instrument) await page.addInitScript(instrument);
  await page.goto(url + query);
  await page.waitForFunction(
    (benchmark) =>
      document.body.dataset.state === "error" ||
      (benchmark ? document.body.dataset.state === "complete" : window.roina),
    query === "?benchmark",
    { polling: 50, timeout: 120000 },
  );
  assert.notEqual(
    await page.getAttribute("body", "data-state"),
    "error",
    await page.textContent("#status"),
  );
  return page;
}

async function replay(tape, game, workers) {
  const page = await open(game, tape, workers, "?benchmark");
  try {
    const rows = await page.evaluate(() => roinaProfile.rows);
    const mode = workers ? "workers" : "blocked";
    const name = [tape, game, "web", mode].join("-");
    assert.equal(rows.at(-1).type, "result");
    assert.equal(rows.at(-1).terrain_missing, 0);
    assert.equal(rows.filter((r) => r.type === "frontier").length, 96);
    await writeFile(
      "checks/profiles/frontier-" + name + ".jsonl",
      rows.map((r) => JSON.stringify(r)).join("\n") + "\n",
    );
    console.log(name, "result", JSON.stringify(rows.at(-1)));
  } finally {
    await page.close();
  }
}

// On a separate run, keep a completed dispatch waiting for the owner until
// the next input changes the target. Observe the actual terrain VBOs.
function instrument() {
  const live = new Map();
  const draws = [];
  const gl = () => document.querySelector("canvas").getContext("webgl2");
  const check = (ok, message) => {
    if (!ok) throw Error(message);
  };
  window.pendingResults = 0;
  window.Worker = class extends Worker {
    constructor(...args) {
      super(...args);
      this.addEventListener("message", () => window.pendingResults--);
    }
    postMessage(...args) {
      window.pendingResults++;
      super.postMessage(...args);
    }
  };
  let bytes = 0;
  WebAssembly.Instance = new Proxy(WebAssembly.Instance, {
    construct(target, args) {
      const imports = args[1].env;
      const { roina_mesh, roina_mesh_release, roina_draw } = imports;
      imports.roina_draw = (id, ptr, n) => {
        if (id >= 10 && id <= 19) check(live.has(id), "drew a released VBO");
        draws.push(id);
        return roina_draw(id, ptr, n);
      };
      imports.roina_mesh = (id, ptr, n) => {
        const ok = roina_mesh(id, ptr, n);
        if (id >= 10 && id <= 19) {
          check(ok && !live.has(id), "overwrote a resident mesh");
          const g = gl();
          const buffer = g.getParameter(g.ARRAY_BUFFER_BINDING);
          const size = g.getBufferParameter(g.ARRAY_BUFFER, g.BUFFER_SIZE);
          check(size === n * 4 && size <= 720000, "wrong terrain VBO size");
          live.set(id, { buffer, size });
          bytes += size;
          check(live.size <= 10 && bytes <= 7200000, "spare capacity exceeded");
        }
        return ok;
      };
      imports.roina_mesh_release = (id) => {
        const old = live.get(id);
        const result = roina_mesh_release(id);
        if (old) {
          check(!gl().isBuffer(old.buffer), "evicted VBO still live");
          live.delete(id);
          bytes -= old.size;
        }
        return result;
      };
      return Reflect.construct(target, args);
    },
  });
  window.samples = async () => {
    check(live.size === 9, "incomplete settled window");
    const g = gl();
    const previous = g.getParameter(g.ARRAY_BUFFER_BINDING);
    const hashes = [];
    for (const { buffer, size } of live.values()) {
      g.bindBuffer(g.ARRAY_BUFFER, buffer);
      const data = new Uint8Array(size);
      g.getBufferSubData(g.ARRAY_BUFFER, 0, data);
      const digest = await crypto.subtle.digest("SHA-256", data);
      hashes.push(btoa(String.fromCharCode(...new Uint8Array(digest))));
    }
    g.bindBuffer(g.ARRAY_BUFFER, previous);
    check(g.getError() === g.NO_ERROR, "GL error reading settled VBOs");
    return hashes.sort();
  };
  let next,
    now = 0;
  window.requestAnimationFrame = (fn) => {
    next = fn;
    return 7;
  };
  window.advance = (ticks) => {
    now += (ticks * 1000) / 60;
    draws.length = 0;
    next(now);
    check(
      document.body.dataset.state === "running",
      document.querySelector("#status").textContent,
    );
    const rows = roinaProfile.rows;
    const frame = rows.findLast((r) => r.type === "frame");
    const actors = rows.findLast((r) => r.type === "frontier");
    check(
      frame.stream.resident_bytes === bytes && live.size <= 9,
      "bad residency accounting",
    );
    check(
      actors.drawn === draws.filter((id) => id === 2).length,
      "visible wisp count disagrees with renderer",
    );
    check(
      draws.includes(3) === frame.stream.missing > 0,
      "fallback floor out of sync with residency",
    );
    const camera = new Float32Array(16);
    const g = gl();
    g.getBufferSubData(g.UNIFORM_BUFFER, 0, camera);
    check(g.getError() === g.NO_ERROR, "GL error reading view");
    return {
      ...frame.stream,
      actors,
      outposts: rows.findLast((r) => r.type === "partition"),
      sentries: draws.filter((id) => id === 5).length,
      camera: [...camera],
      tick: frame.ticks,
      metric: roina.metric(),
    };
  };
}

async function interactive(game) {
  const page = await open(game, "standard", true, "?qa&profile", instrument);
  async function step(ticks = 0, keys = "") {
    await page.waitForFunction(() => window.pendingResults === 0, null, {
      polling: 20,
      timeout: 15000,
    });
    for (const key of keys) await page.keyboard.down(key);
    const row = await page.evaluate((n) => advance(n), ticks);
    for (const key of keys) await page.keyboard.up(key);
    return row;
  }
  async function settle(row) {
    for (let i = 0; i < 20; i++) {
      if (row.missing + row.inflight === 0) return row;
      row = await step();
    }
    assert.fail("Frontier did not settle");
  }
  try {
    assert.equal(await page.evaluate(() => roina.test()), 1);
    await step();
    const home = await settle(await step(1));
    const original = await page.evaluate(() => samples());
    assert.equal(home.actors.saved, 1);
    if (game === "frontier-partition") {
      assert.equal(home.outposts.lit, 1);
      assert.ok(home.sentries > 0);
    } else {
      assert.equal(home.outposts, undefined);
      assert.equal(home.sentries, 0);
    }
    const remote = await settle(await step(1, "ad"));
    assert.deepEqual(
      [remote.actors.x, remote.actors.z],
      ["9007199254740993", "-9007199254740995"],
    );
    const far = await page.evaluate(() => samples());
    assert.notDeepEqual(original, far);
    const away = await step(1, "wa");
    assert.equal(away.inflight, 3);
    const back = await step(1, "sd");
    assert.equal(back.stale, 3);
    assert.equal(back.uploads, 0);
    assert.equal(back.digest, remote.digest);
    assert.deepEqual(await page.evaluate(() => samples()), far);
    const returned = await settle(await step(1, "ad"));
    assert.equal(returned.digest, home.digest);
    assert.deepEqual(await page.evaluate(() => samples()), original);
    assert.ok(returned.actors.active <= 143 && returned.actors.saved >= 1);
    if (home.outposts) {
      assert.equal(remote.outposts.evicted, 25);
      assert.equal(back.outposts.lit, 3);
      assert.equal(returned.outposts.lit, 3);
      assert.equal(returned.outposts.since, home.tick);
      assert.equal(returned.outposts.elapsed, returned.tick - home.tick);
      assert.ok(returned.sentries > 0);
    }
    const frozen = await step(1, "p");
    const still = await step(10, "w");
    assert.equal(still.tick, frozen.tick);
    assert.equal(still.metric, frozen.metric);
    assert.equal(still.actors.digest, frozen.actors.digest);
    const overhead = await step(1, "c");
    assert.equal(overhead.tick, frozen.tick);
    assert.notDeepEqual(overhead.camera, frozen.camera);
    assert.deepEqual(overhead.outposts, frozen.outposts);
    assert.deepEqual(still.outposts, frozen.outposts);
    if (home.outposts) {
      const resumed = await step(1, "r");
      assert.equal(resumed.outposts.lit, returned.outposts.lit);
      assert.equal(resumed.actors.saved, returned.actors.saved);
      assert.equal(resumed.outposts.tick, returned.outposts.tick);
      await settle(await step());
      await page.keyboard.down("c");
      await step();
    }
    const reset = await step(1, "r");
    if (home.outposts) await page.keyboard.up("c");
    assert.equal(reset.tick, 0);
    assert.equal(reset.actors.saved, 0);
    if (home.outposts) assert.equal(reset.outposts.lit, 0);
    assert.equal(
      (await settle(await step(1))).actors.digest,
      home.actors.digest,
    );
    console.log(
      "Frontier discarded three stale results, restored nine original VBOs and retained edits",
    );
  } finally {
    await page.close();
  }
}

async function screenshot(game, path) {
  const page = await open(game, "standard", false, "?qa", () => {
    window.requestAnimationFrame = (fn) => {
      window.draw = fn;
      return 1;
    };
  });
  try {
    await page.evaluate(() => {
      for (let i = 0; i < 15; i++) window.draw((i * 1000) / 60);
    });
    assert.equal(await page.evaluate(() => roina.frames), 15);
    const pixels = await page.screenshot({ path });
    const crop = await sharp(pixels)
      .extract({ left: 80, top: 60, width: 480, height: 240 })
      .toBuffer();
    const scene = await sharp(crop).stats();
    assert.ok(
      scene.channels.slice(0, 3).some((c) => c.stdev > 10),
      "uniform scene",
    );
  } finally {
    await page.close();
  }
}

try {
  await mkdir("checks/profiles", { recursive: true });
  for (const tape of ["standard", "stress"])
    for (const game of ["frontier", "frontier-adaptive", "frontier-partition"])
      for (const enabled of [false, true]) await replay(tape, game, enabled);
  await interactive("frontier");
  await interactive("frontier-partition");
  await screenshot("frontier", "checks/frontier.png");
  await screenshot("frontier-partition", "checks/partition.png");
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
}
