# Rigid contacts in Blood

[Kinetic · Star Circuit](../native/samples/kinetic/) is a playable test of
the [symplect module](../native/modules/symplect/rigid.blood). Use WASD
or the arrow keys to steer the white marble into all six orange lights.
A light turns turquoise on the first direct hit. The purple marbles can
bounce off the targets but cannot score. C cycles three cameras, P pauses
and R restarts.

The [queries module](QUERIES.md) predicts the first contact along the
white marble's current trajectory for up to 0.6 seconds. Other bodies
stay at their current positions for this prediction. The dotted ring
is a visual aid. Only actual contact events change the score.

## Use in a game

Add `symplect` to the modules in `game.json`. The game owns a fixed array
of bodies, a slice of planes and a reusable vector of contact events.
This is a minimal standalone Blood test.

```blood
namespace roina

test "floor impact" {
    let bodies = [symplect.Ball {center:[0.0,0.25,0.0],velocity:[1.0,-4.0,0.0]}]
    let events: Vec<symplect.Contact> = []
    assert symplect.tick(mut bodies,[symplect.Plane {}],[0.0,-9.81,0.0],mut events)
    assert bodies[0].velocity[1] > 0.0
    assert events[0].b == -1 && events[0].speed > 4.0
}
```

Call `tick` once per 60 Hz simulation tick. The solver is pure, has no
`needs` clauses and uses no global state. It validates the whole input
before writing bodies or clearing events. A rejected input returns
`false` and leaves both intact.

- `Ball` has centre `center` (m), `velocity` (m/s), world-space `spin`
  (rad/s), unit quaternion `rotation` (x, y, z, w), `radius` (m), `mass`
  (kg) and `surface`. A fixed sphere has zero mass, velocity and spin.
  The default is a 1 kg solid sphere with a 0.25 m radius.
- A `Plane` with unit `normal` **n** and `offset` **d** bounds the
  playable side by **n** · **p** ≥ **d** + radius for a centre **p**.
  The default floor has +Y normal and zero offset.
- `Surface` combines the higher `bounce` (0–1), geometric mean of
  `friction` (0–4) and larger `rolling` resistance arm (0–10 m).
  The defaults are 0.65, 0.4 and 0 m. Set both surfaces to zero bounce
  for a fully inelastic contact.
- Each `Contact` reports a positive normal `impulse` (N·s), initial
  closing `speed` (m/s), unit `normal` toward body `a` and `substep`
  (0–7). For sphere pairs `a < b`. A negative `b` encodes plane
  index `-1-b`. Resting supports can produce one event per substep.
  Filter on `speed > 0.5` for impacts, or sum impulses over the tick
  and multiply by 60 for average normal force in newtons.
- `kinetic_energy(ball)` returns translational plus rotational energy in
  joules, using solid-sphere inertia 2mr²/5.

The module takes at most 128 spheres and 16 planes. Its pair search is
quadratic in the number of spheres. Use it for small interactive groups.
Contacts are discrete. A fast sphere can pass through another if its
relative travel in 1/480 s is large compared with their radii.

## Call from an agent

```sh
python3 tools/modules.py call symplect '{}'
python3 tools/modules.py call symplect '{"height":0.25,"vy":-4,"bounce":1,"friction":0,"steps":1}'
```

The [probe](../native/api/symplect.blood) starts a fresh default sphere at
(0, height, 0) above a horizontal floor. Both surfaces use the input
material. Gravity is (0, −9.81, 0) m/s².

| JSON field       | Default | Accepted values    |
| ---------------- | ------: | ------------------ |
| `height`         |       2 | 0.25–100 m         |
| `vx`, `vy`, `vz` | 2, 0, 0 | −20 to 20 m/s each |
| `bounce`         |    0.65 | 0–1                |
| `friction`       |     0.4 | 0–2                |
| `steps`          |      60 | 0–600 whole ticks  |

The result includes centre `x,y,z` (m), velocity `vx,vy,vz` (m/s),
`energy` (J), number of `impacts` and `peak` normal impulse (N·s).
The default call gives one impact, approximately 0.978 m final centre
height and 9.678 N·s peak impulse. Zero steps returns the initial state.

## Model and scope

The contact model adapts
[symplect3d's rigid solver](https://github.com/tuzuminami/symplect3d/blob/01253fb067ec20dedfb05feea98e4fac8e4ae2a3/src/rigid.rs)
by tuzumi minami, copyright 2026, under the
[MIT license](../native/notices/symplect3d.txt). This Blood implementation
uses analytic spheres and half-spaces. Its scope excludes arbitrary convex
meshes, mesh import, cloth, fluid, rope, acoustic synthesis and offline
rendering. There is no Rust runtime dependency.

Each tick runs eight semi-implicit Euler steps in fixed input order.
Each step solves accumulated normal impulses, Coulomb friction and rolling
resistance in 16 passes. Connected moving bodies form an island. If a
simultaneous collision increases an island's kinetic energy beyond numerical
tolerance, the solver retries that island without restitution, then without
friction. Other collisions retain their own bounce. The solver removes
20% of overlap beyond 0.5 mm per contact, capped at 1 m/s, separately
from velocity. Quaternion integration keeps the painted bands on each
marble aligned with physical spin.

## Reproduce the checks

Use the [Blood build prerequisites](BLOOD.md#build-from-source) and the
repository's Playwright Chromium installation.

```sh
./roina test kinetic
./roina build kinetic both
mkdir -p checks
(cd dist-native/kinetic && ./Roina --self-test && ./Roina --benchmark > ../../checks/kinetic.jsonl)
node tools/qa-blood-dynamics.mjs kinetic
```

The offline browser check compares 96 replay frames against the native
trace by tick count, draw calls, uploaded bytes and final state. The metric
packs score and the player's X/Z coordinates rounded to millimetres. It also
tests controls, a real scoring hit, camera movement, reset and pause, and
saves `checks/kinetic.png`.
