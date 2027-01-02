# Roina Blood engine · APIs 1 and 2

**[Terrace · Sky Gardens](WALKMESH.md)** · Run `./roina new mygarden --template terrace` to build 3D navigation from a local OBJ. Call `walkmesh` to test slope and floor selection without a renderer.

**[Crossing · River Post](NAVIGATION.md)** · Create a delivery route with `./roina new myport --template crossing`. Close a bridge to reroute the courier using NavMesh and A*. Compare [simulation LOD](SIMLOD.md) with `crossing-full`.

**[Patrol · Lantern Market](PATROL.md)** · Try `./roina new mymarket --template patrol`. The [Hi-Z pass](HIZ.md) skips fully hidden couriers while the simulation keeps them moving. Agents can call `routes` and `hiz` independently.

**[Frontier · Wisp Trail](FRONTIER.md)** · Create a seeded world with `./roina new mytrail --template frontier --seed 731`. Try the [population call](POPULATION.md) or [compare the two recordings](FRONTIER-QA.md) on both targets.

Use [adaptive dispatch](DISPATCH.md) to compare terrain jobs, [spatial queries](SPATIAL.md) for nearby NPCs and [dynamic PBR lights](LIGHTING.md) for direct light and shadows. Try `probe-adaptive`, `crowd` and `lantern` in the desktop and offline HTML packages.

Use the [Bloodlathe agent workflow](LATHE-AGENT.md) to create a model. [Shoal](BLOODLATHE.md) imports a GLB with `./roina new actor --lathe model.glb` and runs skeletal animation in Blood on both targets.

**[Blood Game SDK](GAME-SDK.md)** · Create an editable game with `./roina new omapeli`, then run `./roina build omapeli both`. On Windows use `./roina.cmd`. Relay tests PBR materials and streamed object geometry on both targets.

Games here are executable tests of reusable modules. Start with the [runtime](../native/engine/runtime.blood), [draw queue](../native/engine/renderer.blood) and [host interface](../native/platform/driver.blood). Search the [playable gallery](https://omaquu.github.io/roina/) or run `./roina examples ocean` for source paths and export commands. A clean package needs only its selected modules and one client.

The [spatial modules](BLOOD-SVT.md) add two more agent calls for texture addresses and world vertices. They also provide bounded virtual texture residency, GPU feedback and distance-based mesh selection.

[Atlas · Glacial Reach](ATLAS.md) exercises the virtual texture material and [hierarchical terrain selection](ATLAS.md#hierarchical-terrain) during play. Keep `atlas.rsvt` and `atlas.rgeo` alongside its desktop executable. The HTML export embeds both packs. See the [geometry budgets](ATLAS.md#geometry-pages).

The [Spectrum gallery](EFFECTS.md) previews 58 callable effects on desktop and in HTML. [Prism](WEBGPU.md) supports opt-in cluster selection using desktop GL 4.3 or browser WebGPU. The default paths retain CPU selection.

## Get the builds

Open **Actions → Roina Blood exports** at the desired code commit. The read-only workflow creates four downloads for 14 days. See [release coverage](RELEASE.md) for the main builds.

| Artifact | Launch |
|---|---|
| roina-html | Extract and open a single HTML file in a desktop browser with WebGL 2 and WebAssembly. Works offline. |
| roina-windows-x64 | Extract the whole archive. Launch Roina.exe in a sample folder. Keep SDL2.dll and notices alongside it. Requires OpenGL 3.3 and the x64 Visual C++ runtime (VCRUNTIME140.dll). |
| roina-linux-x64 | Extract the inner tar.gz to retain execute bits. Run ./Roina inside a sample folder. Requires x86-64 Linux, glibc compatible with the Ubuntu 24.04 build, SDL2 and OpenGL 3.3. |
| roina-vulkan-windows-x64 | Extract a [Vulkan game](VULKAN.md) and its companion files together. Requires a Vulkan 1.1 driver. |
| roina-vulkan-linux-x64 | Extract the inner tarball and launch the selected [Vulkan game](VULKAN.md). |
| roina-profiles | Inspect the [profiler traces](PROFILER.md) and screenshots from Linux and offline Chromium. |

For a benchmark press Escape in a running HTML and select **Run benchmark**. Use **Save trace** after completion. For desktop use `./Roina --benchmark > trace.jsonl`. See the [profiler guide](PROFILER.md) for interactive timing and the control replay.

Each desktop folder is a possible depot input. Choose the executable inside that folder as the launch target. No Steam credentials, Steamworks features, store listing, uploader or deployment are included. Verify graphics, controller support, redistributables and clean-machine startup on the intended platforms before release. Windows CI runs the binary without opening a window. Linux CI captures a frame with software GL.

## Test clients

[Valley](VALLEY.md) streams six river sectors. Run `python3 tools/modules.py call landscape '{"seed":731,"sector":-1,"m":32}'` to measure the seam with sector zero. The game accepts a full unsigned 64-bit seed. The JSON call accepts exactly representable integers through 2⁵³−1.

| Sample | What to exercise |
|---|---|
| [city](CITY.md) · Night Courier | Drive along seeded roads and hold both steering buttons to mark a junction. The game saves up to 64 lights per seed. |
| [helio](SHADOWMAP.md) · Sun Catcher | Fly to amber pads. C compares soft, hard and disabled directional shadows. |
| [squad](SQUAD.md) · Pulse Patrol | Train offline or choose Multiplayer to join a private server with up to 64 seats. |
| [duet](NETPLAY.md) · Two pilots | Steer two mirrored ships offline or connect a second player. Reach the two matching rings together. |
| [yieldway](AVOIDANCE.md) · Night Exchange | Watch 20 couriers cross. Hold S at dispatch to reroute gold, C changes the camera. |
| [frontier-partition](PARTITION.md) · Outposts | Travel far with A+D, then stop and reopen the same [local slot](WORLD-SAVE.md) to resume patrols and pickups. |
| [quarry-many](MULTI-HIZ.md) · Multiple occluders | Compare three opaque panels against quarry-many-control. Press C to disable culling, then hide the panels. |
| [kinetic](SYMPLECT.md) · Star Circuit | Steer with W/A/S/D and hit six targets. The [white ring](QUERIES.md) predicts the first contact. Press C to switch cameras. |
| [silk](STRANDS.md) · The Moon Weaver | Adjust wind W/S, orbit A/D and change hairstyle with C. |
| [spectrum](EFFECTS.md) · Effect gallery | A/D selects one of 58 effects. Use W/S to try the nine water styles in slot 56. |
| [arcana](EFFECTS.md) · The Meridian Key | C selects dissolve, rim or portal. W/S adjusts strength and A/D turns the sword. Search with `./roina effects --ready`. |
| [quarry-tree](MESH-HIERARCHY.md) · Facets | Keep model.rtree beside the executable. Compare three levels of the same model with C. Switch between automatic refinement, coarse geometry and a withheld leaf. |
| [quarry-hiz](GPU-HIZ.md) · Device depth | Try `?webgpu` or `ROINA_GPU=1`. Compare against `quarry-hiz-control` on the same device. |
| [quarry](MESH-PAGES.md) · Azure reliquary | Orbit A/D and zoom W/S. C compares occlusion, reference rendering and an open view. Keep model.rgeo with the native executable. |
| [prism](MESH-ASSETS.md) · Meridian | Orbit with A/D and zoom with W/S. C compares camera culling, full submission and an elevated view of an imported model. In HTML press Esc to try [WebGPU](WEBGPU.md). |
| [frontier](FRONTIER.md) · Wisp Trail | Travel with WASD, collect wisps and press A+D to warp out and back. Compare `frontier-adaptive` with the fixed policy. |
| [relay](GAME-SDK.md) · Sun Circuit | Fly through seven gates. W/S drives and A/D slides. C changes the camera. |
| [atlas-ridge](ATLAS.md#ridge-pass) · Ridge Pass | W/S along the shore, A/D to turn in low view. Press C for high, map and low views. Tests [adaptive terrain occlusion](ATLAS.md#adaptive-occlusion) with the same packs as Atlas. |
| [atlas](../native/samples/atlas/game.json) · Glacial Reach | Pan with WASD, switch camera with C and watch visible UDIM pages enter the 48-slot cache. |
| [sand](../native/samples/sand/game.json) · Sand Hopper | W hops, S slides backwards and A/D turn. Inspect the depressions, rims and settling on a 65×65 bed. C cycles overview, detail and overhead. This uses the same [sand kernel](../engine/sand/sand.blood) as the earlier Dune experiment. |
| [sund](../native/samples/sund/game.json) · Sund Passage | W/S forward and reverse, A/D steering. Sail through five gates toward negative Z. It exercises three travelling waves, normals, floating transforms and hull collision. |
| [echo](../native/samples/echo/game.json) · Echo Station | Use stereo headphones. Click the canvas to unlock browser audio. Press W to play or replay a sound. A/D select left, centre or right. S commits a guess. Five rounds. C switches between blind, direction and channel gain hints. |
| [probe](../native/samples/probe/game.json) · Voxel Citadel | Orbit with A/D, move with W/S and change the travel axis and view with C. Explore the [streamed gardens](BLOOD-STREAMING.md) around the fixed landmark. |

See [HTML touch controls](TOUCH.md) for phones and tablets. All accept arrow keys, C for view or help, P or Space for pause, R for reset and Escape to exit. With a standard gamepad use the D-pad or left stick. A/B also map to W/S, Start pauses, Y resets and X changes the view. Text hints show the default keyboard mapping.

## Call a module from an agent

```sh
python3 tools/modules.py effects --ready
python3 tools/modules.py call fresnel '{"power":2}'
python3 tools/modules.py call adaptive '{"patch":118,"frames":8}'
python3 tools/modules.py call avoidance '{"layout":1,"ticks":30}'
python3 tools/modules.py call navmesh '{"closed":1}'
python3 tools/modules.py call simlod '{"x_mm":12000,"ticks":64}'
python3 tools/modules.py call dispatch '{}'
python3 tools/modules.py call spatial '{"x":0,"z":0,"radius":4}'
python3 tools/modules.py call lighting '{"blocker_x":3}'
python3 tools/modules.py call bloodlathe '{"time":0.5}'
python3 tools/modules.py call symplect '{}'
python3 tools/modules.py call netplay '{"latest":3,"sequence":4,"silent":12}'
python3 tools/modules.py call rendezvous '{}'
python3 tools/modules.py call queries '{"mask":2,"radius_mm":0}'
python3 tools/modules.py call strands '{"wetness":0.6,"wind":3}'
python3 tools/modules.py call fireworks '{"seconds":0.9}'
python3 tools/modules.py call occlusion '{"patch":118,"eye_y":1.9}'
python3 tools/modules.py call occlusion '{"patch":118,"eye_y":33}'
python3 tools/modules.py call clusterpages '{"resident_mask":3,"wanted_mask":14,"priority":0}'
python3 tools/modules.py call clusterlod '{"distance_m":32,"budget":2048}'
python3 tools/modules.py call meshbudget '{"bytes":35000}'
python3 tools/modules.py call svt '{"udim":1002,"v":0.5}'
python3 tools/modules.py call worldsave '{"slot":3,"x":-27,"tick":300}'
python3 tools/modules.py call partition '{"distance":9,"tick":300}'
python3 tools/modules.py call world '{"seed":17,"cx":-1,"x":32}'
python3 tools/modules.py catalog
python3 tools/modules.py call stream '{"x":1,"uploads":2}'
python3 tools/modules.py call sand '{"kind":0,"steps":3}'
python3 tools/modules.py call ocean '{"x":7.5,"z":-3,"t":5}'
python3 tools/modules.py call audio '{"kind":0,"gain":0.5,"pan":-1}'
```

The [catalog](../tools/modules.py) lists the API version, reviewed source, parameter types, ranges, units, defaults and results of the 92 headless calls. It runs with Python alone. A call needs Blood 0.0.28, wasm-ld and Node. It validates one JSON object, builds a single [Blood wrapper](../native/api/) plus its kernel in a temporary directory, then invokes it through an import-free WASM instance. No display, sound device, game, network service or persistent state is involved. Each call writes one JSON result to stdout. Invalid arguments exit nonzero. The adapter only transports arguments and results. For a live game link the selected Blood modules directly and keep the state in the scene.

The [worldsave probe](WORLD-SAVE.md) serializes one changed cell and one actor in memory. A successful round trip returns the actor's signed cell, edit 123, state 17 and the original tick. Set `fault` to 1 to damage a byte or 2 to request a different slot. Both cases must preserve the initial state 42 and tick zero. The probe never accesses a player's files.

The clusterpages probe uses a bit for each of the 32 sibling groups. A mask can contain up to 16 groups. The example starts with groups 0 and 1 resident and requests groups 1, 2 and 3. It retains group 1 and schedules 2 and 3 in one upload frame (24,576 bytes). Priority chooses the first group to consider, wrapping after 31. The estimate excludes read latency.

The clusterlod probe uses one centred 16 m patch and four 8 m children. At the example distance and budget, the selector returns four children and 2,048 triangles. Use `{"missing_child":1}` or lower the budget to 2,047 to retain one 576-triangle parent. The probe returns logical patch counts before GPU batching.

The stream example keeps six cells, requests two of the three missing cells and needs at least two upload frames. The sand example places one mark and runs two additional settling passes. Its result has `depth_mm=63`, `rim_mm=34` and `balance_ml=0`. Ocean reports elevation in metres and the unit surface normal for the same profile used by Sund. Audio returns stereo peak levels for a short effect. It does not open a device.

## Build from source

Use [Blood 0.0.28](https://github.com/anomalyco/blood/releases/tag/v0.0.28) on PATH and Python 3.10+. Linux CI uses Clang and lld 19, including wasm-ld, and libsdl2-dev. A standalone HTML build only needs the compiler, linker and Python. Windows packaging uses PowerShell 7, Python, Clang, lld-link, the Visual Studio C++ tools and Windows SDK. The script downloads the pinned Windows compiler and SDL2 development archive and verifies both digests. The exact Linux setup is in [the workflow](../.github/workflows/blood.yml).

```sh
python3 tools/blood.py build sand html
python3 tools/blood.py build echo native
python3 tools/blood.py build sund both
pwsh -File native/windows.ps1 -Game all
```

The [packager](../tools/blood.py) assembles a fresh temporary package for each target. Output goes to dist-web/NAME.html or dist-native/NAME/. Python and Node are absent from the shipped runtime. The native executable has no JavaScript, WASM or browser dependency. The HTML embeds Blood WASM with a JavaScript adapter for browser APIs. The desktop C adapter binds SDL2, the clock and GL calls. GLSL executes on the graphics device. Blood creates the shaders and controls state, camera, fixed simulation, culling, meshes, HUD, mixing and submissions. No Three.js or simulated GPU service is used by these targets.

## Threading and ownership

The [jobs module](../native/modules/jobs/ordered.blood) accepts shareable inputs and portable, owned results. `ordered_jobs` uses `std.tasks.par_map_dynamic` with one item per claim and joins before returning results in submission order. Only the caller touches the scene and graphics context. Use `BLOOD_THREADS=1` for a serial native reference and `BLOOD_THREADS=4` for a four-lane pool. `roina_pool_width` reports capacity. Use OS tracing to measure thread utilization. A one-item batch runs inline.

Voxel Citadel uses this pool to build nine chunks at startup. The HTML build has a single lane per WASM instance. Its [browser adapter](../native/platform/web.js) starts at most four local Blob workers for optional `roina_job_count` and `roina_job` exports. Each runs the same compiled Blood function in private memory and transfers its own float array. No shared memory or cross-origin isolation headers are needed. The host allows 256 jobs, 16 MiB per result, 64 MiB retained, one job in flight per worker and a 15 s timeout. A blocked worker or failed job discards the batch. These startup workers terminate before drawing starts.

[Blood validates](../native/modules/jobs/preload.blood) the count, record stride and finite values before the client checks its own geometry. The sample falls back to local generation on invalid or missing data. For this fixed map the client expects 7,270 quads. If changing the map, review that count and the serial comparison together. Open probe.html?qa and inspect `roina.workers` for the number of workers that completed startup. The simulation, audio mixing and draw submission still run on the calling thread.

Sand Hopper also generates meshes **during play**. The [terrain module](../native/modules/terrain/heightfield.blood) partitions cell rows into contiguous bands. Normals read neighbors from the same immutable field, including across band boundaries. [Sand](../native/samples/sand/bands.blood) feeds eight such jobs a 65×65 height snapshot and joins the 960 KiB of output in row order. Desktop jobs join within the draw call. A single native lane builds the full field directly.

In HTML, up to four live workers reuse their private WASM instances. There is one outstanding revision at a time. Blood keeps drawing the previous mesh while it polls for completion. It drops obsolete revisions and checks the merged positions and material before upload. The first draw, a pause, eight dirty frames without fresh data or an unavailable worker path can trigger a local build. Reset, exit and WebGL loss release the live workers. This leaves collision and simulation independent of reply order. Voxel Citadel uses a separate [streaming module](BLOOD-STREAMING.md) to move a bounded window of nine garden cells. Native callbacks run on SDL background threads and HTML uses the same worker transport as Sand.

## Add a sample or reusable module

1. Put a new test in native/samples/NAME with its own game.json. Copy a descriptor from the clients above. The build accepts APIs 1 and 2 and includes only the selected module names. Give source files distinct basenames.
2. In namespace roina, provide a flat @repr(C) Scene with defaults. Supply game_tick, game_test and game_metric. API 1 keeps game_setup and game_draw as in [Echo](../native/samples/echo/station.blood). The [adapter](../native/platform/api1.blood) supplies the profiler hooks. For API 2, implement profiled_setup and profiled_draw with a trailing `mut work: Work` as in [Probe](../native/samples/probe/probe.blood). When work.enabled is set, report the accepted batch size, payload, backend and local duration in seconds. Other clients can leave Work untouched. Supply vertex_shader and fragment_shader directly or through a module. The build checks these hooks at compile time. Keep reusable features out of the samples.
3. For an optional shared feature add native/modules/NAME/*.blood. Avoid collisions with the existing portable modules voxel, sight, pacing, sand, descent and anime. These six are loaded from their existing source paths after checking compiler, ABI and digest. The packager removes the foreign export attributes only in its temporary copy so ordinary Blood functions may call the kernels. The original source and WASM remain intact.
4. Maintain the [driver contract](../native/platform/driver.blood). A vertex holds ten f32 values for XYZ, normal and linear RGB plus material kind. Submit complete triangles, 0–254 scene mesh IDs (255 is reserved for the profiler), a column-major model transform and a world-space bounding radius in metres. The camera looks along negative Z with Y up. The projection uses depth 0–1, remapped to GL clip space by the vertex shader. The first 16 floats of the 48-float frame block are the matrix, the next three hold the eye position. The shader owns the rest. Replacing a mesh reuses its slot. Closing the context releases all resources.
5. The host samples drawable dimensions, quit and raw input into 16 words. [Blood controls](../native/engine/controls.blood) map directions to indices 3–6. Tick input also appends the resolved view at index 10. Tick at 60 Hz with a 15-tick catch-up cap. Use a fresh instance per run and keep persistent scene fields free of borrowed addresses. Games use no network services.
6. To use [audio](../native/modules/audio/mixer.blood), select `audio` and include `mixer: Mixer = Mixer {}` and `output: i32 = -1` in Scene. Call `mixer_play` with pan or `mixer_at` with listener-relative X/Z metres. Up to eight voices share one 48 kHz stereo bus. The runtime renders 800 frames per active tick and offers a bounded block to the host. Output is 1 on acceptance and 0 on device or queue rejection. Pause and reset flush pending playback. Removing audio from a client also requires removing its mixer fields and calls. The packager selects a silent transport for other clients.
7. For [terrain](../native/modules/terrain/heightfield.blood) pass row-major signed millimetres, width, pitch in metres, linear RGB and material kind. The output is a centred triangle mesh with slope-derived normals. It needs no sand or device APIs.

The public rebinding entry point `roina_bind(state, action, letter)` accepts actions 0–6 in forward, back, left, right, pause, reset, view order. Letters are A=0 through Z=25. A duplicate swaps assignments. The function returns 1 for success or 0 for an invalid index. Bindings survive a scene reset. There is no settings screen or disk persistence yet.

## Evidence and regression checks

```sh
python3 tools/test-blood.py
python3 tools/test-modules.py
python3 tools/qa-jobs.py
BLOOD_THREADS=1 python3 tools/blood.py test probe
BLOOD_THREADS=1 python3 tools/blood.py test sand
for game in sund probe sand echo atlas atlas-ridge; do
  BLOOD_THREADS=4 python3 tools/blood.py test "$game"
  python3 tools/blood.py build "$game" both
  dist-native/"$game"/Roina --self-test
done
npm ci
npx playwright install chromium
node tools/qa-blood.mjs
node tools/qa-blood-workers.mjs
node tools/qa-water.mjs
node tools/qa-audio.mjs
python3 tools/blood.py build atlas-static both
python3 tools/qa-blood-occlusion.py
python3 tools/blood.py build atlas-ridge-full both
python3 tools/blood.py build atlas-ridge-control both
python3 tools/blood.py build atlas-reference both
BLOOD_THREADS=1 xvfb-run -a python3 tools/qa-blood-atlas.py
node tools/qa-blood-atlas.mjs
xvfb-run -a python3 tools/qa-blood-ridge.py
node tools/qa-blood-ridge.mjs
```

Verify the [streaming checks](BLOOD-STREAMING.md#verify-the-built-files) after creating traces. Run the [profiler and live job checks](PROFILER.md#repeat-the-checks) on these builds too. Run a desktop binary with --capture in a writable directory to write roina.ppm. The Linux runner uses Xvfb. [Isolation tests](../tools/test-blood.py) omit the ocean and sailing sample physically, reject a changed pin and test all six pre-existing modules together. [Linux tracing](../tools/qa-jobs.py) instruments a temporary copy of the dispatched closure to record OS thread IDs and compare full geometry bytes. [Browser job QA](../tools/qa-blood-workers.mjs) compares uploads with workers available, denied, deliberately recoloured and corrupted. [Chromium checks](../tools/qa-blood.mjs) exercise real keyboard input, pause, resize, reset, exit, context loss and restart. [Water QA](../tools/qa-water.mjs) reads the shipped vertex shader with transform feedback. Across 588 samples the allowed height error is 0.2 mm and the unit-normal vector tolerance is 0.0001. [Audio QA](../tools/qa-audio.mjs) checks the actual WASM samples against scheduled stereo buffers. [Native device QA](../tools/qa-blood-host.c) uses a virtual controller and dummy audio. Software rendering and byte parity establish correctness only.
