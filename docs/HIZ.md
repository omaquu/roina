# R-023 · Hierarchical depth in Blood

Use [Patrol](PATROL.md) to see a courier reach its goal while it is offscreen. With a fixed 60 Hz simulation the game computes the same positions and arrivals even when there are no draws. Each camera then chooses its own draw list. A reflection, light or shadow camera must make its own decisions. Keep audio, AI, quest triggers, collisions and streaming ownership independent of that list.

| Client | CPU Hi-Z | Frustum control | Opaque coverage |
| --- | --- | --- | --- |
| [Patrol](PATROL.md) | `patrol` | `patrol-control` | Eight solid market fronts |
| [Quarry](QUARRY-HIZ.md) | `quarry-hiz` | `quarry-hiz-control` | The physical shutter in front of streamed mesh clusters |
| [Ridge Pass](RIDGE-HIZ.md) | `atlas-ridge-hiz` | `atlas-ridge-control` | Continuous resident terrain below the ridge line |

All three run on desktop OpenGL and offline WebGL 2. Blood computes the hierarchy on the CPU. The normal `quarry` and `atlas-ridge` clients retain their original classifiers. For [GPU Hi-Z and indirect drawing](GPU-HIZ.md) opt into GL 4.3 compute or WebGPU with `quarry-hiz`. Its paired control retains frustum selection.

## Use the module

Add `hiz` to the project's `modules` array. Use the same column-major f32 view-projection matrix as the colour pass and ordinary projected depth, 0 at near and 1 at far. The first 16 entries of the Roina frame contain this matrix. Use the fixed 161 × 91 grid for an initial trial. The actual viewport must be at least 48 pixels in both dimensions for the rasterization margin.

```blood
let h = hiz.start(frame,161,91)
for face in solid_faces { hiz.cover(mut h,face) }
hiz.build(mut h)
let skip_draw = hiz.hidden(h,world_min,world_max)
```

1. Create a fresh [pyramid](../native/modules/hiz/pyramid.blood) for each view and current set of resident draws. Each grid dimension can be 1 through 256. Invalid setup leaves all candidates visible.
2. Submit ordered convex triangles or quads of world-space f64 points backed by opaque depth-writing geometry. Include only areas known to be continuously covered in this frame, including the active LOD. Exclude windows, alpha cutouts, unready pages and geometry that could move or disappear without invalidating the proof. A cell needs full coverage from a single polygon. The farthest vertex bounds its depth. The nearest complete proof wins.
3. Build once. The maximum over each group of up to four children propagates holes to every parent. Round odd dimensions up and retain the last row and column. The 161 × 91 grid spans nine levels. `hiz.bytes(h)` reports 78,660 bytes of depth values, excluding metadata, occluder data and driver allocations.
4. After the frustum test, query conservative world-space boxes enclosing the entire drawing, including animation and attachments. Traversal skips a subtree only if its depth is strictly closer than the nearest possible object depth with rounding, subpixel and depth quantization margins. A gap, a near-plane intersection, an invalid box or uncertain depth leaves the draw intact. Drop the pyramid after the pass. There is no history or GPU readback.

The independent [route sampler](../native/modules/routes/routes.blood) uses signed millimetres and elapsed simulation ticks. See [the waypoint example](PATROL.md#reuse-the-waypoint-sampler) for one-way routes, loops, waits and region re-entry.

## Reproduce

```sh
python3 tools/modules.py call hiz '{}'
python3 tools/modules.py call hiz '{"gap":0.001}'
python3 tools/modules.py call routes '{"tick":80}'
for game in patrol patrol-control quarry-hiz quarry-hiz-control; do
  ./roina test "$game"
  ./roina build "$game" both
  dist-native/"$game"/Roina --self-test
done
xvfb-run -a python3 tools/qa-blood-hiz.py
node tools/qa-blood-hiz.mjs
python3 tools/qa-blood-hiz.py --compare
```

Run the [four Ridge builds](ATLAS.md#compare-the-two-exports) separately. The [Blood tests](../native/modules/hiz/invariants.blood) compare hierarchical queries against exhaustive scans. The [native check](../tools/qa-blood-hiz.py) compares cold RGB frames and 96-frame benchmark traces. The [browser check](../tools/qa-blood-hiz.mjs) measures without readback first. A separate replay reads every colour frame, counts submitted triangles and compares hashes against the control. A live keyboard test moves the camera away before arrival and back afterwards.

On Linux llvmpipe and offline Chromium SwiftShader, Patrol skipped 3,790 courier draws (651,880 triangles) and Quarry skipped 222 clusters (19,194 triangles) over 96 frames. The browser images matched their controls. All 97 couriers retained identical position digests for every recorded step. At the overhead camera cut, the gold courier reappeared at X = 125 mm. It reached 5,000 mm at tick 80.

Read `checks/profiles/hiz-*.jsonl` for the device and workload under test. The `hiz` rows separate construction and query time in microseconds, depth bytes, candidates, rejections and triangles saved per geometry pass. Frame rows record worker time and available GPU samples separately. A missing GPU timer is unknown. In one local software run Patrol averaged 118 µs of CPU depth work on desktop and frame p95 rose from 28.9 to 32.8 ms. Timings fluctuate and the open view can cost work without saving draws. Keep this option experimental until measured on target hardware.
