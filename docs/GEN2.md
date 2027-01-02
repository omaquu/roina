# Generation 2 · architecture record

**[Blood Game SDK](GAME-SDK.md)** · Create an editable game with `./roina new omapeli`, then run `./roina build omapeli both`. On Windows use `./roina.cmd`. Relay tests PBR materials and streamed object geometry on both targets.

**[Blood engine and dual exports](BLOOD.md)** · The engine in native/ owns the simulation loop and GPU draw queue. Sand Hopper tests deformation, Sund Passage tests water, Echo Station tests stereo sound and Voxel Citadel tests parallel mesh generation. Build each as a desktop executable or one offline HTML file. The public gallery launches these exact standalone exports.

[Release checklist](RELEASE.md) · [Current work](../HANDOFF.md) · [Contributor rules](../AGENTS.md)

## Blood runtime contract

The native and HTML clients select the same Blood sources by manifest. The fixed 60 Hz simulation owns one writable scene. Logical actions arrive through [controls](../native/engine/controls.blood). Short effects are mixed in Blood once per active tick. The display, device events, sound queue and GPU uploads belong to the owning thread. No worker owns a scene, sound device or graphics context. A successful CPU job returns its own data. Join results in input order, validate them, then upload. The browser uses a private WASM instance per worker. Startup workers exit after the initial batch. Live terrain workers persist between batches, with one revision in flight. Only the current revision may replace the displayed mesh. The native scoped pool joins synchronously during setup and Sand updates. For streamed cells, dedicated SDL workers invoke the same pure Blood callback on a copied input. Only the owner applies completed packets and evicts GPU buffers. The [threading contract](BLOOD.md#threading-and-ownership) includes limits and fallback behavior.

For an agent, the [module catalog](BLOOD.md#call-a-module-from-an-agent) describes discrete calls for sand deformation, ocean sampling, stereo levels and terrain planning. These wrappers use the real kernels without a game. The sample manifests are the source of truth for full interactive builds. A new module should document its inputs, units, ownership, failure behavior, test client and opt-out path.

R-034 and R-035 add [offline effect discovery](EFFECTS.md), reusable pure Blood probes and shader functions, and the Arcana and Spectrum clients. All 54 initial GameDev-AI techniques have headless calls. Spectrum samples the fields into a bounded dynamic RGBA plane on GL 3.3 and WebGL 2. Games select packs through the manifest list returned by the search. Both exports retain the MIT notice for the original three adapted modules.

R-058 adds [local world saves](WORLD-SAVE.md). The scene owner restores a validated candidate before live simulation and packs checkpoints between frames. Each slot binds a project, seed and slot number to the player, simulation tick, game state, 256 changed cells and 512 stable entities. The Blood codec preserves signed keys and uses the same bounded packet for atomic desktop file replacement and browser storage. A failed operation disables further writes for that session. Replay bypasses the device.

R-056 streams [Facets vertex and index groups](MESH-HIERARCHY.md) on demand. The Blood cooker emits an immutable root prefix and independent, locally indexed detail groups. A game can cap their combined device allocations with tree_cache_bytes. The owner validates and publishes both ranges together. Native builds read model.rtree and HTML decodes the requested range from an embedded payload. Replay stages delivery one frame later for reproducibility.

R-052 adds [City](CITY.md). The simulation reconstructs roads from signed world keys, maintaining 25 active blocks. Only the owner can apply edits. Desktop persistence grants Fs at the process root and HTML uses local storage. Both store the same 536-byte versioned journal and bypass it during replay.

R-051 adds an optional [directional shadow pass](SHADOWMAP.md) and clear coat. The Blood game supplies a separate caster queue and light volume. The GL or WebGL owner renders triangle depth into the sampled map. Other lighting clients keep the analytical shader.

R-057 extends the [Vulkan export](VULKAN.md) to Windows x64. Both desktops compile the same Blood material sources. The Windows build stages the Vulkan headers, compiler and loader import library in its temporary build directory. The opt-in package is separate from the standard OpenGL export.

R-053 offers [Vulkan 1.1](VULKAN.md) as a Linux export. A build-time Blood entry emits the selected PBR stages for SPIR-V compilation. The owner submits the same 40-byte vertices, frame, light packets and model matrices using an SDL swapchain or offscreen image.

R-054 extends that Vulkan device with the [directional depth pass](SHADOWMAP.md). A sampled D32 target transitions between depth writes and fragment reads. The same 32 Blood words carry the light transform, filter and six coat materials on all three devices.

R-050 adds [Squad](SQUAD.md) as an alternative network protocol with an authoritative 60 Hz simulation and 20 Hz snapshots. The socket adapter assigns seats. Blood bounds prediction and validates tags against thirteen stored samples. Duet and Squad share the fleet module. Each game selects exactly one networking device when building for multiplayer.

R-049 adds [netplay](NETPLAY.md) and the [rendezvous registry](RENDEZVOUS.md). A NetDevice service supplies a connection role and at most one complete input or state frame per poll. A host runs authoritative game ticks in Blood. Guests accept valid snapshots and submit directions. The Linux room calls the same world.blood as the player host. The signaling registry stores no socket handles. Other games keep the existing host contract and the replay path bypasses networking.

R-048 adds [finite rays, swept spheres and overlap tests](QUERIES.md) for a borrowed snapshot of spheres, solid planes and axis-aligned boxes. Pass local metres, stable IDs and collision layers. Check validity before using the nearest contact. Kinetic reads live positions during presentation to show a guide. Contact resolution and scoring stay on the simulation tick.

R-025 introduces [three levels of model detail](MESH-HIERARCHY.md). The Blood importer keeps attribute seams and nested bounds. The meshtree module owns the decoded CPU pages. Roots stay pinned and a group refines only with all four children available. The first viewer preloaded a vertex and index bank. The scene owner submits the selected ranges on OpenGL and WebGL. The two-level Quarry cache remains independent.

R-047 adds the [Valley](VALLEY.md) landscape module and example. Seed, signed sector and local metres determine a profile shared by river, roadside and ridgeline. Pure jobs build geometry for six fixed slots. The scene owner publishes completed meshes, and uses camera-relative coordinates. The [landscape probe](../native/api/landscape.blood) uses the same cross sections without a graphics context.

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

R-031 is an early [source SDK](GAME-SDK.md) slice requested before the later renderer milestones. It reuses API 2, the 48-word frame and the existing device interfaces. The optional [PBR shader](GAME-SDK.md#pbr-materials) and [two-level virtual meshes](GAME-SDK.md#virtual-mesh-pages) establish the first game-facing contracts. R-032 adds [Blood OBJ import](MESH-ASSETS.md), spatial partitioning and CPU frustum tests for one resident indexed asset. R-033 implements [WebGPU compute and indirect mesh drawing](WEBGPU.md) for that asset in HTML. R-035 shares the bank and indirect draw contract with the optional native OpenGL 4.3 compute backend. R-024 adds [GPU depth and indirect selection](GPU-HIZ.md) for the paged bank on both devices. R-036 adds [automatic simplification](LOD-COOK.md), [streamed imported indices and conservative GPU occlusion](MESH-PAGES.md) to R-025. Deeper hierarchies, GPU traversal of streamed trees and general depth-based occlusion remain open. R-027 still needs texture maps and more complete lighting. See [the handoff](../HANDOFF.md) for the next milestone.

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

## R-045 · Gallery contract

The bilingual [gallery](../hub/) is a static launcher. Its [catalog](../hub/catalog.json) declares the public game IDs, module selections, descriptions, controls and comparison groups. The SDK reads the same data in `./roina examples`. Modules are checked against the effective source set. Keep a private project out of the public catalog until publication is intentional.

The [builder](../tools/hub-build.mjs) compiles each selected client, copies the exact standalone HTML, writes SHA-256 digests and captures the running exports in Chromium. A local preview can reuse freshly compiled files with `npm run build:exports`. Release builds compile from source. Relative paths and the embedded catalog support local files and a project subpath. No game loads the launcher. Node and Playwright are build dependencies only.

The former Three.js application lives in [history](https://github.com/omaquu/roina/tree/048c0b82af4dd9609f0b84a7a84786e8e5258c32). The six portable [Blood packages](../engine/) retain their checked WASM snapshots, hashes and native tests. JavaScript reference implementations under [tests/abi](../tests/abi/) are test fixtures and stay out of distribution. See [release and recovery](RELEASE.md).

## R-046 · Touch input

The 16-word host snapshot packs touch actions into word 13 above the 16 gamepad bits. Zero is the unchanged desktop path. The browser owns physical contacts and its drawing-buffer dimensions. Blood combines the sources before fixed ticks and edge detection. See the [touch contract and device checks](TOUCH.md).
