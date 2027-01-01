# Strands and Silk

[Strands](../native/modules/strands/strands.blood) is a head-local 3D hair solver.
[Silk](../native/samples/silk/) renders 64 simulated locks on a procedural
portrait with the standard PBR renderer. This is original Blood code inspired
by the interaction ideas in [The equation of hair](https://claude.ai/artifact/QgwbXu59sQjDdKbEnmuaEA).
The mesh, geometry, controls and physics live in the repository.

## Try it

```sh
./roina test silk
./roina build silk both
./roina run silk
```

Open `dist-web/silk.html` for the same client offline. Hold W or S to change
the direction and strength of the gusts. A and D orbit the head. C switches
between loose hair, a tied and partly straightened style, and curls. P pauses,
R resets. The wind meter shows the peak speed, from −8 to +8 m/s.

To sample the solver without a window or a GPU, run

```sh
python3 tools/modules.py call strands '{"steps":120,"wind":2.5,"curl":0.8}'
python3 tools/modules.py call strands '{"steps":120,"wind":2.5,"curl":0.8,"tie":1}'
```

Each call plants two adjacent 37.5 cm locks and advances 0 to 600 ticks at
60 Hz. The result gives the first tip's XYZ position, the maximum absolute
segment length error and the minimum signed scalp clearance across both
final polylines, all in metres. The root touches the scalp, so expect a
clearance near zero within floating-point precision.

## Use the solver in a game

Add `strands` to the modules array in `game.json`. Store a fixed array of
`strands.Lock` in the scene. The solver uses no host calls, global variables
or heap allocations. Position zero is the pinned root. Draw nodes 0 through
`last` inclusive from each lock's `p` array. Use the same head transform for
the scalp and hair.

```blood
let locks = [strands.Lock {},strands.Lock {}]
let p = strands.Params {wind:1.5,curl:0.6}
if !strands.plant(mut locks[0],[0.68,0.74,0.05],0.28,0.375,p) { return false }
if !strands.plant(mut locks[1],[0.62,0.72,-0.05],0.71,0.375,p) { return false }
if !strands.tick(mut locks,p) { return false }
```

Plant once with an outward normal, curl phase in radians and total length
between 0.04 and 0.8 m. Call `tick` each simulation frame. Coordinates are
in metres, with Y up, face along +Z and the head center at the origin.
The scalp is a sphere of radius 0.105 m.

| Parameter | Effect |
| --- | --- |
| `wind` | Air velocity along X from −8 to 8 m/s |
| `gravity` | Downward acceleration from 0 to 30 m/s² |
| `mass` | Dry mass per free node from 0.1 to 10 g |
| `stiffness`, `curl` | Strength of rest curvature correction and preferred wave amplitude |
| `loss` | Velocity damping |
| `charge`, `oil` | Repulsion and cohesion of adjacent paired locks |
| `wetness` | Increases mass, damping and cohesion while reducing curl and charge |
| `tie` | Boolean in Blood, 0 or 1 for the agent call. Gathers the hair behind the head |

The dimensionless sliders range from 0 to 1. Order locks in neighbouring
pairs. The last lock in an odd-sized batch moves independently. Each tick
performs two 120 Hz Verlet substeps. A reverse pass distributes tension,
then a forward pass enforces link lengths and keeps the full segment
outside the scalp. A clip or tie adds three backward and forward passes.
An unreachable clip yields to the length and contact constraints.

## Grooming

Use `strands.groom(mut lock, tool)` on selected locks. The following
`strands.Groom` fields can be combined in a single event.

* Set `center`, `radius` and `stroke` to brush or comb a sphere of nodes.
  Keep the center within 2 m of the origin, radius up to 1 m and stroke
  length up to 0.25 m. A zero radius skips brushing.
* Set `cut` to the new final node, from 1 through the current `last`. Cutting
  drops a displaced clip if it lies beyond the new tip. Replant to regrow.
* Set `iron` from 0 to 1 to attenuate the lock's wave. Set `wash` to restore
  the original curl response. A game can raise the separate `wetness`
  parameter and lower it over time as the hair dries.
* Set `pin` to a free node index and `center` to the desired clip position.
  Use `release` to remove the clip. An explicit clip takes priority over
  the shared tie. Zero pin and cut indices request no new clip or cut.

Silk exposes the three style presets and wind controls. Fine grooming is
available to Blood callers. The renderer creates CPU ribbons and uploads
changed meshes. The constraints apply to the centerlines. Thick ribbon edges
can overlap, and there is no shoulder, body or general hair self-collision.
Pair interactions are a local approximation. The model omits full torsion,
head acceleration and calibrated material constants.
