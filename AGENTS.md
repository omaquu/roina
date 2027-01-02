# Working on Roina

Roina is a Blood game engine. Read [the current handoff](HANDOFF.md) and [the architecture notes](docs/GEN2.md). Use English for repository changes. Use [the SDK](docs/GAME-SDK.md) for projects and [the worked agent recipe](docs/AGENT-GAME.md) for a tested example of adding a game rule and exporting it on both targets.

## Start safely

- Check `git status -sb`, `git remote -v`, `git fetch origin` and `git log -5 --oneline origin/develop`. Preserve existing changes and check open work before duplicating a task.
- Branch from current `origin/develop` as `feature/r-<number>-<topic>`. Keep one task per PR, targeting **develop**. Publish only with owner authorization. Without write access provide a patch or fork PR against develop. Never request credentials in chat.
- **main is the release branch.** A push there deploys the public gallery. Do not push directly to main, dispatch Pages, change repo settings, rewrite shared history or overwrite another agent's work. Follow [release checks](docs/RELEASE.md) for an explicitly authorized release.
- Run `blood version` and `blood guide`. Use Blood **0.0.28** and [the pinned tools](docs/BLOOD.md#build-from-source). Keep the compiler pin stable unless upgrading it is the task. Node 24, `npm ci` and `npx playwright install chromium` support browser checks. Linux CI uses `npx playwright install --with-deps chromium`.

## Build a game

1. Define the player action and its measurable outcome. Inspect `./roina new --help`, `./roina modules` and `./roina examples`. Search for a module with `./roina examples ocean` and copy a non-null template name. Check [the samples](native/samples/) for a matching game manifest. Run `./roina new mygame --template relay` once for a fresh starter or edit the requested existing game. Use `.\roina.cmd` in Windows PowerShell.
2. Keep the project's Blood files and `game.json` together under `native/samples/mygame/`. Use the template’s hooks (API 2 for Relay, API 1 for Sund and Echo), keep mutable state in `Scene` and implement input, simulation, rendering decisions and tests in Blood. Preserve the reference clients. Keep the gallery limited to launching compiled examples.
3. Discover callable kernels via `python3 tools/modules.py catalog`. Use `./roina effects --ready` or `./roina effects water` for [effects](docs/EFFECTS.md). Search in Finnish or English and use the returned manifest, example command and applicable [notices](native/notices/). Follow the [Bloodlathe workflow](docs/LATHE-AGENT.md) for skinned GLB assets and [Prism](docs/MESH-ASSETS.md) for OBJ models.
4. Add a deterministic Blood test. Run `./roina test mygame`, `./roina build mygame both` and a packaged self-test. On Linux run `dist-native/mygame/Roina --self-test`. Play the actual executable and open `dist-web/mygame.html` offline. Check input, pause, reset and the new behavior. Report any coverage gaps.

## Extend the engine

- The runtime lives in [native/engine](native/engine/). Keep shared behavior in reusable [Blood modules](native/modules/) or existing portable kernels. Give optional features an explicit manifest selection and document inputs, units, ownership, failure behavior, test client and opt-out. Keep game rules local to each game. Avoid unrelated migrations.
- Keep fixed simulation separate from rendering. A hidden NPC can still move. Restrict SDL and browser adapters to platform calls. Isolate device effects with `needs { Host }` and respect [the worker ownership rules](docs/BLOOD.md#threading-and-ownership). Only the owner writes the scene, spatial grid or GPU. Keep serial and blocked-worker fallbacks and single-file offline export.
- Reproduce failures before fixing them. Check the actual built targets using the [Blood workflow](.github/workflows/blood.yml). For common runtime changes compare [recorded inputs and job traces](docs/PROFILER.md) with profiling on and off, native serial and pool output, browser workers and fallback. Run timing comparisons in isolation. Record device, resolution, recording, stalls and settlement separately from geometry counts. Software rendering validates correctness. Hardware performance requires physical measurement.

| Change | Regression coverage |
| --- | --- |
| Dedicated multiplayer | [Squad](docs/SQUAD.md) uses a private 64-seat loopback test and a separate two-browser test. Retain the Duet regressions. |
| Desktop Vulkan | [Device contract](docs/VULKAN.md). Compare Linux renderers with `xvfb-run -a python3 tools/qa-blood-vulkan.py`. On Windows run `python tools/qa-blood-vulkan.py --smoke` after packaging all four Vulkan examples. |
| Multiplayer | [Duet](docs/NETPLAY.md), [peer setup](docs/PEER.md), [room registry](docs/RENDEZVOUS.md) and [Linux dedicated server](docs/DUET-SERVER.md). Use a new local server for tests, run the two-player checks, and keep the offline replay free of connections. |
| Navigation and simulation | [Crossing](docs/NAVIGATION.md), [simulation LOD](docs/SIMLOD.md), [Terrace](docs/WALKMESH.md) and [Patrol](docs/PATROL.md). Compare routes, arrivals and culled actors. |
| Crowd steering | [Yieldway](docs/AVOIDANCE.md). Check swept pairs, stable IDs and separate floors. |
| Procedural scenery | [Valley](docs/VALLEY.md). Compare native and offline HTML frames, test signed trips longer than the six-sector window and reset after evicting the first sector. |
| World saves | [Outposts](docs/WORLD-SAVE.md). Build frontier-partition on both targets. Run `xvfb-run -a python3 tools/qa-blood-worldsave.py` before `node tools/qa-blood-worldsave.mjs`. Compare bytes, reload, rejected slots and replay isolation. |
| Streaming and world cells | [Frontier recordings](docs/FRONTIER-QA.md), [partition](docs/PARTITION.md) and [Probe](docs/BLOOD-STREAMING.md). Preserve exact keys, stale-result rejection and bounded residency. |
| Parallel jobs, spatial queries and light | [Dispatch](docs/DISPATCH.md), [Crowd](docs/SPATIAL.md) and [Lantern](docs/LIGHTING.md). Compare both input tapes before changing dispatch. |
| Terrain and virtual textures | [Atlas](docs/ATLAS.md) and [SVT](docs/BLOOD-SVT.md). Compare streamed, preloaded and flat builds, then all Ridge Pass controls. |
| Three-level OBJ models | [Facets](docs/MESH-HIERARCHY.md). Run `xvfb-run -a python3 tools/test-blood-meshtree.py --render` for directed seams, packet validation, exact GPU vertices and indices, byte budgets and restart. |
| Imported meshes and GPU visibility | [Prism](docs/WEBGPU.md), [Quarry](docs/MESH-PAGES.md) and [multi-panel depth](docs/MULTI-HIZ.md). Run `python3 tools/qa-blood-gpu-hiz.py` before `node tools/qa-blood-gpu-hiz.mjs`. Verify device indices independently of CPU rows. |
| Collision queries | [Raycasts and swept spheres](docs/QUERIES.md). Test masks, starting overlaps, grazing edges and endpoint contacts. Compare Kinetic against the native replay and check that predictions cannot score. |
| Rigid bodies and hair | [Kinetic](docs/SYMPLECT.md) and [Silk](docs/STRANDS.md). Run `node tools/qa-blood-dynamics.mjs` after recording both packaged benchmarks. |

## Integrate and hand off

For browser input changes check [multi-touch, keyboard and lifecycle behavior](docs/TOUCH.md) against the exported games.

For parallel work assign disjoint files and agree on units, formats, ownership and tests. One integrator owns shared entry points, the build, handoff and PR. Parallelize isolated unit tests and serialize GPU measurements on a shared device. Include a read-only review of the integrated diff. Do not switch another contributor's active worktree.

- Update [HANDOFF.md](HANDOFF.md) in the same push, including partial work. Preserve history, move completed items there and give one next task with acceptance checks, date, evidence, limitations and rollback. Update [GEN2.md](docs/GEN2.md) for contract changes. Use real prior revisions, test identifiers or a PR link.
- Run `npm test` for build tooling, `npm run build` for the gallery and `git diff --check`. Inspect the staged diff. Keep secrets, generated games, machine paths, checks, caches and compiler distributions out of Git. After committing run `ROINA_BASE=$(git rev-parse origin/develop) node --test tests/handoff.test.js` in a POSIX shell.
- Fetch before publishing. If develop advanced, integrate on your branch and retest. Report the verified remote revision, checks, limitations and next task. Until a PR merges, resume that work on its existing branch.
