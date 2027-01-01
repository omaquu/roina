# Blood frame profiler and replay

The [Blood runtime](../native/engine/runtime.blood) can time any of the four [test clients](BLOOD.md#test-clients). Timing is off by default. Choose a build from a single commit. For an automated comparison keep the machine, renderer, driver, drawable size, power settings and build options fixed. Record these alongside each trace.

## Run a measurement

**Offline HTML** — open sand.html, then press Escape. Select **Profile live**, play and press Escape again to **Save trace**. Choose **Run benchmark** for a short repeatable run. Save the resulting roina-profile.jsonl before restarting. The same controls work with the other three HTML files. Direct links use `?profile`, `?benchmark` or `?replay`. The browser keeps startup plus the newest rows, up to 602 rows total, also available via `window.roinaProfile.rows`. A restart starts a new trace.

**Native** — run from an extracted client directory. On Windows use Roina.exe in place of ./Roina. These examples use a POSIX shell.

```sh
./Roina --profile > live.jsonl
BLOOD_THREADS=1 ./Roina --benchmark > serial.jsonl
BLOOD_THREADS=4 ./Roina --benchmark > pool.jsonl
BLOOD_THREADS=4 ./Roina --replay > control.jsonl
```

On Windows, run `Roina.exe --benchmark > trace.jsonl` in Command Prompt. Set `BLOOD_THREADS` in the process environment before launch to choose the pool width. A normal launch needs no flags. The profiler uses stdout for JSON Lines.

In **live mode** the optional [Blood HUD](../native/modules/hud/profile_view.blood) shows CPU times in microseconds, recent frame history against the 60 Hz budget, the latest GPU sample or N/A and the most recent accepted job batch. It refreshes every 12 frames when space allows. It uses mesh 255 and its rendering costs count towards the measurements. Omitting the hud module retains the trace.

**Benchmark** and **replay** run the same [logical action recording](../native/engine/profiler.blood) through ordinary edge handling. There are 96 presented frames, 90 simulation ticks at 60 Hz, a view change and a final pause to settle pending terrain. Benchmark includes timing and omits the profiler HUD. Replay writes only the final result. Compare ticks, metric, paused and view first. Compare geometry separately because a gameplay metric cannot detect a bad upload. This short recording is a correctness and regression tool. Repeat longer runs on the target hardware before making performance claims.

## Read the trace

Times ending in `_us` are integer microseconds. Browser clock precision may produce short intervals of zero. Durations overlap.

| Row or field | Interpretation |
|---|---|
| startup | Frame 0. Device opening and scene setup plus browser job preparation (`prepare_us`). Excludes executable loading and browser WASM compilation. |
| frame | Increasing ID across scene resets. `interval_us` is the supplied wall interval. Replay advances at a fixed step regardless of the interval. |
| total_us | CPU wall time for the frame through presentation and counter collection. Excludes trace formatting and writing. Native swap may wait for sync. Browser presentation can return before display. |
| steps, ticks, tick_us | Number of fixed updates in this frame, cumulative simulation ticks since reset and time in simulation including mixing. A frame can run 0–15 updates. |
| draw_us, present_us | Scene work including any synchronous meshing, uploads and command submission, followed by time spent presenting. |
| upload_bytes, upload_us, draws | Successful vertex buffer uploads, CPU time spent uploading and draw call count. |
| gpu_timer, gpu_us, gpu_frame | Timer support and an asynchronous result for an **earlier** frame. Pair by gpu_frame. Both result fields are null when unavailable, pending or invalid. |
| backend, jobs | Accepted CPU work for this sample. `none`, `serial`, `pool`, `web` or `async`. Sand builds one full mesh serially or eight bands in parallel. Probe builds the nine landmark pieces during startup and streams groups of up to three cells during play. |
| pool_width, lanes | Blood pool capacity and useful lane capacity for the batch. Each WASM instance has one lane. Browser workers are counted separately in lanes. Use OS tracing to check actual thread usage. |
| jobs_us, dispatch_us | Scoped native and local jobs include execution through the ordered join. The scoped pool cannot report dispatch separately. Desktop `async` measures from request until the owner reads and checks a completed batch, including polling delay. It reports dispatch separately and can span frames. Web jobs measure submission to final response and report dispatch separately. They can span frames and exceed total_us. |
| buffered_bytes | Accepted result payload for the batch. Excludes snapshots, temporary allocations, rejected work and graphics memory. |
| summary | Up to 120 frames ending at `end`. Nearest-rank p50, p95 and p99 of total_us exclude startup. The first window includes startup payload in peak_buffered_bytes, the largest single accepted batch. A partial window flushes on normal exit. |
| result | Final simulation state for replay or benchmark. Streaming adds terrain_missing and terrain_digest for comparison after settlement. |

### Atlas geometry

Each `geometry` row records the terrain selection before optional occlusion. The `draws` field counts logical patches. The enclosing frame counts actual API calls including feedback. A streamed build records `target` for the fully resident logical selection, `selection` for the resident selection in logical ID order, and `settled` when the two checksums match. Compare a moving route with `atlas-static` at the same frame. Asynchronous loads can leave some frames at lower detail.

[Ridge Pass](ATLAS.md#ridge-pass) also emits one `occlusion` row per frame. Use `frame` to join rows. The `ids` array is the ready cut and `hidden` lists the removed logical IDs. `before`, `after` and `culled` count patches. `triangles_before` and `triangles_after` count triangles per terrain pass. `enabled` is 1 for full and adaptive, 0 for the frustum-only build. `bytes` counts the extra baked height data, excluding code, temporary storage and diagnostic strings. The `svt.patches` field matches `after`. With multi-draw, removing ranges can reduce triangles without changing the enclosing frame's call count. A pending feedback read can skip the second pass.

Use the following fields to diagnose [adaptive occlusion](ATLAS.md#adaptive-occlusion).

| Field | Meaning |
|---|---|
| `mode` | 0 frustum only, 1 full per-patch tests, 2 adaptive |
| `reason` | 0 normal processing, 1 high eye, 2 temporary bypass, 3 disabled or invalid input |
| `tests`, `reused`, `skipped` | Fresh tests, exact cache hits and untested patches kept visible. Their sum equals `before`. |
| `deferred` | Previously hidden sibling groups moved behind another group in the demand list. A priority change need not result in a new read. |
| `cpu_us` | Wall time in microseconds around the mask calculation, including policy and lookup. Excludes ordering, string formatting and draw calls. Already included in `draw_us`. |

Use repeated runs to compare the sum of `cpu_us` over a route. Browser timestamps can be coarser than an individual test. A zero can indicate rounding. Clocks are sampled only when profiling is active.

`wanted` counts priority groups after the slot limit. `pending` counts live tickets. `age` is the maximum frame age since submission among pending and completed reads in this frame. `uploads`, `bytes`, `evicted`, `stale` and `errors` are per-frame counters. A failed replacement can evict a slot without uploading usable data. `resident_bytes` counts valid terrain payload and `allocated_bytes` includes unused slots. See the [memory breakdown](ATLAS.md#geometry-pages).

### Optional stream record

The [stream window](BLOOD-STREAMING.md) adds a nested `stream` object to each Probe frame. `x` and `z` are the requested center in world cells. `revision` advances on a center change. `missing` counts absent target cells, including work in flight. `inflight` counts outstanding jobs after this frame. `queue_us` is elapsed time from the current revision request to submission of this batch or local processing. Other frames report zero. `uploads`, `evicted` and `stale` count installations, replacements and superseded results discarded this frame. `budget` limits terrain uploads per frame. `fallback` is one when a multi-cell batch was built locally. `resident_bytes` is current streamed vertex payload. `digest` covers geometry and cell positions in stable slot order. Compare it only at the same settled center.

Both graphics backends cap outstanding measurements at four. [Desktop](../native/platform/host.c) uses pairs of GL timestamps. [WebGL](../native/platform/web.js) checks EXT_disjoint_timer_query_webgl2 and rejects disjoint measurements. Read only completed queries. A missed measurement leaves a gap. The range begins with rendering and ends before swap. Escaping or losing the context can discard pending measurements.

## Repeat the checks

After building all four clients as described in [the export guide](BLOOD.md#evidence-and-regression-checks), use the commands below. Native graphics checks need a display or Xvfb with GL support. The [workflow](../.github/workflows/blood.yml) also runs the desktop timer test and stores JSONL traces and a live screenshot in roina-profiles.

```sh
python3 tools/qa-terrain.py
python3 tools/qa-profile.py
node tools/qa-blood-live.mjs
node tools/qa-profile-web.mjs
node tools/qa-profile-browser.mjs
```

The Linux terrain check compares full vertex bytes at four simulated times and records thread IDs. The browser checks exercise successful workers, rejected and stale batches, a stalled worker, reset, pause, context loss and cleanup. The timer test uses controlled delayed and disjoint results so it runs even when the real browser lacks timer support.
