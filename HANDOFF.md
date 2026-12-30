# Roina Engine · development handoff

**Branch:** `develop` · **Checkpoint:** Generation 2 / R-001 · **Updated:** 2026-12-30

Start with [AGENTS.md](AGENTS.md). The [technical notes](docs/GEN2.md) cover the ABI, optional compiler, benchmarks and longer roadmap. The live Pages site is not this branch.

## Next task: R-002 — measure streaming in the browser

Add `npm run bench:stream` using Playwright on the built, offline BlockCraft game. Start in `tools/qa-jobs.mjs`, `src/games/block/index.js` and `engine/jobs/pool.js`. Keep this task observational: do not switch defaults yet. The Node throughput test cannot tell us whether the player sees fewer hitches.

## Acceptance

- Replay the same deterministic route across at least two chunk boundaries, with a border edit and a return trip. Wait for the same final visible chunk set, not just a timeout. Compare mesh content and final edits. Keep instrumentation behind `?qa`.
- Compare `jobs=0`, `jobs=1`, `jobs=4`, and `jobs=4&kernel=js` with the same viewport and output bytes. Separate cold startup from at least three warm runs per mode. Report frame p50/p95/p99, stalls over 33 ms, time to complete the visible set, and workers actually used. Do not gate a shared runner on speed.
- Record hardware or software adapter, browser, seed/route and HTML SHA-256. No unexpected network requests, stale overwrites or surviving workers after returning to the hub. Write machine-specific logs under ignored `checks/`; summarize results here. Run `npm run verify` and the full hub sweep. If GPU access is missing, deliver the harness and label timing conclusions pending hardware.

## Verified

Local Windows x64, Node 24.14.0, Chromium on RTX 4090, starting from `main` at `12b03ef`. No deployment.

- Blood 0.0.28: check and lint clean, native test passed. A separate 0.0.27 build of the same kernel also passed native and WASM parity and produced identical bytes. This is a two-version compatibility check, not an automatic migration service.
- Production offline smoke: all 20 hub routes, inputs, pause/restart/return and five render presets; zero page/console errors, warnings or HTTP requests. Local `/roina/` subpath passed. Tested HTML SHA-256: `d95e4cca82142a28864e80829f653f90cbf7523ae5259bab7505e6835121f9ef`.
- `npm run qa:jobs`: 52 worker meshes plus nine near tiles per initial 61-tile view; 1/4 Blood workers, 4 JS workers, forced synchronous, missing Worker and injected dispatch failure. Checked invalidation during streaming and shutdown on restart/exit.
- `npm run qa:gpu`: independent WGSL compute on NVIDIA Lovelace, 10,976 output elements, zero differences from Blood. This is a lab test, not the game's renderer.
- [Benchmark data](docs/GEN2.md): four workers improve throughput. Blood did **not** beat the four-worker JS comparison in this sample.

## Limitations

Only the voxel face mask is Blood. JS builds columns and greedy quads; Three.js still renders. The pool is bounded, not a native work-stealing scheduler. No new standalone SDK, Rapier integration, ocean renderer, automatic upgrade bot, Steam or mobile export yet. Smoke tests are not full playthroughs. CI does not establish hardware performance.

## Rollback

Open `dist/index.html?game=block&jobs=0` via a file URL for synchronous JS or use `?game=block&jobs=4&kernel=js` to keep workers without Blood execution. No save migration. To compare the original build use a separate checkout at `12b03ef`. Do not reset a shared branch.

## History

- **2026-12-30 · R-001 follow-up** — First Linux CI reached the four-worker assertion but timed out on the 52-frame single-worker case. Use a smaller software-test viewport and a functional timeout, not a speed threshold. Reproduce with `node tools/qa-jobs.mjs --software`. Require all 52 worker chunks. Pin build input line endings: clean Windows checkouts previously inserted CR bytes into HTML. No change to the runtime or R-002 priority.

- **2026-12-30 · R-001** — Introduced the pinned Blood face-mask kernel, portable JS/worker alternatives, offline inspector counters, GPU parity probe and benchmark. Fixed unchanged revisions rebuilding dirty geometry each frame (`slice(-0)`). Next: R-002. Branch automation and handoff rules live in [AGENTS.md](AGENTS.md).
