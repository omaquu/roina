# R-044 · Several opaque surfaces in one depth hierarchy

[Quarry](../native/samples/quarry/viewer.blood) can draw three shutters at different depths. The upper one overlaps the left wall and the lower one leaves an opening. Press **C** to disable occlusion while keeping the walls. Press it again to remove the walls. Use **A/D** to orbit, **W/S** to zoom and **R** to reset.

| Build | First view | Desktop | Offline HTML |
| --- | --- | --- | --- |
| `quarry-many` | Three shutters, depth culling | `ROINA_GPU=1 dist-native/quarry-many/Roina` | `quarry-many.html?webgpu` |
| `quarry-many-control` | Same geometry, frustum culling only | `ROINA_GPU=1 dist-native/quarry-many-control/Roina` | `quarry-many-control.html?webgpu` |

Omit the environment variable or query string to use Blood CPU visibility on GL 3.3 or WebGL 2. This also handles devices without the optional GL 4.3 compute or WebGPU path. Keep the desktop package's `model.rgeo` beside the executable for fine detail.

## Use from a game

Start with the [paged model setup](MESH-PAGES.md#use-from-a-game) and include `hiz` in the manifest alongside `meshpages`, `meshasset` and `pbr`. Call `upload_pages` once. Submit the solid geometry first, then pass its world-space rectangles to [draw_pages_batch](../native/modules/meshpages/pages.blood) once per frame for the same view. The shared page bank supports a single cut per frame. Inside a draw function that has `needs { Host }` and a mutable `s.pages` cache, two already rendered panels could use this call.

```blood
let walls = [
    Cover {left:-0.8,right:-0.2,bottom:-0.8,top:0.8,z:1.0},
    Cover {left:0.2,right:0.8,bottom:-0.8,top:0.8,z:0.4}
]
if !draw_pages_batch(mut s.pages,8,camera,model,height,22.0,walls,work.enabled) {
    return false
}
```

- Supply up to **eight** axis-aligned XY faces at constant Z. Each must write opaque depth everywhere inside its rectangle. Use the same dimensions for the triangles and the cover. Leave out cutouts, transparent or deforming surfaces and any faces that did not draw this frame. The engine cannot infer holes in the supplied rectangles.
- Back-facing, degenerate, offscreen and unsafe projections are individually discarded. An empty or oversized list, a viewport below 48 pixels on either axis or no safe faces leaves frustum selection in control. Without the `hiz` module, only a single rectangle can use the earlier analytic test.
- `draw_pages` still takes one `Cover`. Pass `[]` to the batch API or `Cover {}` to the single API to disable depth rejection. Page loading, coarse fallback, simulation and NPC navigation are independent of this decision.

## Coverage and cost

[Blood](../native/modules/meshpages/hiz/active.blood) packs the accepted faces in input order. Each 80-byte record has four inward-padded edge tests and a conservative far depth. Word 17 of the first record holds the current count. Both host adapters validate this count against the upload length. The WebGPU reduction pass uses a separate 720-byte uniform per active draw slot with an 80-byte prefix. The ordinary transform and selection buffers keep their existing layouts.

At each 161 × 91 base cell the [GLSL](../native/modules/meshasset/compute/backend.blood) and [WGSL](../native/modules/meshasset/webgpu/visibility.blood) kernels take the minimum far depth among faces that each cover the entire cell. Two partial faces cannot fill a gap. Unproven cells stay at depth 1. The next eight levels take the maximum over valid children. The [existing box test and indirect draw](GPU-HIZ.md) consume this current-frame hierarchy without gameplay readback. The CPU reference rasterizes the same validated faces independently.

The depth bank still uses 78,660 bytes plus 24 bytes per cluster for bounds. There are nine depth dispatches per active draw regardless of panel count. The base pass tests more edges as the count increases. The `gpu_hiz` profile row reports the active `occluders` count. Its `reserved` field includes depth and bounds only. Compare frame time on the intended GPU before enabling this in a game.

## Reproduce the checks

```sh
for game in quarry-hiz quarry-hiz-control quarry-many quarry-many-control; do
  ./roina test "$game"
  ./roina build "$game" both
done
xvfb-run -a python3 tools/qa-blood-gpu-hiz.py
node tools/qa-blood-gpu-hiz.mjs
```

The [desktop test](../tools/qa-blood-gpu-hiz.py) reconstructs the indirect index stream from the CPU selection, repeats with missing detail pages and exercises fallback. The [browser test](../tools/qa-blood-gpu-hiz.mjs) checks the three distinct depths, clear cells and every reduction level on the 45 active frames. It compares the ordered indices and all 96 images against the corresponding reference paths. A separate WebGPU probe reuses a full eight-face uniform with just one updated record and checks all 19,665 depth values for stale faces. The multi-panel desktop replay submitted 292,692 indices with depth and 355,836 in its paired control. This measures geometry saved. GPU timing depends on the device.
