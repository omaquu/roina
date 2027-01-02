# ROINA · Blood game engine

**0.2.0-alpha** · [Play the engine demos](https://omaquu.github.io/roina/) · [Build a game](docs/GAME-SDK.md) · [Guide for agents](docs/AGENT-GAME.md) · [Download builds](https://github.com/omaquu/roina/actions/workflows/blood.yml?query=branch%3Amain)

Write your game in **Blood**. Select the modules in `game.json` and build the same simulation for **Windows x64**, **Linux x64** or a **single offline HTML file**. Roina is a source SDK. This checkout includes 20 editable starters, 59 selectable modules and 92 headless calls for tools and agents.

## New in 0.2.0-alpha

| [Night Courier](https://omaquu.github.io/roina/games/city.html) | [Pulse Patrol](https://omaquu.github.io/roina/games/squad.html) | [Sun Catcher](https://omaquu.github.io/roina/games/helio.html) |
| --- | --- | --- |
| [![Illuminated city roads](https://omaquu.github.io/roina/images/city.webp)](https://omaquu.github.io/roina/games/city.html) | [![Ships in pulse range](https://omaquu.github.io/roina/images/squad.webp)](https://omaquu.github.io/roina/games/squad.html) | [![Moving sun shadows](https://omaquu.github.io/roina/images/helio.webp)](https://omaquu.github.io/roina/games/helio.html) |
| Generate [city roads](docs/CITY.md) and save marked junctions. | Train offline or [host a Linux match](docs/SQUAD.md) with up to 64 seats. | Test [triangle shadows and clear coat](docs/SHADOWMAP.md) on moving models. |

Use [Duet](docs/NETPLAY.md) for a direct browser connection between two players. See [Facets](docs/MESH-HIERARCHY.md) for streamed vertex and index data with a configurable GPU budget and [Vulkan](docs/VULKAN.md) for the optional Windows and Linux renderer in this checkout. The [release notes](docs/RELEASE.md) cover downloads and checking your phone's gallery version.

## Try a module before you build

The [Finnish and English gallery](https://omaquu.github.io/roina/) follows main. This checkout builds 28 playable examples and nine comparison builds. Each preview comes from the compiled game. Search for a module such as `ocean` or a topic such as `vesi`. Play with a keyboard or controller. HTML built from this checkout also has [touch controls](docs/TOUCH.md). Open a source link below to see how a game uses the engine.

| Water and buoyancy | Deformable sand | Positional sound |
| --- | --- | --- |
| [![Sund Passage](https://omaquu.github.io/roina/images/sund.webp)](https://omaquu.github.io/roina/games/sund.html) | [![Sand Hopper](https://omaquu.github.io/roina/images/sand.webp)](https://omaquu.github.io/roina/games/sand.html) | [![Echo Station](https://omaquu.github.io/roina/images/echo.webp)](https://omaquu.github.io/roina/games/echo.html) |
| Sail between gates in [Sund Passage](native/samples/sund/). | Leave tracks in [Sand Hopper](native/samples/sand/). | Follow the stereo cues in [Echo Station](native/samples/echo/). |

## Build your first game

Start at the root of a source checkout. Follow [toolchain setup](docs/BLOOD.md#build-from-source) for Blood **0.0.28**, Python 3.10+, Clang, LLD and SDL2. On Linux the reference build uses LLVM 19 including wasm-ld. On Windows use PowerShell 7 in a developer shell with the Windows SDK and MSVC C++ tools. Replace `./roina` with `.\roina.cmd` on Windows.

```sh
./roina examples ocean
./roina new regatta --template sund --title "Regatta"
./roina test regatta
./roina build regatta both
```

Open `dist-web/regatta.html` offline. Run `dist-native/regatta/Roina` on Linux or `.\dist-native\regatta\Roina.exe` on Windows. Keep the desktop package together, including notices, libraries and any asset packs. Build on each desktop target. For a machine without a display use `./roina run regatta --self-test`.

Edit the copy in `native/samples/regatta/`. Start with a small rule such as a bonus for passing a gate, write a Blood test and rebuild. For a different starting point use `--template sand`, `--template echo` or [the Relay tutorial](docs/AGENT-GAME.md). The [SDK reference](docs/GAME-SDK.md) describes the game hooks, state, actions and export contract.

## What the engine does

| Area | Capability and example |
| --- | --- |
| Simulation and jobs | Fixed 60 Hz simulation, action mapping, CPU jobs, serial fallback, worker ownership and [recorded frame profiling](docs/PROFILER.md). [Dispatch](docs/DISPATCH.md) compares local and parallel work. |
| Procedural landscapes | [Valley](docs/VALLEY.md) builds a river, roads, villages and groves from a shared seed. Use `./roina new myriver --template valley --seed 731` for a new canoe game. |
| Cities and roads | [Night Courier](docs/CITY.md) generates connected roads and districts from a seed. Save up to 64 marked junctions per project and seed on this device. |
| Worlds | [Frontier](docs/FRONTIER.md) generates terrain from a seed with bounded residency. [World partition](docs/PARTITION.md) separates active, preloaded and retained cells. [Outposts](docs/WORLD-SAVE.md) restores the player, patrol clock, lit cells and collected wisps from one of 16 local slots per seed. |
| NPCs | [Spatial queries](docs/SPATIAL.md), [NavMesh and A*](docs/NAVIGATION.md), [3D walkable faces](docs/WALKMESH.md), [local avoidance](docs/AVOIDANCE.md) and [simulation LOD](docs/SIMLOD.md). Hidden actors in [Patrol](docs/PATROL.md) keep moving when their draws are culled. |
| Up to 64 players | [Squad](docs/SQUAD.md) includes a Linux match server, local prediction and reconciliation, remote interpolation and 200 ms of bounded hit history. |
| Two players | [Duet](docs/NETPLAY.md) supports a browser host, peer guest, [short room codes](docs/RENDEZVOUS.md) and a separate [Linux server](docs/DUET-SERVER.md) for native TCP and browser WebSocket clients. Offline play remains the default. |
| Physics | Ocean sampling, sand deformation, [rigid bodies and contacts](docs/SYMPLECT.md), [raycasts, overlaps and swept spheres](docs/QUERIES.md), [hair strands](docs/STRANDS.md) and [spring motion](docs/WOBBLE.md). |
| Materials and lighting | [PBR materials](docs/GAME-SDK.md#pbr-materials), [moving lights and analytic shadows](docs/LIGHTING.md), [dynamic shadow maps and clear coat](docs/SHADOWMAP.md), [streaming virtual textures and UDIM](docs/BLOOD-SVT.md) with tile feedback and fallback. |
| Geometry and visibility | [Hierarchical terrain](docs/ATLAS.md), [mesh simplification](docs/LOD-COOK.md), [paged indices](docs/MESH-PAGES.md), [streamed three-level OBJ models](docs/MESH-HIERARCHY.md), frustum tests, [CPU depth culling](docs/HIZ.md) and optional [GPU depth and indirect draws](docs/MULTI-HIZ.md). |
| Art and animation | [OBJ import](docs/MESH-ASSETS.md), [Bloodlathe skinned GLB workflow](docs/LATHE-AGENT.md) and [searchable effects](docs/EFFECTS.md) for materials, combat, magic and environments. |
| Audio | Generated stereo sound, gain, panning and a shared [Blood mixer and host contract](docs/BLOOD.md) on both targets. |

## Give an agent a task

> Read AGENTS.md and docs/AGENT-GAME.md. Run blood guide. Create a new game from Relay. Give the player a 12-tick boost after a gate. Test the start and end ticks, keep the example intact, build native and HTML, and report which packages you ran.

```sh
./roina modules
./roina examples ocean
./roina examples netplay
./roina effects --ready
python3 tools/modules.py catalog
python3 tools/modules.py call ocean '{"x":7.5,"z":-3,"t":5}'
```

`examples` returns JSON with source paths, selected modules, a template when available and build commands. [Headless calls](docs/BLOOD.md#call-a-module-from-an-agent) run individual Blood kernels without opening a game. Use them to check input ranges and behavior. Link the module in the game for live simulation. Read [AGENTS.md](AGENTS.md) before contributing.

## Targets and current limits

| Target | How it runs |
| --- | --- |
| Native | Compiled Blood with a small SDL2 and OpenGL 3.3 host. Optional OpenGL 4.3 compute for supported mesh builds. Select [Vulkan 1.1 on Windows and Linux](docs/VULKAN.md) for standard PBR triangles, analytical lighting or Helio shadow maps. |
| HTML | Blood compiled to WebAssembly, with a JavaScript adapter for browser devices, workers and WebGL 2. Selected mesh builds also support [WebGPU](docs/WEBGPU.md). The gallery has no game logic. |

GPU mesh selection is experimental. Facets streams vertex and index groups on GL and WebGL. Its three-level hierarchy uses CPU traversal. Quarry streams index pages over resident vertices. Its multi-surface depth test uses up to eight supplied opaque rectangles. The optional worldsave module stores up to 256 modified cells and 512 entities per slot. City uses its own junction format. Frame generation and Steamworks integration remain outside this release. See [release coverage and limitations](docs/RELEASE.md) for device testing, download retention and package requirements.

## Develop and release

- Use [develop](https://github.com/omaquu/roina/tree/develop) for new work. [main](https://github.com/omaquu/roina/tree/main) publishes the current alpha and its gallery. Read [the handoff](HANDOFF.md) and [architecture notes](docs/GEN2.md).
- To rebuild the gallery, install the Blood toolchain and Node 24, then run `npm ci`, `npx playwright install chromium` and `npm run verify`. The gallery build compiles the reviewed [catalog](hub/catalog.json), captures previews and tests the resulting site. A game built with the SDK runs independently of the gallery.
- The previous Three.js games and Atelier are available in [Git history](https://github.com/omaquu/roina/tree/048c0b82af4dd9609f0b84a7a84786e8e5258c32). The reusable portable Blood kernels remain in [engine](engine/). See [package notices](native/notices/) and the [Blood license](engine/voxel/LICENSE-Blood).
