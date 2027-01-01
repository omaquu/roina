# GPU mesh rendering · R-033 and R-035

See [R-024](GPU-HIZ.md) for the optional depth hierarchy ahead of selection and gather in the paged Quarry build. The two-dispatch resident path below remains available.

Build `./roina build prism html`, open `dist-web/prism.html`, press **Esc** and choose **Try WebGPU**. You can also append `?webgpu` to the file URL. Press Esc to see the active backend and switch back. Zoom with W/S, orbit with A/D, compare **CULL** and **ALL** with C and reset with R. The HUD shows the number of clusters in the asset.

The same choice is available to [OBJ projects](MESH-ASSETS.md) using meshasset and pbr. WebGL 2 remains the default. WebGPU requires a browser and origin that expose it. The game works offline in supported browsers. If setup fails, the adapter falls back to WebGL 2 and reports that in the menu. A device lost during play stops the game and offers restart or WebGL 2.

## Native compute

Build once with `./roina build prism both`. The native executable selects the device during startup. The HTML export has its own WebGPU switch. Both options use the same [Blood bank and draw path](../native/modules/meshasset/gpu/submission.blood). The desktop [GLSL kernel](../native/modules/meshasset/compute/backend.blood) uses the same cluster format, prefix scan and compaction order as the WGSL shader.

```sh
ROINA_GPU=1 dist-native/prism/Roina
```

In Windows PowerShell, from the extracted prism folder, run the following.

```powershell
$env:ROINA_GPU = '1'
.\Roina.exe
Remove-Item Env:ROINA_GPU
```

Look for "GL mesh compute active" on stderr. Without the variable or a compatible OpenGL 4.3 context and entry points, Blood selects visible clusters on the CPU and uses ordinary OpenGL draws. Shader errors are fatal and reported. The [desktop device](../native/platform/mesh-compute.h) owns its buffers and releases them on shutdown. Two dispatches separated by a shader-storage barrier produce one DrawElementsIndirect call per instance. Command and element barriers protect the consumer. Only the verify mode reads indices back.

## Scope

Prism supports multiple instances of one resident static model. [Quarry](MESH-PAGES.md) uses the same device for two levels of detail, a streamed index cache and optional occlusion behind a solid rectangle. Both support six PBR slots. The [terrain hierarchy](ATLAS.md#hierarchical-terrain) and [Relay pages](GAME-SDK.md#virtual-mesh-pages) remain separate. The optional path excludes vtlive and clusterpages. Other games keep their existing renderer. The default desktop path uses Blood selection with OpenGL 3.3.

## Frame contract

1. The [Blood module](../native/modules/meshasset/webgpu/backend.blood) supplies the [material](../native/modules/meshasset/webgpu/material.blood) and [compute](../native/modules/meshasset/webgpu/visibility.blood) shaders as WGSL. The browser adapter negotiates the device and binds buffers. No scene selection runs in JavaScript.
2. Setup uploads one 40-byte-per-vertex bank, 32-bit source indices and 32 bytes per cluster. Each record contains a local bounding sphere, first index, index count and two reserved words. The importer enforces at most 128 clusters and 16,384 triangles. The resident compacted buffer matches the source capacity. The paged path reserves 6,144 extra source words and caps output at 49,152 indices. Draw uniforms occupy 160 bytes per 256-byte slot, with five vec4 occlusion planes from byte 80.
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

## Verify native compute on Linux

Run on a desktop or with Xvfb exposing GL 4.3. The QA program checks each of 96 indirect commands, ordered visible IDs and compacted indices against the CPU replay. It also checks the cooked bank digest and final game state.

```sh
mkdir -p checks
dist-native/prism/Roina --benchmark > checks/prism.jsonl
ROINA_GPU=verify dist-native/prism/Roina --benchmark > checks/compute.jsonl 2> checks/compute.log
node tools/qa-blood-compute.mjs
```

Keep verify mode out of performance measurements. Its readback synchronizes the device. Changing the cooked model requires updating the expected index digest in the test after review.
