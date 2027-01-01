# Spatial queries and Lantern Run

[Spatial](../native/modules/spatial/grid.blood) is a Blood point index for a
moving population on the XZ plane. [Lantern Run](../native/samples/crowd/)
uses it for two different tasks. A small radius query catches gold spirits.
A wider camera query finds NPCs to test against the view frustum.

## Try it

```sh
./roina test crowd
./roina build crowd both
./roina run crowd
```

Open `dist-web/crowd.html` offline to play the same game in a browser.
Use WASD to move the white lantern. Collect six different gold spirits by
bringing their centres into your cyan ring. C cycles street, overhead and
close views, P pauses, R resets. The counter shows how many of the 4,096
lanterns passed the frustum test, including partially visible spheres.

Agents can probe the same moving population without a display or GPU.

```sh
python3 tools/modules.py call spatial '{}'
python3 tools/modules.py call spatial '{"x":-4,"z":2,"radius":3.5,"tick":120}'
python3 tools/modules.py call spatial '{"x":1024,"z":1024,"radius":0}'
```

Each call builds a fresh snapshot at `tick` (0–360000, 60 Hz). The default
query is a 4 m circle at the origin on tick zero. It checks 64 centres in
16 buckets and finds 13 hits. The closest ID is 2079. The CLI accepts
`x` and `z` from −1024 to 1024 m and `radius` from 0 to 256 m.

## Use the index in a game

Run `./roina new festival --template crowd` to start with a copy of the
scene, or add the query module to an existing project.

Add `spatial` to the `modules` array in `game.json`. Keep a `spatial.Grid` in
your scene. Give each entity a stable integer slot, independent of lane,
position or render order. Pass signed world coordinates in metres.

```blood
let grid = spatial.Grid {}
if !spatial.put(mut grid,7,-4.0,2.0) { return false }
if !spatial.put(mut grid,7,-3.0,2.0) { return false }
let ids: [i32;16] = [0;16]
let q = spatial.radius(grid,0.0,2.0,3.0,mut ids)
if q.hits!=1 || q.nearest_id!=7 || q.distance!=3.0 { return false }
if !spatial.remove(mut grid,7) { return false }
```

- A grid starts empty. Valid IDs are 0–4095. Insert or move a point with
  `put`, check membership with `contains`, and call `remove` before reusing a
  slot. An invalid update preserves the old point. Removing an absent ID
  returns false. Only read `grid.x` and `grid.z` for active IDs.
- The Blood API accepts coordinates within ±10,000,000 m, and radii from
  zero to 10,000,000 m. A point on the circumference counts. An invalid
  query returns `hits = -1` and leaves the output untouched.
- `hits` counts every match. Read just the first `min(hits, ids.len())` IDs
  in traversal order on success. A zero-length slice is fine for a count
  or nearest-only query. `nearest_id` and `distance` cover all hits, even if
  the output fills up. Both are −1 for an empty circle. Equal distances
  favour the smaller ID. Traversal order can depend on movement history.
- `buckets` counts distinct hash slots visited and `tested` counts candidate
  centres checked. Each grid uses about 96 KiB of fixed storage. No host
  effects, heap allocation or global state are required for these operations.
  Keep mutation under one owner. Independent queries can share an immutable
  grid with separate result slices. The sample updates the grid on one thread.

The index floors each axis into 4 m cells. Low six bits of each signed
cell coordinate select one of 64 × 64 bucket heads. Intrusive links allow
constant-time insertion, relocation and removal. A circle first visits
its bounding rectangle, conservatively widened for rounding. The scan stops
after one hash period per axis. The exact squared-distance test uses the
original world coordinates, so two positions 256 m apart sharing a bucket
remain distinct. Query work scales with visited buckets and tested points.
A dense crowd or a large query can still touch every point. For larger
populations partition the world into multiple grids and query neighbouring
regions across boundaries.

## Rendering and limits

`spatial.procession` places 64 lanes of 64 lanterns at a specified tick,
with 128 m horizontal wrap. The fixture updates every position. It models
regular lane traffic and does no pathfinding or collision avoidance.

The [camera query](../native/samples/crowd/cull.blood) encloses the
intersection of the frustum with the plane of the lantern centres, expanded
to include their bounding spheres. It sends the resulting candidates to
[plan](../native/engine/frame.blood) in groups of up to 256. A bit mask for
each lane retains the visible IDs. Camera rejection happens on the CPU
before draw submission. A lantern hidden behind another can still pass.

Lanterns in one lane share a rigid translation. The renderer reuses the
mesh while visible membership and caught targets stay the same. It moves the
batch with the first visible ID and draws once per visible lane. Independent
motion within a lane would require updating the relative geometry or using
instance transforms. The dark footprints are painted into the geometry.

## Verify the exports

After building both targets, with Node and Playwright Chromium installed,
run the following from the checkout.

```sh
mkdir -p checks
(cd dist-native/crowd && ./Roina --self-test && ./Roina --benchmark) > checks/crowd.jsonl
node tools/qa-blood-crowd.mjs
```

Blood tests compare radius membership and nearest IDs with full scans
after motion and wrap, stress a full 4,096-point collision chain, check
sphere coverage of the authored geometry, and compare all visible IDs
against an uncropped frustum pass at three lenses and aspect ratios.
The offline browser check compares 96 frames of native and HTML movement,
spatial counters, lane uploads, draw calls, upload bytes and final state.
It exercises controls and saves `checks/crowd.png`. Each `crowd` trace row
records the camera query and submitted lanterns. `uploads` counts rebuilt
lane meshes and excludes the HUD. These checks measure correctness and
submitted work. Physical GPU performance needs a separate hardware run.

To opt out, remove calls and stored grids from the game and drop `spatial`
from its manifest. Other samples can continue to use their existing modules.
