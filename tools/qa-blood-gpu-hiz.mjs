// Compare the single-file WebGPU exports. GPU readback exists only in
// this isolated test page. The measured benchmark opens a fresh page.
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";
import { depthProbe } from "./blood-depth-probe.mjs";
import { inspect } from "./blood-readback.mjs";

// The 640 x 360 benchmark has a 256-byte-aligned colour row. Capture
// the actual swapchain texture before present and the entire depth chain.
function capture() {
  const configure = GPUCanvasContext.prototype.configure;
  const get = GPUCanvasContext.prototype.getCurrentTexture;
  const create = GPUDevice.prototype.createBuffer;
  const finish = GPUCommandEncoder.prototype.finish;
  const write = GPUQueue.prototype.writeBuffer;
  const imageBytes = 640 * 360 * 4,
    depthBytes = 78660;
  const stride = imageBytes + depthBytes;
  let device,
    target,
    hierarchy,
    readback,
    frame = 0;
  const edges = new Map();
  GPUCanvasContext.prototype.configure = function (descriptor) {
    device = descriptor.device;
    return configure.call(this, {
      ...descriptor,
      usage: GPUTextureUsage.RENDER_ATTACHMENT | GPUTextureUsage.COPY_SRC,
    });
  };
  GPUCanvasContext.prototype.getCurrentTexture = function () {
    target = get.call(this);
    return target;
  };
  GPUDevice.prototype.createBuffer = function (desc) {
    if (desc.label !== "hierarchical depth") return create.call(this, desc);
    hierarchy = create.call(this, {
      ...desc,
      usage: desc.usage | GPUBufferUsage.COPY_SRC,
    });
    return hierarchy;
  };
  GPUQueue.prototype.writeBuffer = function (buffer, at, data) {
    if (
      at % 256 === 80 &&
      data.byteLength >= 80 &&
      data.byteLength % 80 === 0
    ) {
      edges.set(frame, Array.from(data));
    }
    return write.apply(this, arguments);
  };
  GPUCommandEncoder.prototype.finish = function () {
    if (target) {
      readback ??= create.call(device, {
        size: stride * 96,
        usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ,
      });
      this.copyTextureToBuffer(
        { texture: target },
        { buffer: readback, offset: stride * frame, bytesPerRow: 640 * 4 },
        [640, 360],
      );
      if (hierarchy) {
        this.copyBufferToBuffer(
          hierarchy,
          0,
          readback,
          stride * frame + imageBytes,
          depthBytes,
        );
      }
      frame++;
      target = null;
    }
    return finish.apply(this, arguments);
  };

  function checkChain(z, i, count) {
    const packet = edges.get(i);
    if (!packet || packet.length !== count * 20 || packet[17] !== count)
      throw Error("Missing depth packet " + i);
    const depths = [];
    for (let k = 0; k < count; k++) {
      const d = packet[20 * k + 16];
      if (!(d > 0 && d < 1)) throw Error("Invalid occluder depth " + i);
      depths.push(d);
    }
    let at = 0,
      w = 161,
      h = 91;
    // Compare the entire union, including the empty spaces between panels.
    // A conservative cell selects the nearest of the fully covering faces.
    // Allow either result at a numerical boundary of that face alone.
    const seen = new Set();
    for (let j = 0; j < w * h; j++) {
      const x = (2 * (j % w) + 1) / w - 1;
      const y = (2 * Math.floor(j / w) + 1) / h - 1;
      let nearest = 1,
        sure = 1;
      for (let k = 0; k < count; k++) {
        let margin = Infinity;
        for (let e = 20 * k; e < 20 * k + 16; e += 4) {
          margin = Math.min(
            margin,
            packet[e] * x + packet[e + 1] * y - packet[e + 2],
          );
        }
        if (margin >= -0.000002) nearest = Math.min(nearest, depths[k]);
        if (margin > 0.000002) sure = Math.min(sure, depths[k]);
      }
      if (z[j] !== 1 && !depths.includes(z[j]))
        throw Error("Invalid depth " + i);
      if (z[j] < nearest || z[j] > sure)
        throw Error("Wrong coverage at frame " + i + " cell " + j);
      seen.add(z[j]);
    }
    if (!seen.has(1) || seen.size < count + 1)
      throw Error(
        "Expected distinct visible panels and clear cells in frame " + i,
      );
    // Independently reduce every child, including odd right and top tails.
    // A single uncovered cell must keep its ancestors at depth 1.
    let mixed = 0;
    while (w > 1 || h > 1) {
      const next = at + w * h,
        pitch = Math.ceil(w / 2);
      for (let y = 0; y < h; y += 2) {
        for (let x = 0; x < w; x += 2) {
          let maximum = 0,
            minimum = 1;
          for (let row = y; row < Math.min(h, y + 2); row++) {
            for (let col = x; col < Math.min(w, x + 2); col++) {
              const d = z[at + row * w + col];
              maximum = Math.max(maximum, d);
              minimum = Math.min(minimum, d);
            }
          }
          if (minimum < 1 && maximum === 1) mixed++;
          if (z[next + (y / 2) * pitch + x / 2] !== maximum)
            throw Error(
              "Wrong depth reduction in frame " + i + " level width " + w,
            );
        }
      }
      at = next;
      w = pitch;
      h = Math.ceil(h / 2);
    }
    if (at + 1 !== z.length) throw Error("Invalid pyramid length");
    return mixed;
  }

  window.checkImages = async (samples) => {
    if (frame !== 96 || (hierarchy?.size ?? 0) !== samples[0].reserved)
      throw Error("Unexpected depth allocation or frame count");
    await readback.mapAsync(GPUMapMode.READ);
    const raw = readback.getMappedRange();
    const hashes = [];
    let mixed = 0;
    for (const [i, sample] of samples.entries()) {
      if (sample.active)
        mixed += checkChain(
          new Float32Array(raw, i * stride + imageBytes, depthBytes / 4),
          i,
          sample.occluders,
        );
      const rgba = new Uint8Array(raw, i * stride, imageBytes).slice();
      const hash = await crypto.subtle.digest("SHA-256", rgba);
      hashes.push(Array.from(new Uint8Array(hash)).join("."));
    }
    readback.unmap();
    readback.destroy();
    if (samples.some((s) => s.active) && !mixed)
      throw Error("No partially covered depth blocks");
    return hashes;
  };
}

const browser = await chromium.launch({
  args: [
    "--enable-unsafe-webgpu",
    "--enable-unsafe-swiftshader",
    "--enable-features=Vulkan",
    "--use-vulkan=swiftshader",
    "--use-angle=swiftshader",
    "--disable-vulkan-surface",
  ],
});
const errors = [];
async function open(game, mode, ...hooks) {
  const url = pathToFileURL("dist-web/" + game + ".html").href;
  const page = await browser.newPage({
    offline: true,
    viewport: { width: 640, height: 360 },
  });
  page.setDefaultTimeout(120000);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("console", (msg) => {
    if (["warning", "error"].includes(msg.type()))
      console.log(msg.text().slice(0, 2048));
  });
  page.on("request", (r) => {
    if (!r.url().startsWith(url)) errors.push(r.url());
  });
  for (const hook of hooks) await page.addInitScript(hook);
  await page.goto(url + "?qa&webgpu&" + mode);
  const state = mode ? "complete" : "running";
  await page.waitForFunction(
    (s) => [s, "error"].includes(document.body.dataset.state),
    state,
    { polling: 50 },
  );
  assert.equal(
    await page.getAttribute("body", "data-state"),
    state,
    await page.textContent("#status"),
  );
  return page;
}

async function records(path) {
  return (await readFile(path + ".jsonl", "utf8"))
    .trim()
    .split("\n")
    .map(JSON.parse);
}

async function verify(game) {
  const base = "checks/profiles/gpu-hiz-";
  const native = await records(base + "native-" + game);
  const commands = await records("checks/gpu-hiz-" + game);
  const measured = await open(game, "benchmark");
  assert.equal(await measured.getAttribute("body", "data-renderer"), "webgpu");
  const rows = await measured.evaluate(() => roinaProfile.rows);
  await measured.close();
  const stable = (data) =>
    data
      .filter((r) => ["pages", "gpu_hiz", "result"].includes(r.type))
      .map(({ submit_us, ...rest }) => rest);
  assert.deepEqual(stable(rows), stable(native));
  const samples = rows.filter((r) => r.type === "gpu_hiz");
  assert.equal(samples.length, 96);
  assert.ok(samples.every((s) => s.submit_us >= 0));
  await writeFile(
    base + "web-" + game + ".jsonl",
    rows.map((r) => JSON.stringify(r)).join("\n") + "\n",
  );

  // Unprofiled replay uses the ordinary GPU submission path without the
  // CPU reference. Only this second pass adds copies to the command stream.
  const test = await open(game, "replay", inspect, capture);
  assert.equal(await test.getAttribute("body", "data-renderer"), "webgpu");
  const pixels = await test.evaluate(
    (data) => window.checkImages(data),
    samples,
  );
  assert.ok(new Set(pixels).size > 8);
  const dispatches = samples.reduce((n, s) => n + 2 + s.levels, 0);
  assert.deepEqual(
    await test.evaluate((data) => window.matches(data), commands),
    { frames: 96, draws: 96, dispatches, released: true },
  );
  await test.close();
  console.log(
    game,
    dispatches,
    "dispatches, verified",
    commands.reduce((n, c) => n + c.indices.length, 0),
    "ordered WebGPU indices",
  );
  return pixels;
}

async function recovery(variant) {
  const game = await open(variant, "", () => {
    const configure = GPUCanvasContext.prototype.configure;
    GPUCanvasContext.prototype.configure = function (desc) {
      window.lose = async () => {
        desc.device.destroy();
        await desc.device.lost;
      };
      return configure.call(this, desc);
    };
    window.requestAnimationFrame = (fn) => {
      window.advance = fn;
      return 1;
    };
  });
  assert.equal(await game.getAttribute("body", "data-renderer"), "webgpu");
  await game.evaluate(async () => {
    window.advance(0);
    await window.lose();
    window.advance(20);
  });
  assert.equal(await game.getAttribute("body", "data-state"), "error");
  assert.match(await game.textContent("#status"), /device lost/i);
  await game.evaluate(() => document.getElementById("restart").click());
  await game.waitForFunction(() => !!window.roina, null, { polling: 20 });
  assert.equal(await game.getAttribute("body", "data-renderer"), "webgpu");
  await game.evaluate(() => {
    window.advance(0);
    window.advance(20);
  });
  assert.equal(await game.evaluate(() => roina.frames), 2);
  await game.close();

  const fallback = await open(variant, "benchmark", () => {
    Object.defineProperty(navigator, "gpu", { value: undefined });
  });
  assert.equal(await fallback.getAttribute("body", "data-renderer"), "webgl2");
  const rows = await fallback.evaluate(() => roinaProfile.rows);
  const reference = await records("checks/profiles/gpu-hiz-native-" + variant);
  const pages = (data) => data.filter((r) => r.type === "pages");
  assert.deepEqual(pages(rows), pages(reference));
  assert.ok(!rows.some((r) => r.type === "gpu_hiz"));
  await fallback.close();
}

try {
  for (const variant of ["quarry-hiz", "quarry-many"]) {
    assert.deepEqual(await verify(variant), await verify(variant + "-control"));
    await recovery(variant);
  }
  const probe = await open("quarry-hiz", "", depthProbe);
  assert.deepEqual(await probe.evaluate(() => window.boundaries()), [
    [0, 3, 3, 6, 9, 9],
    [3, 6, 6, 9, 12, 15],
    [0, 3, 6, 9, 12, 12],
  ]);
  assert.equal(await probe.evaluate(() => window.batchReuse()), true);
  await probe.close();
  assert.deepEqual(errors, []);
  console.log(
    "Both 96-frame WebGPU pairs matched, including depth, restart and WebGL fallback.",
  );
} finally {
  await browser.close();
}
