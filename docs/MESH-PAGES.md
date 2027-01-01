# Paged OBJ geometry and conservative GPU occlusion

Use the [Quarry viewer](../native/samples/quarry/viewer.blood) as a starting point for a game. Run these commands in the repository root with [Blood 0.0.28](BLOOD.md).

```sh
./roina new gallery --model native/samples/quarry/quarry.obj --paged
./roina test gallery
./roina build gallery both
```

Open `dist-web/gallery.html` offline or run the executable in `dist-native/gallery/`. Keep `model.rgeo` next to it. Try `?webgpu` in HTML or set `ROINA_GPU=1` for desktop compute. Without an available compute device, Blood selects the draw list for WebGL 2 or GL 3.3. See [device selection](WEBGPU.md).

A/D orbit and W/S zoom. C cycles **OCC**, **REF** and **OPEN**. OCC hides complete clusters behind the opaque shutter. REF keeps the shutter, camera and level of detail but skips the occlusion test. OPEN removes the shutter so the full object is visible. R resets the cache and camera. The included Quarry manifest uses 96 triangles per cluster. New projects use 128.

## Use from a game

Select `pbr`, `meshasset` and `meshpages`. The [cooker](LOD-COOK.md) builds a coarse and an original cut with matching borders. Unreducible clusters stay at original quality. Model format and [import limits](MESH-ASSETS.md) still apply.

1. Reserve one exclusive vertex bank and contiguous mesh IDs starting at `first` for every cluster and eight slots. Keep 255 for profiling. Call `upload_pages(first)` once in setup. Abort on failure.
2. Keep a fresh `MeshCache {}` per bank and scene. The render thread owns it. Draw the opaque occluder in the regular queue with depth writes enabled. Call `submit` before the asset.
3. Call `draw_pages(mut cache, first, camera, model, height, threshold, wall, work.enabled)` once per frame. Use the same camera as the frame, a positive uniform model scale for PBR, drawable height in pixels and a nonnegative pixel threshold. WebGPU queues buffer writes before submission, so a second cut in the same frame could overwrite the first. Use resident Prism for repeated instances.
4. Use `Cover {}` to disable occlusion. A valid cover represents one fully opaque **world XY rectangle** at fixed Z facing +Z. Specify its actual left, right, bottom, top and depth. Keep it inside the rendered solid area. Exclude holes, alpha cutouts, displaced edges and transparent surfaces. Recompute it when the surface moves or omit it when absent.

## What runs where

The Blood scheduler transforms bounds, traverses the camera frustum and estimates projected vertex error from focal length and the closest sphere depth. The example uses a 22 pixel threshold and an 8% preference for resident pages to reduce churn. Stable ties follow cluster order. OCC and REF intentionally prefetch from the same frustum to make comparisons reproducible. Hidden detail can consume cache space.

The eight most important requests pin their slots. Up to two page attempts per frame replace the oldest unpinned entries. Each page contains at most 768 little-endian 16-bit indices. Desktop reads exact, synchronous byte ranges relative to the executable. HTML decodes individual embedded pages with no network. A failed length or checksum check quarantines the leaf until reset. The coarse range always remains resident. Vertices stay in memory and HTML contains all encoded pages. This is two-level index streaming for one asset. Larger worlds still need vertex paging, asynchronous reads and a deeper hierarchy.

Blood constructs four side planes through the current eye and the edges plus a plane behind the surface. Invalid, backwards and near/far-clipped rectangles disable rejection. The GL 4.3 and WebGPU compute shaders transform these planes into model space. They reject only complete bounding spheres strictly inside the shadow volume, allowing for rounding. Surviving ranges are compacted into an indirect draw. There is no previous-frame dependency, depth pyramid or general scene-wide occluder discovery. The CPU path uses conservative world spheres. Device readback is restricted to tests.

## Reproduce the checks

```sh
./roina test quarry
./roina build quarry both
mkdir -p checks
dist-native/quarry/Roina --benchmark > checks/quarry.jsonl
ROINA_GPU=verify dist-native/quarry/Roina --benchmark > checks/quarry-gpu.jsonl 2> checks/quarry-gpu.log
python3 tools/qa-blood-pages.py
node tools/qa-blood-pages.mjs
```

The `pages` profile row reports a CPU reference cut in source order. Positive values are full triangle counts, negative values mean coarse, zero means hidden. The native test checks the actual GPU index stream, directed boundary edges, bounded loads, eviction and damaged sidecars. The offline test reads WebGPU commands and indices in an isolated browser, checks the replay at the same 640×360 as desktop, compares OCC and REF pixels outside the HUD at 1280×720 and tests reset. These checks measure correctness. They provide no physical GPU frame-time estimate.
