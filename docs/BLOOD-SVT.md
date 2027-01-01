# R-014 · Streaming virtual textures and spatial queries

Blood 0.0.28. Add `svt`, `visibility` or `world` independently to a sample's modules array. The export stages each selected directory's top-level Blood files. Tests live one level deeper. The four existing games keep their original manifests. The fifth client [Atlas](ATLAS.md) uses GPU feedback during play on desktop and offline HTML. The standalone fixtures exercise the general layouts separately.

## Try two agent calls

```sh
python3 tools/modules.py call svt '{"udim":1002,"v":0.5}'
python3 tools/modules.py call world '{"seed":17,"cx":-1,"x":32,"z":17}'
```

The first query returns page 6 at (2,1) of an 11-page image. Its root is mip 2 and a padded tile occupies 69,696 bytes. The second returns exactly the height of vertex (0,17) of cell (0,0) at the same seed. The JSON boundary limits keys and seeds to exact integers through 2^53−1. Neither wrapper opens files.

## RSVT version 1

One immutable directory per texture. [Layout](../native/modules/svt/layout.blood) uses a rectangular UDIM set. Row zero is V=0. UDIM = 1001 + column + 10 × row. Columns 1–10 and rows 1–100 describe the rectangle's dimensions. Each subimage has power-of-two dimensions at least one tile wide and high. The combined rectangle may reach 131072 × 131072 pixels. Local UVs range from 0 inclusive to 1 exclusive. For a shader use the sum of the zero-based cell and local UV, divided componentwise by the rectangle dimensions.

| Byte offset in asset.svt | Encoding |
|---|---|
| 0 | Four ASCII bytes RSVT |
| 4 and 8 | Little-endian u32 version 1 and format 1 (RGBA8) |
| 12 and 16 | Per-UDIM width and height in pixels |
| 20 and 24 | Square tile interior (128 or 256) and gutter per edge (0–16) |
| 28 and 32 | Columns and rows |

All six dimensions are little-endian u32. The manifest is exactly 36 bytes. Store each tile as raw row-major RGBA8 at `tiles/<id div 256>/<id>.rgba`, with exactly 4 × (tile + 2 × border)² bytes. Level zero comes first. Within a mip, X advances first. Divide the page grid by two rounding up at each level, ending at the first 1×1 grid. A texel in the last partial page uses the same aligned origin as its parent. At the maximum extent with 128 px tiles the table holds 1,398,101 entries (5,592,404 bytes).

An asset builder supplies each mip of the unified image, including a correct downsample across UDIM edges. [read_source_tile](../native/modules/svt/io.blood) reads only the needed spans from a raw mip file using 64-bit offsets. For an existing in-memory mip, use `extract_tile` or [extract_batch](../native/modules/svt/parallel.blood). All three read neighbours across internal edges and clamp at the outer boundary. Use at least one pixel of gutter for continuous bilinear filtering. Zero clamps within each individual page. Write tiles with `write_tile`, then publish `write_header` in a fresh directory. Do not mix layout versions or change a live texture's files.

## Streaming contract

1. Read the header once. Create a cache with 1–4096 slots, at most the page count and at most 256 MiB of resident CPU tile payload. Separately budget the GPU atlas, CPU/GPU tables, feedback, sorting scratch, transient read and an optional one-byte retry flag per page. Use one cache per asset revision. Preload the root with `read_tile` and `install` for initial coverage. All slots participate in LRU, including the root.
2. [shader](../native/modules/svt/shaders.blood) returns ES 3.00 feedback/sampling for kinds 0/1 and desktop 3.30 for 2/3. Supply normalized `vUV`, level-zero grid `uPages`, tile size `uTile` and `uLod` (negative for derivative-based selection). Render visible fragments to RGBA8UI with matching depth and coverage. Clear all channels to 255. Capture floor LOD and optionally a second pass with `uCoarser=true` to request ceil LOD for trilinear filtering. For reduced-resolution feedback account for the footprint change. Discard readbacks belonging to stale revisions.
3. [requests](../native/modules/svt/feedback.blood) consumes four bytes per pixel, a little-endian 24-bit page ID followed by mip. Concatenate the two passes if used. Reject incomplete buffers or more than 16 MiB. Ignore clear, mismatched and out-of-range records. Rank by decreasing coverage, finer mip, then ascending ID. Prefer small feedback surfaces. Sorting cost depends on distinct visible IDs.
4. [schedule](../native/modules/svt/cache.blood) mutates only caller-owned recency and returns misses within tile and byte limits. [stream](../native/modules/svt/stream.blood) is the synchronous disk variant and requires `std.sys.Fs`. A failed read leaves the existing tile intact, defers that ID until other work drains, and reports it. For asynchronous use, schedule on the cache owner, read the immutable files off-thread, check revision and budget again, then install in request order on the owner. Never share a mutable cache with workers.
5. Replay each update before the next batch. Clear the evicted R32UI entry, upload `pixels(cache,slot)` into its RGBA8 slot, then write slot + 1 at the new ID. Table zero means absent. Pack both textures row-major, using nearest for the table and linear without mip generation for the atlas. Specify `uTable`, `uAtlas` and `uBorder`. The table must fit every page and the atlas must fit every slot. On device loss discard pending work and rebuild resources. The shader and CPU `resolve` walk the same parent addresses. An entirely absent chain gives transparent black. Only explicit CPU touches affect recency.
6. Owned Blood vectors release on scope exit. Drop a cache on asset replacement. Release host GPU resources on the graphics owner. For a CPU cache in offline HTML, feed embedded RGBA pages directly to `install`. For GPU-only residency see the [packed Atlas profile and asynchronous queue](ATLAS.md#use-the-material).

## World and geometry

[world](../native/modules/world/world_grid.blood) regenerates a deterministic 33×33 height grid in millimetres per 32 m cell. Keys range from −(2^56−1) to +(2^56−1) on X and Z. Local offsets are canonical millimetres. Translate with integer arithmetic and convert to camera-relative metres only within ±8192 m per axis. The clipped range is a local rendering window. Persistence, terrain editing, LOD stitching and automatic client movement across cells are separate tasks.

[visibility](../native/modules/visibility/clusters.blood) accepts the frame camera and conservative XYZ-radius spheres, one coarse/fine triangle count and a geometric error in metres per candidate. Reuse the engine frustum in groups of 256. Sort survivors by camera distance, reserve coarse coverage up to global draw and triangle budgets, then refine by projected error. Use each selected source index to submit its chosen mesh. The default draw budget matches the existing queue. Stagger cosmetic updates by stable ID and `tick_stride`. Authoritative AI, movement and collisions require independent simulation.

This module is a two-level CPU selector. The separate [Atlas hierarchy](ATLAS.md#hierarchical-terrain) implements offline simplification, shared boundaries and three-level selection. Atlas now [streams fine index pages](ATLAS.md#geometry-pages). Vertices remain resident. The separate [Quarry GPU path](GPU-HIZ.md) supports visibility and depth-pyramid occlusion for paged geometry. The [CPU example](https://github.com/apekshik/three-nanite) and [WebGPU example](https://github.com/VictorZakharov/threejs-nanites) were design references. No Three.js dependency or third-party implementation is included.

## Reproduce

On Linux with the [existing compiler and SDL setup](BLOOD.md#build-from-source), Node and Playwright Chromium installed, run the following from the repository root.

```sh
xvfb-run -a python3 tools/test-blood-svt.py
node tools/qa-blood-svt.mjs
python3 tools/test-modules.py
python3 tools/bench-svt.py
```

The runner checks a sparse 64 GiB image, Blood check and lint, native release tests on one and four lanes, 32 seeds per property, guarded bounds and Mesa GL. Set `ROINA_SVT_ASAN=1` with Clang's sanitizer runtime to include AddressSanitizer. Browser QA drives the same resolver and tile bytes from import-free WASM, checks heap stability after warmup and compares actual framebuffer pixels. The C and JS fixtures only drive the device and make assertions.

The extraction benchmark compares the same inputs in 1/4/4/1 order, excluding disk, hashing and GPU work. It checks every output byte and stores samples in `checks/svt.csv`. Use `--sweep` to force multi-tile pool dispatch in a temporary build. Batch output is limited to 32 MiB. The default keeps less than 2 MiB inline to avoid paying pool overhead on small row copies. This threshold is a starting point for measurement on the target device.
