# Generation 2 · architecture record

**[Blood Game SDK](GAME-SDK.md)** · Create an editable game with `./roina new omapeli`, then run `./roina build omapeli both`. On Windows use `./roina.cmd`. Relay tests PBR materials and streamed object geometry on both targets.

**[Blood engine and dual exports](BLOOD.md)** · The engine in native/ owns the simulation loop and GPU draw queue. Sand Hopper tests deformation, Sund Passage tests water, Echo Station tests stereo sound and Voxel Citadel tests parallel mesh generation. Build each as a desktop executable or one offline HTML file. The original browser lab is maintained independently.

[Release checklist](RELEASE.md) · [Current work](../HANDOFF.md) · [Contributor rules](../AGENTS.md)

## Blood runtime contract

The native and HTML clients select the same Blood sources by manifest. The fixed 60 Hz simulation owns one writable scene. Logical actions arrive through [controls](../native/engine/controls.blood). Short effects are mixed in Blood once per active tick. The display, device events, sound queue and GPU uploads belong to the owning thread. No worker owns a scene, sound device or graphics context. A successful CPU job returns its own data. Join results in input order, validate them, then upload. The browser uses a private WASM instance per worker. Startup workers exit after the initial batch. Live terrain workers persist between batches, with one revision in flight. Only the current revision may replace the displayed mesh. The native scoped pool joins synchronously during setup and Sand updates. For streamed cells, dedicated SDL workers invoke the same pure Blood callback on a copied input. Only the owner applies completed packets and evicts GPU buffers. The [threading contract](BLOOD.md#threading-and-ownership) includes limits and fallback behavior. This is separate from the legacy streaming experiment below.

For an agent, the [module catalog](BLOOD.md#call-a-module-from-an-agent) describes discrete calls for sand deformation, ocean sampling, stereo levels and terrain planning. These wrappers use the real kernels without a game. The sample manifests are the source of truth for full interactive builds. A new module should document its inputs, units, ownership, failure behavior, test client and opt-out path.

R-034 and R-035 add [offline effect discovery](EFFECTS.md), reusable pure Blood probes and shader functions, and the Arcana and Spectrum clients. All 54 initial GameDev-AI techniques have headless calls. Spectrum samples the fields into a bounded dynamic RGBA plane on GL 3.3 and WebGL 2. Games select packs through the manifest list returned by the search. Both exports retain the MIT notice for the original three adapted modules.

R-042 adds [crowd avoidance](AVOIDANCE.md). The simulation owner submits a snapshot of nonoverlapping discs on explicit layers. Steering queries the spatial grid and resolves swept moves in stable ID order before committing positions. The game advances A* waypoints using the actual position. A culled character is still part of the avoidance step.

R-043 adds [simulation layers](PARTITION.md) with one center, independent activation, preload and retention radii and a write-through session journal. The window revision and exact cell key qualify edits. A wake reports elapsed ticks, allowing patrols to seek to an absolute time after long absences. Loaded simulation cells do not expand terrain, job or GPU budgets.

R-044 extends [GPU Hi-Z](MULTI-HIZ.md) to a batch of up to eight opaque XY panels at independent depths. The nearest individually proven depth wins per base cell. No combining partial edges across a gap. The compute passes reuse the same nine levels. A dedicated WebGPU uniform isolates the extended packet from the existing transform stride. CPU draws and single-panel callers keep their previous interfaces.

R-041 adds [3D navigation](WALKMESH.md) from indexed geometry or an optional walk_model OBJ. The host converts the level to millimetre arrays. The runtime projects endpoints by height and uses the same bounded A* search as planar navigation. The simulation owns the graph and route snapshots.

R-040 adds [NavMesh and A*](NAVIGATION.md) and [simulation LOD](SIMLOD.md). The simulation owns walkable XZ faces, changes to portal availability and elapsed route time. A player-relative distance tier schedules optional decisions. The next waypoint or gate closure wakes an agent immediately. Rendering reads positions and has no say in route deadlines.

R-023 adds an opt-in [Blood Hi-Z reference](HIZ.md) for Ridge Pass, Quarry and [Patrol](PATROL.md). Culling is per view. Simulation and waypoint arrival stay independent of draw submission.

R-022 adds [region streaming](FRONTIER.md) and [persistent populations](POPULATION.md). The simulator owns integer world keys and a bounded journal. Geometry workers receive immutable snapshots with exact seed and origin words. The renderer uses local metres and checks residency before frustum culling. Compare both tapes in the [Frontier QA guide](FRONTIER-QA.md).

R-039 combines the first R-020, R-021 and R-027 runtime components. Use [adaptive dispatch](DISPATCH.md) to compare terrain jobs, [spatial queries](SPATIAL.md) for nearby NPCs and [dynamic PBR lights](LIGHTING.md) for direct light and shadows. Try `probe-adaptive`, `crowd` and `lantern` in the desktop and offline HTML packages. The optional 512-byte Lighting block occupies binding 1 on GL 3.3 and WebGL 2. Binding 0 and the frame ABI remain unchanged. The owner mutates the spatial hash and submits visible batches. Shadow caster selection is independent of camera culling.

R-038 adds a build-time GLB bank, one selected clip and a pure `bloodlathe` atlas query. Use the [Bloodlathe agent workflow](LATHE-AGENT.md) to create a model. [Shoal](BLOODLATHE.md) imports a GLB with `./roina new actor --lathe model.glb` and runs skeletal animation in Blood on both targets.

R-037 adds [Wobble](WOBBLE.md) as four more searchable Spectrum fields and reusable kernels. [Kinetic](SYMPLECT.md) exercises sphere contacts with spin and friction. [Silk](STRANDS.md) simulates 64 hair locks. The solvers run at a fixed 60 Hz with internal substeps. Each scene owns its state. Both agent calls start from new initial conditions.

## Blood engine roadmap

R-031 is an early [source SDK](GAME-SDK.md) slice requested before the later renderer milestones. It reuses API 2, the 48-word frame and the existing device interfaces. The optional [PBR shader](GAME-SDK.md#pbr-materials) and [two-level virtual meshes](GAME-SDK.md#virtual-mesh-pages) establish the first game-facing contracts. R-032 adds [Blood OBJ import](MESH-ASSETS.md), spatial partitioning and CPU frustum tests for one resident indexed asset. R-033 implements [WebGPU compute and indirect mesh drawing](WEBGPU.md) for that asset in HTML. R-035 shares the bank and indirect draw contract with the optional native OpenGL 4.3 compute backend. R-024 adds [GPU depth and indirect selection](GPU-HIZ.md) for the paged bank on both devices. R-036 adds [automatic simplification](LOD-COOK.md), [streamed imported indices and conservative GPU occlusion](MESH-PAGES.md) to R-025. Deeper hierarchies, vertex pages and general depth-based occlusion remain open. R-027 still needs texture maps and more complete lighting. See [the handoff](../HANDOFF.md) for the next milestone.

R-011 adds [frame traces and deterministic replay](PROFILER.md) and the first repeated parallel terrain job. R-012 adds [bounded live streaming](BLOOD-STREAMING.md) and GPU resource eviction. [Frontier](FRONTIER.md) brings R-020 and R-021 together in a bounded moving window (R-022). Virtualized mesh clusters (R-025) follow GPU submission (R-024). Physics, materials and lighting, animation, scene editing and packaging follow as R-026 through R-030. These are planned milestones. The table below lists acceptance examples across those systems. Compare the same recorded inputs, device, resolution, quality and build flags. Publish raw timings and correctness results together.

| Priority | Deliverable | Acceptance example |
|---|---|---|
| 1 | Extend frame traces to queue depth, allocation tracking and driver errors | Reproduce frame spikes for the same route. Correlate p50/p95/p99 frame times and payload bytes with queue wait, actual allocations and driver errors. Report missing GPU timestamps explicitly. |
| 2 | Streaming performance and quality | Compare serial and worker crossover on target hardware. Budget time and bytes per frame, then test distance-based detail and view-dependent priorities with the same route. |
| 3 | Shared physics and queries | Use the same collision layers, raycasts, swept capsules, contact events and rigid bodies in two clients. Include slopes, fast motion and sand and water contacts. |
| 4 | Scene editor, reusable components and asset builds | Place a mesh, collider, sound and light once. Undo, save, reopen and build both targets without editing a sample. Validate references and asset versions before export. |
| 5 | Scalable rendering and animation | Measure instancing, visibility, level of detail, PBR materials, shadows, skinning, animation blending and particles on a fixed scene. Compare image references and measured frame budgets on real devices. |
| 6 | Shipping and iteration | Test save migration, rebinding persistence, gamepad hotplug, audio latency, crash reporting and clean installs on Windows and Linux. Verify offline browser recovery and package notices before any separate Steam release work. |

A possible 60 Hz target is 16.67 ms per presented frame on a named reference machine. Collect actual p95 and p99 results before setting a performance gate. A startup geometry digest or software-rendered screenshot is insufficient for a frame rate claim.

## Spatial module contracts

[R-019](ATLAS.md#adaptive-occlusion) adds bounded per-scene visibility history. Keep one history per immutable height field. Use stable logical box IDs and advance the revision on any terrain or bound change. A cache miss or bypass never suppresses a draw without a current proof. A prior proof for the same view may move a hidden parent's page behind other groups without changing membership. All policy decisions are deterministic and independent of profiler clocks.

[R-018](ATLAS.md#ridge-pass) adds a pure Blood test for occlusion by opaque, continuous terrain. A client supplies the current camera, bounds on the terrain along cross sections and a target box. The optional Ridge Pass client filters the ready terrain list before translating logical IDs to GPU slots. Both colour and virtual texture feedback use the result. The ordinary Atlas client keeps its original cameras and frustum selection.

[R-017](ATLAS.md#geometry-pages) streams groups of four sibling index lists. The Blood pool reserves two transport lanes and manages 16 reusable slots. Roots, intermediate ranges and vertices stay resident. The owner validates a complete group before replacing a slot and publishes its logical mapping only on a successful device write. The geometry and texture paths share one reset lifetime. The preloaded build remains available as `atlas-static`.

[R-016](ATLAS.md#hierarchical-terrain) adds offline grid simplification and a reusable Blood hierarchy selector. Each visible root is refined by projected error only when all four children are resident and both limits permit the change. Atlas uploads one shared vertex bank and 16-bit element ranges. The owner submits the same selection for colour and SVT feedback. The GL and WebGL drivers batch ranges where supported. The original flat build is available as `atlas-reference`.

[R-015 Atlas](ATLAS.md) adds an optional packed texture profile, a shared list of culled mesh IDs for multiple passes and a ticketed byte-range interface. Blood owns selection, stale reply checks and per-frame GPU budgets. A client opts in with svt, vtlive and the atlas texture profile. The platform holds a single device cache per active client. The scene keeps flat IDs and counters. No device handle crosses the scene ABI.

[R-014](BLOOD-SVT.md) adds opt-in virtual textures, CPU cluster selection and seeded world cells. The cache owner alone changes page mappings and the render owner applies GPU updates between draws. File operations require Fs. The spatial agent calls query a page or a terrain vertex independently of any client. Sample manifests and the frame ABI remain unchanged.

## Existing browser lab

The hub, simulation and WebGL 2 renderer are still the shared Roina application. BlockCraft streams terrain using [JobPool](../engine/jobs/pool.js). It is the first consumer, not a requirement for other games. The target architecture is a versioned game API over interchangeable modules, not a big-bang rewrite.

1. `src/games/block/sim.js` owns authoritative columns and sparse edits. `src/games/block/index.js` prioritizes missing tiles by distance. Near tiles and changed resident geometry use synchronous JS; other missing tiles may run in workers. The simulation never waits for a worker or uses a rendered mesh for collision decisions.
2. Jobs contain coordinates, revision, kernel choice and only the sparse edits inside the padded footprint. Each worker accepts one job at a time. The scheduler retries missing chunks on later frames instead of accumulating an unbounded queue. `jobs=0` disables the pool, `jobs=1` through `8` override its width. Automatic mode uses reported concurrency minus one, clamped to 1–4. This is a starting policy, not hardware detection.
3. Each inline worker builds its own field. The default **development** path calls [Blood](../engine/voxel/faces.blood) once per chunk, then [JS greedy meshing](../src/games/block/packet.js) uses its face masks. `kernel=js` keeps the same workers but tests neighbors directly. Typed position, normal, color, UV, tile and index buffers move to the renderer via transfer lists. No shared memory, COOP/COEP, CDN or runtime compiler is required for the release HTML.
4. On arrival, reject old revisions, duplicate tiles or tiles outside the current streaming radius. The main thread creates the Three.js geometry. The inspector reports active lanes, accepted chunks, stale replies and fallback. The game closes the pool on exit. A worker error or five-second timeout closes all lanes for that session and the JS path fills missing tiles. The timeout is a safety bound, not a frame budget.

### Voxel ABI 1

`roina_faces(inputPtr, inputLength, outputPtr, outputLength)` uses two disjoint 10,976-byte slices. Interior 12×54×12 with one padding cell per side; `i = x + 14*z + 196*y` in padded coordinates. Zero means air. One output byte per interior cell: bits 0–5 indicate exposed faces in −X, +X, −Y, +Y, −Z, +Z order. Padding is not written. Returns the occupied count, or zero for bad lengths (not distinguishable from empty; validate first). The host allocates one arena per instance, borrows the result until the next call and drops the instance with its worker. Do not retain views across memory growth or reuse a trapped instance.

[The WGSL probe](../engine/voxel/faces.wgsl) widens each byte to a u32 for storage buffers. One compute invocation per cell, 64 per workgroup. It validates readback separately; GPU→CPU readback is not part of gameplay. Blood's [Gpu service](https://github.com/anomalyco/blood/blob/v0.0.28/pkg/gpu/service.blood) has a simulated implementation, not a general production 3D backend. The lab talks directly to WebGPU.

## Rebuild or compare Blood (optional)

The checked-in binary is small and intentional. Its [manifest](../engine/voxel/build.json) records the source, compiler and output; [MIT notice](../engine/voxel/LICENSE-Blood) also ships in the HTML. Normal clones need only Node and npm. For kernel work use the official [Blood 0.0.28 release](https://github.com/anomalyco/blood/releases/tag/v0.0.28), Clang and wasm-ld (LLVM 20.1.8 tested). Windows x64 additionally needs the C++ Build Tools, Windows SDK and lld-link. Extract the toolchains outside the repo, verify their release digests and put both bin directories on PATH for this shell. No global installation is required. See [Windows prerequisites](https://github.com/anomalyco/blood/blob/v0.0.28/docs/windows-bootstrap.md) and [the export ABI](https://github.com/anomalyco/blood/blob/v0.0.28/docs/guide/ffi.md).

From the repository root in Bash, build a **candidate**, never overwrite shipped bytes as a test:

```sh
mkdir -p checks
(
  set -e
  cd engine/voxel
  blood --version
  blood check
  blood lint
  blood test --engine native
  blood build voxel --target wasm32-unknown --emit cdylib --release -o ../../checks/candidate.wasm
)
ROINA_WASM=checks/candidate.wasm node --test tests/voxel.test.js
sha256sum engine/voxel/*.blood engine/voxel/faces.wasm checks/candidate.wasm
```

Only proceed after success. For a toolchain trial, copy both `.blood` files to an isolated directory and change only that copy's pin. Use the matching compiler, repeat native tests and run the same Node suite against its output. Check [migration instructions](https://github.com/anomalyco/blood/blob/v0.0.28/docs/guide/upgrading.md) for breaking changes. Before promotion review source differences, replace the binary on a feature branch, update all build.json fields from actual inputs, and rerun browser parity, fallback and benchmark gates. A different hash across hosts requires investigation, not automatic acceptance. Never silently upgrade a game's engine pin.

## R-001 measurements · 2026-12-30

`npm run bench:voxel` on a Ryzen 7 7800X3D, Windows x64, Node 24.14.0. Each sample builds 512 complete mesh packets, coordinates x −16…15, z −8…7, no edits, 1,127,694 indices. Five runs after worker warmup. Sorted wall times in ms. CPU/wall is summed worker thread CPU divided by elapsed time for the median run; values above one indicate parallel CPU execution, not a core-affinity measurement.

| Worker kernel | Workers | Five wall times (ms) | Median | CPU/wall |
|---|---:|---|---:|---:|
| JS | 1 | 296.37, 307.44, 311.91, 316.29, 317.89 | 311.91 | 1.00 |
| JS | 4 | 82.78, 83.85, 86.94, 89.11, 96.01 | 86.94 | 3.58 |
| JS + Blood WASM | 1 | 303.47, 306.08, 306.80, 310.37, 354.77 | 306.80 | 1.02 |
| JS + Blood WASM | 4 | 84.37, 93.02, 93.23, 93.98, 94.19 | 93.23 | 4.02 |

Four workers were 3.29× faster than one on the hybrid path. Four JS workers were faster still. The benchmark excludes browser transfer, worker launch, geometry upload and drawing. Matching index counts are a sanity check; separate byte comparisons in `tests/voxel.test.js` verify reference meshes and edited seams. Do not infer frame rate or universal Blood acceleration from these results.

## R-002 · offline browser streaming

See [the measurements and protocol](STREAMING.md) and [the lab module contract](../tools/stream/README.md). The game does not ship the benchmark. Null worker envelopes and replies without a packet now fail closed into the existing synchronous fallback; an untimed fault probe tests the case on the built HTML. The normal worker width, scheduling and Blood pin are unchanged.

## R-003 · optional completion-driven scheduling

Use the [bounded refill experiment](REFILL.md) with `?game=block&jobs=4&refill=1`. The **default is still draw-only**. The host can replace its distance-sorted candidate list on every draw; callbacks can use only the remaining credit and must recheck the revision and radius. A completed tile that moved into the synchronous near ring stays useful if it is still missing. Attaching a result never changes the simulation. See [the adapter](../src/games/block/jobs.js) and [the reusable controller](../engine/jobs/refill.js). There is no new Blood binary or worker protocol in this step.

## R-004 · visibility grid

[Sight ABI 1](../engine/sight/README.md) is a second, independent Blood module. Iron Dominion supplies living observers, a 48 × 34 grid, a 6 Hz update schedule, and an immediate refresh at sector creation, sector completion or game end. The grid changes state on the simulation clock, not the render clock. A new playthrough or sector owns fresh history. Only the compiled immutable WASM module is cached. Unlike BlockCraft's worker mask, this small grid runs synchronously. A trap retries the same input with JS; see [the consumer](../src/games/iron/vision.js). Continuous targeting is independent of fog filtering. No claim of faster whole-game performance.

The [source and build record](../engine/sight/build.json) pin compiler and artifact. `npm run qa:sight` observes the built-in shader, live texture uploads and route in three backend conditions. `npm run qa:sight-native` additionally requires the pinned compiler. It compares all 357,408 cells on 219 updates from three 720-tick scout replays; see the [shared inputs](../tools/sight-replay.mjs). No compiler is needed for normal play or CI.

## R-005 · playable engine lab

Each of the 20 existing game adapters now has a [measured interaction](LAB.md). [Trial API 1](../engine/lab/README.md) consumes a real input sample on the 60 Hz simulation clock, then observes the **resulting** state. [The adapter](../src/lab/lab.js) owns projection, UI, replay and the report; game rules and progression do not depend on it. Fresh trials never inherit another test's state. Changing games disposes the previous instance before starting another. Results are memory-only and local. The saved JSON identifies requested options separately from the active backends. A gameplay pass on a JS fallback is not Blood evidence.

The [pacing kernel](../engine/pacing/README.md) is the third portable Blood module. It computes nearest-rank percentiles and strict stall counts on demand from the last 240 submitted-frame gaps, not simulation ticks. The JS host validates ranks, counts and totals before accepting results. The [streaming harness](../tools/stream/README.md) disables the lab with `lab=0` to keep its original viewport and timing boundary. The functional examples are not performance benchmarks.

The [test bar](../src/lab/lab.css) lives outside the gameplay viewport. The WebGL canvas, HUD, input projection and camera aspect all resize together. [Hypercho HUD](https://api.hypercho.com/dictionary/games?slug=hud&format=text) recommends preserving the central play area and using the inner 90–95% safe area. The instrument strip instead reserves its own space and can be collapsed with F2. Use `npm run qa:lab-layout` to check both languages at representative sizes. This is not a touch-control implementation.

## R-006 · living sand and one continuous descent

[Dune Pilgrimage](DUNE.md) adds two independent, pinned Blood packages. [Sand ABI 1](../engine/sand/README.md) computes the oriented pressure stencil and conservative thermal transfer in local patches. [Descent ABI 1](../engine/descent/README.md) projects gravity along a heading and applies low-speed drive and carve drag. The [game adapter](../src/games/dune/tracks.js) samples the same height under the player, each boot and the near mesh. The visual spray never determines a pass. These are small, synchronous kernels: no worker, download, shared memory or GPU readback in the control loop. The existing worker scheduler is unchanged. The rolling frame meter is not a measure of solver time.

Each new consumer can import the numerical layer without Three.js, borrow a compiled module and own a new instance, or select the JS equivalent. Code that wants only terrain deformation need not include the slide or camera. Current commits pin WASM at build time; a binary does not become an automatic dependency in another game. With `?game=dune&kernel=js` the ordinary controls still work. With `sand=0` marks are suspended but downhill acceleration remains active. **Backquote** and the test report distinguish completed Blood steps from requested options. See [the terrain](../engine/sand/build.json) and [slide](../engine/descent/build.json) manifests. Native route replay and candidate commands are documented per package.

## R-007A · procedural avatar editor

[Anime Atelier](ATELIER.md) is a separate build, not a game dependency. The optional [Blood loft ABI](../engine/anime/anime.blood) produces positions from typed rings. Schema-1 recipes, a Three.js adapter, custom face shader and procedural poses belong to the consumer layer. Do not import the editor into a game. A game adapter and removable Forge packaging are next.

## Earlier browser roadmap

The R-008 implementation uses direct GL on both targets. [The current engine handoff](../HANDOFF.md) sets the next priority. This table preserves the original proposals.

| Order | Scope | Exit test |
|---|---|---|
| R-007 | Extract a game SDK and one versioned Forge module | A second consumer can install, disable, remove and pin it without importing a game |
| R-008 | Ocean lab and Three.js bridge | One water preset with matching CPU wave samples and GPU frames, optional Rapier buoyancy, visual and performance checks |
| R-009 | Compiler upgrade checks | Candidate build, migration report, game regression suite and rollback without changing pins automatically |
| Later | Native jobs, renderer, desktop/Steam, mobile packaging | Real devices and independent build tests per target; retain portable HTML |

Design references: Hypercho [fixed timestep](https://api.hypercho.com/dictionary/games?slug=fixed-timestep&format=text), [frame budget](https://api.hypercho.com/dictionary/games?slug=frame-budget&format=text) and [GPU-driven rendering](https://api.hypercho.com/dictionary/games?slug=gpu-driven-rendering&format=text). Keep the existing 1/60 s simulation step separate from rendering. At 60 fps the presentation budget is about 16.7 ms; track CPU and GPU separately, inspect spikes and leave 10–20% headroom. These are targets, not measured frame times.
