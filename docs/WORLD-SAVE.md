# World checkpoints in Blood

A procedural game can regenerate the landscape from its seed and keep the player's changes in one small file. The optional `worldsave` module stores a player position, a simulation clock, game flags, up to 256 modified cells and 512 persistent entities. Each project and seed has 16 independent local slots.

## Try Outposts

```sh
./roina test frontier-partition
./roina build frontier-partition both
ROINA_WORLD_SLOT=3 dist-native/frontier-partition/Roina
```

On Windows use `$env:ROINA_WORLD_SLOT = "3"` in PowerShell before starting the game. In a browser open the exported `dist-web/frontier-partition.html` with `?slot=3` appended to its URL. Omit the option for the project's default slot, normally zero. Check the slot number in the top left. **MEMORY ONLY** means changes will be lost on exit.

1. Walk with WASD. The first visit lights a cell. Its sentry starts moving faster. Nearby wisps disappear when collected.
2. Hold A and D together to jump far from home. Release them, move and stop. Quit and reopen the same slot. The player returns to the saved location. Patrols resume at the saved world tick. Time spent outside the game adds no ticks.
3. Press **R** to go home while retaining the clock, pickups and lit cells. To **replace this slot with a fresh world**, hold **C** for at least one frame, then press **R** while still holding C. A pair of taps latched within one frame only returns home.

Outposts checkpoints on a change to the journals, a portal jump, a stop after moving, a reset and every 300 active ticks. The owner also requests a final checkpoint on normal exit after simulation advances. A crash or forced browser shutdown can lose progress since the last checkpoint. Camera mode, pose, pause, transient input, graphics and worker queues start fresh.

## Add persistence to a game

For a working example, run `./roina new trail --template frontier --seed 731`. Add `"partition"` and `"worldsave"` to the modules in `native/samples/trail/game.json`, then run `./roina test trail` and `./roina build trail both`. The template shares the [Outposts hooks](../native/samples/frontier/outposts/save.blood). Omit `worldsave` to retain the session-only layer.

Other games only require `world`, `worldsave` and a `world_seed` in the manifest. Set optional `world_slot` to an integer from 0 to 15. The native environment variable or HTML query overrides it once on startup. Only decimal digits without leading zeros are valid. Invalid overrides, including repeated URL parameters, disable storage for that run. Use project names up to 64 ASCII bytes. City's `citysave` remains a separate format. Choose one storage device per build.

Implement five pure Blood hooks in the game namespace. The [owner](../native/modules/worldsave/device/sync.blood) calls them on the scene thread. Keep checkpoint bookkeeping separate from gameplay so that replays remain deterministic.

| Hook | Contract |
| --- | --- |
| `game_restore(mut s:Scene,save:worldsave.Snapshot) -> bool` | Reconstruct an empty candidate scene. Check game-specific limits before applying values. False discards the candidate and protects the slot. |
| `game_checkpoint(mut s:Scene) -> bool` | Return true to save this frame. Consume only bookkeeping such as a dirty flag. |
| `game_pack(s:Scene,mut save:worldsave.Snapshot) -> bool` | Fill an empty snapshot from the current scene. Set the tick before adding records. Return false on any insertion failure. |
| `game_reset(mut s:Scene,view_held:bool)` | Apply the game's reset policy. The boolean indicates that the view action was down in both this frame and the previous one. A live reset requests a checkpoint. |
| `game_save_status(mut s:Scene,slot:i32)` | Display the live slot (0–15) or a storage failure (−1) without changing gameplay. Called on startup, reset and write failure. Outposts keeps the indicator visible in portrait mode. |

A cell uses its exact signed key. An entity uses a permanent pair of spawn cell and ID. Assign a zero spawn cell to use globally unique IDs. An NPC can cross any number of cells without changing identity. Record a current position, a tick stamp and a game-defined 64-bit value such as a route index, remaining health or an inventory mask.

```blood
namespace roina

priv fn remember_guard(mut save:worldsave.Snapshot,spawn:world.Key,here:world.Position) -> bool {
    let gate = worldsave.Cell {key:spawn,stamp:save.tick,value:1}
    let guard = worldsave.Entity {origin:spawn,id:12,pos:here,stamp:save.tick,value:4}
    worldsave.put_cell(mut save,gate) && worldsave.put_entity(mut save,guard)
}
```

`put_cell` and `put_entity` replace an existing identity even at capacity. New identities at capacity fail. Omit an entry from the next snapshot to remove it. Iterate `0u64..save.cells` and `0u64..save.entities` using `worldsave.cell(save,i)` and `worldsave.entity(save,i)`. The lookup helpers `find_cell(save,key)` and `find_entity(save,origin,id)` return their corresponding count on a miss. Outposts stores each collected wisp by spawn cell and its original occupancy bit. Its sentries are reconstructed from the [partition journal](PARTITION.md) and absolute clock.

## Storage and failure handling

The [Blood codec](../native/modules/worldsave/snapshot.blood) is independent of I/O. Use `worldsave.encode(save,project,seed,slot)` and `worldsave.decode(mut save,project,seed,slot,bytes)` to handle the same bytes elsewhere. An invalid snapshot produces an empty byte vector. A rejected decode preserves the previous snapshot. The engine bypasses reads and writes for benchmarks and replays.

- The filename and browser key are `roina-world-v1-<project>-<seed>-<slot>.bin`. Desktop builds locate the per-user SDL preference folder for Roina / Worlds, then use Blood's bounded `std.sys.Fs` reads and atomic replacement. Linux normally uses `$XDG_DATA_HOME/Roina/Worlds/` or `~/.local/share/Roina/Worlds/`.
- HTML stores base64 in localStorage. Keep the same origin and browser profile between sessions. Storage for local files and private tabs can be isolated or unavailable. The HTML export needs no external requests.
- A missing slot starts a new game. An invalid header, unsupported version, malformed packet, failed game restore, denied read, quota error or failed write locks the slot for the rest of the session. Reset keeps this protection. To inspect a damaged save, back it up and try another slot.
- A slot has one writer. Concurrent instances can overwrite each other's changes. There is no cloud synchronization, version migration or multiplayer authority in this local device. The checksum detects accidental corruption. Never trust a client save as proof of progression.

## Packet format and tests

Version 1 uses little-endian fields. The 72-byte header contains `RWLD`, u32 version, u64 seed, u32 slot, u32 project length, u64 tick, u64 state, two u32 record counts and a 24-byte player position. Next come the project bytes, 32 bytes per cell, 64 bytes per entity and a 32-bit FNV-1a checksum. The maximum size is 41,100 bytes. Keys store signed X and Z as u64 biased by 72,057,594,037,927,935. Positions append local X and Z as u32 millimetres in 0..31,999. Cell records contain a key, stamp and value. Entity records contain an origin key, ID, position, stamp and value. Stamps cannot exceed the snapshot tick.

Run the two export tests in order after building Outposts. Linux generates a reference save in `checks/`. The offline Chromium test compares its bytes after the same two simulation ticks. Both tests verify independent slots, relaunch and failure handling.

```sh
xvfb-run -a python3 tools/qa-blood-worldsave.py
node tools/qa-blood-worldsave.mjs
```

Blood tests cover MemFs, signed coordinates beyond JavaScript's exact integer range, duplicate identities, bounded reads, bad checksums, valid checksums with invalid payloads, future stamps and full journals.
