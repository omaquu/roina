# Roina · Blood engine handoff

**2027-01-02 · R-058 · [Local world saves](docs/WORLD-SAVE.md)** · Start with [AGENTS.md](AGENTS.md), the [game tutorial](docs/AGENT-GAME.md) and [release procedure](docs/RELEASE.md). Continue new engineering work from develop. Main publishes the gallery.

## Next task: R-059 — traverse the streamed Facets tree on the GPU

## Acceptance

- Add optional compute selection and indexed indirect draws for streamed groups on OpenGL 4.3 and WebGPU. Preserve the current CPU and WebGL path.
- Compare device selections, submitted ranges and vertex attributes against both 96-frame references. Test partial uploads, eviction, loss, byte limits and root fallback before measuring hardware time.

## Verified

The two Outposts exports produced identical 222-byte checkpoints after two simulation ticks and restored signed keys beyond 2^53. The 66 Blood tests and offline relaunch, replay, quota failure, malformed slots and independent slot checks passed. The native codec also ran under UBSan. At 320 CSS pixels the Outposts map is hidden. After the compact HUD fix the browser test distinguishes slot 15 from the memory-only warning using the rendered pixels. Two-finger travel, reopening slot 3 and returning home passed in an offline Chromium touch simulation. The [worldsave verification steps](docs/WORLD-SAVE.md#packet-format-and-tests) exercise desktop first and Chromium second.

Linux GL and offline Chromium matched both original 96-frame selections from f9f412c. Readbacks compared the 40-byte attributes of 301,080 and 288,024 indexed vertices per device. The eight-root bank reserves 38,136 bytes across both buffers. Windows Vulkan run [53311894607](https://github.com/omaquu/roina/actions/runs/53311894607) passed the offscreen capture job.

The SDK Windows command and platform-specific Vulkan linker tests passed. The shared renderer passed offscreen captures for Relay, Lantern, Squad and Helio on Linux software Vulkan. The 96-frame Linux parity comparisons passed including the moving shadow mask. The first Windows run built four executables but failed to select the software device through the worker’s loader. The Windows workflow now uses SwiftShader directly in disposable copies of the packaged binaries.

The offscreen Helio depth pass passed Vulkan synchronization validation. The swapchain regression in [run 53298386142](https://github.com/omaquu/roina/actions/runs/53298386142) identified a missing dependency between acquire and the initial colour transition. The render pass now explicitly chains both at colour output. On Mesa, hard-shadow masks overlapped GL by more than 99.98% at both checked poses. The 96-frame draw counts matched for Relay, Lantern and Helio. The opt-in Vulkan build also includes Squad.

The integrated gallery build passed offline and nested HTTP tests with 37 exports. The package checks now validate the complete gallery and the Vulkan subset separately.

The offscreen Vulkan 1.1 runs of Relay and Lantern passed Khronos validation on Mesa. The GL comparisons matched all 96 frames of Blood decisions and host counters, totaling 1,629 and 480 draws respectively. Squad also passed a Vulkan self-test and capture. The hub test checks both the complete Linux list and the separate Vulkan artifact.

Helio passed 27 Blood tests, a packaged Linux capture and a 96-frame GL/WebGL comparison. The QA script detected changes between hard, soft and disabled shadows and tested touch, scoring and context recovery.

Night Courier passed 26 Blood tests including MemFs. The Linux disk test persisted a beacon and reloaded the packaged player. Chromium matched all 96 native replay rows, traversed 24 strips and checked touch editing, reload and malformed storage.

Facets passed the Blood, Linux and offline Chromium checks. For the one-root and eight-root models, the GL and WebGL readbacks each matched 301,080 and 288,024 indices over 96 frames. The eight-root example reserved 8,736 of 21,336 index bytes.

Squad and its SDK clone each passed 18 Blood tests. The Linux room test checked rewind, stale generations, replacement and 64 active connections including the packaged client. Two offline-file Chromium clients joined, tagged and disconnected. A new browser connection resets session state even if the same seat is reassigned between polls. Duet passed the dedicated and direct browser checks.

Duet and a cloned project passed Blood check, lint and 24 tests each. The native TCP loopback suite verified partial reads and writes. The [live room test](tools/qa-blood-room.py) paired TCP and WebSocket clients, verified shared scoring and stale input, ran the packaged Linux player and checked seat replacement. The [browser checks](tools/qa-blood-netplay.mjs) drive a desktop and a mobile layout. The [room registry](docs/RENDEZVOUS.md) passed 64 simultaneous pairings and one-use and timeout cases.

Kinetic passed 38 Blood tests with the touch and physics modules selected. The [query tests](native/modules/queries/cast_tests.blood) compare 1,024 seeded box sweeps with independent bisection in guarded and UBSan runs. Regression cases cover decimal-radius contacts at both endpoints. The packaged Linux self-test and 96-frame offline Chromium replay passed.

Facets passed 23 Blood tests and Linux self-tests for the gallery entry and a new SDK project. Both exported to HTML. The [hierarchy suite](tools/test-blood-meshtree.py) verified up to 168 pages, 65 WASM residency scenarios, nested bounds and directed boundaries. All 96 packaged selections and 302,922 submitted WebGL indices matched. Withholding one leaf and restarting after losing the context passed.

Valley was built for Linux and offline HTML. The [corridor regression](tools/qa-blood-valley.mjs) matched the packaged native replay over 96 frames, including job counts, buffer bytes, uploads, draws and final progress. On the offline trip, seven sectors were replaced in each direction without a complete reload. Paddling upstream past zero and resetting worked. All 28 agent catalog tests passed.

Blood 0.0.28 passed 29 Relay tests including the 256 touch masks with and without other devices. The Linux Relay and Sund self-tests passed. Offline mobile Chromium exercised two fingers, cancel, rotation, pause, view, blur, reset, resolution changes, held exit and restart on the exported games. The [automated test](tools/qa-blood-touch.mjs) drives Chromium contacts and checks the Blood metric.

The alpha uses Blood 0.0.28. All 31 standalone exports built from source and rendered offline in Chromium. The gallery launched Sund Passage, changed language and filters and supported return from the game. New projects copied from Sund, Sand and Echo passed 22, 33 and 18 native Blood tests respectively. All three built both outputs, passed packaged Linux self-tests and rendered offline. The [worked agent tutorial](docs/AGENT-GAME.md) passed 29 tests. See [Actions](https://github.com/omaquu/roina/actions) for the checks on each published revision.

## Limitations

Version 1 allows 256 cell changes and 512 stable entities per snapshot. Use one writer per slot. Local data stays on the device. Cloud sync and format migration remain open. A forced shutdown may lose progress after the last checkpoint.

The three-level selector runs on the CPU. Per-group vertices can duplicate attributes across slots. Small meshes may use more space than a flat bank. See the [measurements](docs/MESH-HIERARCHY.md).

Offscreen Windows captures use a software device. Verify presentation, window resize and the installed driver on physical Windows hardware. Indexed models still require the regular GL or WebGL builds.

Vulkan shadow sampling requires sampled D32 support. One opaque directional map is available. The indexed virtual mesh path still uses GL and WebGL.

Verify the version beneath the logo at phone widths. The version label identifies the current source SDK. Older standalone files embed their own adapters and require replacement.

The Linux Vulkan export is opt-in. It serializes frames and supports standard PBR triangles and analytical lighting. Physical devices, window resize stress and device removal still need testing.

One directional map covers a local volume of opaque casters. There are no cascades or mapped shadows in the WebGPU path.

City persists up to 64 beacons per project and seed. It has no cloud sync or generic NPC save format. A storage failure leaves current edits in memory.

The original index-only Facets viewer kept all vertices resident. R-056 replaces that path. HTML retains an embedded source payload in addition to the GPU cache.

Squad covers one private Linux host. The 64-seat test uses mostly synthetic inputs. Real internet jitter, mobile devices and 64 simultaneous renderers still need measurement.

Duet is a two-player prototype for trusted private networks. Direct peer links are browser-only. The sample Linux process has one dedicated match and 64 temporary introductions. Clients need matching game rules. No TURN relay, public authentication, host migration, prediction, voice or third-party wire compatibility is provided. A real WAN and physical phone still need testing.

Collision queries scan a supplied snapshot once. Use the spatial index to narrow large sets before casting. The 0.6-second Kinetic preview assumes constant motion and frozen obstacles. It excludes later impacts and acceleration.

The first Facets implementation preloaded all indices on the GPU. Later versions support asynchronous reads and dynamic replacement.

Valley is a seeded river corridor with a six-sector geometry window and bounded coordinates. Its water shading and mirrored meshes belong to this example. The reusable module supplies cross sections and district selection. It does not simulate general drainage networks, branching roads or permanent world edits.

Touch controls are part of new HTML builds. The original published alpha predates this input adapter. Touch emulation cannot verify real device performance, audio unlock policies or physical cutouts. Physical GPU performance, controller and device audio checks remain open. The browser build needs a device adapter. The optional GPU depth path accepts specific occluders and the world edit store is in memory. Keep authored scope and per-scene budgets explicit.

## Rollback

Remove worldsave and world_slot from the manifest to keep only in-session partition changes. Keep local files intact. To roll back the example and SDK together, revert R-058 and rebuild the gallery from the [R-056 tree](https://github.com/omaquu/roina/tree/085cd98e09772df155ebaf2c5ea7c6707124ddc3).

Use tree_cache_bytes equal to the root byte count for a coarse-only build. To revert the stream format, rebuild with the old viewer, cooker and adapters as a unit.

Rebuild with the native target to get the regular OpenGL package. Keep Vulkan and OpenGL build directories separate.

Launch the regular native build for OpenGL or the HTML player for WebGL. Lantern uses the analytical lighting path without a shadow map.

Use the previous gallery from the [release procedure](docs/RELEASE.md) as a reference. Roll back via a reviewed branch and retain the associated engine modules and user saves.

Rebuild with the normal native or both target. These binaries do not require Vulkan development tools or the Vulkan loader.

Use lighting without shadowmap for the analytic path or use C in Helio to disable shadows.

Disable citysave and use the pure city.Marks API for a session-only game. Keep player save files intact when rolling back.

Restore the matching cooker, viewer, platform adapters and asset pack together to return to index-only streaming.

Stop the Linux match, clear ROINA_SERVER and reopen Squad offline. To remove the protocol revert R-050 together with its fleet extraction.

Leave Multiplayer disconnected and unset ROINA_SERVER for offline play. Stop the optional Linux service separately. Games without netplay omit its socket adapters and keep the original device imports.

A game can omit the queries module if it makes no casts. To revert the Kinetic integration restore its manifest and three source files together with its catalog entry from [the preceding revision](https://github.com/omaquu/roina/commit/68f714c73f62000a7ec623240c6cd64e2be74dd5).

Use Prism for the resident OBJ viewer or Quarry with `--paged` for streamed indices. They retain their original manifest fields and cook path.

Choose Frontier for the earlier free-roaming world. Omit landscape from the game manifest to leave the river module out. No migration of existing game data is needed.

Append `?touch=0` to an HTML export to opt out. A project can run its standalone export without the gallery. Use the [release recovery steps](docs/RELEASE.md#migration-and-rollback) for public changes. Keep current games and authored sources safe. Omit the GPU options to use CPU selection or run the comparison clients.

## History

- **R-058** Implemented an optional Blood snapshot codec, owner-side storage and 16 local slots per seed and project. Outposts demonstrates saved cells and persistent pickups, restores the player and patrol clock, and protects the current slot on failure. The worldsave agent call checks recovery without touching real files. The game_save_status hook reports active slots and locked sessions, even after a reset. Based on [R-056](https://github.com/omaquu/roina/pull/53).

- **R-056** Stream both geometry buffers and expose a configurable memory budget. Facets now demonstrates eight roots on OpenGL and WebGL.

- **R-057** Extend the optional Vulkan 1.1 export to Windows x64 and verify the four example packages in a dedicated Windows job. Baseline develop f9f412c.

- **R-055** keeps the release badge visible at phone widths. The gallery QA compares its text with the packaged manifest and checks the navigation bounds.

- **R-054** adds [mapped shadows](docs/SHADOWMAP.md) to the Linux [Vulkan export](docs/VULKAN.md). The 0.2.0-alpha hub includes 28 games and nine comparison builds.

- **R-055** identifies the release in the gallery, versioned asset URLs, SDK, package metadata and [release guide](docs/RELEASE.md).

- **R-053** adds a [native Vulkan 1.1 export](docs/VULKAN.md) alongside OpenGL and browser builds.

- **R-051** adds the [Helio lighting test](docs/SHADOWMAP.md) and a headless projection call.

- **R-052** adds [Night Courier](docs/CITY.md) and a versioned save journal.

- **R-025** streams the [Facets hierarchy](docs/MESH-HIERARCHY.md) from [#39](https://github.com/omaquu/roina/pull/39).

- **R-050** adds [Squad](docs/SQUAD.md) on top of [Duet #42](https://github.com/omaquu/roina/pull/42).

- **R-049** adds [Duet](docs/NETPLAY.md), two Blood networking modules and an optional Linux host. The preceding four changes landed in develop via [#37](https://github.com/omaquu/roina/pull/37), [#38](https://github.com/omaquu/roina/pull/38), [#39](https://github.com/omaquu/roina/pull/39) and [#40](https://github.com/omaquu/roina/pull/40) at [7a6d62d](https://github.com/omaquu/roina/commit/7a6d62dd90acd4ad3ed1b67a57b1d476bcc212f7).

- **R-048** adds [raycasts and swept sphere queries](docs/QUERIES.md), collision masks, an agent probe and the first-contact marker in Kinetic.

- **R-025** adds a three-level Blood importer, `meshtree` agent probe, `--hierarchy` SDK option and Facets comparison. See the [usage and verification guide](docs/MESH-HIERARCHY.md).

- **R-047** adds the [Valley](docs/VALLEY.md) starter, seeded landscape call, desktop and browser replay comparison and playable gallery entry.

- **R-046** adds a touch device strip, independent input bits and two mobile resolution presets. The first alpha shipped at [3255e31](https://github.com/omaquu/roina/commit/3255e31e51be0ebd2e5f89c5539671dd1cb25d48) via [#36](https://github.com/omaquu/roina/pull/36).

- **R-045** replaced the former gallery with compiled Blood clients, introduced searchable SDK examples and three new starter templates, and kept portable Blood modules and their ABI tests. [Earlier handoff and original lab history](https://github.com/omaquu/roina/blob/048c0b82af4dd9609f0b84a7a84786e8e5258c32/HANDOFF.md) include R-001 through R-012. The notes below record decisions and test results at the time of each change.
- [R-041 · 3D walkmesh](https://github.com/omaquu/roina/pull/31) landed in develop at 048c0b8 after [GPU Hi-Z](https://github.com/omaquu/roina/pull/29) and [navigation](https://github.com/omaquu/roina/pull/30).

## R-042 · Crowd avoidance · 2027-01-01

[PR #32](https://github.com/omaquu/roina/pull/32) · [Yieldway](docs/AVOIDANCE.md) exercises the headless avoidance module after A* waypoint selection. Stable IDs resolve competing moves and separate floors never collide. The same 20 deliveries continue during camera culling.

Blood 0.0.28 check and lint passed with 31 tests, including ID permutation, sub-tick crossings and a sparse 4096-agent snapshot. 128 generated crossings passed in both guarded and UBSan builds. All 96 presentations agreed across Linux and offline Chromium, with 448 diverted actor ticks, 20 arrivals by tick 79 and 9 couriers in the last camera view. The independent replay checked 17,100 swept pairs. The open square permits lateral steering. Tight corridors may require game-specific priority changes or replanning. Use Crossing or omit avoidance to retain the original navigation path.

## R-043 · World partition · 2027-01-01

[PR #33](https://github.com/omaquu/roina/pull/33) · [Partition](docs/PARTITION.md) adds active, preloaded and retained cells to simulation layers. Frontier Outposts reconstructs patrols from absolute ticks across travel and eviction. Call partition.reset before reusing a layer with outstanding requests. Discard old tasks when destroying the whole layer.

Blood 0.0.28 check and lint passed with 57 tests including a same-key restart. Two 96-frame routes across three Frontier variants and four device modes checked exact keys, patrols, stale jobs and the terrain baseline. One center per layer, 81 resident cells and 256 session edits. Disk saves are separate work. Omit partition or choose frontier to use only the existing region and wisp systems.

## R-044 · Multiple GPU occluders · 2027-01-01

[PR #34](https://github.com/omaquu/roina/pull/34) · [Quarry Many](docs/MULTI-HIZ.md) extends R-024 with one to eight independently projected solid rectangles at different depths. The program still needs opaque geometry supplied by the caller. It cannot infer full-scene depth or holes within a face.

Blood 0.0.28 check and lint passed with 33 tests for each Hi-Z variant. In the 96-frame three-panel recording GL 4.3 submitted 292,692 of 355,836 indices. With the detail sidecar absent it submitted 264,888 of 323,184. The browser comparison matched all 96 presentations and 45 active depth chains on WebGPU. These software tests verify visibility and draw work only. Use quarry-many-control to keep all in-frustum geometry or quarry-hiz for the earlier single face.

## History of SDK work

- **R-023** adds [Blood Hi-Z](docs/HIZ.md) and [Patrol](docs/PATROL.md) routes in [#28](https://github.com/omaquu/roina/pull/28). All 97 couriers retained their route digests. The marked courier arrived offscreen at tick 80 and reappeared at its goal. The 96-frame comparisons saved 651,880 Patrol and 19,194 Quarry triangles.
- **R-022** adds [Frontier](docs/FRONTIER.md) and [population](docs/POPULATION.md) in [#27](https://github.com/omaquu/roina/pull/27). Both policies passed 51 tests and two 96-frame recordings on desktop and offline Chromium with and without workers. The moving region tracks up to 144 nearby wisps with a 512-entry session journal. Use frontier for fixed dispatch.
- **R-039** adds [adaptive dispatch](docs/DISPATCH.md), [spatial queries](docs/SPATIAL.md) and [dynamic PBR lights](docs/LIGHTING.md) in [#26](https://github.com/omaquu/roina/pull/26). All 18 dispatch traces matched settled geometry and gameplay. Crowd tested 400 of 4096 centres and retained 90 on frame one. Crowd and Lantern matched for 96 frames on desktop and offline Chromium. Lighting supports four point lights plus sun and eleven sphere or box proxies. Redirect JSONL files inside the Xvfb shell.
- **R-038** adds [Bloodlathe](docs/BLOODLATHE.md) in [#25](https://github.com/omaquu/roina/pull/25). Shoal passed 22 Blood tests. The fish, walking fox and 65-joint mannequin each passed 96 offline replay frames, including float32 scale rounding on the latter two rigs. The eight upstream authoring schemas were exercised. Complete image-to-model generation remains untested.
- **R-037** adds [Wobble](docs/WOBBLE.md), [Kinetic](docs/SYMPLECT.md) and [Silk](docs/STRANDS.md) in [#24](https://github.com/omaquu/roina/pull/24), with 96-frame parity for all three clients.
- **R-036** adds [Quarry](docs/MESH-PAGES.md) in [#23](https://github.com/omaquu/roina/pull/23), two LOD cuts, index page fallback and GPU occlusion behind a known solid rectangle. 96-frame desktop and HTML tests checked 347,817 indices. Omit --paged for the resident importer.
- **R-035** brought the original 54 [Spectrum effects](docs/EFFECTS.md) and opt-in desktop compute alongside WebGPU. [#22](https://github.com/omaquu/roina/pull/22) merged into develop at f74d36f.
- **R-034** adds [searchable effect metadata](native/api/effects.json), pure Blood and shader modules for [rim light](native/modules/fresnel/), [dissolve](native/modules/dissolve/) and [portal flow](native/modules/vortex/), plus the [Arcana template](native/samples/arcana/). Keep R-020 next.
- **R-033** adds the [WebGPU backend](native/modules/meshasset/webgpu/), [device bridge](native/platform/mesh-gpu.js) and [offline readback check](tools/qa-blood-webgpu.mjs). It implements part of R-024. Keep R-020 next.
- **R-032** adds the [Blood importer](native/modules/meshasset/cook/), [indexed asset module](native/modules/meshasset/asset.blood), [Prism client](native/samples/prism/) and SDK option to create an editable viewer from a model.
- **R-031** adds the [project CLI](roina), [Relay template](native/samples/relay/), [PBR](native/modules/pbr/pbr.blood), [mesh selection](native/modules/vmesh/vmesh.blood), [page ownership](native/modules/vmesh/residency.blood), Windows project packaging and offline checks. The user prioritized a playable SDK with these rendering capabilities. Task numbers R-020 through R-030 keep their existing meanings.

### NPC navigation and simulation

**R-041 · 2027-01-01** · [3D navigation](https://github.com/omaquu/roina/pull/31) builds on [R-040](https://github.com/omaquu/roina/pull/30). The renderer work landed in [#29](https://github.com/omaquu/roina/pull/29).

- **R-041** adds [Terrace and walkmesh](docs/WALKMESH.md). A host-only Blood converter consumes the game's walk_model OBJ. Runtime geometry and the A* graph share indexed positions. The headless catalog has 80 calls.
- **Verified** with Blood 0.0.28, 27 Terrace tests, 8 converter tests, 30 tests per Crossing variant and a fresh SDK project. Linux and offline Chromium agree on all 96 presentations including the 2 m climb and delivery at tick 81. Browser input switches to the west route. Repeat the [Terrace checks](docs/WALKMESH.md#verify) and [Crossing checks](docs/NAVIGATION.md#verify) when changing the shared graph.
- **Limitations** include 64 walkable triangles per region, full XYZ edge matches and integer crossings. Inspect skipped_seams. Author clearance and avoid sliver triangles. Automatic obstacle clearance, moving crowd avoidance, inter-region links and physical device testing remain open.
- **Rollback** removes walkmesh and walk_model together. Keep the shared navgraph file for planar navmesh. Crossing and its full-rate control require no OBJ.

- **R-040** adds [NavMesh, A* and Crossing](docs/NAVIGATION.md) and [simulation LOD](docs/SIMLOD.md). The catalog has 79 calls. Compare `crossing` with `crossing-full` after building both targets. Run tools/qa-blood-crossing.py before tools/qa-blood-crossing.mjs and repeat the Python command with --compare.
- **Verified** with Blood 0.0.28, Linux self-tests, cold RGB, 96-frame offline comparisons, an alternate live detour and six deliveries without rendering. The courier reaches its goal offscreen at tick 82. The scheduler check spreads 4,096 already distant actors over sixteen slots, 256 decisions per tick after startup.
- **Limitations** include 64 authored convex XZ cells per mesh, portal waypoints, pre-baked clearance and no local collision avoidance. One courier chooses a path dynamically. The other 96 follow circuits. Decision counts do not measure FPS. Hardware testing remains open.
- **Rollback** uses crossing-full for full-rate decisions. Omit the navmesh and simlod modules in games that do not need them. Patrol still uses the shared couriers drawing module.

### R-034 verification

Blood 0.0.28 check and lint passed with 19 Arcana tests. All 17 headless API tests passed including standalone calls, JSON bounds and Finnish lookup. The index covers 54 directories at GameDev-AI 7fed1ab6. Three entries have callable implementations. Linux llvmpipe and offline Chromium SwiftShader matched ticks, draws and upload bytes across 96 frames and final state. The [effect check](tools/qa-blood-effects.mjs) changed all three settings separately at the same animation time, compared pixels and checked pause, reset and the license panel.

### R-034 limitations

The remaining 51 entries are references. A headless call samples the kernel, not an entire image. Arcana uses OpenGL 3.3 and WebGL 2, separate from the optional WebGPU mesh pipeline. No hardware frame-time measurements.

### R-034 rollback

Opt out by leaving the effect modules and calls out of a game. The default SDK starter remains Relay. Preserve custom project sources and keep the MIT notice with any distributed adaptations. No deployed game changed.

### R-033 verification

Blood 0.0.28 check and lint passed on desktop and browser sources. All 19 Prism tests passed. The [WebGPU check](docs/WEBGPU.md#verify) on offline Chromium with SwiftShader matched all 96 indirect arguments, selections, compacted index sequences and final simulation state against Linux llvmpipe. One indirect draw per model used two compute dispatches. The zoomed scene matched the full draw outside the HUD label. Both missing-adapter and failed-canvas setup returned to WebGL 2. The WebGL reference also passed all 96 selections and three image comparisons.

A separate device test moved a one-triangle model and the 128-cluster limit case out of view and back. Index counts went from 3 and 49,152 to zero and back respectively. The legacy voxel GPU probe matched 10,976 values on software Vulkan.

### R-033 limitations

This is optional HTML support for a resident OBJ and PBR palette. It does not virtualize storage, generate LODs, stream geometry or perform occlusion. No physical GPU timing or interactive Windows verification. Do not treat indirect command counts as an FPS measurement.

### R-033 rollback

Omit the webgpu search parameter or use the WebGL 2 link in the Esc menu. Native and browser fallback use the existing CPU selection. Reverting R-033 needs no model migration. No deployment.

### R-032 verification

Blood 0.0.28 check and lint were clean. All 11 importer tests passed with page guards, including extreme offsets. Both properties passed at 32 seeds. All 19 Prism tests, eight SDK project checks and three importer integration checks passed. Built separate one-triangle and 16,384-triangle projects, captured Linux frames and started their offline HTML exports. The latter used 49,152 unique vertices and all 128 clusters.

The [Prism check](docs/MESH-ASSETS.md#reproduce) matched ordered IDs, triangle counts and final state across 96 Linux llvmpipe and offline Chromium SwiftShader frames. The smallest submission was 461 of 764 triangles. The individual draw fallback matched all scene pixels in three zoomed CULL/ALL comparisons. These counts do not measure frame time.

### R-032 limitations

One resident static OBJ bank, six palette slots and CPU frustum selection. No automatic LOD or imported texture maps. No physical GPU or interactive Windows verification. See R-025 and R-027 in the [roadmap](docs/GEN2.md#blood-engine-roadmap).

### R-032 rollback

Keep imported project sources before reverting. Create games without --model to use Relay. Existing clients do not select meshasset. The runtime ABI, Atlas pack formats, deployed games and main are unchanged.

### R-031 verification

Blood 0.0.28 check, lint and all 28 Relay tests passed. Created an independent omapeli project, changed its light and HTML title, tested it at pool width one and built native and HTML. All 28 tests also passed with page guards and both seeded properties passed at 32 seeds. Seven isolated project tests passed. npm run verify passed with 465 tests and the offline smoke checks.

The [SDK checks](docs/GAME-SDK.md#reproduce) compared 96 frames on Linux x64 Mesa llvmpipe and offline Chromium SwiftShader at 640 × 360. Ordered gate draw IDs, triangle counts, requests, upload bytes, draw counts and final simulation state matched. The first two frames uploaded the two detail pages. The gate pass peaked at 4,032 triangles versus 10,752 for seven full-detail gates. The live test rejected a partial page, recovered, replaced a slot after a crossing and reset. The material override changed more than 3,500 pixels in the test region. These are correctness checks.

Windows x64 built and self-tested Relay and a new SDK project. The GitHub Linux run passed all 28 Relay tests under AddressSanitizer with leak detection. The first browser comparison stopped before parsing the first frame because the outer Xvfb redirect captured an SDL diagnostic. Redirect only the executable stdout inside the display wrapper and keep strict JSON parsing. The local offline course also reached all seven gates and reset in both Relay and the customized project.

### R-031 limitations

This is a source SDK preview. The [object stream](docs/GAME-SDK.md#virtual-mesh-pages) uses CPU selection and one synchronous generated detail page per frame. It expects two authored levels with equal-cost assets per batch. The opaque [PBR palette](docs/GAME-SDK.md#pbr-materials) has six slots with linear vertex colours. R-025 and R-027 remain open. No physical GPU or interactive Windows session was available here. The Linux runner checks leaks separately because local LeakSanitizer cannot operate under ptrace.

### R-031 rollback

Keep the previous clients and build them directly with tools/blood.py. No existing game selects pbr or vmesh. Save user project directories before reverting the SDK. There is no change to the shared runtime ABI, Atlas pack formats, deployed games or Steam.

### R-019 verification

Blood 0.0.28 check and lint passed. Ridge Pass passed 39 native tests with one and four lanes. Full passed 39, frustum-only 30, ordinary Atlas 30, static 24 and flat 19. The spatial suite passed 49 tests, including seven properties at 32 seeds and guarded execution. All 15 agent tests and eight package checks passed.

The [CPU workload](tools/qa-blood-occlusion.blood) tested 16,384 boxes across 64 local fields. Full ran 376,832 proofs and adaptive ran 163,840. For all candidates, every adaptive removal agreed with a fresh proof. The two-lane test deferred a hidden parent, retained the same demand set and checked immediate invalidation. The recorded moving route did not reorder any requests.

The [three-way comparison](docs/ATLAS.md#compare-the-two-exports) matched cold native RGB, all 96 offline browser colour images and all 96 feedback images. It also checked missing geometry, delayed reads, a stationary eye, motion, resize, reset and restart. Without multi-draw the deterministic web route used 4,848 calls with frustum only, 4,736 with full testing and 4,742 with adaptive testing.

Medians of four runs at 640 × 360 per package and target, in ABCCBA BCAACB order. Mask time covers all 96 frames. Frame percentiles are individual frame durations. Saved triangles count the main pass relative to that run's own ready cut.

| Renderer | Policy | Fresh tests | Mask total ms | Saved triangles | p50 ms | p95 ms | p99 ms |
|---|---|---:|---:|---:|---:|---:|---:|
| Linux Mesa llvmpipe | Frustum | 0 | 0 | 0 | 12.71 | 21.21 | 38.16 |
| Linux Mesa llvmpipe | Full | 2,413 | 1.213 | 42,880 | 12.98 | 25.15 | 42.30 |
| Linux Mesa llvmpipe | Adaptive | 761 | 0.338 | 41,344 | 12.94 | 24.14 | 43.31 |
| Chromium 158 SwiftShader | Frustum | 0 | 0.10 | 0 | 2.10 | 10.95 | 61.40 |
| Chromium 158 SwiftShader | Full | 2,370 | 2.05 | 36,480 | 2.05 | 9.50 | 68.05 |
| Chromium 158 SwiftShader | Adaptive | 727 | 1.05 | 34,944 | 2.20 | 12.40 | 64.55 |

### R-019 limitations

The adaptive mask saved about 0.009 ms per frame on Linux. That is too small to explain the earlier multi-millisecond frame spikes by itself. Browser clocks are coarse. Frame tails moved in both directions. Keep this optional outside Ridge Pass pending tests on physical GPUs. The CPU workload spans multiple fields and the rendered route uses the original single landscape. The proof assumes opaque, continuous terrain and immutable box IDs within a revision.

### R-019 rollback

Build `atlas-ridge-full` for the unconditional R-018 filter, `atlas-ridge-control` for the same route without testing, or `atlas` for the regular survey. Reverting R-019 removes the adaptive call and policy. Pack formats and saves are unchanged.

## History of spatial work

- **R-019** adds [adaptive visibility](native/modules/occlusion/adaptive.blood), the adaptive agent call, mask timing, stable geometry priority, a CPU workload and a [repeatable three-way benchmark](tools/bench-blood-ridge.mjs).
- **R-018 evidence** · 36 Ridge Pass tests at widths 1 and 4, 47 spatial tests, 13 agent tests and eight package checks. All 96 colour and feedback image pairs matched. Low-view triangles dropped 7.2% on Mesa and 6.3% on SwiftShader with higher p95 and p99. [Full record](https://github.com/omaquu/roina/blob/9e5f94ba7e0cb03dd4cdaf50473535998b8fb014/HANDOFF.md).
- **R-018** adds the [terrain visibility proof](native/modules/occlusion/horizon.blood), the occlusion agent call and [paired Ridge Pass checks](docs/ATLAS.md#compare-the-two-exports).
- **R-017 evidence** · Atlas passed 30 tests and the spatial suite passed 43. The 96-frame route matched the preloaded cut in 86 native frames and 75–76 browser frames. Streaming reduced reserved terrain bytes from 1,863,720 to 1,667,112. The median p95 moved from 26.07 to 23.34 ms on Mesa and from 9.90 to 12.05 ms on SwiftShader. Median p99 rose from 39.67 to 47.94 ms and from 67.55 to 78.15 ms respectively. [Full record](https://github.com/omaquu/roina/blob/400e0e25e66b1662912b5079554992ca21de2248/HANDOFF.md).
- **R-017** adds the [grouped index pack, streaming and retry path](docs/ATLAS.md#geometry-pages), the clusterpages agent call, the preloaded control and native and browser geometry traces.
- **R-016 evidence** · Blood 0.0.28 on Linux. Atlas passed check, lint and 24 native tests at pool widths 1 and 4. The flat control passed 19 tests. The spatial suite passed 38 tests, including five seeded properties, and guarded execution. All 11 headless tests passed. The 96-frame GL 3.3 and offline WebGL 2 runs agreed on the complete sequence of geometry rows and final state. The original and grouped runs submitted 2,031,616 and 1,246,528 main-pass terrain triangles respectively. The frame profiler recorded 2,176 and 384 API draw calls including feedback, sky and HUD. The [test instructions](docs/ATLAS.md#reproduce) include both variants.
- **R-016** adds the [terrain cooker, selector and batched rendering](docs/ATLAS.md#hierarchical-terrain), a clusterlod agent call, native and browser controls and paired traces.
- **R-015 evidence** · R-015 on Blood 0.0.28, Linux x64 Mesa llvmpipe OpenGL 3.3 and offline Chromium SwiftShader. Atlas passed check, lint and 19 native tests with both 1 and 4 lanes. The serial and pooled 11,918,052-byte packs matched. Both exports agreed on the 96-frame route, including 9–14 of 32 patches per frame and the final simulation state. Desktop missing and short packs and browser delayed, stale and short reads, eviction, device loss and restart passed. See the [reproduction steps](docs/ATLAS.md#reproduce). The four other native suites, 56 shared tests, 8 headless checks, 5 packaging checks, spatial tests and npm run verify passed.
- **R-015** adds the [Atlas test client](docs/ATLAS.md), shared patch culling across two passes, the Blood cooker, bounded live cache, asynchronous transport and replay checks.
- **R-014** adds RSVT assets, UDIM, feedback and sampling, bounded read and eviction, parallel tile extraction, camera-relative procedural grids and CPU visibility budgets.
- **R-014 evidence** · Blood 0.0.28 on Linux x64. The spatial suite passed 29 native tests at both pool widths and under guard, three properties at 32 seeds, a sparse 64 GiB final-page round trip, and desktop OpenGL 3.3 and offline Chromium WebGL 2 pixel tests. Check and lint were clean. Eight headless tests and npm run verify passed. See the [reproduction guide](docs/BLOOD-SVT.md#reproduce).

### Planned R-021 — bounded crowd simulation in Blood

Build a reusable spatial grid and a deterministic neighbour query for many moving NPCs. Expose a headless call and use a small test client to compare the indexed and brute-force paths. Keep simulation independent of camera visibility so an unseen character can still interact with the player.

### R-021 acceptance

- Compare neighbour sets with a brute-force oracle for negative coordinates, cell edges, movement, removals, dense cells and capacity limits. Report overflow and keep a safe fallback.
- Reproduce a seeded route at 1,000 and 10,000 agents. Compare state across serial, pooled and offline Wasm execution. Bound memory, separate simulation and rendering costs, and record p95/p99, candidate pairs and visible counts.
- Keep the module optional. Test the packaged native and offline clients and document a rollback. Use R-020 worker measurements as a separate baseline.
