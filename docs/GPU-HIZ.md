# R-024 · Indirect mesh drawing with hierarchical depth

For up to eight solid faces see [the batch API and three-panel control](MULTI-HIZ.md). The single-face controls below remain available.

Try the same [paged Quarry](QUARRY-HIZ.md) on desktop compute and offline WebGPU. The client supplies one known opaque rectangular face and an imported asset with up to 128 clusters. It can switch views without waiting for a previous frame. The normal game never reads the visibility result back to the CPU.

| Path | Desktop | Offline HTML |
| --- | --- | --- |
| GPU Hi-Z | `ROINA_GPU=1 dist-native/quarry-hiz/Roina` | `quarry-hiz.html?webgpu` |
| GPU frustum control | `ROINA_GPU=1 dist-native/quarry-hiz-control/Roina` | `quarry-hiz-control.html?webgpu` |
| Blood CPU Hi-Z | `dist-native/quarry-hiz/Roina` | `quarry-hiz.html` |
| Prior analytic occlusion | `ROINA_GPU=1 dist-native/quarry/Roina` | `quarry.html?webgpu` |

On Windows set `$env:ROINA_GPU = '1'` in PowerShell before starting the executable. In the browser, press Escape and choose **Try WebGPU**. Orbit with A/D, zoom with W/S and press C to keep the panel but disable culling. Press C again to remove the panel. Keep `model.rgeo` beside the executable for fine detail. A missing page leaves its coarse indices available.

## Connect a game

Follow the [paged model setup](MESH-PAGES.md#use-from-a-game) and include `hiz` alongside `pbr`, `meshasset` and `meshpages` in the manifest. Call `upload_pages` once and `draw_pages` once per view after submitting the opaque surface. Pass its exact world XY rectangle at constant Z. Omit the cover for gaps, cutouts, deformation or a nonresident surface. The draw must write depth at every point of the submitted rectangle. This implementation cannot discover arbitrary occluders from the colour buffer.

1. Blood owns page residency, camera transforms, LOD, the shader sources and the dispatch schedule. Page priorities and the coarse fallback are independent of depth rejection. Each bank uploads six immutable f32 bounds per cluster. The [packet builder](../native/modules/hiz/gpu/packet.blood) uses the [same projected edges](../native/modules/hiz/pyramid.blood) as the CPU reference. It shrinks coverage before f32 conversion. An uncertain view, near-plane crossing or viewport smaller than 48 pixels on either axis disables the depth pass.
2. On mode 3 draws, the [GLSL](../native/modules/meshasset/compute/backend.blood) and [WGSL](../native/modules/meshasset/webgpu/visibility.blood) kernels write all 161 × 91 cells, then reduce eight levels. A workgroup covers a column. Each distinct width identifies a mip. The maximum over valid children retains gaps and odd edges. Dispatch boundaries on WebGPU and storage barriers on GL order the passes. No previous coverage survives a camera cut.
3. After the sphere frustum check, each lane transforms the leaf box, expands for rounding and projects eight corners with the current matrix. A level proves occlusion only when **every** overlapping cell is strictly closer than the nearest possible point of the box, with a two-step 16-bit depth margin. A wholly contained gap keeps the draw. Ambiguous edge tiles retry at finer levels.
4. The ordered prefix sum and gather produce one indexed indirect command and up to 49,152 indices, even when the visible count is zero. Only the device consumes them during gameplay. Lighting, NPCs and simulation ticks have no dependency on this command.

The optional GL 4.3 context falls back to GL 3.3 selection on older systems. WebGPU setup failure keeps WebGL 2. Device loss stops the affected frame and offers restart to allocate fresh resources. For rollback, remove `hiz` from the paged project or choose one of the existing clients above.

## Verify the exports

```sh
for game in quarry-hiz-control quarry-hiz; do
  ./roina test "$game"
  ./roina build "$game" both
done
xvfb-run -a python3 tools/qa-blood-gpu-hiz.py
node tools/qa-blood-gpu-hiz.mjs
```

The [native check](../tools/qa-blood-gpu-hiz.py) reconstructs the exact index stream from the cooked model and CPU selection, repeats without the sidecar, compares initial RGB and forces the GL 3.3 fallback. The [browser check](../tools/qa-blood-gpu-hiz.mjs) compares all 96 swapchain frames, all 45 active depth chains and every indirect argument and index. The [boundary probe](../tools/blood-depth-probe.mjs) runs the shipped WebGPU selector on depth ties, an isolated gap, the last odd cell, a near-plane crossing and a camera jump. A separate pass checks device loss and WebGL fallback.

Read `checks/profiles/gpu-hiz-*.jsonl`. A `gpu_hiz` row records active levels, depth bytes (78,660 on active frames), reserved bytes including boxes, index capacity in bytes and CPU submission time in microseconds. The `pages` and `hiz` rows in profiling runs describe an independent CPU reference. The CPU reference runs after submission and contributes to profiled frame time. GPU timers in frame rows cover the whole frame when available. Diagnostic readbacks use separate runs. Use `ROINA_GPU=verify` only for validation.

The software-rendered 96-frame route submitted 298,254 indices with depth and 355,836 with frustum alone. With missing detail, desktop results were 270,894 and 323,184 respectively. The hierarchy adds nine dispatches to each active draw. A small scene may take longer despite fewer triangles. Keep it opt-in until measured on target devices.
