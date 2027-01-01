// Included inside createHost only for meshasset + PBR. The device bridge
// owns buffers and command encoding. Blood supplies both shader programs,
// cluster layout, draw order and the UI, including the ALL comparison mode.
let renderSource, computeSource;
imports.roina_gpu_shaders = (v, nv, c, nc) => {
  renderSource = text(v, nv);
  computeSource = text(c, nc);
};
imports.roina_gpu_enabled = () => Number(!!gpu);
imports.roina_gpu_bank = (...args) => gpu?.bank(...args) ?? 0;
imports.roina_detail_records = (...args) => gpu?.records(...args) ?? 0;
imports.roina_gpu_pyramid = (...args) => gpu?.pyramid(...args) ?? 0;
imports.roina_gpu_draw = (...args) => gpu?.indirect(...args) ?? 0;

// Wasm links imports before async device preparation. Preserve the existing
// fallback functions and never request two context types on the same canvas.
for (const name of [
  "open",
  "mesh",
  "mesh_release",
  "mesh_flags",
  "begin",
  "draw",
  "present",
  "profile_begin",
  "vertex_bank",
  "indexed",
  "detail_page",
  "draw_group",
]) {
  const key = "roina_" + name;
  const fallback = imports[key];
  imports[key] = (...args) => (gpu ? gpu[name](...args) : fallback(...args));
}

prepareGPU = async (exports) => {
  const requested = new URLSearchParams(location.search).has("webgpu");
  const tools = document.getElementById("tools");
  let link = document.getElementById("renderer");
  if (!link) {
    link = document.createElement("a");
    link.id = "renderer";
    tools.append(link);
  }
  const params = new URLSearchParams(location.search);
  if (requested) params.delete("webgpu");
  else params.set("webgpu", "1");
  link.href = "?" + params;
  link.textContent = requested ? "WebGPU active · Use WebGL 2" : "Try WebGPU";
  document.body.dataset.renderer = "webgl2";
  if (!requested) return;
  let device, context;
  try {
    const adapter = await navigator.gpu?.requestAdapter();
    if (!adapter) throw Error("No WebGPU adapter");
    device = await adapter.requestDevice();
    if (!memory) {
      device.destroy();
      return;
    }
    exports.roina_gpu_prepare();
    const format = navigator.gpu.getPreferredCanvasFormat();
    const render = device.createShaderModule({ code: renderSource });
    const compute = device.createShaderModule({ code: computeSource });
    const [pipeline, select, gather, reduce] = await Promise.all([
      device.createRenderPipelineAsync({
        layout: "auto",
        vertex: {
          module: render,
          entryPoint: "vs",
          buffers: [
            {
              arrayStride: 40,
              attributes: [
                { shaderLocation: 0, offset: 0, format: "float32x3" },
                { shaderLocation: 1, offset: 12, format: "float32x3" },
                { shaderLocation: 2, offset: 24, format: "float32x4" },
              ],
            },
          ],
        },
        fragment: { module: render, entryPoint: "fs", targets: [{ format }] },
        depthStencil: {
          format: "depth24plus",
          depthWriteEnabled: true,
          depthCompare: "less-equal",
        },
      }),
      ...["selectClusters", "gather", "buildDepth"].map((entryPoint) =>
        device.createComputePipelineAsync({
          layout: "auto",
          compute: { module: compute, entryPoint },
        }),
      ),
    ]);
    if (!memory) {
      device.destroy();
      return;
    }
    context = canvas.getContext("webgpu");
    if (!context) throw Error("WebGPU canvas unavailable");
    context.configure({ device, format, alphaMode: "opaque" });
    gpu = meshDevice(device, context, pipeline, select, gather, reduce);
    document.body.dataset.renderer = "webgpu";
    for (const a of tools.querySelectorAll("a:not(#renderer)")) {
      const url = new URL(a.href);
      url.searchParams.set("webgpu", "1");
      a.href = url.href;
    }
  } catch (error) {
    device?.destroy();
    if (context && memory) canvas = freshCanvas();
    console.warn("WebGPU unavailable. Using WebGL 2.", error.message);
    link.textContent = "WebGPU unavailable · WebGL 2 active";
  }
};

function meshDevice(device, context, pipeline, select, gather, reduce) {
  const U = GPUBufferUsage;
  const buffer = (size, usage, label) =>
    device.createBuffer({ size, usage, label });
  const uniform = (size) => buffer(size, U.UNIFORM | U.COPY_DST);
  const frameData = uniform(192);
  // Reserve space beyond a full 256-command Queue for assets and overlays.
  const slotCount = 512;
  const transforms = uniform(slotCount * 256);
  const slots = [];
  const bypass = [0, 1, 2, 3].map((n) => new Uint32Array([n]));
  // A HUD update or mesh release may follow a reference to the old
  // buffer in this frame. Retire only after command submission.
  const retired = [];
  let depth, encoder, pass, target, cursor, clear;
  let asset,
    closed = false,
    fault;
  device.lost.then((info) => {
    if (!closed)
      fault = "WebGPU device lost. Restart or use WebGL 2. " + info.message;
  });
  device.addEventListener("uncapturederror", (event) => {
    if (!closed) fault = event.error.message;
  });
  function upload(array, usage, label) {
    const result = buffer(array.byteLength, usage | U.COPY_DST, label);
    device.queue.writeBuffer(result, 0, array);
    if (stats) stats[0] += array.byteLength;
    return result;
  }
  function update(buffer, offset, data) {
    const start = stats && performance.now();
    device.queue.writeBuffer(buffer, offset, data);
    if (stats) {
      stats[0] += data.byteLength;
      stats[1] += (performance.now() - start) / 1000;
    }
    return 1;
  }
  function bind(pipe, entries) {
    return device.createBindGroup({
      layout: pipe.getBindGroupLayout(0),
      entries: entries.map(([binding, buffer, offset = 0, size]) => ({
        binding,
        resource: { buffer, offset, size },
      })),
    });
  }
  // queue.writeBuffer is ordered before the whole submission. Each draw
  // must retain a separate matrix until that command buffer has executed.
  function transformSlot(ptr, n) {
    if (!encoder || n !== 16 || cursor >= slotCount)
      throw Error("Invalid WebGPU draw");
    const i = cursor++;
    const offset = i * 256;
    device.queue.writeBuffer(
      transforms,
      offset,
      new Float32Array(memory.buffer, ptr >>> 0, 16),
    );
    return (slots[i] ??= {
      offset,
      render: bind(pipeline, [
        [0, frameData],
        [1, transforms, offset, 64],
      ]),
    });
  }
  function endPass() {
    pass?.end();
    pass = null;
  }
  function renderPass() {
    if (!pass) {
      const loadOp = clear ? "clear" : "load";
      pass = encoder.beginRenderPass({
        colorAttachments: [
          { view: target, loadOp, storeOp: "store", clearValue: [0, 0, 0, 1] },
        ],
        depthStencilAttachment: {
          view: depth.createView(),
          depthLoadOp: loadOp,
          depthStoreOp: "store",
          depthClearValue: 1,
        },
      });
      pass.setPipeline(pipeline);
      clear = false;
    }
    return pass;
  }
  function releaseMesh(id) {
    const mesh = meshes.get(id);
    if (!mesh) return;
    if (encoder) retired.push(mesh.buffer);
    else mesh.buffer.destroy();
    meshes.delete(id);
  }
  function reserved(id) {
    return asset && id >= asset.first && id < asset.first + asset.count;
  }
  return {
    open() {
      resize();
      listen();
      return 1;
    },
    profile_begin() {
      stats = [0, 0, 0, -1, -1, 0, 0, 0, 0, 0, 0];
    },
    mesh(id, ptr, n) {
      if (id < 0 || id >= 256 || reserved(id) || n <= 0 || n % 30) return 0;
      const start = stats && performance.now();
      releaseMesh(id);
      const vertices = new Float32Array(memory.buffer, ptr >>> 0, n);
      meshes.set(id, {
        buffer: upload(vertices, U.VERTEX, "mesh"),
        count: n / 10,
      });
      if (stats) stats[1] += (performance.now() - start) / 1000;
      return 1;
    },
    mesh_release: releaseMesh,
    mesh_flags(ptr, n) {
      if (n < 0 || n > 256) return;
      const ready = new Uint8Array(memory.buffer, ptr >>> 0, n);
      for (let i = 0; i < n; i++)
        ready[i] = Number(meshes.has(i) || !!reserved(i));
    },
    // The device bank is exclusively reserved for the clustered asset.
    vertex_bank: () => 0,
    indexed: () => 0,
    draw_group: () => 0,
    detail_page(id, slot, ptr, n) {
      if (
        !asset?.reserve ||
        slot < 0 ||
        slot >= 8 ||
        n <= 0 ||
        n > 768 ||
        n % 3 ||
        asset.locked
      )
        return 0;
      const data = new Uint16Array(memory.buffer, ptr >>> 0, n);
      for (const index of data) if (index >= asset.vertices) return 0;
      return update(
        asset.source,
        (asset.base + slot * 768) * 4,
        new Uint32Array(data),
      );
    },
    pyramid(ptr, n, plan, levels) {
      if (
        !asset?.reserve ||
        asset.widths ||
        asset.locked ||
        n !== 6 * asset.count ||
        levels !== 9
      )
        return 0;
      const widths = new Int32Array(memory.buffer, plan >>> 0, levels).slice();
      if (widths.some((w, i) => w !== (i ? Math.ceil(widths[i - 1] / 2) : 161)))
        return 0;
      asset.widths = widths;
      asset.hiz = buffer(
        4 * (19665 + n),
        U.STORAGE | U.COPY_DST,
        "hierarchical depth",
      );
      return update(
        asset.hiz,
        4 * 19665,
        new Float32Array(memory.buffer, ptr >>> 0, n),
      );
    },
    records(ptr, n) {
      if (!asset?.reserve || n !== 8 * asset.count || asset.locked) return 0;
      const data = new Uint32Array(memory.buffer, ptr >>> 0, n);
      let total = 0;
      for (let i = 0; i < n; i += 8) {
        const length = data[i + 5];
        total += length;
        if (
          !length ||
          length % 3 ||
          length > 768 ||
          data[i + 4] + length > asset.base + asset.reserve ||
          total > 49152
        )
          return 0;
      }
      return update(asset.clusters, 0, data);
    },
    bank(first, v, nv, idx, ni, records, nr, reserve) {
      const count = nr / 8;
      if (
        asset ||
        first < 0 ||
        count < 1 ||
        nr % 8 ||
        count > 128 ||
        first + count > 255 ||
        nv < 30 ||
        nv % 10 ||
        nv > 491520 ||
        ni < 3 ||
        ni % 3 ||
        (reserve !== 0 && reserve !== 6144) ||
        ni > 49152
      )
        return 0;
      for (let i = first; i < first + count; i++) if (meshes.has(i)) return 0;
      const start = stats && performance.now();
      asset = {
        first,
        count,
        reserve,
        base: ni,
        vertices: nv / 10,
        locked: false,
        vertex: upload(
          new Float32Array(memory.buffer, v >>> 0, nv),
          U.VERTEX,
          "asset",
        ),
        source: reserve
          ? buffer((ni + reserve) * 4, U.STORAGE | U.COPY_DST, "indices")
          : upload(
              new Uint32Array(memory.buffer, idx >>> 0, ni),
              U.STORAGE,
              "indices",
            ),
        clusters: upload(
          new Uint32Array(memory.buffer, records >>> 0, nr),
          U.STORAGE,
          "clusters",
        ),
        args: buffer(
          (5 + 128) * 4,
          U.STORAGE | U.INDIRECT,
          "cluster arguments",
        ),
        output: buffer(
          (reserve ? 49152 : ni) * 4,
          U.STORAGE | U.INDEX,
          "visible indices",
        ),
      };
      if (reserve) {
        device.queue.writeBuffer(
          asset.source,
          0,
          new Uint32Array(memory.buffer, idx >>> 0, ni),
        );
        if (stats) stats[0] += ni * 4;
      }
      asset.copy = bind(gather, [
        [2, asset.clusters],
        [3, asset.args],
        [4, asset.source],
        [5, asset.output],
      ]);
      if (stats) stats[1] += (performance.now() - start) / 1000;
      return 1;
    },
    begin(ptr, n) {
      if (asset) asset.locked = false;
      if (fault) throw Error(fault);
      if (n !== 48) throw Error("Invalid WebGPU frame");
      device.queue.writeBuffer(
        frameData,
        0,
        new Float32Array(memory.buffer, ptr >>> 0, n),
      );
      target = context.getCurrentTexture().createView();
      if (depth?.width !== canvas.width || depth?.height !== canvas.height) {
        depth?.destroy();
        depth = device.createTexture({
          size: [canvas.width, canvas.height],
          format: "depth24plus",
          usage: GPUTextureUsage.RENDER_ATTACHMENT,
        });
      }
      encoder = device.createCommandEncoder();
      cursor = 0;
      clear = true;
    },
    draw(id, ptr, n) {
      const mesh = meshes.get(id);
      if (!mesh) return;
      const slot = transformSlot(ptr, n);
      renderPass().setBindGroup(0, slot.render);
      pass.setVertexBuffer(0, mesh.buffer);
      pass.draw(mesh.count);
      if (stats) stats[2]++;
    },
    indirect(first, ptr, n, all, planes, count) {
      if (!asset || asset.first !== first) return 0;
      const slot = transformSlot(ptr, n);
      if (!bypass[all] || (all === 3 && !asset.widths)) return 0;
      if (all === 3) {
        if (count < 20 || count > 160 || count % 20) return 0;
        const batch = new Float32Array(memory.buffer, planes >>> 0, count);
        if (batch[17] !== count / 20) return 0;
        // A separate uniform per draw avoids overwriting the next 256-byte
        // transform slot. Reuse it across frames, uploading only live faces.
        slot.occluders ??= uniform(80 + 8 * 80);
        device.queue.writeBuffer(slot.occluders, 80, batch);
      } else if (all === 2) {
        if (count !== 20) return 0;
        device.queue.writeBuffer(
          transforms,
          slot.offset + 80,
          new Float32Array(memory.buffer, planes >>> 0, 20),
        );
      }
      asset.locked = true;
      device.queue.writeBuffer(transforms, slot.offset + 64, bypass[all]);
      // Non-depth builds bind one unused word to the common selector.
      asset.hiz ??= buffer(4, U.STORAGE);
      slot.select ??= bind(select, [
        [0, frameData],
        [1, transforms, slot.offset, 160],
        [2, asset.clusters],
        [3, asset.args],
        [6, asset.hiz],
      ]);
      endPass();
      const compute = encoder.beginComputePass();
      if (all === 3) {
        slot.reduce ??= bind(reduce, [
          [6, asset.hiz],
          [7, slot.occluders],
        ]);
        compute.setPipeline(reduce);
        compute.setBindGroup(0, slot.reduce);
        // Dispatch boundaries order storage writes between adjacent levels.
        for (const width of asset.widths) compute.dispatchWorkgroups(width);
      }
      compute.setPipeline(select);
      compute.setBindGroup(0, slot.select);
      compute.dispatchWorkgroups(1);
      compute.setPipeline(gather);
      compute.setBindGroup(0, asset.copy);
      compute.dispatchWorkgroups(asset.count);
      compute.end();
      renderPass().setBindGroup(0, slot.render);
      pass.setVertexBuffer(0, asset.vertex);
      pass.setIndexBuffer(asset.output, "uint32");
      pass.drawIndexedIndirect(asset.args, 0);
      if (stats) stats[2]++;
      return 1;
    },
    present() {
      if (clear) renderPass();
      endPass();
      device.queue.submit([encoder.finish()]);
      encoder = target = null;
      while (retired.length) retired.pop().destroy();
    },
    close() {
      closed = true;
      meshes.clear();
      context.unconfigure();
      device.destroy();
    },
  };
}
