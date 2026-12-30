// Throughput benchmark, not game FPS. Each worker builds complete mesh packets locally.
import {
  isMainThread,
  Worker,
  parentPort,
  workerData,
} from "node:worker_threads";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { cpus } from "node:os";
import assert from "node:assert/strict";
import { meshPacket } from "../src/games/block/packet.js";
import { makeFaces } from "../engine/voxel/kernel.js";
const workload = 512;
if (!isMainThread) {
  const faces = workerData.blood
    ? makeFaces(new WebAssembly.Module(readFileSync("engine/voxel/faces.wasm")))
    : undefined;
  const state = { edits: {} };
  parentPort.on("message", (n) => {
    const start = process.threadCpuUsage();
    let indices = 0;
    for (let i = workerData.lane; i < n; i += workerData.width) {
      const packet = meshPacket(
        state,
        (i % 32) - 16,
        Math.floor(i / 32) - 8,
        faces,
      );
      indices += packet.indices.length;
    }
    const { user, system } = process.threadCpuUsage(start);
    parentPort.postMessage({ indices, cpuMs: (user + system) / 1000 });
  });
} else {
  console.log("Node", process.version, cpus()[0].model, "chunks", workload);
  let reference;
  for (const blood of [false, true])
    for (const width of [1, 4]) {
      const pool = Array.from(
        { length: width },
        (_, lane) =>
          new Worker(new URL(import.meta.url), {
            workerData: { width, blood, lane },
          }),
      );
      try {
        const batch = async (n) => {
          const t = performance.now();
          const replies = await Promise.all(
            pool.map(async (worker) => {
              const reply = once(worker, "message");
              worker.postMessage(n);
              return (await reply)[0];
            }),
          );
          const ms = performance.now() - t;
          const indices = replies.reduce((s, r) => s + r.indices, 0);
          if (n === workload) {
            reference ??= indices;
            assert.equal(indices, reference);
            assert.ok(indices > 0);
          }
          return {
            ms: +ms.toFixed(2),
            cpuPerWall: +(
              replies.reduce((s, r) => s + r.cpuMs, 0) / ms
            ).toFixed(2),
            indices,
          };
        };
        await batch(96 * width);
        const samples = [];
        for (let i = 0; i < 5; i++) samples.push(await batch(workload));
        samples.sort((a, b) => a.ms - b.ms);
        console.log(
          JSON.stringify({
            backend: blood ? "Blood + JS" : "JS",
            width,
            median: samples[2],
            times: samples.map((s) => s.ms),
          }),
        );
      } finally {
        await Promise.all(pool.map((w) => w.terminate()));
      }
    }
}
