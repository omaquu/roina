# Streaming populations

The [Blood field](../native/modules/population/field.blood) keeps 16 moving
wisps per 32 m world cell and a 3×3 window around the player.
[Spatial](SPATIAL.md) indexes at most 144 live points. A pickup stays
collected when its cell unloads, the player teleports, or the renderer
rebuilds the terrain. Each wisp follows a seeded patrol inside its home
cell. Unloaded cells consume no simulation ticks.

## Query from an agent

```sh
python3 tools/modules.py call population '{}'
python3 tools/modules.py call population '{"collect":0}'
python3 tools/modules.py call population '{"cell_x":-3,"cell_z":8,"tick":120,"radius":96}'
```

Each [headless call](../native/api/population.blood) starts a new session.
It queries a radius, optionally collects the nearest wisp, moves three cells
on each axis to force every slot to change identity, then returns at the
same tick. The default probe finds the guide at ID 5 and returns 143
active points after the trip. Setting `collect` to 0 leaves all 144 active.

| Input | Default | Meaning |
|---|---:|---|
| `seed` | 731 | Integer from 0 to 4,294,967,295 |
| `cell_x`, `cell_z` | 0 | Signed centre cell keys within ±9,007,199,254,740,991 for exact JSON integers |
| `tick` | 1 | Absolute 60 Hz simulation tick, unsigned 32-bit |
| `x`, `z` | 16 | Query centre in metres relative to the centre cell's minimum XZ corner, from −32 to 64 |
| `radius` | 2.2 | Inclusive radius in metres, from 0 to 96 |
| `collect` | 1 | 1 picks up one match, 0 leaves all matches active |

`hits`, `nearest_id` and `distance` in metres describe the original query.
An empty query returns −1 for both the nearest ID and distance.
`picked` is the collected slot or −1. The post-return values are
`active`, `saved` and `digest`. The digest covers seed, full cell keys,
live positions and collected IDs, including edits outside the current
window. Use it to compare replays. The game keys each edit by its exact
identity even when two 32-bit digests coincide.

## Use from Blood

Select `world`, `spatial` and `population` in game.json. Store one
`population.Field` per world in the flat Scene. Supply the same seed and
centre used to generate the terrain. Run the following on the simulation
owner after movement, independently of mesh uploads and worker arrivals.

```blood
namespace roina

priv fn step_wisps(mut f:population.Field,player:world.Position,tick:u32) -> i32 {
    if !population.sync(mut f,731,player.key,tick) { return -3 }
    let x = player.x_mm.to_f64()*0.001
    let z = player.z_mm.to_f64()*0.001
    population.collect(mut f,x,z,2.2)
}
```

- `sync` accepts a u64 seed and i64 centre axes within ±72,057,594,037,927,934.
  The one-cell margin keeps all neighbours legal. Invalid centres return
  false before modifying the field. Only local positions become floats.
  Motion derives from the absolute tick, so revisiting a cell catches up
  without storing a history of positions.
- Read `f.grid.count` and use `spatial.radius(f.grid,x,z,r,mut ids)`.
  Iterate live slots with `spatial.contains` before reading coordinates.
  The simulation owner alone mutates this index. The index represents
  the requested cells even while a mesh is pending. Check terrain
  residency separately if drawing requires a finished mesh.
- A slot ID from 0 to 143 remains stable while its cell stays loaded.
  The persistent identity is `(f.seed, f.cols[i/16], f.rows[i/16], i%16)`
  for `i = id.to_u64()`. A different world cell can reuse the same slot.
  Never retain just the slot across an unload.
- `collect` returns the picked ID, −1 for no match or an invalid query,
  and −2 if a matching pickup cannot fit in the 512-entry journal.
  On overflow the wisp stays active and earlier edits remain intact.
  Expose this result to the player. `f.saved` counts pickups during
  this session. A new Field or a changed seed resets the journal.
  Disk saves require a separate persistence layer.
- Field storage, including the fixed grid and journal, is bounded by
  110,000 bytes. Mutation and queries use no heap allocation or host
  effects. On a new cell the owner scans the journal once to recover a
  16-bit exclusion mask. Retained cells reuse their masks and patrol
  parameters.

Run `./roina test frontier` for pickup, slot reuse, overflow and rebase
tests. The tests compare the IDs and nearest point of 180 queries against
an exhaustive scan, including keys beyond exact double precision.
To remove this feature, remove the field and its callers and omit
`population` from the manifest. The world and spatial primitives remain
usable independently.
