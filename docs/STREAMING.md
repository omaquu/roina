# R-002 · BlockCraft browser streaming

[Next task](../HANDOFF.md) · [Engine notes](GEN2.md) · [Lab interfaces](../tools/stream/README.md)

The question is how long the player waits for the next ring of terrain, and whether rendering stalls while it is being built. `bench:voxel` measures how fast Node can build batches of packets. **It cannot answer either browser question.**

## Measurements · 2026-12-30

Tested executable: `dist/index.html` SHA-256 `491af52f5d34b5ff276c00dfb00fce85792abcef121843b4135d6197d4bc39cd`. Windows x64, Ryzen 7 7800X3D, Node 24.14.0, Playwright 1.66.0. WebGL 2, voxel pipeline, 1280×720 drawing buffer, DPR 1. The input tape SHA-256 was `1f0a76fbef7eb2e1ec5cc86a1c4ce6b0d182dec72f4415f4a62f4a4da8d34061`.

### Chromium 160.0.8195.19 · RTX 4090, ANGLE D3D11

Forward and reverse orders, three warm runs in each order per mode. 24 warm traversals, 288 crossings, 40,963 measured frame intervals. Times are milliseconds. Cold lists both launches in execution order; p50/p95/p99 and set time are medians across the six warm runs. Worst and stall counts cover **all** warm frames, not medians.

| Mode | Cold set (two launches) | p50 | p95 | p99 | Worst | >33 / >50 | Set time |
|---|---:|---:|---:|---:|---:|---:|---:|
| Synchronous JS | 1153.2 / 1302.8 | 8.30 | 8.80 | 9.30 | 19.8 | 0 / 0 | 35.10 |
| Blood + JS · 1 worker | 1397.8 / 1273.1 | 8.30 | 8.75 | 8.95 | 37.7 | 1 / 0 | 75.78 |
| Blood + JS · 4 workers | 1051.6 / 1049.3 | 8.30 | 8.70 | 8.90 | 11.5 | 0 / 0 | 25.71 |
| JS · 4 workers | 1001.4 / 930.5 | 8.30 | 8.70 | 8.90 | 11.8 | 0 / 0 | 25.75 |

**What changed for a player?** The outer ring filled earlier with four workers. Typical frame spacing barely changed. The four-worker Blood and JS results are practically tied on this route. The one gap over 33 ms fell outside a crossing window. These are fresh schema 2 traces with at least 24 actual nonempty terrain submissions in every measured frame. An earlier exploratory run had two >50 ms gaps with four hybrid workers. They did not recur here; keep investigating outliers rather than promising stutter-free play.

**Where to look next.** From the entry frame to the complete draw, both four-worker paths needed three more frame intervals at every crossing, synchronous JS needed four and one hybrid worker needed nine. This fits [the dispatch loop](../src/games/block/index.js): nine missing tiles, up to two synchronous builds per draw or one job per free lane per draw. Summing missing tiles after each draw gives **180 tile-frames per route** with either four-worker path, 192 with synchronous JS and 540 with one hybrid worker. These are missing members of the full disk, not necessarily visible holes. Try giving idle lanes work between draws while bounding potential uploads.

### Firefox 162.0 · masked adapter, same computer

Forward and reverse orders, 24 warm traversals, 288 crossings, 40,931 intervals. Same units and aggregation as Chromium. The adapter string ends in “or similar”; this is a second browser, **not** evidence from a second device.

| Mode | Cold set (two launches) | p50 | p95 | p99 | Worst | >33 / >50 | Set time |
|---|---:|---:|---:|---:|---:|---:|---:|
| Synchronous JS | 1283 / 1383 | 8.00 | 9.50 | 10.50 | 47 | 3 / 0 | 36.46 |
| Blood + JS · 1 worker | 1326 / 1302 | 8.00 | 9.00 | 10.00 | 27 | 0 / 0 | 76.71 |
| Blood + JS · 4 workers | 1213 / 944 | 8.00 | 9.00 | 10.00 | 85 | 1 / 1 | 26.54 |
| JS · 4 workers | 1193 / 976 | 8.00 | 9.00 | 10.00 | 14 | 0 / 0 | 26.33 |

The Firefox timer recorded whole milliseconds here; decimals are from aggregation, not extra precision. Four hybrid workers needed three intervals on 71 of 72 crossings, four once. The full route had 180–189 missing tile-frames with four hybrid workers and 180–182 with four JS workers. Every measured frame submitted at least 24 terrain draws. Firefox warned of lazy cube-map initialization on all six faces per launch. No WebGL errors, lost contexts or failed worker lanes were observed.

### What replicated

The median of the per-run mean set times fell by about 66% in Chromium and 65% in Firefox going from one to four hybrid workers. That is a comparison of **configurations on the same build**, not a before/after speedup introduced by R-002. In both browsers, four-worker modes generally finished three frame intervals after entry. Worker deliveries were not perfectly balanced: the first available lane normally took 36 of the 108 jobs and the other three took 24 each. There was no evidence that simply replacing the JS face mask with Blood would improve frame pacing.

Across both browsers, all 48 measured traversals finished with the same edited state. Every crossing settled (576 total), with 5,184 tile replacements and 81,894 measured frame intervals. These are counts, not pooled timings. None of the five gaps over 33 ms intersected a crossing window, counting the entry frame and the settlement frame inclusively. That does not identify their cause. The aggregate spawn digest was `ec0fc1a9afbe6639cb63b0c98ae8b576d894a9bd3d03d66354ee2f4d0a0f0d6e`; after the edit and return it was `394587a236db4572e45310cac0baa29b80e877ff87a87ca04fc6cc98e01b005d`.

## Reproduction

Use Node 24, a clean checkout and a local graphics-capable machine. Close other benchmarks and GPU workloads. Do not edit the game, change the resolution or rebuild the file while a comparison is running.

```sh
npm ci
npx playwright install chromium
npm run verify
npm run bench:stream
# Optional counterbalanced repeat, same HTML, modes in reverse order:
npm run bench:stream -- --reverse
# Use the two directories printed above (same browser and build):
npm run --silent report:stream -- "checks/stream/<first>/report.json" "checks/stream/<second>/report.json"
```

The runner opens the built file with networking disabled. One browser process at a time, fresh for each mode. `--runs 5` selects five warm runs **per mode** (allowed: 3–30). `--firefox` uses the Firefox installed by `npx playwright install firefox`. `--software` requests Chromium SwiftShader and a smaller 720×450 viewport for functional diagnostics only. Do not pool results across browsers, adapters, viewport sizes, route versions or builds. Firefox may mask the actual graphics device. An unsupported renderer, fallback to sync instead of workers or a superseded crossing makes the comparison invalid, not a passing performance result.

Each benchmark writes `checks/stream/<timestamp>/report.json`, including raw frame intervals, per-crossing times and worker counters. A report is incomplete unless `passed` is true. `report:stream` recomputes the Markdown comparison from the raw runs. Replace the `<first>` and `<second>` placeholders with the actual directory names; passing one report also works. Discarding priming runs does not discard long frames in measured runs. Keep logs local. For a scheduling change, measure baseline and candidate under matching conditions, including a reverse-order pass. Generate a separate table per build, then summarize them in the handoff. A fast run with the wrong mesh is a failure. No shared CI speed threshold.

## What the route does

[corner-return-v1](../tools/stream/route.mjs) starts in the game's fixed procedural world, on the ground at `(0.5, 19, 0.5)`. The tool feeds keyboard edges, held keys and relative mouse deltas into the actual game step at 60 Hz. These are replayed inputs, not recorded human play. It never warps the timed actor or patches their inventory. The game schedules its own rendering and simulation steps.

| Tick | Event |
|---:|---|
| 5, 31 | Cross into negative terrain on both axes. |
| 44 | Use Q to spend one soil and place it at `(0,19,0)`, where four tiles meet. |
| 413 | The edited tile leaves the resident set. |
| 465 | The tile re-enters range and must be generated from the saved edit. |
| 849 | Last crossing into the spawn tile. |
| 853 | Finish standing on the new block at y=20. Stop advancing the actor; allow outstanding work to finish. |

Every crossing replaces nine of the 61 resident tiles, or 108 replacements over the 12 crossings. The visible set here means the complete streaming disk, not just the camera frustum. A separately calculated reference trace specifies the required keys and crossing ticks. In worker modes the audit counts matched replies **from each lane during the timed route**, not just workers constructed at startup. The four-worker comparison changes only the mask kernel, not the rest of the JS mesher. No mode is a full Blood implementation.

## Timing and correctness

- **Cold:** from document time origin to the first submitted game frame and to the first complete spawn draw with the pool drained. This includes page initialization, not browser process startup. A fresh process does not guarantee a cold OS or driver cache.
- **Warm:** one full priming traversal is excluded. Reset actor state, dispose resident meshes, refill spawn and verify its original digest outside timing. Reuse the same workers, WASM instances and renderer. Allow twelve complete spawn frames before sampling. Run to the final completed draw, including any last terrain drain.
- **Frames:** intervals measured with `performance.now()` at the ends of successive game frame callbacks. Nearest-rank p50, p95 and p99; count gaps strictly over 33 and 50 ms. FPS is frame count divided by elapsed time. These measure submission cadence, **not** GPU execution time, monitor scanout or input-to-photon latency. A frame cap can hide differences in spare capacity.
- **Settlement:** start at the tick that enters a new tile; stop after a draw with every expected key, no extra tile and no pending job. A subsequent crossing must not overtake it. Compute each run's mean over its crossings, then take the median across runs. Keep the largest single gap separately. Tail gaps and tile availability are different metrics.
- **Parity:** outside the timed interval, compare every typed position, normal, color, tile, UV and index buffer and its layout to independently regenerated JS packets. Check the sparse edit, revision, eviction/reload, final pose, WebGL errors, network activity and actual worker shutdown. `npm run qa:jobs` tests an injected race separately: invalidate the border of an already-dispatched tile before its exact reply arrives, observe that reply being rejected and compare the regenerated disk. This synthetic fault is not included in the benchmark.

Timing references: Hypercho [Frame pacing](https://api.hypercho.com/dictionary/games?slug=frame-pacing&format=text) and [Frame budget](https://api.hypercho.com/dictionary/games?slug=frame-budget&format=text).
