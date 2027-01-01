// Compare the optional WGSL voxel mask against the pinned Blood kernel.
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import assert from "node:assert/strict";
import { makeFaces } from "../tests/abi/voxel.js";
const faces = makeFaces(
  new WebAssembly.Module(readFileSync("engine/voxel/faces.wasm")),
);
const field = Uint8Array.from({ length: 10976 }, (_, i) =>
  (i * i + 17 * i + (i >> 4)) % 11 < 5 ? 2 : 0,
);
const expected = faces(field);
const browser = await chromium.launch(
  process.argv.includes("--software")
    ? {
        args: [
          "--enable-unsafe-webgpu",
          "--enable-unsafe-swiftshader",
          "--enable-features=Vulkan",
          "--use-vulkan=swiftshader",
          "--use-angle=swiftshader",
          "--disable-vulkan-surface",
        ],
      }
    : { channel: "chromium", args: ["--enable-gpu"] },
);
try {
  const p = await browser.newPage({ offline: true });
  await p.goto(pathToFileURL("README.md").href);
  const result = await p.evaluate(
    async ({ data, code }) => {
      const adapter = await navigator.gpu?.requestAdapter();
      if (!adapter) throw Error("WebGPU adapter unavailable");
      const device = await adapter.requestDevice();
      device.pushErrorScope("validation");
      const size = data.length * 4,
        buf = (usage) => device.createBuffer({ size, usage });
      const input = buf(GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_DST),
        output = buf(GPUBufferUsage.STORAGE | GPUBufferUsage.COPY_SRC),
        read = buf(GPUBufferUsage.MAP_READ | GPUBufferUsage.COPY_DST);
      device.queue.writeBuffer(input, 0, new Uint32Array(data));
      const pipeline = await device.createComputePipelineAsync({
        layout: "auto",
        compute: {
          module: device.createShaderModule({ code }),
          entryPoint: "faces",
        },
      });
      const encoder = device.createCommandEncoder();
      const pass = encoder.beginComputePass();
      pass.setPipeline(pipeline);
      pass.setBindGroup(
        0,
        device.createBindGroup({
          layout: pipeline.getBindGroupLayout(0),
          entries: [input, output].map((buffer, binding) => ({
            binding,
            resource: { buffer },
          })),
        }),
      );
      pass.dispatchWorkgroups(Math.ceil(data.length / 64));
      pass.end();
      encoder.copyBufferToBuffer(output, 0, read, 0, size);
      device.queue.submit([encoder.finish()]);
      await read.mapAsync(GPUMapMode.READ);
      const values = Array.from(new Uint32Array(read.getMappedRange()));
      read.unmap();
      const error = await device.popErrorScope();
      device.destroy();
      if (error) throw Error(error.message);
      return {
        vendor: adapter.info.vendor,
        arch: adapter.info.architecture,
        values,
      };
    },
    {
      data: Array.from(field),
      code: readFileSync("engine/voxel/faces.wgsl", "utf8"),
    },
  );
  const wrong = result.values.filter((v, i) => v !== expected[i]).length;
  assert.equal(result.values.length, field.length);
  assert.equal(wrong, 0);
  assert.ok(expected.some(Boolean));
  console.log(
    result.vendor,
    result.arch,
    "GPU mask readback:",
    result.values.length,
    "mismatches:",
    wrong,
  );
} finally {
  await browser.close();
}
