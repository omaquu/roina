// Bind the actual game selector to a tiny independent fixture. No shader
// source, synthetic data or test readback is linked into a game.
export function depthProbe() {
  const create = GPUDevice.prototype.createComputePipelineAsync;
  GPUDevice.prototype.createComputePipelineAsync = async function (opts) {
    const pipe = await create.call(this, opts);
    if (opts.compute.entryPoint === "buildDepth") {
      const device = this;
      // Use all eight records, then update only the first one in place.
      // Previously nearer surfaces must stop occluding on the next draw.
      window.batchReuse = async () => {
        const U = GPUBufferUsage;
        const size = 19665 * 4;
        const uniform = device.createBuffer({
          size: 720,
          usage: U.UNIFORM | U.COPY_DST,
        });
        const bank = device.createBuffer({
          size,
          usage: U.STORAGE | U.COPY_SRC,
        });
        const read = device.createBuffer({
          size,
          usage: U.MAP_READ | U.COPY_DST,
        });
        const bind = device.createBindGroup({
          layout: pipe.getBindGroupLayout(0),
          entries: [
            { binding: 6, resource: { buffer: bank } },
            { binding: 7, resource: { buffer: uniform } },
          ],
        });
        const faces = new Float32Array(160);
        for (let i = 0; i < 8; i++) {
          const offset = i * 20;
          faces.set(
            [1, 0, -1, 0, -1, 0, -1, 0, 0, 1, -1, 0, 0, -1, -1, 0],
            offset,
          );
          faces[offset + 16] = (8 - i) / 16;
        }
        try {
          for (const count of [8, 1]) {
            faces[17] = count;
            device.queue.writeBuffer(
              uniform,
              80,
              faces.subarray(0, 20 * count),
            );
            const enc = device.createCommandEncoder();
            const pass = enc.beginComputePass();
            pass.setPipeline(pipe);
            pass.setBindGroup(0, bind);
            for (const w of [161, 81, 41, 21, 11, 6, 3, 2, 1])
              pass.dispatchWorkgroups(w);
            pass.end();
            enc.copyBufferToBuffer(bank, 0, read, 0, size);
            device.queue.submit([enc.finish()]);
            await read.mapAsync(GPUMapMode.READ);
            const z = new Float32Array(read.getMappedRange());
            const correct = z.every((d) => d === faces[(count - 1) * 20 + 16]);
            read.unmap();
            if (!correct) throw Error("Stale depth after batch size " + count);
          }
          return true;
        } finally {
          for (const b of [uniform, bank, read]) b.destroy();
        }
      };
    }
    if (opts.compute.entryPoint === "selectClusters") {
      const device = this;
      window.boundaries = async () => {
        const U = GPUBufferUsage;
        const buffers = [];
        function buffer(size, usage) {
          const b = device.createBuffer({ size, usage });
          buffers.push(b);
          return b;
        }
        const identity = new Float32Array([
          1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1,
        ]);
        const draw = new Float32Array(40);
        draw.set(identity);
        new Uint32Array(draw.buffer)[16] = 3;
        const cases = [
          [0, 0, 0.6], // Entirely behind, then behind a single-cell gap.
          [-0.5, 0, 0.50101], // Nearest face at 0.50001, inside the tie margin.
          [0.5, 0, 0.502], // Nearest face at 0.501, clear separation.
          [0, 0, 0.4], // Foreground.
          [0, 0, -0.0001], // Box straddles the near plane.
          [0.994, 0.989, 0.6], // Last odd cell.
        ];
        const clusters = new Float32Array(8 * cases.length);
        const spans = new Uint32Array(clusters.buffer);
        const depth = new Float32Array(19665 + 6 * cases.length);
        depth.fill(0.5, 0, 19665);
        for (const [i, [x, y, z]] of cases.entries()) {
          clusters.set([x, y, z, 0.01], 8 * i);
          spans.set([3 * i, 3], 8 * i + 4);
          depth.set(
            [x - 0.001, y - 0.001, z - 0.001, x + 0.001, y + 0.001, z + 0.001],
            19665 + 6 * i,
          );
        }
        const vp = buffer(64, U.UNIFORM | U.COPY_DST);
        const model = buffer(160, U.UNIFORM | U.COPY_DST);
        const leaves = buffer(clusters.byteLength, U.STORAGE | U.COPY_DST);
        const args = buffer(133 * 4, U.STORAGE | U.COPY_SRC);
        const bank = buffer(depth.byteLength, U.STORAGE | U.COPY_DST);
        const size = 4 * (5 + cases.length);
        const read = buffer(size, U.MAP_READ | U.COPY_DST);
        const bind = device.createBindGroup({
          layout: pipe.getBindGroupLayout(0),
          entries: [
            [0, vp],
            [1, model],
            [2, leaves],
            [3, args],
            [6, bank],
          ].map(([binding, buffer]) => ({ binding, resource: { buffer } })),
        });
        device.queue.writeBuffer(model, 0, draw);
        device.queue.writeBuffer(leaves, 0, clusters);
        function hole(x, y) {
          let at = 0,
            w = 161,
            h = 91;
          while (at < 19665) {
            depth[at + y * w + x] = 1;
            at += w * h;
            w = Math.ceil(w / 2);
            h = Math.ceil(h / 2);
            x >>= 1;
            y >>= 1;
          }
        }
        async function cut() {
          device.queue.writeBuffer(vp, 0, identity);
          device.queue.writeBuffer(bank, 0, depth);
          const enc = device.createCommandEncoder();
          const pass = enc.beginComputePass();
          pass.setPipeline(pipe);
          pass.setBindGroup(0, bind);
          pass.dispatchWorkgroups(1);
          pass.end();
          enc.copyBufferToBuffer(args, 0, read, 0, size);
          device.queue.submit([enc.finish()]);
          await read.mapAsync(GPUMapMode.READ);
          const result = Array.from(
            new Uint32Array(read.getMappedRange()).slice(5),
          );
          read.unmap();
          return result;
        }
        const solid = await cut();
        hole(80, 45);
        hole(160, 90);
        const punctured = await cut();
        identity[12] = -0.5;
        const jumped = await cut();
        for (const b of buffers) b.destroy();
        return [solid, punctured, jumped];
      };
    }
    return pipe;
  };
  window.requestAnimationFrame = () => 1;
}
