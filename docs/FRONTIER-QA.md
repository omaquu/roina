# Frontier replay and residency checks

Run the checks from the repository root with the [Blood build tools](BLOOD.md#build-from-source) and Playwright Chromium installed. Use one graphics workload at a time for comparable timings. The native runner chooses SDL offscreen when no X11 or Wayland display is available. Linux CI runs it under Xvfb.

```sh
./roina test frontier
./roina test frontier-adaptive
./roina build frontier both
./roina build frontier-adaptive both
python3 tools/qa-blood-frontier.py
node tools/qa-blood-frontier.mjs
python3 tools/qa-blood-frontier.py --compare
```

The [native runner](../tools/qa-blood-frontier.py) replays each game with one and four lanes. The [browser runner](../tools/qa-blood-frontier.mjs) opens the HTML files offline in Chromium with the Worker API enabled and denied. Both exercise fixed and adaptive dispatch with two recordings, for a total of 16 traces. Each trace records 96 presentations. A separate four-lane adaptive run checks that disabling the profiler preserves the final result.

## Travel and return

The standard run uses the installed game and its normal recording. For the [second recording](../tools/qa-blood-frontier.blood), the native runner compiles temporary copies of each build under `checks/frontier/`. Only the logical input tape changes. Neither test writes game state, generated geometry or worker results.

| Stress frames, inclusive | Input and observation |
|---|---|
| 1–20 | Start at cell (0, 0), collect a nearby wisp and let the initial window settle. |
| 21–40 | Press A+D once to travel to (9007199254740993, −9007199254740995), 50 mm from a corner, then wait. |
| 41–64 | Alternate W+A and S+D each tick to cross both cell edges and immediately return. |
| 65–96 | Release movement, press A+D on frame 66 to return home, wait for the nine cells to repopulate and pause on frame 96. |

Both remote cell indices exceed the range of consecutive integers exactly representable in a JavaScript Number. The trace encodes the seed and absolute signed cell indices as decimal strings and local coordinates as integer millimetres. The comparison validates every crossing, the original terrain digest after return and the surviving collection edits. With seed 731 the first pickup leaves 143 active wisps at home. The remote window starts with all 144 and the return restores 143. The comparison checks all 96 population digests, active counts, saved counts, query hits, candidates tested and nearest IDs against the one-lane fixed run.

## Timing and memory

Inspect `checks/profiles/frontier-*.jsonl`. A `frontier` row describes the population snapshot and visible count, retained tiles, ready tiles and peak terrain bytes. The paired `frame` row reports simulation and presentation times, resident bytes, queue time, jobs in flight, accepted uploads, evictions, stale jobs and the terrain digest. See [dispatch measurements](DISPATCH.md) for per-batch timings.

A window settles on the first frame with no missing cells and no outstanding jobs. The comparison prints pairs of start frame and presentations until settlement, counting the first request. Rapidly superseded windows can disappear before settling. Every completed window must agree with the fixed reference at that location.

The frame p95 and p99 use the nearest rank of the 96 measured calls, including cold frames. The interval p95 and p99 cover the 95 gaps between frames. In a browser the time spent inside a call can be much shorter than the gap between animation callbacks. Use those gaps to assess frame pacing and compare like devices and resolutions.

Fixed parallel runs must install real worker results. The adaptive planner can keep a whole run on the owner when even a two-cell return would exceed its 600 µs target. Check the worker install count before attributing any change in frame times to background workers.

The per-frame checks limit active wisps to 144, queued jobs and uploads to three, terrain meshes to nine plus one temporary replacement, and vertex payloads to 720,000 bytes per terrain mesh. These numbers exclude other scene geometry, lower detail fallback meshes, browser worker heaps and driver allocations.

## Stale work and actual buffers

A separate profiled browser run advances the normal frame callback only after real worker replies arrive. At the distant corner it requests a diagonal move and reverses direction before the owner can publish those meshes. Three obsolete replies must be discarded with zero uploads. Reading the nine WebGL buffers before and after the reversal verifies unchanged bytes even for meshes outside the camera. Returning home must reproduce all nine original buffer contents.

The same run observes draw calls for visible wisps and checks that the temporary floor appears only while cells are missing. P must freeze simulation, C must change the camera matrix while paused, and R must clear edits and reproduce the first pickup. A separate unprofiled run captures `checks/frontier.png` on frame 15 with workers unavailable.
