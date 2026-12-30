# Roina Engine · development handoff

**Branch:** `develop` · **Checkpoint:** Generation 2 / R-004 · **Updated:** 2026-12-30

Start with [AGENTS.md](AGENTS.md). The [technical notes](docs/GEN2.md) cover the ABI, optional compiler, benchmarks and longer roadmap. The live Pages site is not this branch.

The user wants the 20 prototypes to be **playable engine tests**, not 20 unrelated content projects. Each should explain one distinct capability, let the player try it and show the actual result. Keep the existing rules. The next steps in [the roadmap](docs/GEN2.md) pair the scheduler work with a real Blood visibility kernel and reusable game probes.

## Next task: R-005 — turn the 20 prototypes into playable engine tests

Read `src/catalog.js`, `src/core/CoreEngine.js`, `src/core/Input.js` and the real game adapters. Give each existing portal its own feature, short controls and visible evidence. Do not fork the rules into scripted mock-ups. Add a reusable, opt-out Blood frame-interval analyzer, not a second render loop. The deep measurement tools must still be able to run without the test bar.

## Acceptance

- All 20 games: explain the tested feature in Finnish and English before launching and while playing. Show results from the real simulation in both manual play and repeatable fixed-tick examples. Include positive and negative tests; idling or pressing the right button without an outcome must not pass.
- Run all examples in one session, one game at a time. Support cancellation, restart, resume, replay and a local machine-readable report. Verify projection when the test viewport changes. Verify game disposal, worker shutdown, a JS-only run, blocked WASM and the original full-size game viewport with the lab disabled. No native pointer lock in automation.
- Require a pinned Blood source, manifest, native tests and actual WASM vs JS parity for the interval meter. Clearly identify scope and actual backend. Verify with `npm run verify`, a full offline example tour, `npm run qa -- --memory`, `node tools/subpath.mjs --memory` and the GPU probe. Keep the scheduler opt-in. No deployment.

## Verified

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

Blood computes the voxel face mask and the sight grid. The grid models radius, not walls or raycast occlusion. JS builds columns and greedy quads; Three.js still renders. The pool is bounded, not a native work-stealing scheduler. No standalone SDK, Rapier integration, ocean renderer, automatic upgrade bot, Steam or mobile export yet. Smoke tests are not full playthroughs. CI does not establish hardware performance.

## Rollback

Use `?game=iron&kernel=js` for JS sight. Use `?game=block&jobs=0` for synchronous terrain or `?game=block&jobs=4&kernel=js` for JS workers. Remove `refill=1` for the standard scheduler. No save migration. To reproduce R-003, use a separate checkout at `7a26bbc` and rebuild. `12b03ef` is the older, pre-Blood hub. Do not reset a shared branch.

## History

- **2026-12-30 · R-004** — Portable Blood visibility in Iron Dominion, JS fallback, native replay, fog shader readback and terminal-state fixes. Next: R-005, the interactive engine lab.

- **2026-12-30 · R-003** — Opt-in completion-driven refills, an unchanged draw-only control, paired reports, credit and stale-reply checks. Next: R-004, a reusable Blood grid in Iron Dominion.

- **2026-12-30 · R-002** — Browser comparison, replay tape, geometry oracle, worker accounting and failure handling. Next: R-003, test dispatch timing before changing defaults.

- **2026-12-30 · R-001 follow-up** — First Linux CI reached the four-worker assertion but timed out on the 52-frame single-worker case. Use a smaller software-test viewport and a functional timeout, not a speed threshold. Reproduce with `node tools/qa-jobs.mjs --software`. Require all 52 worker chunks. Pin build input line endings: clean Windows checkouts previously inserted CR bytes into HTML. No change to the runtime or R-002 priority.

- **2026-12-30 · R-001** — Introduced the pinned Blood face-mask kernel, portable JS/worker alternatives, offline inspector counters, GPU parity probe and benchmark. Fixed unchanged revisions rebuilding dirty geometry each frame (`slice(-0)`). Next: R-002. Branch automation and handoff rules live in [AGENTS.md](AGENTS.md).
