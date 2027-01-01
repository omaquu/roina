# Atlas · Glacial Reach

Atlas tests [hierarchical terrain detail](#hierarchical-terrain) and the [Blood virtual texture system](BLOOD-SVT.md) together. Download the [export artifacts](BLOOD.md#get-the-builds) for this branch. Open `atlas.html` offline, or extract the desktop client and run Roina inside the atlas folder. Keep both `atlas.rsvt` and `atlas.rgeo` beside the executable.

Pan with **WASD** or the arrow keys. Press **C** for close, map and survey views. Move across the middle of the archipelago to cross the UDIM boundary. The upper right shows occupied texture slots. **P** or **Space** pauses movement while loading continues. **R** resets the scene and cache. **Escape** exits. Missing desktop data leaves the relief material visible and shows **ASSET OFFLINE**. Replace the pack and reset to try again.

## Ridge Pass

Launch `atlas-ridge.html` or the executable in `atlas-ridge/` with both packs beside it. In the low view W/S moves along the shore and A/D turns the camera. Press C to rise above the ridge, switch to a map and return to water level. The ordinary `atlas` build keeps its survey views. Ridge Pass enables adaptive culling. Three additional builds follow exactly the same cameras. Use [atlas-ridge-hiz](RIDGE-HIZ.md) for hierarchical depth. Use `atlas-ridge-full` for the previous always-on filter and `atlas-ridge-control` for frustum selection alone.

### What gets removed

1. The [grid cooker](../tools/atlas-grid.blood) samples 65 vertical planes at 2 m intervals along X from −64 to 64 m. On each plane it stores 32 strips covering Z from −32 to 32 m. Each 16-bit word stores a lower and upper height in decimetres, rounded outward and widened one further step within the nonnegative height domain. The table occupies 4,160 bytes. No extra GPU buffer or external pack is required.
2. Five half-metre samples bound each strip. Every admissible triangle fits inside one 2 m grid cell. Consequently the surface along a grid line interpolates a subset of those samples at every detail level. The [client tests](../native/samples/atlas/views/active.blood) check every strip against the vertex bank and every triangle against this assumption.
3. After the frustum, detail and residency checks, [Blood](../native/modules/occlusion/horizon.blood) tests a world-space box against the planes between the eye and the nearest edge of the box in either X direction. It bounds all rays to the box. One plane beyond the farthest corner of the near clip rectangle must place all rays above the terrain. At a later plane all must pass below it. Continuity then guarantees an intervening surface. Margins cover horizontal and vertical uncertainty and require separation of at least two 16-bit depth steps. Ambiguous results keep the patch.
4. The [client](../native/samples/atlas/geometry/detail.blood) removes proven hidden IDs before mapping them to physical mesh slots. One ordered list feeds both shading and SVT feedback. A camera jump, reset, resize or missing fine page uses the current camera and ready cut. If an entire cut would disappear, keep it.

The module is for an opaque, unbroken height field with these grid dimensions and conservative bounds at every supported LOD. Disable the filter if the surface has holes, alpha cutouts, unbounded deformation or missing root coverage. It can miss opportunities along Z or around saddles. It does not test arbitrary meshes, read the GPU depth buffer, cancel geometry requests or change the LOD budget.

### Adaptive occlusion

The [Blood policy](../native/modules/occlusion/adaptive.blood) owns one fixed-size history per field. For each frame call `begin` once, `classify` for each candidate and `finish` with the number actually removed. Each of the 256 logical IDs must describe the same immutable box across frames. Advance the revision before changing sections or box bounds. No tile pointers or GPU resource IDs are retained.

- At eye height 25.5 m or higher (the upper limit of the encoded height range) keep the whole frustum selection. A high eye can still see a ridge in front of a distant slope. Skipping deliberately permits extra draws.
- For a stationary camera reuse a verdict only on consecutive frames with an identical ten-value camera and revision. A different logical ID still needs its own proof. Physical slot reuse has no effect on a logical ID.
- After three tested frames without a removal, skip up to four frames. Recheck on the next frame. Movement invalidates every cached verdict immediately. A jump greater than 1 m in any eye or target coordinate also cancels the pause. A changed projection, new revision, reset or frame gap starts fresh.
- Before requesting finer geometry the [client](../native/samples/atlas/views/active.blood) moves a group to the back only if its entire parent was hidden at the exact same camera and revision. The two partitions retain their internal order. Keep all requested groups and their pins. In-flight reads and the current frame's proof remain independent of this hint.

### Query one patch

```sh
python3 tools/modules.py call occlusion '{"patch":118}'
python3 tools/modules.py call occlusion '{"patch":118,"eye_y":33}'
```

The first query uses eye (3, 1.9, 5) m. Its 8 m patch is hidden, saving 512 triangles per pass if selected. The raised eye retains the patch. IDs are row-major within the three levels beginning at 0, 8 and 40. The headless query uses the same cooked sections and height bounds. It tests potential occlusion independently of frustum, residency and the client's all-hidden safeguard.

The adaptive query runs a path in a fresh history. The first example performs one test and uses seven cached results. The second keeps all eight frames without a test. Use `step_z` in metres per frame to move along Z. The entire path must remain within the field.

```sh
python3 tools/modules.py call adaptive '{"patch":118,"frames":8}'
python3 tools/modules.py call adaptive '{"patch":118,"eye_y":33}'
python3 tools/modules.py call adaptive '{"patch":2,"step_z":0.25}'
```

### Compare the two exports

```sh
python3 tools/qa-blood-occlusion.py
for game in atlas-ridge-control atlas-ridge-full atlas-ridge atlas-ridge-hiz; do
  python3 tools/blood.py test "$game"
  python3 tools/blood.py build "$game" both
  dist-native/"$game"/Roina --self-test
done
xvfb-run -a python3 tools/qa-blood-ridge.py
node tools/qa-blood-ridge.mjs
```

The [desktop test](../tools/qa-blood-ridge.py) compares cold RGB frames, then runs the 96-frame route with and without the fine index pack. The [offline browser test](../tools/qa-blood-ridge.mjs) records ordinary timings separately from a deterministic run. In that run it delays the first geometry reads, waits for actual file and GPU completions between presentations, disables multi-draw to observe each submitted range and compares every colour and feedback image. Only the test reads pixels. It also checks return to view, resize, reset and recovery from WebGL context loss.

Inspect `checks/atlas-ridge.png` and `checks/profiles/atlas-ridge-*.jsonl`. Compare [occlusion rows](PROFILER.md#atlas-geometry) within each run. Asynchronous reads can change when detail arrives across runs. The [CPU workload](../tools/qa-blood-occlusion.blood) compares 64 independent seeded fields, each with 256 boxes over 24 frames, against the full test. It exercises changing surfaces, camera jumps, high views and empty cuts. It measures the number of tests avoided and checks visibility without rendering a larger world.

For a separate timing run use `node tools/bench-blood-ridge.mjs` with a display or `xvfb-run -a`. Run it alone. It records all 96-frame traces in `checks/ridge-bench/`, alternating control, full and adaptive builds in ABCCBA BCAACB order for each target. Each output row reports medians of four runs. `mask_us` covers the entire 96-frame mask calculation. The three percentiles are per-frame times. `saved` counts removed main-pass triangles. Time savings in one stage need not improve frame time.

## Hierarchical terrain

The [Blood grid cooker](../tools/atlas-grid.blood) processes the same 257 × 129 height field as the client. It generates three local index patterns, 40 error bounds and 168 height bounds during the build. All meshes reference one vertex buffer. The default client requests high-detail indices during play. Every boundary retains the source positions and normals at half-metre intervals, including a coarse edge facing several finer neighbours. The [simplifier](../native/modules/clustergrid/grid.blood) checks the vertical error at dense vertices and where simplified edges cross dense triangle edges. At those intersections the largest difference can exceed the error at the vertices alone.

| Level | Patches | Side | Interior step | Triangles per patch |
|---|---:|---:|---:|---:|
| Root | 8 | 32 m | 2 m | 704 |
| Intermediate | 32 | 16 m | 1 m | 576 |
| Leaf | 128 | 8 m | 0.5 m | 512 |

The [selector](../native/modules/clusterlod/cut.blood) accepts a forest of up to 256 nodes. Parents precede children and have either zero or four children. Provide conservative world-space bounding spheres for each subtree, a ten-value engine camera, viewport height in pixels, tolerance in pixels, triangle budget and logical draw limit. The result includes the view-projection matrix, selected zero-based IDs in source order and the triangle count. A valid empty result is possible when all roots lie outside the frustum. Invalid input or insufficient budget for visible roots returns an invalid result with no partial output.

[Atlas](../native/samples/atlas/geometry/detail.blood) starts with complete visible root coverage. It prioritizes the greatest projected vertical error at the front of the sphere. The 3 px tolerance is a refinement target subject to the 14,336 triangle and 32 patch limits per pass. The selector replaces a parent with its visible children only when all four are ready. The root must be available. The chosen IDs feed both the main view and the feedback pass, including during fallback. These choices do not affect movement, simulation time or the texture scheduler.

## Geometry pages

The [Blood page pool](../native/modules/clusterpages/pool.blood) tracks logical groups, outstanding reads, protected slots and retry times. The [Atlas loader](../native/samples/atlas/geometry/paged.blood) uses the same camera, projected error order and triangle budget as the preloaded control. It asks for the first 16 leaf groups in the selector’s split order. The page number is the intermediate node ID minus eight. All four siblings enter one slot in a single upload. When a group is missing, Blood selects again using the ready groups. This rechecks the budget even if a clipped parent costs more triangles than its visible child. Above 16 wanted groups, the least urgent refinements can remain at parent detail.

| Terrain payload | Bytes |
|---|---:|
| 33,153 shared vertices | 1,326,120 |
| Eight root and 32 intermediate index lists | 144,384 |
| Initial GPU upload, excluding the sky | 1,470,504 |
| 16 reusable sibling slots | 196,608 |
| Total reserved for terrain | 1,667,112 |
| All tiers preloaded with `atlas-static` | 1,863,720 |
| Flat control with `atlas-reference` | 7,864,320 |

The device reserves a contiguous index buffer after creating the shared vertex bank. A successful page write seals the static prefix. Dynamic mesh IDs 43–106 refer to four ranges per slot. The logical leaf ID stays independent of that physical location. No per-page allocation or compaction is required on the GPU. These figures exclude sky, UI, textures, temporary CPU storage and driver overhead. The full vertex bank remains resident.

### Pack and lifetime

- The [cooker](../tools/atlas-grid.blood) writes a raw 393,216-byte `atlas.rgeo` alongside a matching checksum table in the compiled client. Group `g` begins at byte `g * 12288` for `0 <= g < 32`. Each group covers a 16 m square. Its four 8 m children follow row-major order. Each child has 1,536 little-endian unsigned 16-bit indices. Blood verifies the length, per-page FNV-1a checksum and vertex bounds. The checksum detects accidental damage and misplaced groups. It provides no authenticity guarantee.
- The owner reserves two read tickets alongside the four texture tickets. Desktop shares one background SDL reader across both assets. HTML embeds both source packs and reads slices of immutable Blobs. The entire offline source remains in memory. Up to two geometry pages (24,576 bytes) can arrive per presentation. No GPU handle or borrowed Blood slice crosses an asynchronous boundary.
- The pool protects current demand and replaces the least recently wanted unprotected slot. A superseded or unneeded ticket drains without publication, even after a rapid reversal. A failed GPU write invalidates the slot. Failed reads and writes retry after 60 frames. An absent geometry pack leaves the coarse terrain usable. After replacing a missing desktop pack, press **R** to reopen both files. Reset and device loss invalidate outstanding work.
- The `clusterpages` module supplies the pure residency and decoding functions. It can be staged without Atlas, a filesystem or a display. For the Atlas transport, enable `clusterlod`, `clusterpages`, `svt` and `vtlive` in the sample manifest. Disable `clusterpages` for the preloaded control. Removing `clusterlod` also disables Atlas paging.

Desktop OpenGL batches the visible ranges with `glMultiDrawElements`. WebGL 2 uses `WEBGL_multi_draw` when available and otherwise draws each selected range in order. A grouped pass is one API call even when the device processes many subdraws. The profiler counts API calls in `frame.draws`. A `geometry` row records logical patches in `draws`, selected triangles per pass, per-tier counts, ordered selection checksum, successful payload bytes and total allocated bytes. The frame counter in these rows resets with the scene.

## Use the material

The [manifest](../native/samples/atlas/game.json) selects API 2, the `svt`, `vtlive` and `clusterlod` modules and the `atlas` texture profile. HUD is optional for other clients. See the [camera and draw loop](../native/samples/atlas/atlas.blood) and [material shaders](../native/samples/atlas/material.blood). The pack builder and device transport are gated by the manifest. Clients without the modules ship neither the embedded texture nor the extra device code.

1. Store a flat `vt.Live` per scene. Call `vt.update` once before drawing. Change the revision on a discontinuity. Atlas uses an 8 m movement along either axis, a camera mode change or a viewport resize. Old feedback and obsolete detail reads are discarded. The root covers the whole asset across views.
2. Supply world-space bounds with `Queue.add_world`. Use `clusterlod.select` or the original flat `prepare_draws` path. Submit the same selected patch IDs and model to the main material and to `vt.capture`. Both passes share the camera. The sky and HUD never produce requests. Frustum culling skips entire patches outside the view. Depth testing filters hidden feedback fragments.
3. Scale feedback UV derivatives by the ratio of feedback to presentation dimensions. The depth-tested 96×54 RGBA8 surface stores the same four bytes as the standalone integer fixture. Disable dithering, clear to white, and reserve one in four fractional-LOD samples for the coarser tap. One fenced pixel buffer can be outstanding. If still busy, skip the pass. Poll with a zero timeout.
4. [Blood residency](../native/modules/vtlive/residency.blood) ranks coverage with the shared parser, protects the coarsest page and up to 47 requested pages, and reuses the least recently touched unprotected slot. [The pump](../native/modules/vtlive/pump.blood) alone needs the host for I/O and GPU work. It rotates across four tickets and publishes at most two complete tiles per frame. A failed page waits 60 presentations before retry. Invalid replies never overwrite a resident slot.
5. The [SDL adapter](../native/platform/vt.h) uses one background reader and four bounded buffers. The [offline adapter](../native/platform/vt.js) decodes the embedded source to a Blob and reads slices asynchronously. Neither holds pointers into Blood across calls. Only the owner updates the R32UI page table and RGBA8 atlas. It clears the old ID, uploads pixels, then publishes slot + 1. Reset, exit and WebGL loss release outstanding work.

## Packed profile and budgets

The [Blood cooker](../tools/atlas-cook.blood) evaluates the same terrain as the mesh. It processes strips through the task pool, downsamples the whole texture before cutting pages and samples gutters across the internal seam. The fixed profile has two 1024² UDIMs (1001 and 1002), 2048×1024 combined. Five levels contain 128 + 32 + 8 + 2 + 1 pages. The 36-byte RSVT header is followed by all 171 raw pages in ascending ID order. Page offset is `36 + 69696 * id`. Layout changes require a matching material, pack and residency profile. This sample does not embed a 128K asset.

| Resource | Bound |
|---|---|
| One 128² RGBA8 tile with a two-texel gutter | 132² × 4 = 69,696 bytes |
| Tile payload uploaded per presentation | 139,392 bytes |
| Physical texture, 8 × 6 slots | 3,345,408 bytes |
| Page table | 171 × 4 = 684 bytes |
| Feedback colour or pixel buffer | 20,736 bytes each |
| Source pack | 11,918,052 bytes |

The physical texture figure excludes the table, feedback/depth surfaces, transient buffers, driver overhead and HTML source. The offline package contains the entire encoded pack in memory. Desktop reads only requested byte ranges. Live page selection and simulation run on the owner thread. Four pending reads do not imply four compute threads.

## Reproduce

Use the [pinned compiler and dependencies](BLOOD.md#build-from-source) and Playwright Chromium. On Linux with a display or Xvfb run the desktop check before the browser check.

```sh
BLOOD_THREADS=1 python3 tools/blood.py test atlas
BLOOD_THREADS=4 python3 tools/blood.py test atlas
BLOOD_THREADS=4 python3 tools/blood.py build atlas both
python3 tools/blood.py test atlas-static
python3 tools/blood.py build atlas-static both
python3 tools/blood.py test atlas-reference
python3 tools/blood.py build atlas-reference both
dist-native/atlas/Roina --self-test
BLOOD_THREADS=1 xvfb-run -a python3 tools/qa-blood-atlas.py
node tools/qa-blood-atlas.mjs
```

Build `atlas-static` to measure the cost of paging against the same three levels of detail. Use `atlas-reference` for the flat control. Omitting `clusterlod` from the Atlas manifest also switches to the [flat renderer](../native/samples/atlas/geometry/reference.blood) and skips the grid cooker. Keep the module enabled for the comparison suite. All three variants use the same texture bytes, camera tape and simulation. The workflow retains only the main Atlas export in the downloads.

The [desktop test](../tools/qa-blood-atlas.py) compares serial and pooled packs byte for byte, starts from another directory, runs the recorded route with and without profiling and exercises missing, truncated and misplaced pages. The [offline test](../tools/qa-blood-atlas.mjs) compares the embedded bytes, target selections and final simulation state with desktop. Both checks compare each settled selection against the matching preloaded frame. The timing of individual reads may differ. It also delays reads, reverses direction, changes the viewport, forces eviction and short reads, rejects the entire middle level, disables multi-draw, loses the WebGL context and restarts. It compares actual main and feedback index ranges on both draw paths.

Inspect `checks/profiles/atlas-*.jsonl` and `checks/atlas.png`. The [profiler](PROFILER.md) records frame times, p95 and p99. Each `svt` row precedes its frame row. Its frame number and revision restart on scene reset. A feedback row counts distinct visible pages, misses, misses with a resident ancestor and uncovered misses before new uploads. Pending includes the initial header. Resident bytes count occupied slots. Upload bytes in the SVT row cover only tile pixels. The general frame counters also include other uploads and feedback draws. The scheduling of I/O can vary without affecting simulation.
