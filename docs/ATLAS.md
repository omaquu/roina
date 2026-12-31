# Atlas · Glacial Reach

Atlas tests [hierarchical terrain detail](#hierarchical-terrain) and the [Blood virtual texture system](BLOOD-SVT.md) together. Download the [export artifacts](BLOOD.md#get-the-builds) for this branch. Open `atlas.html` offline, or extract the desktop client and run Roina inside the atlas folder. Keep both `atlas.rsvt` and `atlas.rgeo` beside the executable.

Pan with **WASD** or the arrow keys. Press **C** for close, map and survey views. Move across the middle of the archipelago to cross the UDIM boundary. The upper right shows occupied texture slots. **P** or **Space** pauses movement while loading continues. **R** resets the scene and cache. **Escape** exits. Missing desktop data leaves the relief material visible and shows **ASSET OFFLINE**. Replace the pack and reset to try again.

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
