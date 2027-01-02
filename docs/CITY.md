# City · Night Courier

Light five junctions in a procedural night city. The [example](../native/samples/city/) uses the same Blood simulation, street generator, geometry, material sources and HUD for the native player and offline HTML export.

```sh
./roina test city
./roina build city both
dist-native/city/Roina --self-test
dist-native/city/Roina
```

Open `dist-web/city.html` in a WebGL 2 browser. On Windows run `./roina.cmd` and `dist-native/city/Roina.exe`.

- Tap W, A, S or D to drive one block north, west, south or east. Hold to continue. Arrows and touch controls use the same actions. The mini junction shows available exits at the nearest crossing. A closed exit keeps the courier on the road.
- At a stop hold **A and D together** for 0.3 seconds to switch a beacon on or off. On a phone use both steering buttons together. Release both before the next change. The turquoise ring identifies a marked junction.
- C cycles between the angled camera, a closer view and a north-up map. P pauses and R returns to the starting point with the existing lights. Esc exits. Five lights complete the route and the city stays open for exploration.

## Build a game from these modules

```sh
./roina new delivery --template city --seed 41
./roina test delivery
./roina build delivery both
python3 tools/modules.py call city '{"seed":1079,"x":-7,"z":-1,"corner":2}'
```

For terrain generation alone select `world` and `city`. Supply a u64 seed and a [world key](../native/modules/world/world_grid.blood). The headless JSON call accepts exact nonnegative integers through 2⁵³ − 1 as seeds. The manifest supports all 64 bits. The [district module](../native/modules/city/district.blood) is pure. Neighbouring blocks can be generated in any order.

| Blood call | Result |
| --- | --- |
| `city.roads(seed,k)` | Exit mask with north 1, south 2, west 4 and east 8. Invalid coordinates return zero. |
| `city.district(seed,k)` | Preferred land use of this 3 × 3 district. |
| `city.lot(seed,k,corner)?` | Land use, floor count, palette index and footprint half extent in metres. Corners 0–3 run NW, NE, SW, SE. Invalid keys or corners fail with `std.Malformed`. |
| `city.empty()`, `city.lit(m,k)`, `city.toggle(mut m,k)` | In-memory world edits. A failed insertion leaves existing lights unchanged. |

Land use 0 means grove, 1 apartments, 2 market and 3 tower. Every block is 32 metres square, with a junction at local (16,16) metres. X increases east and Z increases south. Each axis allows signed keys from −1,000,000,000 through +1,000,000,000. The outer streets stop at this limit. Through streets on every row and even column make every junction reachable. Both ends of any extra north–south link use the same seed and signed north key.

The [courier](../native/samples/city/courier.blood) moves 500 mm per fixed tick over 64 ticks. A short grace period for a second steering contact precedes horizontal motion. The renderer [rebases](../native/samples/city/draw.blood) around that position. At most 25 block meshes occupy a rolling 5 × 5 window. An ordinary crossing requests five new blocks. The owner joins ordered native pool jobs or serial fallback before uploading replacements. The browser builds the same meshes serially. Bounding spheres go through the engine's frustum test. Repeated modulo slots never decide world identity. Beacon instances read exact keys independently of mesh eviction.

## Save player edits

Select `citysave` alongside `city`, `world` and `world_seed`. Add `save:CitySave = CitySave {}` to the scene and use `toggle_beacon(mut scene.save,key)` on the owner thread. Check the returned boolean. Storage holds up to **64 simultaneous lit junctions**. At capacity, extinguishing a light frees an entry. The game metric counts lights. Movement, elapsed time and camera mode are session state.

The [device integration](../native/modules/citysave/) loads once on launch, retains the journal during reset and commits only changed frames. Benchmarks and replays bypass persistence. A missing file starts fresh. A read error, invalid file or rejected write switches to **MEMORY ONLY** until the game is relaunched. The old file stays untouched. Simultaneous sessions do not coordinate writes.

- Native uses the per-user SDL preference folder for Roina / City. Blood reads at most 537 bytes via `std.sys.Fs` and writes atomically. Linux uses `$XDG_DATA_HOME/Roina/City/` or the default user data directory.
- HTML uses localStorage under the current origin. Browsers can restrict or isolate storage for local files and private tabs. Use the same served origin across launches for predictable persistence. No server or network request is required for play.
- The storage key is `roina-city-v1-<project>-<seed>.bin`. Version 1 is 536 bytes. The [codec](../native/modules/city/journal.blood) stores RCIT, a u32 version, u64 seed, u32 count, 64 pairs of u32 coordinates biased by one billion, and a u32 checksum. All integers use little-endian order. The browser wraps those bytes in base64. Validation rejects duplicates, invalid extents, nonzero padding and mismatched seeds before replacing the live journal.

To omit storage, remove `citysave`, hold a `city.Marks` initialized with `city.empty()` in the scene and use the pure calls above. The sample's HUD and game test also refer to the optional storage fields.

## Verification

Run the following on Linux after both builds. A headless machine may need `xvfb-run -a` for the native commands. Install the browser dependencies described in [AGENTS.md](../AGENTS.md).

```sh
mkdir -p checks
dist-native/city/Roina --benchmark > checks/city.jsonl
python3 tools/qa-blood-city.py
node tools/qa-blood-city.mjs
python3 tools/test-modules.py -k city
```

The Linux test supplies one chord to a temporary build in an isolated data directory, then relaunches the packaged player and compares captured pixels with the beacon on and off. The offline Chromium test checks 96 native replay frames, four six-block trips, strip ownership, touch edits, reset, reload and a malformed save. Blood tests cover signed graph boundaries, bounded geometry, journal corruption, capacity and `std.sys.MemFs` replacement.
