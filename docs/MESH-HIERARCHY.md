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

The viewer uses the API 2 modules `pbr`, `hud`, `clusterlod` and `meshtree`. In `game.json`, `tree_model` selects the local OBJ and `tree_limit` caps the number of triangles per leaf. New projects default to 128. The Facets gallery comparison uses 11 for eight roots and regular slot replacement. The 96-triangle fixture remains in the tests. Use one vertex bank per project. The [standard viewer](MESH-ASSETS.md) and this hierarchy each own that bank.

The [OBJ rules](MESH-ASSETS.md#asset-contract) apply. Use 16–16,384 triangles after triangulation, at most 8 MiB and 1–256 triangles per leaf. The importer rounds up the required leaf count to a multiple of 16. The result must fit 128 **nonempty** leaves. For example, 17 triangles and a limit of 1 would require 32 leaves. Raise the limit to 2. A limit of 96 supports up to 12,288 triangles. A limit of 128 supports all 16,384.

## Set a geometry budget

Add `"tree_cache_bytes": 35000` to a streaming project's game.json. This limits the combined GL vertex and element buffers for this model. Zero or an omitted field selects the normal six-slot policy, subject to the 16-bit index range. Source bytes, staging, HUD and driver overhead are separate. A positive cap below the pinned size fails at build time with the required minimum. At the exact minimum the roots render alone. With more space [Blood](../native/modules/meshtree/stream/budget.blood) prioritizes reaching both detail tiers, then more branches, then more leaves. Rebuild to resize. Always reset cache ownership when replacing the device.

The HUD shows resident and reserved geometry in KiB, rounded up. Replacing a group with fewer bytes can reduce residency without resizing the bank. For the gallery fixture use this headless probe.

```sh
python3 tools/modules.py call meshbudget '{"bytes":35000}'
```

It returns the minimum bytes, root count, usable branch and leaf slots, and each bank's allocation. A zero root count indicates insufficient budget. The probe uses Quarry's eight-root cook. Other OBJs have different requirements.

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

### Stream vertex and index ranges on the device

The SDK's `--hierarchy` template selects `"tree_stream": true`. Keep `model.rtree` next to the native executable. HTML embeds the same bytes and opens offline. Rebuild both targets after changing the source model, triangle limit or budget. Older projects using the index-only viewer must update the [upload helper](../native/modules/meshtree/viewer/upload.blood) and regenerate the companion pack. Mixing revisions can cause a permanent fallback to coarse geometry.

1. Reserve up to 32 consecutive mesh IDs below 255 and give the device a single `meshtree.Cache` in the scene. The [viewer](../native/modules/meshtree/viewer/facets.blood) starts at 8. During setup call `upload_tree(8)` and stop on failure. Only immutable root attributes and indices upload at setup.
2. After submitting the scene camera call `stream_tree(mut scene.cache,8,camera,height,view,work)` on the owner thread. The camera is in model space and height is in drawable pixels. Keep the same first mesh ID. The result is the triangle count or −1 on a fatal error. View 0 uses a 22-pixel target, view 1 draws roots and view 2 withholds the first leaf.
3. The [Blood cache](../native/modules/meshtree/stream/cache.blood) ranks visible splits by projected error. Up to two branch and four leaf groups can reside at once. Each group holds four siblings. The oldest slot outside the current target in that tier can be replaced. The [selector](../native/modules/clusterlod/cut.blood) keeps the nearest available ancestor during a read. It never submits both a parent and its descendants.
4. Per frame the owner can request one group and upload one completed group. A late read can be discarded. A rejected packet quarantines that split until reset. R clears ownership, cancels outstanding work and retries failed groups. A partial device write invalidates all four ranges of that slot.

The [Blood cooker](../native/modules/meshasset/cook/stream.blood) assigns root vertices to a shared prefix in order of first use. Each detail record holds four little-endian u16 index lists followed by private 40-byte vertex records. Groups can reference the prefix and their own data only. The executable holds lengths, bounds and checksums. Blood checks all four lists, finite vertex attributes and the complete payload before rebasing private indices to their reserved addresses. Index 65535 stays unused for WebGL primitive restart. An upload has a hard maximum of 516,096 bytes for one branch group or 129,024 bytes for one leaf group.

Live play and interactive profiling use an [SDL reader](../native/platform/tree.h) or [browser FileReader](../native/platform/tree.js). Only the owning thread writes the scene or device. Reset invalidates the reader generation even if the new scene reuses a ticket. Device shutdown joins the SDL thread or aborts the browser read. Fixed replay and synchronous fallback publish no earlier than the following frame. HTML retains the encoded payload and decodes the requested range only. Traversal runs on the CPU. See [Quarry](MESH-PAGES.md) and [Prism](WEBGPU.md) for separate compute paths.

### Use the CPU API without a device

For a standalone Blood build, generate complete packet sources with `python3 tools/mesh_hierarchy.py model.obj --limit 128 > imported.blood`. An SDK client can omit `tree_stream` and use `tree_model` with its own CPU hooks. This keeps every packet available through `tree_packet(id)`. The streaming template keeps only the root packets in that function.

1. Call `tree_open()` once. Reject an asset with zero pages. Roots stay pinned. Pass the camera in model space using the engine's ten-value layout, plus viewport height, positive pixel tolerance, triangle budget and draw limit.
2. Call `asset.requests(camera,height,tolerance,budget,max_draws)`. The result lists missing IDs in refinement order. Serve a prefix within the transfer budget. Call `asset.offer(id,tree_packet(id))` on delivery. Treat the compiled directory as trusted metadata. The checksum detects accidental corruption.
3. Call `asset.draw(camera,height,tolerance,budget,max_draws)`. Check `valid` first. An impossible root budget fails the entire selection. A fully culled model can yield a valid empty draw. The returned IDs and gathered indices follow spatial leaf order. Call `asset.evict(id)` for a non-root page to reclaim its decoded data.

## Verify

```sh
python3 tools/test-blood-mesh.py
python3 tools/test-blood-meshtree.py
```

For packaged Linux and offline Chromium verification, install the project's Playwright browser and run `xvfb-run -a python3 tools/test-blood-meshtree.py --render` in place of the second command. The core suite checks directed seams, nested bounds, native guard and UBSan tests, seeded arrivals and 65 WASM cuts. The render suite reads back actual indices and all 40 bytes of every referenced vertex from OpenGL and WebGL. It compares two 96-frame sequences with the original logical page selections from f9f412c. It exercises missing, short and corrupted index or vertex data, late arrivals, replacement, reset and recovery from context loss. The [GL host test](../tools/qa-profile-host.c) injects a failure between vertex and index writes.

### Recorded checks

For the 1,400-triangle Quarry OBJ on 2027-01-02, the original fully welded vertex bank was 34,800 bytes. All sizes below are bytes. Reserved sizes include pinned data. Each test exercised the same number of indices on Linux OpenGL and Chromium WebGL.

| Leaf limit | Roots | Pinned vertices | Reserved vertices | Pinned indices | Reserved indices | Indices verified per device |
|---:|---:|---:|---:|---:|---:|---:|
| 96 | 1 | 23,800 | 41,080 | 5,100 | 20,184 | 301,080 |
| 11 | 8 | 26,040 | 29,400 | 5,772 | 8,736 | 288,024 |

The eight-root model reserves 38,136 bytes combined. The same six index slots and an always-resident vertex bank previously required 43,536 bytes. Retaining all indices and welded vertices would take 56,136 bytes. Independent groups can duplicate attributes. For the single-root fixture the new vertex allocation exceeds the old bank by 6,280 bytes. Seam-heavy assets may pin every vertex. Choose a cap and measure the actual model.

Run `dist-native/quarry-tree/Roina --benchmark` or open `dist-web/quarry-tree.html?benchmark`. Use `--profile` or `?profile` to exercise asynchronous delivery. Each `meshtree` row records ordered logical IDs, index bytes (`pinned`, `capacity`, `resident`, `uploaded`) and corresponding `vertex_` counters. The fields `loaded`, `pending`, `evicted`, `stale` and `failed` use the parent ID of the group, with −1 for none. Normal frame upload totals also include the HUD. Use a physical GPU to compare frame times.
