# Streaming terrain in Blood

Voxel Citadel exercises a [reusable 3×3 window](../native/modules/streaming/window.blood) on both export targets. The original nine-part citadel remains one fixed landmark at the origin. A separate set of nine moving cells contains [procedural gardens](../native/samples/probe/gardens.blood). The first frame displays the landmark. Subsequent frames populate the window, then reuse geometry as the camera travels.

For 64-bit world keys and moving NPCs use [Frontier](FRONTIER.md#streaming-contract). It adds an optional region prefix and primes the centre cell on startup. The following instructions cover Probe and its original unprefixed messages.

## Try it

Open probe.html offline or run the packaged Probe executable. W and S travel two metres per active tick. A and D orbit. C cycles between the Z route, the overhead X route and a closer Z route. The top right display shows the requested cell, travel axis and loaded count. Cross a boundary, turn back, or pause and resume. R returns to the origin and clears the old window. Escape exits.

Run `./Roina --benchmark` or select **Run benchmark** from the HTML exit screen to reproduce the same route. See [the profiler](PROFILER.md) for recording and trace export. The last row contains terrain_digest and terrain_missing as well as gameplay state. The trace reports submitted geometry and residency separately from the visible subset selected by frustum culling.

## Call the planner without a game

```sh
python3 tools/modules.py call stream '{"previous_x":0,"previous_z":0,"x":1,"z":0,"uploads":2}'
```

The call assumes the previous 3×3 neighbourhood is fully resident. A one-cell horizontal move keeps six cells. With two uploads available, the first batch contains two of the three missing cells. The returned minimum_frames counts only frames installing batches. Dispatch, waiting and rendering can require additional frames. This call plans work without creating workers, geometry or a graphics context.

## Integrate another client

1. Select the jobs and streaming modules in an API 2 descriptor. Include a default-initialized `window: StreamWindow = StreamWindow {}` in the flat Scene. Reserve ten consecutive mesh IDs within 0–254. Use one window per transport.
2. Supply a pure function from `[i32;2]` to `Vec<f32>`. Inputs are signed cell coordinates, each in −2048…2048. Emit local-space triangles in the [renderer format](BLOOD.md#add-a-sample-or-reusable-module). Return complete, finite, nonempty geometry within the per-cell limit. The generator must be deterministic and independent of the scene and devices.
3. Delegate the desktop `roina_stream_job` and browser `roina_live_job` exports to `stream_result` with the same builder. Follow [the Probe hooks](../native/samples/probe/probe.blood). A client with a separate live job type must multiplex the single transport explicitly.
4. Call `stream_step` once before rendering with the window, limits, requested center in −2047…2047, pause status, profiler Work and builder. Keep the limits fixed for the lifetime of a window. Call `stream_draw` with the cell spacing and a bounding radius covering the local mesh. Probe uses 40 m and 36 m. Simulation reads the resolved view from action word 10. The original ten words keep their order.
5. To opt out, remove the streaming hooks, state, draw calls and manifest entry. The packager links the native SDL worker transport only for clients selecting streaming. Sand continues to use its existing job path.

## Limits and ownership

| StreamLimits field | Default | Effect |
|---|---:|---|
| first_mesh | 3 | Nine resident slots plus one temporary replacement, IDs 3–12 |
| max_inflight | 3 | One batch at a time, 1–3 cells per batch |
| uploads | 3 | At most 1–3 terrain uploads per frame, independent of HUD uploads |
| resident_bytes | 7,864,320 | Upper bound on live terrain vertex payload including the spare, 786,432 bytes per cell by default |
| wait_frames | 8 | Switch to local generation if a batch remains unfinished for this many polls |

[Blood](../native/modules/streaming/pump.blood) requests the center first, then edges and corners. A one-cell batch always runs inline. At one native lane the owner handles all work. At higher widths up to three SDL workers run Blood callbacks on a shared immutable copy, leaving the owner to render. Their lifetime is independent of the scoped startup pool. HTML uses up to three workers with private WASM instances. These are size and concurrency limits. A device can still take more than one frame budget to generate or upload a batch.

A changed center advances the revision and rebuilds the request list from resident cells. Old meshes keep their world positions. A late revision is discarded. Every [packet](../native/modules/streaming/batch.blood) includes the cell key, length and a 32-bit check of its float words. Validate the entire batch before installing the first cell. Upload into the spare before deleting the displaced vertex buffer and array. The freed slot becomes the new spare. Reset cancels outstanding work and releases all ten slots. Closing the host releases the workers and graphics context.

Unavailable or invalid worker results use local generation. A forced pause can finish a batch locally while retaining future worker use. An ordinary timeout selects local work until reset. An overdue native callback can finish in the background. Reset and exit join the native threads. The resident limit covers the streamed GPU vertex payload. The landmark, sky, HUD, driver allocations, snapshots, worker output and temporary CPU memory are separate.

## Verify the built files

Run [the build checks](BLOOD.md#evidence-and-regression-checks) and [profiler checks](PROFILER.md#repeat-the-checks). The workflow adds [device tests](../tools/qa-stream-host.c) for worker ownership and cancellation. The [browser test](../tools/qa-stream-blood.mjs) drives reversals, stalled and reordered responses, abrupt travel, pause, reset, exit and WebGL loss. It checks actual buffer deletion and compares all nine settled WebGL buffers with workers denied. The final comparison reads traces from the same build.

```sh
node tools/qa-stream-blood.mjs
python3 tools/qa-profile.py --compare-stream
```

The original [BlockCraft streaming experiment](STREAMING.md) targets the earlier JavaScript browser lab. Its route, scheduler and performance data are separate.
