# Terrain worker scheduling · R-020

Voxel Citadel now has two builds from the same Blood client. Use `probe` for the established [streaming policy](BLOOD-STREAMING.md). Use `probe-adaptive` to bound terrain work on the thread responsible for presenting a frame. Both use the same generator, visible meshes, renderer and fixed simulation step. Only the terrain window uses this policy. The nine startup jobs still use their original transport.

## Choose a batch

```sh
python3 tools/modules.py call dispatch '{}'
python3 tools/modules.py call dispatch '{"workers":0}'
python3 tools/modules.py call dispatch '{"cell_us":30}'
```

The [pure Blood planner](../native/modules/streaming/dispatch_plan.blood) takes the missing cell count (0–9), free in-flight and upload slots (1–3), background lanes (0–3), cell build cost, dispatch cost per batch, read and upload cost per cell and an owner budget. Durations are integer microseconds. The three calls above select three workers, one local cell and three local cells respectively. The call predicts a decision without launching workers.

1. Limit the batch to free slots, missing cells and the upload allowance. The owner keeps a cheap batch local when all its cells fit.
2. Predict worker time as the number of waves times the cell cost. The dispatch and return stages happen in separate presentations, so each stage must fit the target. Include dispatch, worker time and return costs when comparing with an equal-sized local batch.
3. Require at least 12.5% predicted savings and at least as many cells as would fit locally. Test larger batches first. Otherwise take a local batch, always allowing one cell for progress. `over_budget` reports that exception. `owner_us` is the larger of the two predicted owner stages for parallel work. `worker_us` predicts worker elapsed time. The model excludes presentation latency.

## Embed and measure

Pass `StreamLimits { owner_us:600, upload_bytes:2359296 }` to [stream_step](../native/modules/streaming/pump.blood) to match the experiment. Keep these limits stable for the window's lifetime. Zero owner target selects fixed batches. Zero upload bytes removes the additional per-presentation byte cap. An explicit cap must cover at least one worst-case cell. The scheduler reserves `4 * floor(resident_bytes / 40)` bytes for each admitted cell so the nine resident slots plus one spare can always fit. This cap covers streamed vertex payloads. HUD geometry and staging memory have separate lifetimes.

The 600 µs target is soft. A single cell, startup, a slow driver or a pause flush can take longer. Outstanding jobs and upload limits remain hard. A pause can install the full allowed batch. Blood asks the host how many background workers are available. Native leaves one lane for the owner. The browser reports at most three lanes based on hardware concurrency and reports zero when workers are unavailable. With zero or one background lane, building locally wins the modeled comparison. A failed or overdue batch is handled by the existing local recovery path. Reset restores initial estimates and worker eligibility.

The [worker protocol](../native/modules/streaming/batch.blood) adds an optional duration after each complete, checksummed mesh. Each worker measures its own elapsed time. Only validated current batches train the planner. Estimates start at 400 µs per cell, 35 µs per batch, 20 µs per read and 30 µs per upload. An update weights the old value 75% and the observation 25%. The first worker submission is excluded from the dispatch estimate to limit cold-start bias. Timing changes which cells arrive together and when they appear. Simulation does not consume arrival timing.

With profiling enabled, an accepted timed batch emits a `dispatch` row before its frame. `trace_costs:1` also instruments the fixed policy for comparisons. The additional timer reads run even without trace output when either option is enabled.

| Field | Observation |
|---|---|
| `queue_us` | Time from this window revision to starting this batch. Multiple batches share the same origin. |
| `submit_us` | Owner planning and submission time for a successful worker dispatch |
| `build_us` | Sum of measured job durations. Includes checksums and, for workers, packet construction. Concurrent jobs overlap. |
| `read_us` | Owner copy, finite-value checks, packet validation and checksums |
| `publish_us` | Owner mesh installation including uploads and releases. GPU execution can continue later. |
| `bytes`, `jobs`, `workers` | Published payload, cell count and whether a worker batch was used |
| `cell_estimate_us` | Updated build estimate per cell for the next decision |

## Reproduce the comparison

```sh
./roina test probe
./roina test probe-adaptive
./roina build probe both
./roina build probe-adaptive both
python3 tools/qa-blood-dispatch.py
node tools/qa-blood-dispatch.mjs
python3 tools/qa-blood-dispatch.py --compare
```

The [native check](../tools/qa-blood-dispatch.py) uses one and four lanes. It also builds isolated copies under `checks/dispatch` with a [second input tape](../tools/qa-blood-dispatch.blood) and timing enabled on both policies. The second route opens an empty nine-cell window, crosses one boundary, stops, then reverses direction across it on 24 consecutive frames. The [offline check](../tools/qa-blood-dispatch.mjs) runs both tapes with Chromium workers enabled and blocked. A third adaptive run advertises a single logical CPU with a working Worker API and checks that no terrain batch is submitted. Final gameplay and every settled geometry digest are compared to the single-lane fixed reference. A revision overtaken before settlement is counted separately. Traces in `checks/profiles/dispatch-*.jsonl` include frame p95/p99 summaries. Settlement counts include the first requested frame. Active time sums measured presentation costs and excludes gaps between frames.

One 96-frame stress run in a shared Linux environment produced these results. Native used SDL offscreen and llvmpipe. Chromium used SwiftShader with a 400 × 240 viewport. These measurements include software rendering, cold frames and host contention. They do not predict performance on a player's device.

| Device | Fixed p95 / p99 ms | Adaptive p95 / p99 ms | Empty window frames, fixed / adaptive | One crossing frames, fixed / adaptive |
|---|---:|---:|---:|---:|
| Native, 1 lane | 61.926 / 88.715 | 42.496 / 138.882 | 4 / 10 | 1 / 3 |
| Native, 4 lanes | 69.292 / 124.832 | 38.421 / 83.446 | 7 / 7 | 2 / 3 |
| Browser, workers denied | 7.000 / 21.100 | 5.000 / 18.600 | 4 / 10 | 1 / 3 |
| Browser, workers enabled | 4.000 / 105.500 | 4.500 / 29.900 | 10 / 12 | 2 / 3 |
| Browser, 1 logical CPU | — | 6.000 / 27.600 | — / 10 | — / 3 |

All configurations settled to digest 2351347208 on the standard route and 301006960 on the stress route. Smaller local batches often delayed settlement. Repeat warm runs on target hardware and compare settlement alongside frame tails before changing the default. Returning to `probe` or `StreamLimits {}` removes adaptive scheduling and the extra timings.
