# Patrol · Lantern Market

In [Patrol](../native/samples/patrol/), 97 couriers travel through a market. The gold courier starts at (−5, −2) m and glides east to (5, −2) m. Six groups of 16 couriers follow rectangular circuits between the stalls. WASD moves the white courier in the foreground. Press C to change between street, overhead and close views. P pauses the simulation. R resets all routes.

## Reproduce the comparison

Use the [Blood SDK](GAME-SDK.md) at the repository root.

```sh
./roina test patrol
./roina test patrol-control
./roina build patrol both
./roina build patrol-control both
./roina run patrol
```

Open `dist-web/patrol.html` offline to play the same game in a browser. Compare `patrol-control.html` for frustum culling alone. Start an editable copy with `./roina new mymarket --template patrol`.

The [fixed tick](../native/samples/patrol/game.blood) samples every courier at 60 Hz. Leaving the camera or passing behind a wall has no effect on a courier's position, goal or arrival. The top right progress bar continues to track the gold courier while it is hidden. In the 96-frame benchmark, the courier moves behind the central stall, pauses with the game, comes into view when the camera cuts overhead, and reaches its destination at tick 80. The last ten simulation ticks leave it at the destination. A second [offline keyboard check](../tools/qa-blood-hiz.mjs) moves the camera west until the courier leaves the frustum, checks its position at ticks 70 and 80, then returns to find it at the goal at tick 160.

The [draw pass](../native/samples/patrol/draw.blood) tests the camera frustum first. Patrol then builds a fresh 161 × 91 [hierarchical depth buffer](../native/modules/hiz/pyramid.blood) using the eight opaque [stall fronts](../native/samples/patrol/market.blood). The depth levels occupy 78,660 bytes. The entire courier including its ground shadow must be covered to skip a draw. Rails, lanterns and the other couriers do not contribute to the depth buffer. Viewports narrower or shorter than 48 pixels skip this pass.

When profiling, compare the `patrol` rows across builds. The `digest` covers every courier's integer XZ position in ID order. The gold courier's `marked` value is 1 for a draw, 0 for a Hi-Z rejection and −1 for a frustum rejection. The `hiz` rows track the depth pass costs and the number of submitted triangles avoided. A skipped courier saves one draw of 172 triangles. The additional CPU work may exceed the savings, especially in open views.

## Reuse the waypoint sampler

Add `routes` to the project manifest. The [pure Blood sampler](../native/modules/routes/routes.blood) takes points of the form `[x_mm, z_mm, ticks_to_next_point]` and an absolute elapsed tick count.

```blood
let points = [[-5000i32,-2000,80],[5000,-2000,30],[5000,-2000,80]]
let pos = routes.follow(points,elapsed_ticks,true)
```

This example spends 80 ticks moving east, 30 ticks waiting at the destination and 80 ticks returning west. The final duration closes the loop. A one-way route ignores the final duration and holds its final position. A single waypoint is stationary. Empty paths and nonpositive durations on traversed legs return `valid == false`. Check this field before using the result. Coordinates and durations are signed 32-bit integers. Time is an unsigned 64-bit tick. The zero-based `goal` is the next waypoint, or the final index after arrival.

For an unloaded region, preserve each scheduled actor's route, start tick and any paused time. When it loads, sample the same elapsed tick the actor would have reached if it had stayed active. Cost scales with waypoint count, independent of the number of skipped ticks. This recovers position and goal only. The caller must track changes to the route and handle any skipped events such as pickups or combat. The sample keeps all 97 actors active and has no pathfinding, collision avoidance or persistence across game sessions.

## Query from an agent

```sh
python3 tools/modules.py call routes '{"tick":40}'
python3 tools/modules.py call routes '{"tick":80}'
python3 tools/modules.py call routes '{"tick":115,"dwell":30,"back":80}'
```

The [agent call](../native/api/routes.blood) supports two endpoints with optional dwell and return. With the defaults, tick 40 gives (0, −2000) mm and tick 80 gives (5000, −2000) mm with `arrived` set. Its JSON tick range ends at 9,007,199,254,740,991 for exact numeric transport.
