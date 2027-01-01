# WebGPU mesh rendering · R-033

Build `./roina build prism html`, open `dist-web/prism.html`, press **Esc** and choose **Try WebGPU**. You can also append `?webgpu` to the file URL. Press Esc to see the active backend and switch back. Zoom with W/S, orbit with A/D, compare **CULL** and **ALL** with C and reset with R. The HUD shows the number of clusters in the asset.

The same choice is available to [OBJ projects](MESH-ASSETS.md) using meshasset and pbr. WebGL 2 remains the default. WebGPU requires a browser and origin that expose it. The game works offline in supported browsers. If setup fails, the adapter falls back to WebGL 2 and reports that in the menu. A device lost during play stops the game and offers restart or WebGL 2.

## Scope

This is GPU culling and indexed submission for **one fully resident static model**, which can be drawn multiple times. It supports the existing six PBR slots. Geometry is neither simplified nor streamed. The [terrain hierarchy](ATLAS.md#hierarchical-terrain) and [Relay pages](GAME-SDK.md#virtual-mesh-pages) remain separate. The optional path excludes vtlive and clusterpages. Other games keep their existing renderer. Desktop uses Blood selection with OpenGL 3.3.

## Frame contract

1. The [Blood module](../native/modules/meshasset/webgpu/backend.blood) supplies the [material](../native/modules/meshasset/webgpu/material.blood) and [compute](../native/modules/meshasset/webgpu/visibility.blood) shaders as WGSL. The browser adapter negotiates the device and binds buffers. No scene selection runs in JavaScript.
2. Setup uploads one 40-byte-per-vertex bank, 32-bit source indices and 32 bytes per cluster. Each record contains a local bounding sphere, first index, index count and two reserved words. The importer enforces at most 128 clusters and 16,384 triangles. The compacted index buffer has the same capacity as the source.
3. Call draw_asset after submit with the same camera. The projection in the 48-word frame is authoritative. A 128-lane workgroup transforms the six clip planes into object space and tests the spheres with a rounding margin. ALL bypasses the plane tests. A parallel inclusive scan yields ordered index ends. Inactive lanes contribute zero.
4. A second dispatch copies the selected index ranges in source order. The first five output words hold index count, instance count, first index, base vertex and first instance. The [adapter](../native/platform/mesh-gpu.js) binds the compacted buffer and calls drawIndexedIndirect once per asset instance. No visibility result crosses back to the CPU in play. An empty view draws zero indices.
5. The same encoder orders scene, compute, indirect draw and overlays. Transform records use distinct 256-byte slots, up to 512 draws per frame including overlays. Persistent buffers and depth attachment belong to the device. Resizing replaces depth, and closing destroys the device. The device never goes to a worker.

The WebGPU path adds a compute scan, index copies and pass transitions. They can cost more than CPU culling on small assets. Compare frame times on target hardware before changing the default.

## Verify

```sh
./roina test prism
./roina build prism both
mkdir -p checks
dist-native/prism/Roina --benchmark > checks/prism.jsonl
node tools/qa-blood-mesh.mjs
node tools/qa-blood-webgpu.mjs
```

The [WebGPU check](../tools/qa-blood-webgpu.mjs) uses offline Chromium and software Vulkan. It adds readback only in the test page and compares every GPU argument block, selected cluster range, compacted index and the final simulation state with the native replay. Live checks exercise the CULL/ALL image, zoom, orbit, portrait resize, reset and fallback both before and after claiming the canvas. GPU and CPU bounds can make different conservative choices close to a clip plane. Visible geometry must survive.

Use `?webgpu&benchmark` for the recorded route or `?webgpu&profile` for live controls. An asset_gpu trace reports the starting slot, total cluster count and bypass flag. Per-frame visibility and GPU timing are unavailable in this path. Frame timing includes CPU encoding and submission. Use `?benchmark` for the WebGL 2 reference with per-cluster CPU results.
