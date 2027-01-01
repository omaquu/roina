# Frontier · Wisp Trail

Try [Outposts](PARTITION.md) to add simulation cells with separate activation, preload and retention distances to this world. The terrain and wisp budgets stay the same.

Frontier is a [Blood sample](../native/samples/frontier/) that uses two optional engine modules. [Region](../native/modules/region/region.blood) streams seeded terrain over signed world coordinates. [Population](POPULATION.md) indexes moving occupants and remembers which ones the player collected during this run. Both clients use the same generator, input, lighting, draw selection and game rules.

## Play or create a game

Open `frontier.html` offline or launch the desktop executable in the `frontier` folder. For an editable project, start at the repository root with the [SDK tools](GAME-SDK.md).

```sh
./roina new mytrail --template frontier --seed 731
./roina test mytrail
./roina build mytrail both
./roina run mytrail
```

The editable sources live in `native/samples/mytrail/`. Set `world_seed` in its manifest to an integer from 0 to 18446744073709551615. The build writes the seed into the Blood package without passing it through browser floating-point arithmetic. The project includes the fixed dispatch policy. To compare the built-in experiment, build `frontier-adaptive` from the same sample.

| Input | Effect |
|---|---|
| WASD | Walk across cells. Pick up the nearest wisp within 2.2 m once per tick. |
| A+D together | Travel to a distant corner beyond 2⁵³ cells. Release and repeat to return home. |
| C | Cycle between trail, overhead and close cameras. |
| P | Pause movement. Queued terrain can finish while paused. |
| R | Reset the world, camera and session journal. |

The nine squares beside the title show which high detail meshes are available. The amber square marks the centre cell. When the journal reaches 512 entries, another pickup displays **JOURNAL FULL** and leaves that wisp in place. The journal lives in the running scene. Closing or resetting the game clears it. Terrain editing and disk saves are outside this sample.

## Use the modules

- Include `world`, `jobs`, `streaming` and `region` in the manifest for geometry. Store a flat `Region` in the scene. The owner calls `region_step` once per presentation with a constant slot range, seed, centre key and a pure mesh builder. Use `region_result` with that builder for both worker exports in [trail.blood](../native/samples/frontier/trail.blood).
- Keep coordinates as `world.Position` with integer millimetres in a 32 m cell. The centre range is ±72,057,594,037,927,934 cells on each axis, leaving room for neighbours. Subtract keys before converting a local difference to a float. Use `world.translate` and check the new centre as shown in the sample.
- Draw only current `region_mesh` results for offsets −1 through 1 on each axis. A missing result is −1. [Ground](../native/samples/frontier/ground.blood) fills gaps with a temporary mesh and matches resident borders at one-metre intervals. [Landscape](../native/samples/frontier/landscape.blood) shares edge heights, normals and colours. Actors use the same triangle planes as the detailed terrain.
- Include `world`, `spatial` and `population` for moving inhabitants. At each simulation tick call `population.sync` then `population.collect`. Use `spatial.radius` on the owner for proximity. The sample selects a 21 m radius, checks residency and then uses the camera frustum. The fixed tick determines pickups regardless of rendering latency. The [population agent call](POPULATION.md#query-from-an-agent) works without a GPU.
- The example adds `hud`, `pbr` and `lighting`. Use [view.blood](../native/samples/frontier/view.blood) for the lantern light, analytic shadow and draw queue. The base engine, Probe and other games run without either new module.

## Streaming contract

The window covers 96 × 96 m. At a single axial boundary six of nine cells can stay resident. The owner shifts the transport origin by multiples of three to preserve slot identity. A seed change or origin shift also changes the revision, including a teleport with the same local coordinates. Obsolete meshes can stay allocated until replaced. They cannot be selected as current terrain.

Each asynchronous snapshot prefixes the usual local coordinate pairs with twelve unsigned 16-bit words carried in i32 slots. These encode the seed and two biased, aligned origins in low-word-first order. The reply repeats the prefix exactly in f32. The owner validates the pending revision, full prefix, cell order, lengths and mesh checksums before publishing any member of a batch. Unstamped [Probe](BLOOD-STREAMING.md) messages keep their existing format.

The first presentation builds one centre cell locally. Subsequent batches admit at most three jobs and 2,160,000 vertex bytes per presentation. Mesh slots 10–19 hold nine cells and one temporary replacement, capped at 7,200,000 bytes including the replacement. The trace reports this high-water mark separately from live resident bytes. The sample also uses slots 0–4 for the sky, character, wisp, temporary ground (at most 190,080 vertex bytes) and HUD. These caps exclude CPU scratch buffers, worker heaps, other geometry and driver overhead.

The [adaptive variant](DISPATCH.md) targets 600 µs of owner work. It may keep the batch local when publishing worker results is expensive. The target is soft. Keep fixed dispatch as the control and [run both recordings](FRONTIER-QA.md) before comparing policies. Compare frame times and presentation intervals separately.
