# ROINA ENGINE

**[Yieldway · Night Exchange](docs/AVOIDANCE.md)** · Run `./roina new mysquare --template yieldway` to combine A* with local crowd avoidance. Call `avoidance` for head-on traffic, crossing paths or separate floors. Check every swept pair on both targets.

**[Frontier · Outposts](docs/PARTITION.md)** · Run `./roina build frontier-partition both` to test simulation cells independently from streamed terrain. Use the `partition` agent call to inspect an out-and-back trip. Compare both recordings with Frontier and Frontier Adaptive.

**[Quarry · Multiple occluders](docs/MULTI-HIZ.md)** · Build `quarry-many` and `quarry-many-control` for both targets. Run the GPU depth checks on both pairs. Hand `draw_pages_batch` only opaque rectangles actually drawn for the current camera.

**[Terrace · Sky Gardens](docs/WALKMESH.md)** · Run `./roina new mygarden --template terrace` to build 3D navigation from a local OBJ. Call `walkmesh` to test slope and floor selection without a renderer.

**[Crossing · River Post](docs/NAVIGATION.md)** · Create a delivery route with `./roina new myport --template crossing`. Close a bridge to reroute the courier using NavMesh and A*. Compare [simulation LOD](docs/SIMLOD.md) with `crossing-full`.

**[Patrol · Lantern Market](docs/PATROL.md)** · Try `./roina new mymarket --template patrol`. The [Hi-Z pass](docs/HIZ.md) skips fully hidden couriers while the simulation keeps them moving. Agents can call `routes` and `hiz` independently.

**[Frontier · Wisp Trail](docs/FRONTIER.md)** · Create a seeded world with `./roina new mytrail --template frontier --seed 731`. Try the [population call](docs/POPULATION.md) or [compare the two recordings](docs/FRONTIER-QA.md) on both targets.

Use [adaptive dispatch](docs/DISPATCH.md) to compare terrain jobs, [spatial queries](docs/SPATIAL.md) for nearby NPCs and [dynamic PBR lights](docs/LIGHTING.md) for direct light and shadows. Try `probe-adaptive`, `crowd` and `lantern` in the desktop and offline HTML packages.

Use the [Bloodlathe agent workflow](docs/LATHE-AGENT.md) to create a model. [Shoal](docs/BLOODLATHE.md) imports a GLB with `./roina new actor --lathe model.glb` and runs skeletal animation in Blood on both targets.

**[GPU Hi-Z](docs/GPU-HIZ.md)** · Test the Quarry mesh with native GL 4.3 or offline WebGPU. Compare nine levels of depth and one indirect draw with `quarry-hiz-control`.

**[Blood release checklist](docs/RELEASE.md)** · Build the same project as an offline HTML or a desktop game. The [Quarry example](docs/MESH-PAGES.md) covers automatic OBJ levels of detail, index pages and conservative GPU occlusion.

**[Rigid contacts](docs/SYMPLECT.md) and [strand physics](docs/STRANDS.md)** · Try the Kinetic and Silk examples or call the solvers without a game. Spectrum slots 55–58 demonstrate [Wobble water, fireworks and snow](docs/WOBBLE.md).

**[Blood effects](docs/EFFECTS.md)** · Search with `./roina effects --ready`. Try the portal, Fresnel rim and noise dissolve together in `./roina run arcana`.

**[Blood Game SDK](docs/GAME-SDK.md)** · Create an editable game with `./roina new omapeli`, then run `./roina build omapeli both`. On Windows use `./roina.cmd`. Relay tests PBR materials and streamed object geometry on both targets. [Import a static OBJ](docs/MESH-ASSETS.md) with `./roina new gallery --model model.obj`. In Prism HTML, press Esc and choose [Try WebGPU](docs/WEBGPU.md) for GPU cluster culling.

**[Atlas · Ridge Pass](docs/ATLAS.md#ridge-pass)** · Open `atlas-ridge.html` or run the desktop client in `atlas-ridge/`. Press **C** to fly above the ridge and reveal the slopes behind it. The [adaptive Blood module](docs/ATLAS.md#adaptive-occlusion) reuses visibility tests while the camera is stationary and bypasses them from high viewpoints.

**[Atlas · Glacial Reach](docs/ATLAS.md)** · Explore three levels of terrain detail across two UDIMs on desktop or in a single offline HTML file. Blood streams [fine geometry](docs/ATLAS.md#geometry-pages) into 16 reusable slots and shares one visible patch list between shading and virtual texture feedback.

[Streaming virtual textures, UDIM and large worlds](docs/BLOOD-SVT.md) · Try the additional `svt` and `world` agent calls. The optional Blood modules include CPU visibility and detail budgets.

**[Blood engine and dual exports](docs/BLOOD.md)** · The engine in native/ owns the simulation loop and GPU draw queue. Sand Hopper tests deformation, Sund Passage tests water, Echo Station tests stereo sound and Voxel Citadel tests parallel mesh generation. Build each as a desktop executable or one offline HTML file. The original browser lab is maintained independently.

[Agent module calls](docs/BLOOD.md#call-a-module-from-an-agent) · Run `python3 tools/modules.py catalog` to discover 79 headless Blood calls, including the [terrain planner](docs/BLOOD-STREAMING.md#call-the-planner-without-a-game). See the [Blood profiler and replay guide](docs/PROFILER.md), [parallel job ownership](docs/BLOOD.md#threading-and-ownership) and [the engine roadmap](docs/GEN2.md#blood-engine-roadmap).

**Generation 2 development · `develop`** — [Continue here](HANDOFF.md) · [Agent instructions](AGENTS.md) · [Engine architecture, Blood setup and benchmarks](docs/GEN2.md)

**[Play the 20 engine tests](docs/LAB.md).** Build `develop`, then open `dist/index.html` directly in a desktop browser. Click **EN** for English. Choose **Try it yourself** to play, **Run example** to see a repeatable demonstration, or **Run all 20** for a complete offline pass and a downloadable JSON report. Each test names one feature, gives the controls and checks what actually happened in the game. The published site below follows `main`, not this development branch.

```sh
git clone --branch develop https://github.com/omaquu/roina.git
cd roina
npm ci
npx playwright install chromium
npm run verify
```

**[Dune Pilgrimage: the sand test](docs/DUNE.md).** Hold **W** until the meter says **SHIFT**, then hold **Shift** to slide 70 m. Steer with A/D. Watch two real grooves and the moving banks with **C**, switch sunlight with **L**, compare micro-relief with **V** and toggle the soft surface with **G**. The first example runs the ordinary game, not a cutscene. `npm run build:dune` makes an additional standalone `dist-dune/index.html` that launches this trial directly. It still includes the whole hub. Inspect [Blood pressure and flow](engine/sand/README.md) and [Blood downhill acceleration](engine/descent/README.md) independently.

**[Anime Atelier](docs/ATELIER.md)** — `npm run build:atelier`, then open `dist-atelier/atelier.html`. A standalone procedural 3D character editor with Blood lofting, a Finnish interface and editable JSON. `npm run qa:atelier` tests the packaged file. The editor is not bundled into the game hub.

**Verify the playable tests:** `npm run qa:lab` runs the full offline tour on real controls, `npm run qa:lab -- --tour-only --js` exercises the JS alternative, and `npm run qa:lab-layout` checks both languages. Read [the test catalog](docs/LAB.md) for all 20 pass conditions and [Trial API 1](engine/lab/README.md) to add another. Press backquote for the [rolling frame meter](engine/pacing/README.md) and actual backends. Append `?lab=0` to disable the test layer without changing the game rules.

**Measure streaming in the browser:** after `npm run verify`, run `npm run bench:stream` with other GPU workloads closed. This replays a real BlockCraft input sequence in the built offline game. It compares synchronous JS, one and four Blood workers, and four JS workers. See [R-002: measurements and interpretation](docs/STREAMING.md). The Node-only `bench:voxel` measures a different workload.

**Test the scheduler:** append `?game=block&jobs=4&refill=1` to the file URL. The experimental scheduler can reuse worker lanes between draws. It is off by default. `npm run bench:stream -- --compare-refill` measures the current policy and candidate in the same build. See [R-003: limits, results and rollback](docs/REFILL.md).

**Test visibility:** use `?game=iron`, move the camera east with D and right-click ahead of the selected rovers. Compare fully lit cells with explored territory left in shadow. The inspector counts actual Blood calls and visible / explored cells. `?game=iron&kernel=js` selects JS. [R-004: reuse the grid, verify it or build a candidate](engine/sight/README.md).

**Remote agent prompt:** “Use `omaquu/roina` on `develop`, not `main`. Read AGENTS.md and HANDOFF.md, implement the next task, verify it, update the English handoff and prepare a PR against develop. Do not deploy.”

If your client starts on `main`, explicitly check out `develop` before reading the handoff. No local chat history, Blood compiler or private assets are required for normal development.

## Published hub

[**Play ROINA in your browser**](https://omaquu.github.io/roina/) · [Gameplay screenshots](docs/worlds.jpg) · [Controls](#controls)

Explore 20 playable Three.js prototypes through a single 3D hub. Surf dunes, lead a lane assault, build a supply network or sing paper cranes home. Use a desktop browser with WebGL 2, a keyboard and a mouse.

![ROINA portal hub showing Dune Pilgrimage](docs/hub.png)

The production artifact is `dist/index.html`: open it locally or serve it under any static path, including `/roina/`. No CDN, server API, account or service worker required.

## Run

With Node 24 and npm:

```sh
npm ci
npm test
npm run build
npx playwright install chromium
npm run qa
node tools/subpath.mjs
```

For live development, run `npm run dev` in a separate terminal.

QA opens the actual build with networking disabled. `npm run qa -- --hub` limits the pass to the launcher, inspector, audio and render presets. Inspect the PNGs and JSON under `checks/`. The QA sweep checks module startup, rendering, basic inputs, pause/resume, restarting and switching. It does **not** establish completion times or represent full campaign playthroughs.

**Release boundary:** in this repository a push to `main` triggers the Pages workflow. It builds `dist/` and uploads only the static output. Development PRs target `develop`. Test the nested path locally with `node tools/subpath.mjs --memory`; do not publish or change Pages settings as part of a development task.

## Controls

- Left/right or A/D rotates the observatory. Click a portal or thumbnail to select, click again or press Enter to play. **All tests** (development) or **All games** (published hub) launches directly.
- In a world, follow the HUD. Use a keyboard and mouse. Click the canvas to capture mouse look in supporting games. Esc releases the pointer; P pauses. The pause menu provides restart and return to hub. Switching games starts a new session.
- M toggles audio. A click/key unlocks Web Audio. Optional spoken lines use an installed local English Web Speech voice; no downloaded narration. When speech is unavailable, use visual prompts.
- Backquote opens the developer inspector. Its free camera suspends simulation: drag to look, WASD to move, Q/E to descend or ascend, Shift for speed. Uncheck it to resume. Pipeline selection affects rendering, not the underlying simulation. The weather slider grades atmospheric haze; game-specific weather may also run.
- URL options: `?game=dune`, `?hud=0`, `?cam=hero`, `?qa` (exposes `window.roina` for local tests). No telemetry.

## Quick-start guide

| Portal | Start here |
|---|---|
| Dune Pilgrimage | W to the crest, Shift to slide, A/D to carve. X + W walks slowly. Space flies, Q faces a glyph, E pulses. Repeat the tones at the gate. |
| Relic of the Sunken Temple | Light both braziers with E, then climb with Space. J opens your journal. F attacks, Q swaps. |
| Cyber Breach | Mouse or arrows to look. Click or Space to pulse. Q disrupts, E links the relay. |
| Aether Lanes | Escort waves east. Click to move or focus. Q burst, X mend, E nova, R recall. |
| Iron Dominion | Drag-select and right-click to command. Put a barracks near HQ with 1; recruit with 3–5. |
| Crypt of Ash | Move into range for automatic strikes. Q sunburst, X frost, E dash, R flask, F temper. |
| Skybound Clockwork | WASD, double jump or wall kick with Space, Shift dash. R returns to a checkpoint. |
| Chronicles of Vael | Visit Elder Orrin. E talks, G opens roads, I inventory, J journal. |
| Shattered Crown | Q locks on, J/K attack, Space rolls, F heals. Watch for recovery windows. |
| Horizon Wilds | Q faces the next echo. F gathers materials, C crafts, E binds. Hold Space to glide. |
| Deep Core 2.5D | E chops or awakens. F mines; use S to dig down. R lifts, G opens crafting. |
| BlockCraft Infinite | Click or F to mine, right-click or Q to build, C crafts. E raises a ward; R defends. |
| Zero Hour Extraction | E searches and collects. I opens your pack, H heals, B shows routes. Beat the clock. |
| Nordic Flight | Space starts, W tucks. Tap Space near the lip, use W/S to trim and A/D to balance, Space to land. |
| Arcana Duel | Choose a card with 1–7, then a column with ASDFG. Space resolves the clash. |
| Gridopolis Sim | Drag roads. Connect farms, mills and markets. Q/E orbit, wheel zoom, Space changes speed. |
| Apex Striker | Skate with WASD. Space shoots, Z powers up, Shift tackles, E passes, Q switches. |
| The Hollow Signal | Listen for movement. F toggles light, C creeps, Q lures. Use E and the tape tones. |
| Cretaceous & Dust | Q scans, E inspects. V switches to Outlaw Dust, where H rides and Q slows time. |
| Tide Choir | A/D shift one lane; sing with Space on the gold rings. Rescue cranes and echo the lighthouse. |

## Architecture

`CoreEngine` owns the timer, fixed-step accumulator, input inbox, audio and WebGL renderer. `BaseGame` owns a scene and camera for one session. Subclasses implement `setup`, `step` and `draw`; inherited lifecycle methods control initialization, fixed simulation, presentation, rendering and disposal. Each game is discovered from `src/games/<id>/index.js`. See [BaseGame](src/core/BaseGame.js) and the [Dune Pilgrimage simulation](src/games/dune/sim.js) for an example.

Simulation is intended to be ported at the tick boundary. Keep game rules and RNG outside the scene graph. For a native port, replace state evolution first and feed the same input snapshots to JS and native code, then compare state assertions before replacing rendering. The first Blood kernel is a separate, stateless terrain job, not a replacement for game rules. Its compiled WASM is versioned for compiler-free builds.

`RenderPipeline` switches between ACES/PMREM, cel edges, low-resolution analog, toy glow and voxel color. Geometry-specific treatments (e.g. voxel batching) are authored at mesh creation, not automatic conversion of arbitrary worlds. `ProceduralFactory` provides terrain, texture and mesh utilities. Audio uses generated oscillators, noise, stereo pan, ambience and an adaptive pulse.

## Credits

Original ROINA designs. Destination art and mountain backdrop generated with GPT Image, cropped locally as WebP. The portal preview paintings are intentionally illustrative, not gameplay screenshots. No third-party game assets. The observatory reference photos were used for visual comparison only; see `refs/CREDITS.md`. Three.js and [Blood](engine/voxel/LICENSE-Blood) (MIT), Barlow Condensed and IBM Plex Mono (SIL OFL) notices are included in the HTML. Source-only tooling: Vite, vite-plugin-singlefile, Playwright, Prettier and Sharp.
