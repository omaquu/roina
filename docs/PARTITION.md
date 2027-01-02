# R-043 · World partition

Frontier now has an optional simulation layer. Each 32 m world cell owns a patrolling lantern. The first visit lights it, changes its speed and records the tick. Travel and camera controls match Frontier. Walk north and back with W and S to inspect the retention ring. A+D jumps beyond the exact integer range of a JavaScript number. Release the keys and press both again to return. The lantern will have moved as if it had kept patrolling throughout the trip.

```sh
./roina test frontier-partition
./roina build frontier-partition both
./roina run frontier-partition
python3 tools/modules.py call partition '{"distance":9,"tick":300}'
```

Open `dist-web/frontier-partition.html` offline or use the package in `dist-native/frontier-partition/`. The right panel shows active and dormant cells, and the total number lit. Unloaded cells are dark, sleeping cells blue, active cells mint and visited residents gold. The existing upper-left grid tracks terrain availability separately.

The gallery build also selects [worldsave](WORLD-SAVE.md). Outposts restores the player, lit cells, patrol clock and collected wisps on relaunch. R returns home and keeps progress. To replace the active save, hold C before pressing R.

## Embed a layer

Select `world` and `partition` in the game's module list. Keep one `partition.State {}` in the scene per independently managed layer. To try the example with another seed, run `./roina new outpost --template frontier --seed 731` and add `"partition"` to the new manifest's modules. The Frontier template marks itself with `frontier_outposts` so SDK copies use the same Blood hooks from `native/samples/frontier/outposts/`. Other games use the module directly.

```blood
priv fn mark_center(mut layer:partition.State,seed:u64,k:world.Key,tick:u64) -> bool {
    let policy = partition.Radii {active:1,load:2,keep:3}
    if !partition.step(mut layer,seed,k,tick,policy) { return false }
    let ticket = layer.revision
    if partition.lookup(layer,k).edit.value==0 {
        return partition.record(mut layer,k,ticket,1)
    }
    true
}
```

Call `step` from the fixed simulation tick. Never advance on a draw callback. Use integer X and Z from the player's `world.Position`. A successful step uses the following square rings, measured by maximum absolute axis distance.

| Distance | Behavior |
| --- | --- |
| 0 through active | Resident, simulation cursor advances |
| Beyond active through load | Resident and dormant, cursor frozen |
| Beyond load through keep | Already resident cells stay asleep, absent ones stay absent |
| Beyond keep | Evicted, last durable edit survives |

The rule is `0 <= active <= load <= keep <= 4`. Default rings are 1, 2 and 3. A cold start gives nine active and sixteen dormant cells. One cell east admits five, wakes three and evicts none. Returning immediately reloads none. For the outermost playable keys Frontier reduces the preload radius to one so every new cell fits the legal world.

- Use `lookup` and check `loaded` and `active`. The 81 slots form a toroidal cache. The identity of a cell is its world seed and signed 64-bit key. Never persist a slot number.
- Use `last` as the absolute simulation tick and `elapsed` for catch-up. A retained cell resumes from its last active tick. An evicted cell reconstructs from the last recorded edit's `stamp` or tick zero. Choose closed-form motion or apply a bounded catch-up policy in the game. The sample evaluates all nine active patrols once per tick, independent of visibility or mesh completion.
- A new center, policy or seed advances the layer revision. Pass the original revision and full key to `record` when accepting a result. Inactive cells and earlier window revisions are rejected even after returning to the same coordinates. A revision identifies the window, so jobs that need ordering within that window must still order their own writes.
- `record` stores a 64-bit game value and the current tick. The fixed journal holds 256 unique edited cells per seed. Existing entries can be updated even when full. A new entry then returns false and leaves the layer intact. Frontier shows MAP FULL and continues simulating.
- A seed change starts an empty journal. Invalid radii, out-of-range load windows and decreasing ticks within a seed fail without changing state. Call `partition.reset(mut layer)` to clear the layer without reusing revisions. Outstanding jobs must be discarded before replacing the entire state with a new instance. The pure Blood module performs no file I/O. Add the optional [worldsave device](WORLD-SAVE.md) for persistence across restarts.
- `resident` and `active` describe the current layer. `arrived`, `woke` and `evicted` count transitions during the latest step. The example's 3×3 terrain window, async worker jobs, GPU upload limits and wisp population retain their existing budgets. Enlarging the simulation ring alone does not allocate additional terrain meshes.

## Verification

The headless `partition` call marks home at tick zero, travels east at tick one, returns at the requested tick and attempts a stale write. The default trip reports nine active, twenty-one dormant, no return loads and a restored mark of one. A nine-cell jump evicts and reloads all 25. JSON inputs use the exact binary64 integer range. Blood tests cover larger keys, journal capacity, same-slot collisions, extreme clock values and generated ring intersections.

After building all three Frontier variants for both targets, run the existing Frontier replay suite.

```sh
xvfb-run -a python3 tools/qa-blood-frontier.py
node tools/qa-blood-frontier.mjs
python3 tools/qa-blood-frontier.py --compare
```

The Python checker independently computes sets of resident keys and patrol positions for each frame. It checks both recordings on native with one and four lanes and offline Chromium with and without workers. The browser test checks actual lantern draw calls, warp and return, pause, camera changes and reset. The original terrain and wisp traces remain the comparison baseline. Profiles and screenshots are written under `checks/`.
