# R-042 · Local crowd avoidance

Yieldway shows twenty couriers crossing an open square from four directions.
Gold follows the portals returned by NavMesh A\*. It advances to the next
waypoint only after its disc reaches the current one. The other nineteen
agents have straight delivery assignments. Every courier participates in
every simulation tick, including the ones culled by the draw queue.

```sh
./roina test yieldway
./roina build yieldway both
./roina run yieldway
python3 tools/modules.py call avoidance '{"layout":1,"ticks":30}'
```

Hold **S** at departure to send gold through the north lane. The couriers
reverse their deliveries every 150 ticks once all twenty have arrived.
**C** changes the camera, **P** pauses and **R** resets.

## Use from a Blood game

Include `"spatial"` and `"avoidance"` in the game manifest. Supply the entire
interacting group in one mutable slice with stable, unique IDs. Advance it
once per fixed simulation tick. The solver is pure and modifies positions only
after validating the complete batch and reserving safe paths.

```blood
let crew = [
    avoidance.Agent {id:2,pos:[-6000,0],goal:[6000,0],speed:200,radius:460},
    avoidance.Agent {id:7,pos:[6000,0],goal:[-6000,0],speed:200,radius:460}
]
let stats = avoidance.step(mut crew,12)
assert stats.valid
```

| Input         | Meaning                                                                   |
| ------------- | ------------------------------------------------------------------------- |
| `id`          | Unique integer from 0 to 4095, up to 4096 actors                          |
| `pos`, `goal` | XZ integer millimetres, each component within ±10,000,000                 |
| `lo`, `hi`    | Inclusive bounds for the centre, accounting for wall clearance in advance |
| `speed`       | 0–500 mm per tick. Zero holds a stationary obstacle                       |
| `radius`      | 1–2,000 mm                                                                |
| `layer`       | Equal integers identify actors on the same floor                          |
| `horizon`     | 1–16 ticks for the constant-velocity forecast                             |

Malformed inputs and initial overlaps on the same layer return
`valid=false` and leave every position unchanged. Touching discs are valid.
Use `arrived` to count current goals, `diverted` for deviations from the
desired move and `waiting` for the stopped subset. `tested` counts all
grid candidate visits including self and hash collisions. `neighbours`
counts directed, same-floor neighbours within conservative search radii.

## How movement is resolved

1. Build an immutable snapshot using the shared 4 m spatial hash. Query each
   disc out to its radius plus the maximum radius and the distance both
   could travel over the forecast, with a 1 mm rounding allowance.
2. In ascending ID order try straight motion and eight fixed-point turns.
   Rank feasible candidates by the longest collision-free forecast against
   neighbours' desired velocities. Break ties in favour of shallow turns,
   right first. Reordering the input slice keeps the same result.
3. For this tick, check the swept relative segment against each previously
   reserved move and each later actor's stationary disc. If no turn fits,
   braking is safe because earlier reservations protected that starting disc.
   Commit all positions together. Future forecasts are advisory.

The solver uses bounded scratch storage and a serial reservation pass.
Sparse scenes avoid testing every pair. A dense cluster can still require
quadratic work. A low ID gets first choice, so a narrow bottleneck can starve
an actor. Use route replanning or explicit right-of-way rules for prolonged
stalls. Games supply floor transitions, wall constraints and routing around
arbitrary geometry. Yieldway has a single walkable floor with soft routing
lanes. A camera cut, visible list or lower-frequency AI decision must never
remove nearby collision partners from the solver.

## Verification

The headless call uses two opposing actors by default. Choose `layout=1`
for a right-angle crossing or `layout=2` for stacked floors. The catalog
lists the bounds for `ticks`, `speed`, `radius` and `horizon`. Results include
both final positions, cumulative diverted actor ticks and the final counts
of neighbours and arrivals.

```sh
python3 tools/test-modules.py HeadlessModules.test_avoidance
python3 tools/qa-blood-avoidance.py
node tools/qa-blood-avoidance.mjs
python3 tools/qa-blood-avoidance.py --compare
```

Run the packaged checks after building both exports. On Linux without a
window server, select SDL's offscreen driver and a working GL implementation.
The benchmark compares every position and counter across 96 presentations.
An independent integer reference checks all 190 relative sweeps per active
tick, including closest approaches between tick boundaries. Browser QA drives
the detour, pause, camera and reset controls offline and saves
`checks/yieldway.png`. Both traces go to `checks/profiles`.
