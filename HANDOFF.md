# Roina · Blood engine handoff and [NPC navigation](#npc-navigation-and-simulation)

**2027-01-01** · [GPU Hi-Z](https://github.com/omaquu/roina/pull/29) and [navigation](https://github.com/omaquu/roina/pull/30) landed in develop in order at 28d7f10 and b426b5c. Keep main and deployment separate. See [release checks](docs/RELEASE.md).

## Next task: R-025 — deeper virtual mesh cuts

Extend the [paged model](docs/MESH-PAGES.md) beyond two levels. Start with a bounded parent/child hierarchy and persistent coarse fallback for a single imported asset. Keep the new [GPU and CPU depth comparisons](docs/GPU-HIZ.md) and make sure the active bounds include all descendant geometry.

## Acceptance

- Prove complete nonoverlapping coverage and crack-free boundaries across mixed LODs. A missing, corrupt or delayed page must preserve a resident fallback and leave unrelated slots intact.
- Compare visible pixels and actual gathered indices against the CPU cut on the same recorded inputs. Include camera jumps, depth ties and a lost graphics device. Publish resident bytes, transfers and timings separately.
- Retain the single-file export, desktop and browser CPU paths, regular Quarry, resident Prism, Ridge Pass and both [Frontier recordings](docs/FRONTIER-QA.md). Keep NPC movement independent of draw selection.

## Verified

Blood 0.0.28 check and lint passed on both experimental Quarry clients with 31 tests each. GL 4.3 matched CPU RGB and every ordered index across 96 frames with and without fine pages. WebGPU matched 96 presented frames against the frustum-only build and 298,254 compacted indices against desktop. The browser check validated all 45 active depth chains, odd edges, isolated holes, depth ties, camera changes, device loss, restart and missing-adapter fallback. The forced GL 3.3 fallback passed.

## Limitations

The original R-024 test uses one known opaque shutter. R-044 extends the paged path to multiple rectangles. The current schedule adds nine compute dispatches to active views. Profiling also computes the CPU cut as an independent reference. The numbers are from software rendering. General scene depth, GPU traversal of deeper LOD trees, physical device performance and release sign-off remain open.

## Rollback

Omit ROINA_GPU and the webgpu option to use the CPU hierarchy. Choose quarry-hiz-control for the frustum-only experiment or quarry for the original analytic classifier. Return to the develop tree at 72b0a6f to omit R-024.

## R-042 · Crowd avoidance · 2027-01-01

Continue on feature/r-042-blood-crowd-avoidance until merged. [Yieldway](docs/AVOIDANCE.md) exercises the headless avoidance module after A* waypoint selection. Stable IDs resolve competing moves and separate floors never collide. The same 20 deliveries continue during camera culling.

Blood 0.0.28 check and lint passed with 31 tests, including ID permutation, sub-tick crossings and a sparse 4096-agent snapshot. 128 generated crossings passed in both guarded and UBSan builds. All 96 presentations agreed across Linux and offline Chromium, with 448 diverted actor ticks, 20 arrivals by tick 79 and 9 couriers in the last camera view. The independent replay checked 17,100 swept pairs. The open square permits lateral steering. Tight corridors may require game-specific priority changes or replanning. Use Crossing or omit avoidance to retain the original navigation path.

## R-043 · World partition · 2027-01-01

Continue on feature/r-043-blood-world-partition until merged. [Partition](docs/PARTITION.md) adds active, preloaded and retained cells to simulation layers. Frontier Outposts reconstructs patrols from absolute ticks across travel and eviction. Call partition.reset before reusing a layer with outstanding requests. Discard old tasks when destroying the whole layer.

Blood 0.0.28 check and lint passed with 57 tests including a same-key restart. Two 96-frame routes across three Frontier variants and four device modes checked exact keys, patrols, stale jobs and the terrain baseline. One center per layer, 81 resident cells and 256 session edits. Disk saves are separate work. Omit partition or choose frontier to use only the existing region and wisp systems.

## R-044 · Multiple GPU occluders · 2027-01-01

Continue on feature/r-044-blood-multi-hiz until merged. [Quarry Many](docs/MULTI-HIZ.md) extends R-024 with one to eight independently projected solid rectangles at different depths. The program still needs opaque geometry supplied by the caller. It cannot infer full-scene depth or holes within a face.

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

## Earlier Blood engine and Citadel notes · R-012

Start with [AGENTS.md](AGENTS.md), [Blood engine and exports](docs/BLOOD.md) and [the architecture notes](docs/GEN2.md). The owner's goal is a modular Blood engine with independent native and single-file browser builds. Games are test clients. Keep engine behavior in Blood and use platform adapters only for device and OS APIs. The original 20-game browser lab remains a compatibility baseline. Do not deploy.

[Atelier #6](https://github.com/omaquu/roina/pull/6) landed in develop at 5bf3f44. [Forge #7](https://github.com/omaquu/roina/pull/7) is a separate optional Dune integration. Continue that work on its own branch while open. Retain the Blood engine priorities and both verification histories when integrating the two handoffs.

[R-008 #8](https://github.com/omaquu/roina/pull/8) landed in develop at 4af07f2. [R-010 #9](https://github.com/omaquu/roina/pull/9) landed in develop at 77f3ade. [R-011 #10](https://github.com/omaquu/roina/pull/10) landed in develop at 6fc5f88. Run `python3 tools/modules.py catalog` for [agent calls](docs/BLOOD.md#call-a-module-from-an-agent). See [streaming](docs/BLOOD-STREAMING.md) and [profiling](docs/PROFILER.md). Keep the 0.0.28 pin. R-009 remains a separate compiler experiment.

### Deferred R-013 — choose the streaming batch size from measured cost

Use Voxel Citadel and the shared stream module. Measure the crossover between inline and background work for several chunk densities and travel speeds before selecting a policy. Maintain a deterministic fixed-policy mode for regression tests. See [the roadmap](docs/GEN2.md#blood-engine-roadmap).

### R-013 acceptance

- Record queue delay, submission, CPU job time, readback and upload separately. Compare the same camera tape on one and four native lanes, with browser workers and with workers unavailable. Include sparse, dense and rapidly reversing routes and report frame tails and time to settlement.
- Add a caller-selected terrain byte allowance per frame. Keep the existing hard limits on resident payload, uploads and outstanding work, guarantee progress and retain the prior mesh until replacement. Compare settled geometry and gameplay state across policies. Keep the headless planner synchronized.
- Repeat the [build checks](docs/BLOOD.md#evidence-and-regression-checks) and [stream checks](docs/BLOOD-STREAMING.md#verify-the-built-files). Document hardware coverage. No deployment.

## Verified

R-012 starts at 6fc5f88. Blood 0.0.28 and Clang 19. Linux x64 Probe passed 30 tests at one and four lanes. Sand passed 33 at each width, Sund 22 and Echo 18 at four. The combined portable suite passed 64 tests. Five packaging and nine headless checks passed. The Probe startup payload retains the R-010 digest. An isolated comparison across 81 garden cells yielded byte-identical native and WASM geometry. The device harness exercised real background threads, snapshot ownership, cancellation and ordered results.

Offline Chromium 158 settled at cell (3, −6) with digest 2935126432 and equal per-cell WebGL buffer SHA-256 values across five scenarios. Workers available, denied, nonfinite output, reordered packets and stalled workers all passed. The test also verified old GPU resource deletion, stale reversal, pause, reset, context loss and restart. The legacy npm run verify passed with 465 unit tests and an unchanged build digest.

## Limitations

The main landmark, HUD, sky and CPU staging are outside the streamed vertex limit. The current policy uses local generation for one cell and a bounded asynchronous batch for larger requests where available. This threshold is provisional. The eight-frame fallback bounds waiting in polls. It cannot guarantee a CPU or GPU deadline. Reset and exit join desktop callbacks. A sample with its own live batch format must coordinate use of the shared transport. Physical graphics hardware, Windows graphics, Steamworks, release packaging and saves remain unverified.

## Rollback

Return to R-011 at 6fc5f88. Set BLOOD_THREADS=1 for the desktop serial reference. Denying Worker exercises browser recovery. Remove the streaming manifest entry and hooks together to opt out. No deployment or data migration.

## History

- **R-035** adds the [Spectrum gallery](native/samples/spectrum/), [54 calls](docs/EFFECTS-CATALOG.md), [native compute](native/modules/meshasset/compute/) and two built-file checks for [desktop indices](tools/qa-blood-compute.mjs) and [offline effects](tools/qa-blood-spectrum.mjs).

- **R-012 · 2026-12-31** · [Bounded terrain streaming](docs/BLOOD-STREAMING.md), asynchronous desktop and browser workers, garden windows, residency counters, eviction and a headless planner. Based on R-011.
- **R-011 evidence** · R-011 starts at 77f3ade. Blood 0.0.28, Clang 19, Linux x64 and offline Chromium 158. Sand (33) and Probe (22) passed at one and four lanes. Echo (18) and Sund (22) passed at four. The six portable kernels passed 56 tests together. Five packaging and seven JSON tests passed. All four desktop self-tests and first-frame comparisons passed with software GL. The offline suite covered input, water, mixer and device checks, startup jobs and repeated live work. Linux tracing observed multiple OS threads on the live sand job. Serial and parallel output matched at 0, 32, 64 and 96 ticks. The concatenated 3,932,160 bytes have SHA-256 de19db39c668386ec7dec006283ef9f8748dfa522710731f5e7d7cc9110d9a48. Replay and benchmark agreed on the final state of Sand, Probe and Echo. The browser checks compare actual uploads, deny workers, delay and corrupt results, exercise reset and loss and check teardown. See [trace semantics and reproduction](docs/PROFILER.md).
- **R-011 · 2026-12-31** · [Blood frame profiler](docs/PROFILER.md), deterministic replay, async GPU queries and repeated terrain meshing on desktop and browser workers. Based on R-010.
- **R-010 evidence** · R-010 starts at 4af07f2. Local Linux x64 and offline Chromium 158, Blood 0.0.28, Clang 19. Native release suites passed for sand (24), sund (19), echo (15) and probe (19 at each width). The six original kernels together passed 53 tests. All four native self-tests and Mesa software GL captures succeeded. Four packaging tests and seven headless JSON tests passed. The browser suite exercised input, reset and context restoration. The 588 water readbacks stayed within 0.2 mm. Stereo buffer samples matched the WASM mixer. SDL virtual controller, dummy audio, device denial and simulated browser gamepad tests passed. Linux tracing observed multiple OS threads for the nine chunks with BLOOD_THREADS=4. Both widths produced 1,744,800 bytes with SHA-256 6fd8a9ec3b52cfabc0d5db316eb5925b41eee7367cc0a2539bc1229f58ae00e1. Four browser workers, worker denial and invalid-result recovery produced identical uploads. A valid test colour change altered the upload as expected. This proves consumption and byte parity. It does not show speedup.
- **R-010 · 2026-12-31** · [Blood module guide](docs/BLOOD.md), sand and echo clients, stereo mixer, controls, terrain mesh, ordered CPU jobs and JSON calls. Based on R-008.
- **R-008 evidence** · R-008 starts at 5bf3f44. Blood 0.0.28 and Clang 19.1.7 built native Linux and browser binaries from the same engine and sample files. Native tests passed in both clients. With all six earlier modules enabled, 45 native tests passed. The voxel sample compiled with the ocean physically absent. SDL2 / Mesa llvmpipe rendered both scenes. Offline Chromium exercised input, reset and context restoration. GPU wave readback agreed with Blood at 588 positions and times within 0.2 mm. [Release checks at 0205ce1](https://github.com/omaquu/roina/actions/runs/52950340171) passed for HTML, Linux x64 and Windows x64. Both packaged EXEs ran --self-test. Both downloaded HTML files matched local builds byte for byte. Downloaded Linux executables produced the same first frames as the local builds on the same host.
- **R-008 · 2026-12-31** · [Modular Blood engine](docs/BLOOD.md), detachable water and HUD modules, native and HTML builds and two test clients. [PR #8](https://github.com/omaquu/roina/pull/8) is based on the R-007A merge.
- Earlier browser work is archived below. The next task above supersedes its older planning notes.

<details>
<summary>Browser lab archive · earlier plans, test evidence and rollback instructions</summary>

# Roina Engine · development handoff

**Resume branch:** `feature/r-007-anime-atelier` · **Checkpoint:** Generation 2 / R-007A · **Updated:** 2026-12-30

Start with [AGENTS.md](AGENTS.md). The [technical notes](docs/GEN2.md) cover the ABI, optional compiler, benchmarks and longer roadmap. The live Pages site is not this branch.

For remote continuation, check out `feature/r-007-anime-atelier`, read [Atelier](docs/ATELIER.md) and run `npm ci && npm run build:atelier`. Open `dist-atelier/atelier.html`. Run `npx playwright install chromium`, `npm run qa:atelier` and `npm run verify`. [Dune Pilgrimage](docs/DUNE.md) passed [CI](https://github.com/omaquu/roina/actions/runs/52778579021) and landed on `develop` as `8a3376b` ([PR #5](https://github.com/omaquu/roina/pull/5)). Its tree is identical to `dd22b2d`. Check the Atelier PR against develop before merging. After it lands, branch the next task from updated `origin/develop`. No force pushes, no `main` or Pages changes.

## Next task: R-007 — finish a reusable character module and second consumer

Keep the editor independent. Add a version-pinned Forge manifest and one opt-in game adapter that accepts schema-1 JSON, instantiates the same character and allows the module to be disabled and physically removed. Preserve the existing game actor and saved games. Pin Blood, use original art only and never require files from the original workstation.

## Acceptance

- Import editor JSON into the second consumer. Verify matched geometry, eye and hair colours, gait and scale, malformed-file rejection, blocked WASM, unload and rollback. Exercise at least two consecutive swaps with no leaked draw resources. Keep the hub functional with the optional feature disabled.
- Keep `npm run verify`, the 20-game tour, memory, subpath and GPU checks green. Before merging, review PR checks and rerun any verification not completed before the workstation was shut down. No deployment.

## Verified

Atelier export update: `src/atelier/bake.js` saves facial ink inside the GLB, not only in the live renderer. Offline browser QA checked both painted eye regions in the embedded 1024² map, the PNG signature, JSON round trip and blocked WASM. A normal hub rebuild produced the same `470dbf7556fc824581a91fa7f236678d2f1cef2b534a9fd08855545f6a85fc0b` HTML as R-006. Final Atelier HTML SHA-256: `833a06e5717aee8a931ccd58ccf15b4a4ee37b51b289d65c979d9c2a1579b99c`.

R-007A: 465 Node tests passed on Node 24.14.0. Blood 0.0.28 section lofting matched the JS control on 30 input size combinations. Initial offline Chromium run: Aila used 50/50 Blood loft calls, 62,798 triangles. All three profiles and camera controls, valid and invalid JSON, PNG, static GLB, reduced motion, narrow viewport, JS and blocked WASM tested. The editor is a separate build, not a 21st game. The R-006 hardware sweep passed all 20 games, all five styles and 10,976 compute comparisons. No HTTP, warnings or errors in the 20-game sweep.

R-006 starts at `776b950`. `npm ci && npm run build:dune` makes an offline HTML launching the actual trial. W to the SHIFT prompt, then hold Shift. **C, L, V, G** compare camera, light, relief and physical tracks. [Sand](engine/sand/README.md) computes boot pressure and flow. [Descent](engine/descent/README.md) computes speed and turn drag. The real input trial measured a 70 m continuous slide, accelerating past 11 m/s, with two sampled grooves and a retained bootprint. The native sand replay (14 tests / 32,670 compared cells), native acceleration (9 tests), pinned WASM / JS matching, offline visual comparisons and 16-size layout were exercised locally. The complete nine-realm route finished 102 glyphs in 95,044 fixed ticks with 84,932 Blood slide steps and 353,478 pressure / settling calls. The first browser run passed with Blood, forced JS and blocked WASM. Run `npm run qa:dune`, `npm run qa:sand-route`, `npm run qa:dune-layout` and the normal gates on the final revision. No change to scheduling defaults or the public site.

**Earlier baseline · R-005**

R-005 starts at `c0779db`. All 20 game adapters have distinct Finnish and English controls and observations. Open the built HTML and use **Näytä koe** / **Run example** on a portal, or **Aja kaikki 20** / **Run all 20**. Use **Results → Save JSON** to share measurements. The [interactive guide](docs/LAB.md) covers every test, override and limitation.

- The [Blood frame meter](engine/pacing/README.md) passed native check, lint and six fixtures with 0.0.28 / LLVM 20.1.8. Its 4,747-byte release rebuilt byte-identically. The real WASM matched JS on every window length 1–240 and rolling samples. The bridge checks exact ranks, peak, elapsed time and threshold counts, not just plausible ordering. Pauses and free camera do not inflate the recorded intervals.

- `npm run verify`: 303 Node tests passed with no skips. Hardware and software Chromium passed the 14 worker cases and a real manual trial via the offline HTML. The hidden-terrain negative test and all three sight paths passed on the hardware run. BlockCraft and Iron now read the same in-session compute choices as the meter.
- Regression cases include scripted world clicks through camera resize, free camera input and pause during the final hold. An adapter failure cannot inherit another game's pass. Tests distinguish discoveries made after a rover order, actual distant spell damage, a buffered jump on landing and the exact six-slot ore returning to the same case.
- All 20 examples passed on Chromium (Blood, then forced JS + refill) and Firefox (Blood). Each used the ordinary game, no QA port. The visible result and exported row agreed for every example. Chromium observed worker teardown. Firefox logged 33 WebGL warnings including lazy cubemap initialization, but no errors or context loss. Tested the two lab languages across 13 viewport cases and verified stop, restart, manual takeover and blocked WASM separately.
- The 20-route hardware QA on an RTX 4090 returned to 49 geometries / 10 textures after every exit, across five rendering styles, without console warnings, errors or network requests. The `/roina/` subpath served one request. The independent WebGPU comparison matched all 10,976 values. Tested HTML SHA-256: `5ab140f139b9461a749e040c864821581df23050d88615790b0370b087d764cf`.

**Earlier baseline · R-004**

R-004 starts at `7a26bbc`. [Sight](engine/sight/README.md) runs in Iron Dominion and is independent of its camera, gameplay and Three.js. Open the built file with `?game=iron`, send the rovers east with a right-click, then inspect **Sight** with backquote. Visible cells become explored when the squad leaves. The inspector reports the real path and successful Blood calls, not just a setting.

- Blood 0.0.28 and LLVM 20.1.8: clean check and lint, five kernel fixtures, byte-identical isolated 6,588-byte release rebuild. Three additional seeded native replays compared 357,408 cells on 219 visibility updates with JS. The WASM tests also compare histories at every simulation tick. The game remains JS; only the observer grid is under this test.
- Added regressions for a loss between 6 Hz updates (168 visible cells previously survived with no observers), a new sector, a late trap, invalid arena offsets and impossible memory transitions. The JS fallback recomputes from the pre-call history and retires only that instance. Rendering no longer begins with a fully revealed map or writes the texture every frame.
- `npm run verify`: 180 Node tests, single-file build, job matrix, hidden-terrain negative control and offline sight test. Both hardware Chromium and software Chromium exercised Blood, forced JS and blocked WASM. At 48 × 34, the live fog material had zero alpha mismatches at cell centers; reversing the sample surface broke the comparison. The first Blood hardware walk in this check had nine visibility updates across 130 draws. This is a functional count, not a benchmark.
- The 20-game sweep and five presets had no errors, warnings or HTTP. The nested `/roina/` test loaded both kernels on one request. The independent WebGPU mask probe matched all 10,976 values on NVIDIA Lovelace. Tested HTML SHA-256: `71aa80ea5e360f9c5dfa63dff5620dda5de9cfc70486ede7c990450110e59780`.

**Earlier baseline · R-003**

R-003 starts at `7c0b6f6`. [Bounded worker refill](docs/REFILL.md) is opt-in. Append `?game=block&jobs=4&refill=1` to the built file URL; the inspector distinguishes `draw`, `refill` and `sync`. Restore draw-only admission by removing `refill=1`. The clean tape and the separate fault probe run against both policies.

- Across 84 warm runs with both mode orders, four-worker median mean settlement fell from 26.02 to 17.72 ms on Chromium and 26.29 to 18.25 ms on Firefox. The four JS workers improved similarly. Firefox had uneven stalls (31 gaps over 33 ms for four Blood workers with refill vs two without). Two candidate routes exceeded 24 incomplete frames. This is not a frame-rate improvement or an argument for changing defaults.
- 163 Node tests; the offline worker matrix covered both policies in seven configurations, including an actual stale border reply, immediate restart, shutdown, synchronous JS and failed workers. Hiding terrain failed the negative draw probe as intended. All 20 game routes and five render presets passed offline, with no errors, warnings or HTTP. All returned to 49 geometries and 10 textures. `/roina/` loaded with a single request; four Blood workers attached 52 chunks.
- The separate `bench:voxel` Node workload (512 packets) took 444.16 ms with one hybrid worker vs 124.53 ms with four, with 3.89 summed thread CPU / wall for four. Four JS workers took 112.35 ms. This test does not exercise browser scheduling or frame presentation.
- Tested HTML SHA-256: `101785ab13277f2cf7dcb8ad0e06c87398ccf4dba6dfc47389724df05ef9eebe`. A second physical machine is still required before considering any default change. Run the exact paired commands in [the reproduction section](docs/REFILL.md#reproduction).

**Earlier baseline · R-002**

R-002 starts at `develop` revision `d0463fb`. The [streaming lab](tools/stream/README.md) runs only in the test harness. It introduces no game dependency. A null message or missing result packet now closes the pool immediately so the existing synchronous path fills any gaps. Silence still uses the five-second timeout. No change to scheduling policy or the public site.

- `npm run bench:stream` uses the real built HTML and fixed-tick controls, then checks all 61 tile keys, buffer contents, revisions, final position, and worker shutdown. [Measurements and limitations](docs/STREAMING.md). Use `npm run --silent report:stream -- <report.json>` to print the comparison; pass a second matching report to combine both orders.
- Chromium on the RTX 4090, two orders, six warm runs per mode: median time to a complete terrain set was 75.78 ms with one Blood worker, 25.71 ms with four, 25.75 ms with four JS workers, and 35.10 ms with synchronous JS. The four-worker paths were effectively tied. Typical frame spacing did not appreciably change, and some long gaps remained. Do not equate terrain latency with FPS.
- Firefox 162 on the same machine (masked adapter) reproduced the difference: 76.71 ms with one hybrid worker vs 26.54 ms with four. Across both browsers, 48 warm runs, 576 settled crossings and 5,184 replacement tiles. All returned to the same edited geometry. Raw timings stay in ignored `checks/stream/`, not in the distributed game.
- `npm run qa:jobs` forced an in-flight job to become stale, rejected **that reply** and checked the regenerated disk. On hardware and software Chromium, the 1- and 4-worker Blood paths and 4-worker JS rebuilt the same initial geometry after restart. Also tested synchronous JS, no Worker support, a dispatch exception and an empty reply. Observed the original workers closing on retry and their replacements closing on hub return.
- `npm run qa -- --memory`: all 20 hub routes, inputs, pause/retry/return and five render presets; zero page/console errors, warnings or HTTP requests. All returned to 49 geometries and 10 textures. `npm run qa:gpu` compared 10,976 WGSL outputs to the Blood mask on NVIDIA Lovelace; zero differences. WebGPU is a separate lab probe, not the renderer.
- `node tools/subpath.mjs --memory`: a single `/roina/` request served the hub and game. The ordinary (non-QA, non-isolated) page reported four Blood workers and 52 accepted terrain tiles. `npm run bench:voxel` on the same host: 512 hybrid mesh packets took 402.80 ms with one worker vs 142.86 ms with four (3.73 summed thread CPU / wall); four JS workers took 105.10 ms. This separate Node check includes neither drawing nor browser transfers.
- Tested single-file HTML SHA-256: `491af52f5d34b5ff276c00dfb00fce85792abcef121843b4135d6197d4bc39cd`.

**Earlier baseline · R-001** (from `main` at `12b03ef`, not the R-002 release):

- Blood 0.0.28: check and lint clean, native test passed. A separate 0.0.27 build of the same kernel also passed native and WASM parity and produced identical bytes. This is a two-version compatibility check, not an automatic migration service.
- Production offline smoke: all 20 hub routes, inputs, pause/restart/return and five render presets; zero page/console errors, warnings or HTTP requests. Local `/roina/` subpath passed. Tested HTML SHA-256: `d95e4cca82142a28864e80829f653f90cbf7523ae5259bab7505e6835121f9ef`.
- `npm run qa:jobs`: 52 worker meshes plus nine near tiles per initial 61-tile view; 1/4 Blood workers, 4 JS workers, forced synchronous, missing Worker and injected dispatch failure. Checked invalidation during streaming and shutdown on restart/exit.
- `npm run qa:gpu`: independent WGSL compute on NVIDIA Lovelace, 10,976 output elements, zero differences from Blood. This is a lab test, not the game's renderer.
- [Benchmark data](docs/GEN2.md): four workers improve throughput. Blood did **not** beat the four-worker JS comparison in this sample.

## Limitations

R-007A uses Blood for section vertex positions, not the editor, shader, clothing details or pose logic. It has no skeletal export or in-game character replacement yet. GLB is a static pose with standard materials; keep the JSON for animated editing. Recheck GLB face appearance and wardrobe clearance before treating it as production output.

R-006 uses a sparse deformable height field, not individual physical grains. Press Shift at the crest; a late or interrupted attempt may need retry. No macro lens is required for the pass. Do not treat previous R-005 tour results as proof of the new build.

Blood computes the voxel face mask, the sight grid and frame statistics. The grid models radius, not wall occlusion. JS builds columns and greedy quads; Three.js still renders. The pool is bounded, not a native work-stealing scheduler. A passed interaction does not certify a complete game or every renderer. The individual game HUDs still use their original English text. Test controls target a desktop keyboard and mouse. No standalone SDK, Rapier integration, ocean renderer, automatic upgrade bot, Steam or mobile export yet. CI does not establish hardware performance.

## Rollback

Atelier: `?kernel=js` selects JS. The hub and Dune do not import the editor. Restore `dd22b2d` in a separate checkout if necessary; never reset the shared branch.

R-006: G toggles physical marks, V changes relief, `?kernel=js` forces the reference path. Revert the R-006 PR on a branch off develop for a full rollback. The R-005 fallback is `776b950`.

Use `?lab=0` for the full-size game viewport without the test layer, `?profile=0` to disable just the frame meter, or `?kernel=js` to select JS computation. `?game=block&jobs=0` selects synchronous terrain; `?game=block&jobs=4&kernel=js` uses JS workers. Remove `refill=1` for the standard scheduler. No save migration. To reproduce R-004, use a separate checkout at `c0779db` and rebuild. `12b03ef` is the older, pre-Blood hub. Do not reset a shared branch.

## History

- **R-007A · 2026-12-30:** standalone anime creator, Blood lofting, procedural courier, Finnish editor, persistence and export. Next: versioned second consumer.

- **R-006 · 2026-12-30:** Blood sole stencil, thermal settling, downhill movement, paired tracks, moving sand, articulated explorer, lighting, camera and offline evidence. New task: character workshop.

- **2026-12-30 · R-005** — 20 playable tests, a reusable input tape and results ledger, in-game settings, and verified Blood frame percentiles. Next: R-006, a physical sand and lighting showcase in Dune Pilgrimage.

- **2026-12-30 · R-004** — Portable Blood visibility in Iron Dominion, JS fallback, native replay, fog shader readback and terminal-state fixes. Next: R-005, the interactive engine lab.

- **2026-12-30 · R-003** — Opt-in completion-driven refills, an unchanged draw-only control, paired reports, credit and stale-reply checks. Next: R-004, a reusable Blood grid in Iron Dominion.

- **2026-12-30 · R-002** — Browser comparison, replay tape, geometry oracle, worker accounting and failure handling. Next: R-003, test dispatch timing before changing defaults.

- **2026-12-30 · R-001 follow-up** — First Linux CI reached the four-worker assertion but timed out on the 52-frame single-worker case. Use a smaller software-test viewport and a functional timeout, not a speed threshold. Reproduce with `node tools/qa-jobs.mjs --software`. Require all 52 worker chunks. Pin build input line endings: clean Windows checkouts previously inserted CR bytes into HTML. No change to the runtime or R-002 priority.

- **2026-12-30 · R-001** — Introduced the pinned Blood face-mask kernel, portable JS/worker alternatives, offline inspector counters, GPU parity probe and benchmark. Fixed unchanged revisions rebuilding dirty geometry each frame (`slice(-0)`). Next: R-002. Branch automation and handoff rules live in [AGENTS.md](AGENTS.md).

</details>
