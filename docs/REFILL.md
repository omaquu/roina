# R-003 · bounded terrain refills

[Handoff](../HANDOFF.md) · [Baseline and input tape](STREAMING.md) · [Scheduler](../engine/jobs/refill.js) · [BlockCraft adapter](../src/games/block/jobs.js)

## Why it exists

Nine distant tiles normally enter BlockCraft's 61-tile disk at a boundary. With four idle workers the standard policy admits four requests during a draw, waits for the next draw to submit four more, then repeats for the last request. A quick reply still leaves a lane unused until the next draw. This experiment changes **when** queued work starts, not how the terrain looks, how many threads the machine owns or which data the simulation trusts.

## Try it locally

After `npm ci`, `npx playwright install chromium` and `npm run verify`, append a query to the **built** file URL. The backquote key opens the inspector. Use `draw` as the control; `refill` names the experiment and `sync` means there are no workers.

| Query | Path |
|---|---|
| `?game=block&jobs=4` | Standard draw-only policy, four hybrid workers |
| `?game=block&jobs=4&refill=1` | Same workers and mask, bounded refill |
| `?game=block&jobs=1&refill=1` | Single-worker refill comparison |
| `?game=block&jobs=4&kernel=js&refill=1` | Same policy with fully JS workers |
| `?game=block&jobs=0` | Synchronous JS; `refill=1` has no effect |

**Rollback:** remove `refill=1` and reload. The experiment is off by default. No migration, repository settings, special headers, network service or compiler are needed. Do not promote the experiment without a second physical device.

## Module boundary

The host owns the pool, scene, revision and tile ordering. `BoundedRefill.frame(entries)` borrows the current distance-sorted list of missing keys until the next draw. A completion calls `complete(job, packet)` after `JobPool` has freed the lane. The host checks a response before attachment. The scheduler checks `needed` again and calls `payload` at the point of submission, so it never captures a full edit history. Pending keys do not use a second lane. The most recent frame replaces any unsent list. Exiting a game closes the controller and then the pool. A worker fault leaves the existing synchronous path to fill the gaps.

The credit limit is twice the worker count (at most 16), including jobs still in flight when the new draw begins. Every assignment costs one credit. An early reply does **not** give that credit back. The limit bounds potential worker geometry attachments between draws, not GPU time or bytes. Already-resident edits and the near synchronous tiles are separate. No completed mesh backlog, additional timer, shared-memory requirement or change to the worker binary.

## Reproduction

```sh
npm run verify
npm run qa -- --memory
node tools/subpath.mjs --memory
npm run bench:voxel
npm run bench:stream -- --compare-refill
npm run bench:stream -- --compare-refill --reverse
npm run --silent report:stream -- checks/stream/<first>/report.json checks/stream/<reverse>/report.json
```

Run the performance commands alone, no other browser or GPU tests. Replace angle-bracketed directory names with the printed values. Repeat with `--firefox` after `npx playwright install firefox`, reporting each browser separately. For a second device keep the release HTML hash, browser version, viewport, tape, mode order, per-run reports and CPU/adapter labels. Produce another table, never pool machines. A software smoke result is not a hardware timing.

## Reading schema 3

The offline benchmark uses the [same fixed-input route](STREAMING.md#what-the-route-does) for the controls and the three adjacent candidates. With no `--compare-refill`, only the four controls run. The formatter accepts R-002 schema 2 reports separately, never pooled with schema 3.

- **Span:** settlement frame minus entry frame. Take the median within each traversal, then the median across traversals. **Incomplete frames:** count draws lacking a required tile. **Missing tile-frames:** sum how many are absent across those draws. These are residency metrics, not screen-space holes.
- **Empty-pool wait:** sum the intervals from the return of a worker message handler leaving no jobs and an incomplete disk to the start of the next successful submit. Only count these inside a crossing. This is a subset of settlement, not CPU utilization, not kernel time and not additive to latency. Synchronous JS has no pool to wait for.
- **Sends from replies:** measured at actual successful submissions inside the worker event handler, checked against scheduler deltas. **Credit peak:** largest charged slot count seen by each warmed controller, including setup. It must not exceed the limit. The benchmark fails if the candidate is only a different label.
- **Correctness first:** no stale or lost reply on the clean tape. Match the JS mesh, edited seam, cold and post-reset spawn, transmitted kernel, visible scene and real draw submission. Separately, `qa:jobs` forces an in-flight border edit and tests restart, exit with outstanding requests, unsupported workers and malformed replies. That injected race is not timed.

## Measurements · 2026-12-30

Windows x64, Ryzen 7 7800X3D, Node 24.14.0, offline at 1280 × 720, `corner-return-v1`, HTML SHA-256 `101785ab13277f2cf7dcb8ad0e06c87398ccf4dba6dfc47389724df05ef9eebe`. One priming traversal per fresh session is excluded. Each row represents **six warm traversals** (three per order). Settle = median of per-traversal mean time in ms to the first submitted draw with the correct complete set. Column `gaps` gives total counts over 33 / 50 ms. Worst is a single gap. P95 and p99 are medians of warm-route percentiles. Keep cold values out of these columns.

### Chromium 160.0.8195.19 · RTX 4090, ANGLE D3D11

| Policy | Settle ms | Span | Incomplete frames | Missing tile-frames | Empty ms | p95 / p99 ms | Gaps >33 / >50 | Worst ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| JS sync | 35.30 | 4 | 48 | 192 | — | 8.95 / 9.85 | 0 / 0 | 21.90 |
| Blood ×1 draw | 76.05 | 9 | 108 | 540 | 647.40 | 8.95 / 9.40 | 0 / 0 | 21.80 |
| Blood ×1 refill | 42.63 | 5 | 60 | 300 | 274.40 | 8.95 / 9.45 | 2 / 1 | 82.70 |
| Blood ×4 draw | 26.02 | 3 | 36 | 180 | 146.10 | 8.95 / 9.55 | 3 / 0 | 36.20 |
| Blood ×4 refill | 17.72 | 2 | 24 | 120 | 59.30 | 8.90 / 9.25 | 0 / 0 | 13.10 |
| JS ×4 draw | 25.97 | 3 | 36 | 180 | 136.70 | 9.10 / 9.60 | 2 / 2 | 102.90 |
| JS ×4 refill | 17.71 | 2 | 24 | 120 | 52.35 | 8.95 / 9.50 | 3 / 1 | 54.90 |

The four-lane Blood candidate settled in two frames on all 72 crossings. Settlement fell by 31.89% from the paired control. JS improved by 31.80%. Median frame spacing was 8.30 ms across all seven paths. The change is **earlier job admission**, not a demonstrated FPS gain or a faster language. Cold complete-set times were 1,232.30 / 1,018.90 ms on Blood ×4 draw and 1,026.60 / 1,132.00 ms on refill, so there is no consistent startup win.

### Firefox 162.0 · masked adapter, same computer

| Policy | Settle ms | Span | Incomplete frames | Missing tile-frames | Empty ms | p95 / p99 ms | Gaps >33 / >50 | Worst ms |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| JS sync | 40.96 | 4 | 48 | 192 | — | 12.50 / 24.00 | 75 / 34 | 170.00 |
| Blood ×1 draw | 77.29 | 9 | 108 | 540 | 566.50 | 10.00 / 11.00 | 44 / 22 | 180.00 |
| Blood ×1 refill | 43.50 | 5 | 60 | 304 | 214.00 | 9.50 / 10.00 | 0 / 0 | 33.00 |
| Blood ×4 draw | 26.29 | 3 | 36 | 180 | 115.50 | 9.00 / 10.00 | 2 / 1 | 124.00 |
| Blood ×4 refill | 18.25 | 2 | 24 | 131.5 | 24.00 | 9.00 / 10.00 | 31 / 9 | 119.00 |
| JS ×4 draw | 26.63 | 3 | 36 | 180 | 112.00 | 9.00 / 10.00 | 1 / 1 | 127.00 |
| JS ×4 refill | 18.71 | 2 | 24.5 | 132 | 30.50 | 9.00 / 10.00 | 15 / 8 | 222.00 |

The four-lane Blood median improved by 30.59%. Only 67 of 72 crossings settled in two frames. Two reverse-order runs had p99s of 39 and 28 ms, with 27 and 26 incomplete frames respectively. Four other runs had 24. Only two of 31 gaps over 33 ms were in crossing windows (counting the entry and settle draws). Unrelated modes had bursts as well. This does **not** isolate the cause, and the medians alone would hide the issue. Cold Blood ×4 draw: 1,118 / 1,108 ms. Refill: 998 / 1,010 ms. The masked adapter string is not a second hardware result.

### Decision

**Keep the control as default.** Across both browsers the first pair of orders per browser covered 84 warm routes, 1,008 crossings, 9,072 replacement tiles and 141,571 draw intervals. Clean routes had no stale or lost worker jobs and no surviving workers after hub return. The cold disk and edited disk each had one consistent digest across all modes. Refills were real (peak charged credits two / eight with one / four lanes). The latency hypothesis held for these medians; the every-route target of at most 24 incomplete frames did not hold on Firefox. Repeat on another physical device and inspect individual stall runs before considering a rollout. The [R-002 results](STREAMING.md) come from a different HTML and must not be pooled with this comparison.
