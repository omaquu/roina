# Roina Engine — contributor contract

Work from **develop**. The default GitHub branch is **main** and a push there deploys the public games. Do not push to main, dispatch the Pages workflow, change repo settings, force-push or overwrite another agent's work. A request to develop is not a request to release.

## Blood engine work

The shared engine lives in `native/engine/`. Read [the export guide](docs/BLOOD.md) for the pinned compiler, two targets and test commands. Games are test clients of reusable modules. Implement engine behavior in Blood. Restrict SDL and browser adapters to platform calls. Each sample selects optional features through its manifest. Keep both exporters operational and verify the actual built files. Document OS and hardware coverage separately from simulation checks. Start with `python3 tools/modules.py catalog` for the headless sand, ocean, audio, stream, svt, world, clusterlod, clusterpages, occlusion and adaptive APIs. For imported geometry run the [Quarry checks](docs/MESH-PAGES.md#reproduce-the-checks) and retain [Prism](docs/WEBGPU.md) as the resident control. For terrain occlusion changes compare all four [Ridge Pass builds](docs/ATLAS.md#ridge-pass) on desktop and offline HTML. For Atlas changes compare the streamed, preloaded and flat builds using the [recorded terrain route](docs/ATLAS.md#reproduce). For live terrain changes read [the Blood window contract](docs/BLOOD-STREAMING.md) and compare the four settled Probe traces. Read [threading and ownership](docs/BLOOD.md#threading-and-ownership) before dispatching CPU jobs. Compare native serial and pool output and offline browser worker and fallback output. For runtime changes compare [recorded inputs and job traces](docs/PROFILER.md) with profiling on and off. The archived browser handoff records earlier work.

Use the [Bloodlathe agent workflow](docs/LATHE-AGENT.md) to create a model. [Shoal](docs/BLOODLATHE.md) imports a GLB with `./roina new actor --lathe model.glb` and runs skeletal animation in Blood on both targets.

**[Yieldway · Night Exchange](docs/AVOIDANCE.md)** · Run `./roina new mysquare --template yieldway` to combine A* with local crowd avoidance. Call `avoidance` for head-on traffic, crossing paths or separate floors. Check every swept pair on both targets.

**[Frontier · Outposts](docs/PARTITION.md)** · Run `./roina build frontier-partition both` to test simulation cells independently from streamed terrain. Use the `partition` agent call to inspect an out-and-back trip. Compare both recordings with Frontier and Frontier Adaptive.

**[Quarry · Multiple occluders](docs/MULTI-HIZ.md)** · Build `quarry-many` and `quarry-many-control` for both targets. Run the GPU depth checks on both pairs. Hand `draw_pages_batch` only opaque rectangles actually drawn for the current camera.

**[Terrace · Sky Gardens](docs/WALKMESH.md)** · Run `./roina new mygarden --template terrace` to build 3D navigation from a local OBJ. Call `walkmesh` to test slope and floor selection without a renderer. Compare the east and west deliveries on both targets and rerun Crossing after changing the shared graph.

**[Crossing · River Post](docs/NAVIGATION.md)** · Create a delivery route with `./roina new myport --template crossing`. Close a bridge to reroute the courier using NavMesh and A*. Compare [simulation LOD](docs/SIMLOD.md) with `crossing-full`. Run both clients and compare route digests, arrivals, decision counts and live detours. Call `navmesh` and `simlod` from the catalog. Keep urgent events and movement independent of the camera.

**[Patrol · Lantern Market](docs/PATROL.md)** · Try `./roina new mymarket --template patrol`. The [Hi-Z pass](docs/HIZ.md) skips fully hidden couriers while the simulation keeps them moving. Agents can call `routes` and `hiz` independently. Keep visibility out of game ticks. Compare pixels, submitted triangles and route digests against the controls.

**[Frontier · Wisp Trail](docs/FRONTIER.md)** · Create a seeded world with `./roina new mytrail --template frontier --seed 731`. Try the [population call](docs/POPULATION.md) or [compare the two recordings](docs/FRONTIER-QA.md) on both targets. Keep absolute keys and seeds exact through worker and trace round trips. Test both Frontier and Probe when editing shared streaming.

Use [adaptive dispatch](docs/DISPATCH.md) to compare terrain jobs, [spatial queries](docs/SPATIAL.md) for nearby NPCs and [dynamic PBR lights](docs/LIGHTING.md) for direct light and shadows. Try `probe-adaptive`, `crowd` and `lantern` in the desktop and offline HTML packages. For headless requests use `dispatch`, `spatial` and `lighting` from the catalog. Keep rendering and grid writes on the owner thread. Run both input tapes before changing dispatch.

When editing [GPU depth](docs/GPU-HIZ.md), run tools/qa-blood-gpu-hiz.py before tools/qa-blood-gpu-hiz.mjs. A profiled pages row is a CPU reference. Validate device-written indices independently.

## Finding reusable visual effects

Run `./roina effects --ready` or `./roina effects <search words>` from the checkout. The index accepts Finnish and English terms. Use the returned **manifest** packages in game.json and **example** command for an agent call. The [effect guide](docs/EFFECTS.md) covers the 58 Spectrum slots, three Arcana shaders, scope and offline verification. Preserve the applicable [upstream notices](native/notices/) when distributing adaptations. Search for wobble to find both water fields, fireworks and snow. For rigid spheres and planes call [symplect](docs/SYMPLECT.md). For hair call [strands](docs/STRANDS.md). Test the two exported samples with node tools/qa-blood-dynamics.mjs after recording both native benchmarks. For GPU mesh changes compare CPU, native compute and WebGPU using the [same Prism replay](docs/WEBGPU.md).

## Start a session from anywhere

1. Read [HANDOFF.md](HANDOFF.md) first, then [the architecture and build notes](docs/GEN2.md). Use English for repo changes. No local chat, special editor or private assets are required.
2. Start from the latest remote `develop`, not the live site. Check `git status -sb`, `git remote -v`, `git fetch origin` and `git log -5 --oneline origin/develop`. Preserve unrelated edits. If the task is already under review, coordinate before duplicating it.
3. Use a short-lived branch from `origin/develop` named `feature/r-<number>-<topic>`. Keep one task per PR, **base develop**. Only publish when the owner has authorized it. With no write access, give the owner a patch or fork PR against develop. Never request credentials in chat.
4. The older browser lab uses Node 24 (24.14.0 tested), npm and Chromium. Use `npm ci`, `npx playwright install chromium` (Linux CI: `npx playwright install --with-deps chromium`), then `npm run verify`. Building the dual-target runtime and updating kernels require Blood 0.0.28. If the environment lacks a browser, run unit tests and build, and report browser tests as unverified, not passed.

## Make one change

- Reproduce the problem or add a failing test. Keep simulation independent of Three.js and browser APIs. No renderer object crosses a worker boundary. Retain the non-worker path and single-file offline export. Use existing module boundaries; do not introduce a framework for one feature.
- Prefer one reusable, removable feature over a game-specific core change. Document the module's inputs, lifetime, dependencies, opt-out and parity checks. Never migrate all games or update the Blood pin as a side effect.
- Test the **built** file. For shared engine changes also run `npm run qa -- --memory` and `node tools/subpath.mjs --memory`. For GPU changes run `npm run qa:gpu` on a WebGPU device. For worker performance run `npm run bench:voxel` alone. Report the backend and workload; never present a kernel benchmark as FPS.
- For streaming and scheduling changes, run `npm run bench:stream` in isolation on each side of the change, **after building**. Follow [the measurement protocol](docs/STREAMING.md). Keep a full report for each run outside Git. Record the SHA-256, adapter, route, stalls and settlement times, not just averages. Do not change scheduler defaults or suppress fallback errors merely to improve an isolated benchmark.

For the [R-003 scheduler](docs/REFILL.md) use `npm run bench:stream -- --compare-refill` and repeat with `--reverse`. This pairs controls and candidates in one HTML. Compare separate devices and browsers in separate tables. A single physical host is not sufficient to change the default.

## Parallel work

For a multi-part task, give each contributor a name, a role and a disjoint list of files. Agree on the data format, units, ownership and tests first. The [R-002 lab contract](tools/stream/README.md) is a worked example. One integrator owns shared entry points, the build, the handoff and the PR. Run isolated unit tests in parallel; serialize GPU measurements on a shared device. Include a read-only review of the integrated diff and check any failures on the actual build. Never check out a different branch in another contributor's active worktree.

## End every session

- Update [HANDOFF.md](HANDOFF.md) in the same push, **including partial work**: move finished tasks to History, identify the single next task, give acceptance checks, record date, evidence, limitations, and rollback. Preserve previous history. Update [the design notes](docs/GEN2.md) when a contract changes. Do not make up a final commit hash; use the actual preceding revision, test identifiers or a PR link.
- Run `npm run verify` and `git diff --check`. Inspect the staged diff. Never commit secrets, machine paths, generated HTML, checks, caches or compiler distributions. The small reviewed `.wasm` and its build manifest are deliberate exceptions. After committing, run `ROINA_BASE=$(git rev-parse origin/develop) node --test tests/handoff.test.js` in a POSIX shell.
- Fetch again before publishing. If develop advanced, integrate on your branch and re-test; do not rewrite shared history. Report the branch, verified remote commit, checks and next task. Until the PR merges, tell the next agent to use the PR branch if resuming *that* work.
