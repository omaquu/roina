# R-048 · Rays and swept spheres

[Queries](../native/modules/queries/cast.blood) finds the first contact along a **finite segment** in local metres. Use radius zero for a ray, a positive radius for a moving sphere, and identical endpoints for an overlap test. A collision-layer mask selects the candidates. The query borrows the scene without changing it and needs no host service, allocation or graphics device.

## Try it in Kinetic

[Star Circuit](../native/samples/kinetic/game.blood) uses the current positions of the other marbles, the fixed targets and the four rails. Steer with W/A/S/D. A small dotted white ring and centre dot mark where the driven marble would reach the first obstacle at its current horizontal velocity within 0.6 seconds. The guide hides below 0.2 m/s or within 10 cm of a contact. The floor is excluded because the marble touches it continuously.

The guide assumes straight motion, frozen obstacles and no future thrust, friction or rebounds. Only actual [Symplect](SYMPLECT.md) contact events award points. The demo keeps the tick and scoring rules independent from the draw-time query.

```sh
./roina test kinetic
./roina build kinetic both
./roina run kinetic
```

## Use from Blood

Add `queries` to the game's `game.json` modules. Store stable IDs and layer bits in your own scene or derive a temporary set from nearby bodies. Copy `center` and `radius` from a `symplect.Ball` or `normal` and `offset` from a `symplect.Plane`. A query also works without the dynamics module.

```blood
namespace roina

test "a projectile reaches the wall before its centre does" {
    let wall = queries.Collider {
        id:9, layers:2,
        shape:queries.Shape.Box {low:[2.0,0.0,-1.0],high:[4.0,2.0,1.0]}
    }
    let h = queries.cast([0.0,1.0,0.0],[8.0,1.0,0.0],0.25,2,[wall])
    assert h.valid && h.id == 9
    assert h.distance == 1.75 && h.center[0] == 1.75
    assert h.point[0] == 2.0 && h.normal[0] == -1.0
}
```

`queries.cast(start, end, radius, mask, items)` takes two XYZ positions, an `f64` radius, a `u32` mask and a borrowed slice of `queries.Collider`. All candidates must have nonnegative scene IDs. Assign unique IDs to ensure repeatable sorting. The closest fraction wins. Equal fractions select the smallest ID. A candidate participates when `layers & mask` is nonzero. A zero mask disables all hits.

| Shape | Solid geometry |
| --- | --- |
| `Shape.Sphere {center, radius}` | Ball including its surface |
| `Shape.Plane {normal, offset}` | Half-space where `dot(position, normal) <= offset` |
| `Shape.Box {low, high}` | Closed axis-aligned box with strictly increasing XYZ bounds |

Check `valid` first, then `id`. A valid miss returns `id = -1`. Other fields only describe a hit. On a hit, `fraction` is in [0, 1], `distance` measures centre travel, `center` locates the moving centre, `point` lies on the static surface and `normal` points out of that surface. For rays, `center` is the ray position. Touching or penetrating starts return fraction zero even when travelling away. A centre inside a box selects the nearest face, breaking ties in X/Y/Z order and preferring the negative face. Coincident sphere centres use +X.

Nonfinite or out-of-range values reject the whole request, even on masked candidates. Use local coordinates and plane offsets within ±100,000,000 m, positive radii from 0.000001 to 100,000,000 m and plane normals with squared length within 0.00000001 of one. Use the zero query radius for point casts. Keep calculations close to the local origin for precision. Very small gaps at the scale of floating-point rounding may count as touching. For plane casts the tolerance in metres is 4e-15 times the larger of one and the absolute normalized offset plus the radius.

The implementation scans the supplied candidates once. For large scenes, narrow the list first with [spatial queries](SPATIAL.md) covering the swept path and target extents. Inflated box slabs reject obvious misses. For finite spheres, up to six boundary crossings split the segment into intervals with one closest feature each. The quadratic on that feature tests the true rounded face, edge or corner. [Native tests](../native/modules/queries/cast_tests.blood) compare oblique casts with independent bisection. This static query does not integrate velocity, resolve contacts or predict moving obstacles.

## Call from an agent

Use [the JSON interface](BLOOD.md#call-a-module-from-an-agent). The [fixed probe](../native/api/queries.blood) has a sphere at (0, 1, 0) of radius 1 m on layer bit 1, the example box above on bit 2 and a floor at Y = 0 on bit 4. Specify both endpoints in metres and the radius in whole millimetres. Each result includes the ID, fraction, distance, centre XYZ, surface point XYZ and outward normal XYZ.

```sh
python3 tools/modules.py call queries '{}'
python3 tools/modules.py call queries '{"mask":2,"radius_mm":0}'
python3 tools/modules.py call queries '{"mask":4,"x1":-4,"y1":-3}'
```

The default sphere sweep hits ID 10 after 2.75 m. The box ray hits ID 20 after 6 m. The floor sweep hits ID 30 at centre height 0.25 m. For other scenes provide your own collider slice in Blood. Omit the query and its manifest entry to build a project without this module.
