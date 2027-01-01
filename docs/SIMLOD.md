# Simulation LOD for NPCs

The [Blood scheduler](../native/modules/simlod/simlod.blood) lets a game run expensive decisions less often for distant actors. Its only inputs are simulation data. Turning the camera, hiding a courier behind a wall or changing frame rate has no effect on a decision deadline.

## Use it in a game

Add `simlod` to the project's `modules` in `game.json`. Store a separate `simlod.State {}` with each agent. Reinitialize it when reusing an actor slot. Call `schedule` from the fixed-step simulation. Pass a stable u64 ID, a u64 tick, observer and actor XZ positions in signed i32 millimetres and an urgent flag. For a player-controlled observer use the player's world position.

```blood
let state = simlod.State {}
let player = [0i32,0]
let npc = [12000i32,0]
let first = simlod.schedule(mut state,3,0,player,npc,false)
assert first.due && first.elapsed==0
let later = simlod.schedule(mut state,3,3,player,npc,false)
assert later.due && later.elapsed==3
```

| Tier | Initial distance | Stay in this tier while | Ordinary cadence at 60 Hz |
| --- | --- | --- | --- |
| 0 close | ≤ 4 m | ≤ 4.5 m | Every tick |
| 1 medium | > 4 m to 9 m | > 4 m to 9.5 m | Every 4 ticks |
| 2 far | > 9 m | > 9 m | Every 16 ticks |

The 0.5 m margin prevents repeated changes near a boundary. Actors can jump directly from close to far and back. To tune the thresholds or strides call `simlod.plan(mut state,id,tick,player,npc,urgent,policy)` with a `simlod.Policy`. The two radii must be nonnegative and strictly increasing. Hysteresis must be nonnegative and its sum with the larger radius must fit i32. Strides satisfy `1 <= medium_stride <= far_stride`. Check with `simlod.valid(policy)`. Invalid settings use full-rate updates.

## Schedule work

- Run the optional decision when `step.due` is true. Each ordinary update falls on `tick % stride == id % stride`. Consecutive IDs spread work across the interval. Spawning, changing tier or passing `urgent=true` wakes the actor immediately. Two calls on the same tick can trigger at most one update.
- Use `step.elapsed` for the number of simulation ticks since the last decision. Skipping across several slots produces one update covering the elapsed interval. First use and backwards time start fresh with zero elapsed. A skipped decision also returns zero elapsed.
- Keep movement continuous. For [authored routes](PATROL.md#reuse-the-waypoint-sampler) query `routes.follow` at the absolute travel tick. A route change, interaction, imminent deadline or invalidated navigation corridor should set `urgent` before deciding. Preserve mandatory events separately. A coarse update cannot reconstruct intermediate collisions or quest triggers.
- Use an inexpensive position estimate for distance tests. If the estimate is stale, a nearby actor can be promoted late. Keep high-risk actors at full cadence with a persistent urgent flag. Staggering distributes ordinary updates but a mass wake-up can still produce a spike.
- Opt out by using a full-rate policy with both strides set to 1 or by running the decision every tick. The scheduler has no host effects, mutable global state or allocated work queues.

## Check the policy without a renderer

The [agent probe](../native/api/simlod.blood) primes one stationary actor at tick zero with the observer at the origin. It counts updates from tick 1 through `ticks` inclusive. An `urgent_tick` of zero disables the extra wake-up.

```sh
python3 tools/modules.py call simlod '{}'
python3 tools/modules.py call simlod '{"x_mm":6000}'
python3 tools/modules.py call simlod '{"x_mm":0}'
python3 tools/modules.py call simlod '{"urgent_tick":37}'
```

With ID 0 and 64 ticks these calls yield 4, 16, 64 and 5 updates respectively. These are decision counts. The cost of the decisions, distance checks and other simulation work determines the actual time saved. The [Blood tests](../native/modules/simlod/checks.blood) exercise tier transitions, sparse catch-up, deadlines, simultaneous wake-ups, custom policies and coordinate and tick extremes.
