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

### Stream index ranges on the device

The SDK's `--hierarchy` template selects `"tree_stream": true`. Keep `model.rtree` next to the native executable. HTML embeds the same bytes and opens offline. Each pack contains the non-root little-endian u16 indices in directory order. The executable keeps the vertex data, root indices, page bounds, lengths and checksums. Rebuild the pack and executable together when an asset changes.

1. Reserve up to 32 consecutive mesh IDs below 255 and give the device a single `meshtree.Cache` in the scene. The [viewer](../native/modules/meshtree/viewer/facets.blood) reserves IDs starting at 8. Use [upload.blood](../native/modules/meshtree/viewer/upload.blood) from the generated project. During setup, call `upload_tree(8)` and stop on failure. Only the vertex bank and validated roots upload at setup.
2. After submitting the scene camera, call `stream_tree(mut scene.cache,8,camera,height,view,work)` on the owner thread. The camera is in model space and height is in drawable pixels. Keep the same first mesh ID. The return value is the submitted triangle count or −1 on a fatal error. View 0 uses a 22-pixel target, view 1 keeps the roots and view 2 withholds the first leaf.
3. The [Blood cache](../native/modules/meshtree/stream/cache.blood) ranks visible splits by projected error. It admits up to two branch groups and four leaf groups, preserving each leaf's ancestors. All four siblings share a slot. The oldest slot outside the current target in that tier is reusable. The draw mask includes only selected whole groups already on the device. While a read is pending, the [selector](../native/modules/clusterlod/cut.blood) retains the nearest available ancestor. A group is published only after all four lengths, FNV-1a checksums and vertex ranges pass and one GL update succeeds.
4. The owner can request one group and upload one completed group per frame. A branch transfer is at most 24,576 bytes and a leaf transfer at most 6,144. The static prefix stays pinned. Within each tier, the largest group sets the slot stride. Only actual indices are uploaded and drawn. A failed transfer quarantines that split until reset. A camera change cancels obsolete reads. R clears the cache, cancels outstanding work and retries failed groups.

Live play and interactive profiling use an [SDL reader](../native/platform/tree.h) or [browser FileReader](../native/platform/tree.js). The worker never writes the scene or device. Reset invalidates its generation even if the new scene reuses the same ticket. Device shutdown joins the SDL thread or aborts the browser read. The fixed replay, and the fallback when the asynchronous reader is unavailable, read synchronously and publish no earlier than the following frame. The HTML source pack and full vertex bank remain resident. Traversal runs on the CPU. See [Quarry](MESH-PAGES.md) and [Prism](WEBGPU.md) for the separate compute paths.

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

For packaged Linux and offline Chromium verification, install the project's Playwright browser and run `xvfb-run -a python3 tools/test-blood-meshtree.py --render` in place of the second command. The core suite checks directed seams, nested bounds, native guard and UBSan tests, seeded arrivals and 65 WASM cuts. The render suite compares every index read back from OpenGL and WebGL with the CPU cut over 96 frames on each of two imports. It also checks live asynchronous delivery, delayed and damaged packets, missing files, replacement while orbiting, model pixels, reset and recovery from context loss.

### Recorded checks

The 1,400-triangle Quarry OBJ produced the following results on 2027-01-02. Capacity includes the pinned roots and every reserved slot. Full bytes sum all index payloads. Both exclude vertices, source bytes and driver overhead.

| Leaf limit | Roots | Pinned bytes | Capacity | Full bytes | Indices verified per device |
|---:|---:|---:|---:|---:|---:|
| 96 | 1 | 5,100 | 20,184 | 20,184 | 301,080 |
| 11 | 8 | 5,772 | 8,736 | 21,336 | 288,024 |

The single-root tape uploaded 6,684 bytes on frame 2, then 2,100 bytes on each of frames 17, 20, 23 and 24. The 168-page import exercised 19 slot replacements during one interactive browser orbit. Live replacement counts depend on input and delivery timing.

A separate 640 × 360 replay of the single-root import ran without readback instrumentation on a shared Linux host. The game profiler reported these elapsed times in microseconds. Browser submission can return before the GPU completes. These software measurements establish a reproducible test case, with no hardware FPS estimate.

| Backend | Startup | Frame p50 | Frame p95 | Frame p99 |
|---|---:|---:|---:|---:|
| SDL offscreen, Mesa llvmpipe 25.0.7, GL 3.3 | 69,192 | 3,209 | 15,039 | 78,399 |
| Chromium 158, SwiftShader WebGL 2 | 42,900 | 200 | 2,600 | 12,600 |

To measure a local build run `dist-native/quarry-tree/Roina --benchmark` or open `dist-web/quarry-tree.html?benchmark`. Use `--profile` or `?profile` to exercise asynchronous delivery. Each `meshtree` row reports logical draw IDs and index bytes (`pinned`, `capacity`, `resident`, `uploaded`). The fields `loaded`, `pending`, `evicted`, `stale` and `failed` use the parent ID of a sibling group, with −1 for none. Normal frame upload totals also include HUD updates.
