# Roina Game SDK · 0.2.0-alpha

[Add a gameplay rule with an agent](AGENT-GAME.md) · [First game](#first-game) · [Hook contract](#contract-for-games-and-agents) · [Build requirements](BLOOD.md#build-from-source)

Create an editable Blood client in a source checkout. Each game selects its own modules. The same gameplay code builds to a desktop package and a standalone HTML file. Work in a feature branch, keep the game's source directory in version control and exclude generated packages.

On Windows use `.\roina.cmd build relay vulkan` and on Linux use `./roina build relay vulkan` for the optional [Vulkan device](VULKAN.md). The normal `both` target still builds OpenGL and HTML.

## Choose a starting point

**[City · Night Courier](CITY.md)** · Run `./roina new delivery --template city --seed 41` for two-axis street generation and local junction saves. Use `city` for generation and the optional `citysave` device to persist edits.

**[Valley · Ember Run](VALLEY.md)** · Run `./roina new regatta --template valley --seed 731` to create a playable river journey. Sample a cross section independently with `python3 tools/modules.py call landscape '{"sector":1,"m":4}'`.

**[Yieldway · Night Exchange](AVOIDANCE.md)** · Try `./roina new mysquare --template yieldway` to combine local avoidance with A* waypoints. Test head-on traffic, crossings and floor separation with the `avoidance` call.

**[Frontier · Outposts](PARTITION.md)** · Copy Frontier with `./roina new outpost --template frontier --seed 731` and add `partition` to its manifest modules to enable the outpost layer. Add `worldsave` for [persistent checkpoints](WORLD-SAVE.md). The separate `frontier-partition` build demonstrates both modules.

**[Terrace · Sky Gardens](WALKMESH.md)** · Run `./roina new mygarden --template terrace` to build 3D navigation from a local OBJ. Call `walkmesh` to test slope and floor selection without a renderer.

**[Crossing · River Post](NAVIGATION.md)** · Create a delivery route with `./roina new myport --template crossing`. Close a bridge to reroute the courier using NavMesh and A*. Compare [simulation LOD](SIMLOD.md) with `crossing-full`.

**[Patrol · Lantern Market](PATROL.md)** · Try `./roina new mymarket --template patrol`. The [Hi-Z pass](HIZ.md) skips fully hidden couriers while the simulation keeps them moving. Agents can call `routes` and `hiz` independently.

**[Frontier · Wisp Trail](FRONTIER.md)** · Create a seeded world with `./roina new mytrail --template frontier --seed 731`. Try the [population call](POPULATION.md) or [compare the two recordings](FRONTIER-QA.md) on both targets.

Use [adaptive dispatch](DISPATCH.md) to compare terrain jobs, [spatial queries](SPATIAL.md) for nearby NPCs and [dynamic PBR lights](LIGHTING.md) for direct light and shadows. Try `probe-adaptive`, `crowd` and `lantern` in the desktop and offline HTML packages.

Use the [Bloodlathe agent workflow](LATHE-AGENT.md) to create a model. [Shoal](BLOODLATHE.md) imports a GLB with `./roina new actor --lathe model.glb` and runs skeletal animation in Blood on both targets.

Run commands from the repository root. No global installation of Roina is required.

## First game

On Linux x64 use Python 3.10+, Blood 0.0.28, Clang and lld 19 including wasm-ld, SDL2 development headers and OpenGL 3.3.

```sh
./roina new omapeli --title "Oma peli"
./roina modules
./roina test omapeli
./roina run omapeli
./roina build omapeli both
```

On Windows x64, install Python, PowerShell 7, Clang, lld-link, the MSVC C++ tools and Windows SDK. The desktop packager fetches and verifies the pinned Blood and SDL2 archives. Use a developer shell. The `both` target uses the Windows packager. For a separate HTML-only build put Blood 0.0.28 and wasm-ld on PATH too.

```powershell
.\roina.cmd new omapeli --title "Oma peli"
.\roina.cmd test omapeli
.\roina.cmd run omapeli
.\roina.cmd build omapeli both
```

Run `new` once. It refuses to overwrite an existing project. Choose a lower-case name starting with a letter and containing letters, digits, hyphens or underscores. The title appears in HTML. Build with html for a standalone dist-web/omapeli.html, native for dist-native/omapeli/ on the current system, or both for both outputs. The windows target requires Windows x64. Keep the whole desktop folder together. Use the run option --self-test on a headless machine. Linux needs SDL2 at runtime. See [distribution limits](BLOOD.md#get-the-builds).

The browser runs the compiled Blood game in WebAssembly. A device adapter binds the canvas, WebGL 2, audio and input. The desktop package uses SDL2 and OpenGL 3.3. Blood supplies GLSL for OpenGL and WebGL 2, and WGSL for [optional WebGPU cluster rendering](WEBGPU.md) in compatible mesh projects. The Python CLI only creates projects and invokes the toolchain.

Touch input in HTML uses the same Blood actions as the desktop controls. Try [a two-thumb playtest](TOUCH.md) before publishing.

## Start with your own model

Use `./roina new gallery --model model.obj` to create a Prism viewer project. The [import guide](MESH-ASSETS.md) covers supported faces, palette slots, the shared index buffer, cluster visibility and limits. Use `./roina test gallery` to validate the copied model.

Try `./roina new gallery --model native/samples/quarry/quarry.obj --hierarchy` for the [Facets viewer](MESH-HIERARCHY.md). Use a static OBJ with 16–16,384 triangles. The viewer pins the coarse geometry and streams two finer levels into bounded GPU vertex and index buffers. Set `tree_cache_bytes` in the manifest to cap their combined allocation. Keep `model.rtree` with the native executable. HTML embeds it. Choose this option or `--paged` for a given project.

Add the --paged option for the [Quarry viewer](MESH-PAGES.md) with an automatically simplified mesh, streamed indices and optional GPU occlusion. Preserve model.rgeo in the native game folder.

## Find a working example

Run `./roina examples` for the whole gallery or `./roina examples ocean` to search by module. Finnish and English descriptions are searchable. Each JSON result has a source directory, the game API version, selected modules, controls and argument arrays for the CLI. A null template means the example has no direct starter. Variant names can share a source directory with a different build configuration.

Use `./roina new bay --template sund` for a sailing game, `--template sand` for deformation or `--template echo` for positional audio. Sund and Echo use the earlier API 1 draw hooks. Preserve the copied hooks. The API 2 contract below describes Relay.

## Start with physics

For a dedicated 4–64 seat match create `./roina new pulse --template squad`. Follow [Squad](SQUAD.md) to start the Linux host and use the Blood prediction, interpolation and rewind APIs.

For two players use `./roina new tandem --template duet` and `./roina build tandem both`. Follow [the network contract](NETPLAY.md) to edit the shared world rules and [build the matching Linux server](DUET-SERVER.md) with `python3 tools/duet-server.py --game tandem`. Offline play mirrors the controls. The network adapter is included only with netplay selected.

Use `./roina new marble --template kinetic` for [rigid spheres and planes](SYMPLECT.md) with a [first-contact guide](QUERIES.md) or `./roina new locks --template silk` for [hair dynamics](STRANDS.md). Run `./roina test marble` and `./roina build marble both` to validate and export the first project. The samples keep their own state and call the modules directly.

## Start with visual effects

Use `./roina new showcase --template spectrum` followed by `./roina build showcase both` for [58 Blood previews](EFFECTS-CATALOG.md). The [agent guide](EFFECTS.md) covers the field and material APIs. For GPU mesh selection on an imported project, see [native and browser GPU paths](WEBGPU.md).

Use `./roina new gallery --template arcana` to copy an editable example with three [Blood effects](EFFECTS.md). Use `./roina effects --ready` to list the runnable implementations. The --model and --template options select different starters and are mutually exclusive.

## Change the game

The [Relay template](../native/samples/relay/) is a seven-gate flight course. Use W/S to move along the track, A/D to slide into each opening, C for camera, P for pause and R for reset. A missed gate stops the craft until it lines up. The new project lives in native/samples/omapeli. Edit that copy.

| File | First edit |
|---|---|
| [game.blood](../native/samples/relay/game.blood) | Change the last five lateral positions in lane. Keep them within ±4.8 m. The missed-gate test uses the first two positions. Add rules in game_tick and a regression in game_test. |
| [geometry.blood](../native/samples/relay/geometry.blood) | Change the hull, course and the two gate meshes. Keep the declared triangle counts and bounds in sync. |
| [scene.blood](../native/samples/relay/scene.blood) | Change sunlight and the material palette in lighting. Try roughness 0.95 and metallic 0.0 in slot 1. Edit the camera or HUD here. |
| [game.json](../native/samples/relay/game.json) | Set the HTML title and select optional modules. Keep api at 2 for these hooks. |

### Contract for games and agents

1. Keep game code in top-level .blood files in namespace roina. File names must be distinct across all selected sources. Store per-instance state with defaults in a flat @repr(C) Scene. Reset constructs a fresh Scene, so invalidate device mappings through its defaults.
2. Keep game_tick pure. It runs at 60 Hz with resolved actions at indices 3 through 6 for forward, reverse, left and right. Pause, reset and camera cycling belong to the runtime. game_metric supplies a deterministic number for replay. game_test exercises the game without a display.
3. Upload permanent meshes in profiled_setup and submit a bounded Queue from profiled_draw. Isolate device calls with needs { Host }. A failed setup or draw returns false. Use the [profile and replay tools](PROFILER.md) and test the exported files.
4. Choose modules in game.json. The modules command lists source packages. Some supply the same hooks or require scene fields. For example, pbr and ocean each provide the shader pair, so choose one provider. Audio requires the [sound adapter](../native/platform/sound.blood) fields. Agents can also call [headless kernels](BLOOD.md#call-a-module-from-an-agent) independently.
5. To omit vmesh, replace the streamed gate draw with plain Queue.add calls to the permanent meshes and remove DetailCache, vmesh and clusterlod. To replace pbr, remove lighting, provide both shader functions and update the vertex and uniform contract. The original clients keep their own manifests.

## PBR materials

[pbr](../native/modules/pbr/pbr.blood) exposes six opaque palette slots. Each vertex contains ten f32 words in order, local XYZ, normal XYZ, linear base RGB and a material index shared by all three triangle vertices. Use a rotation with a positive uniform scale. Zero normals are reserved for the sky and screen-space HUD (slot 4).

The 48-word frame carries the view projection at 0–15, eye and time at 16–19, direction toward the sun and its intensity at 20–23 and six groups of four words at 24–47. set_material checks all inputs before changing a slot. Roughness, metallic and ambient occlusion range from zero to one. Emission scales base colour from zero to 65504. Direct illumination uses GGX, correlated Smith visibility and Schlick Fresnel. The analytic sky approximates indirect light. Output uses a filmic curve and sRGB encoding. Select `pbr`, `lighting` and `shadowmap` for [directional shadows and clear coat](SHADOWMAP.md). Create a working example with `./roina new garden --template helio`. Per-texel maps and environment probes remain future work.

## Virtual mesh pages

[vmesh](../native/modules/vmesh/vmesh.blood) reuses the [screen-space selector](../native/modules/clusterlod/cut.blood) on non-terrain geometry. Supply up to 51 instances per batch with a conservative world radius centred on the model translation and a geometric error in metres. All assets within the batch use the same parent and detail triangle counts. Supply authored parent geometry and a pure function from its immutable device ID to a complete detail triangle list. Divide the detail list into four equal groups. Each group uses the parent sphere. Refinement is all-or-nothing per object.

Give each [stream](../native/modules/vmesh/residency.blood) its own DetailCache, fixed configuration and eight exclusive device IDs. Keep 255 free for the optional profiler. Invalidate the cache on asset, configuration or context changes. Call queue_stream once per frame. It ranks requests by projected error, builds at most one detail page on the owner thread and publishes it only after all four uploads succeed. A missing or failed page keeps the whole parent drawable. Two winners can remain resident. Repeated instances of an asset share the same page. Hold the queue and cache on the rendering thread.

Relay reserves 11–18 for detail. Each gate costs 192 or 1,536 triangles. Two pages hold at most 368,640 bytes of vertex payload. The gate budget is 4,032 triangles and 13 draws, excluding the track, sky, craft and HUD. These are geometry counts only. Selection and generation run on the CPU. For OBJ import, simplified detail pages and GPU-driven selection use [Quarry](MESH-PAGES.md). Its [multi-panel test](MULTI-HIZ.md) uses up to eight caller-supplied opaque rectangles. Deeper hierarchies remain open.

## Reproduce

```sh
python3 tools/test-blood-sdk.py
./roina test relay
./roina build relay both
mkdir -p checks
dist-native/relay/Roina --self-test
dist-native/relay/Roina --benchmark > checks/relay.jsonl
npm ci
npx playwright install chromium
node tools/qa-blood-sdk.mjs
```

The [offline check](../tools/qa-blood-sdk.mjs) compares the 96 mesh rows, device draws, upload bytes and final state. A separate session interrupts the third upload in a group, checks fallback and retry, crosses a gate, checks slot reuse, resets and changes one material on the device copy. For LeakSanitizer on a supported Linux host, run the Python tests with ROINA_SDK_ASAN=1 and ASAN_OPTIONS=detect_leaks=1. The [workflow](../.github/workflows/blood.yml) packages Relay alongside the existing clients. Your local game has to be added to the build list explicitly to ship in those archives.
