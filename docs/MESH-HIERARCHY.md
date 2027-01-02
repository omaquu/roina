# Three levels of detail for imported models · R-025

Use this path when one part of a static model should retain full detail while a neighbouring part uses cheaper geometry. The same Blood code picks the draw ranges on native OpenGL 3.3 and HTML WebGL 2.

## Try it

Follow the [SDK prerequisites](GAME-SDK.md#first-game) and choose a new project name.

```sh
./roina new gallery --model native/samples/quarry/quarry.obj --hierarchy
./roina test gallery
./roina run gallery
./roina build gallery both
```

W/S zooms, A/D orbits, P pauses, R resets. C cycles **AUTO** (22 pixel error target), **ROOT** (coarsest geometry) and **MISSING** (request high detail but withhold the first leaf). Watch the submitted triangle count as you zoom or switch modes. Small models with locked seams may keep the same triangle count at every level.

The viewer uses the API 2 modules `pbr`, `hud`, `clusterlod` and `meshtree`. In `game.json`, `tree_model` selects the local OBJ and `tree_limit` caps the number of triangles per leaf. New projects default to 128. The Quarry comparison uses 96. Use one vertex bank per project. The [standard viewer](MESH-ASSETS.md) and this hierarchy each own that bank.

The [OBJ rules](MESH-ASSETS.md#asset-contract) apply. Use 16–16,384 triangles after triangulation, at most 8 MiB and 1–256 triangles per leaf. The importer rounds up the required leaf count to a multiple of 16. The result must fit 128 **nonempty** leaves. For example, 17 triangles and a limit of 1 would require 32 leaves. Raise the limit to 2. A limit of 96 supports up to 12,288 triangles. A limit of 128 supports all 16,384.

## Probe from an agent

```sh
python3 tools/modules.py call meshtree '{}'
python3 tools/modules.py call meshtree '{"received":4}'
python3 tools/modules.py call meshtree '{"damaged":5}'
```

The [probe](../native/api/meshtree.blood) imports the actual Quarry OBJ, places the eye four bounding radii from its centre, and defaults to 1080 pixels tall, one pixel tolerance and 1,400 triangles. Change `distance`, `height`, `tolerance_px` and `budget` to test other views. `received` is the highest delivered page ID. `missing` skips an ID and `damaged` flips a byte before validation. Zero disables each fault.

| Input | Roots | Branches | Leaves | Triangles | Resident index bytes |
|---|---:|---:|---:|---:|---:|
| `{"received":0}` | 1 | 0 | 0 | 850 | 5,100 |
| `{"received":4}` | 0 | 4 | 0 | 1,114 | 11,784 |
| `{"damaged":5}` | 0 | 1 | 12 | 1,336 | 19,662 |
| `{}` | 0 | 0 | 16 | 1,400 | 20,184 |

The digest covers the little-endian index bytes actually selected. Resident bytes count all decoded index payloads including fallbacks. They exclude vertex storage, encoded source, allocator overhead and draw copies.

## Integrate a custom client

The [Blood importer](../native/modules/meshasset/cook/tree.blood) welds one vertex bank, partitions the model spatially, then simplifies groups of four twice. Exterior and attribute seams stay locked. Each parent sphere encloses all its child spheres. Its error bound adds that reduction's maximum displacement to the largest child bound. Leaves have zero error. With R roots, page IDs run through R roots, 4R branches, then 16R leaves. The four children of page i start at R + 4i. There are at most 168 pages and 49,152 welded vertices.

For a standalone Blood build, generate the same source with `python3 tools/mesh_hierarchy.py model.obj --limit 128 > imported.blood`. Skip that step when the SDK stages `tree_model`. In both cases the generated file provides the extent, directory, vertex bank, individual index packets and root loader.

1. Call `tree_open()` once. Reject an asset with zero pages. Roots stay pinned. Pass the camera in model space using the engine's ten-value layout, plus viewport height, positive pixel tolerance, triangle budget and draw limit.
2. Call `asset.requests(camera,height,tolerance,budget,max_draws)`. The result lists missing IDs in refinement order. Serve a prefix within the transfer budget. Call `asset.offer(id,tree_packet(id))` on delivery. Length, FNV-1a checksum and every index are checked before replacement. Treat the compiled directory as trusted metadata. The checksum detects accidental corruption.
3. Call `asset.draw(camera,height,tolerance,budget,max_draws)`. Check `valid` first. An impossible root budget fails the entire selection. A fully culled model can yield a valid empty draw. The returned IDs and gathered indices follow spatial leaf order. The [selector](../native/modules/clusterlod/cut.blood) splits only with all four children resident and submits only the visible children. A missing sibling retains the parent for the whole group. Call `asset.evict(id)` for a non-root page to reclaim its decoded data.
4. For fixed GPU storage, see [upload.blood](../native/modules/meshtree/viewer/upload.blood). Reserve consecutive mesh IDs below 255 and call `upload_tree(first)` at setup. Use `meshtree.device_cut` with that same validated directory and its availability mask. Pass the result to `submit_tree` with the same first ID. It draws indexed ranges directly without assembling an index copy every frame.

The packaged viewer embeds all packets and uploads the complete bank once. MISSING simulates availability on that bank. The agent probe exercises actual partial residency on the CPU. Dynamic GPU page replacement, asynchronous disk reads and GPU traversal of this hierarchy remain future work. See the [two-level page cache](MESH-PAGES.md) for a bounded device cache and the [compute viewer](WEBGPU.md) for GPU culling.

## Verify

```sh
python3 tools/test-blood-mesh.py
python3 tools/test-blood-meshtree.py
```

For packaged Linux and offline Chromium verification, install the project's Playwright browser and run `xvfb-run -a python3 tools/test-blood-meshtree.py --render` in place of the second command. It adds a temporary viewer, checks the native self-test and compares 96 native and web selections, every WebGL draw's index data, changes in the model pixels and the image after context loss and restart. The core suite checks directed seams, nested bounds, native guard and UBSan tests, seeded arrivals and 65 WASM cuts.
