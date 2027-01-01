# NavMesh and A* · River Post

[Crossing](../native/samples/crossing/) is a Blood test client with 97 NPCs. A gold courier takes a letter across the river. At tick 12 the centre gate shuts. The courier asks for a new path from its current position and follows the gold markers around the closure. The other 96 couriers follow timed circuits on the two banks.

## Play

```sh
./roina new myport --template crossing
./roina test myport
./roina build myport both
./roina run myport
```

Open `dist-web/myport.html` to play offline. The packaged demo is `crossing.html`. Run the desktop executable from `crossing/` for the native version.

- Move the white courier with WASD. Hold S to stand on the turquoise strip at the south edge of the west bank. The switch closes the northern bridge when the next centre gate shuts, sending the gold courier south. Step off with W to allow the northern route next time. Dispatch repeats every 180 ticks, alternating directions.
- C cycles through the harbour, a close view of the player and the overhead map. Use the close view to let the courier finish outside the camera and switch to the map to see it at the mail drop.
- P or Space pauses. R resets all routes. Escape exits.

## Add a walkable region

Include `navmesh` and `routes` in the project manifest. [Navigation](../native/modules/navmesh/navmesh.blood) is a pure, fixed-capacity Blood module. Coordinates are signed integer millimetres in the XZ plane, bounded to ±10,000,000 per axis.

```blood
let m = navmesh.bake([
    navmesh.rect(-10000,-6000,-2000,6000),
    navmesh.rect(-2000,-750,2000,750),
    navmesh.rect(-2000,-5000,2000,-3000),
    navmesh.rect(2000,-6000,10000,6000)
])
let closed = navmesh.gate(mut m,0,1,true)
let path = navmesh.find(m,[-4400,0],[8000,0],850,300)
if closed && path.count>0 {
    let pose = routes.follow(path.points[..path.count],elapsed_ticks,false)
    assert pose.valid
}
```

1. Provide up to 64 disjoint convex triangles and quadrilaterals, including arbitrary sloped edges. Use `navmesh.triangle(a,b,c)`, `navmesh.rect(x0,z0,x1,z1)` or a `navmesh.Face` with four ordered corners and `count:4`. Winding must be counterclockwise in XZ. Assign integer face weights from 1 to 4096 before baking. The default is 1. Inset the region for the actor radius, including walls and turns.
2. Bake once for a stable region. Reject a result with `m.count==0`. Invalid winding, interior overlaps, degenerate geometry and capacity overflow fail the bake. A portal requires two coincident edges with positive overlap and at least one interior point representable in integer millimetres. Shorter edges may cover only part of a longer edge. The crossing lies on their common segment, rounded along its lattice to avoid drifting off diagonal edges. Capacity is 192 undirected links.
3. Keep the mesh on the simulation owner. Use `gate(mut m,a,b,closed)` to change a specific shared edge and `area(mut m,id,closed)` to block or restore a whole face. IDs follow input order. Both calls return false for an absent target. Replan affected routes when access changes and pass an urgent flag to [simulation LOD](SIMLOD.md). The caller owns invalidation. An already returned path is a snapshot.
4. Call `find(m,start,goal,min_width,speed)`. Minimum width filters portal span in millimetres. It cannot provide obstacle clearance on its own. Speed is a positive Manhattan distance budget in millimetres per tick. The search uses the first unblocked face containing each point, including its boundary. Resolve a gate closing on an actor by moving the start slightly into its known face before replanning.
5. Check `path.count`. Zero means no safe route or invalid input. Stop or retry after a change. One waypoint means the actor is already there. A successful result contains up to 65 waypoints, the number of travel ticks, graph cost and expanded cell count. Keep the departure tick and sample the route at elapsed simulation time, resetting the departure tick on a replan.

A* uses a weighted Manhattan graph cost from each cell's integer vertex average through the common crossing to the adjacent average. The unweighted distance between averages is a consistent lower bound. Equal priorities choose the lowest face ID. Each returned segment connects points within one convex cell. The selected corridor minimizes the graph cost. Its midpoint path can be longer than a straightened path. Face weights steer route choice independently of physical speed.

This implementation handles authored planar regions. It does not infer a walkable surface from a 3D model, connect floors, automatically steer around other moving actors or save state between sessions. For large worlds connect regions at a higher level and plan a local corridor as each region becomes relevant.

## Simulation and rendering

The [simulation](../native/samples/crossing/game.blood) uses triangles for the direct bridge and rectangular cells for the banks and detours. Each actor keeps an exact leg origin, displacement, duration and progress counter. On ordinary ticks it reconstructs the projected position from that fraction. The [LOD policy](SIMLOD.md) schedules route evaluations at strides of 1, 4 and 16 ticks. A waypoint, changed bridge or changed tier triggers immediate evaluation. Every actor retains an exact current position even when hidden. The [draw pass](../native/samples/crossing/draw.blood) then applies frustum culling. The [courier meshes](../native/modules/couriers/uniforms.blood) are shared with Patrol.

To disable decision throttling, use `crossing-full`. Geometry, route logic, observer and controls stay identical. To reuse just the planner, include only `navmesh`.

## Agent calls

```sh
python3 tools/modules.py call navmesh '{}'
python3 tools/modules.py call navmesh '{"closed":1}'
python3 tools/modules.py call navmesh '{"closed":3}'
python3 tools/modules.py call navmesh '{"closed":7}'
python3 tools/modules.py call simlod '{"x_mm":12000,"urgent_tick":37}'
```

The [navigation probe](../native/api/navmesh.blood) uses a five-rectangle version of the crossing. Bits 1, 2 and 4 close the centre, north and south entries. Start and goal are fixed at (−8000, 0) and (8000, 0). The default path is direct. Closing the centre selects Z = −4000 mm. Closing the north entry too selects Z = 4000 mm. With all gates closed, `found` is zero.

## Verify

```sh
for game in crossing crossing-full; do
  ./roina test "$game"
  ./roina build "$game" both
  dist-native/"$game"/Roina --self-test
done
xvfb-run -a python3 tools/qa-blood-crossing.py
node tools/qa-blood-crossing.mjs
python3 tools/qa-blood-crossing.py --compare
```

The [Blood graph tests](../native/modules/navmesh/tests.blood) compare A* against independent relaxation on weighted, gated meshes. The sample tests all 97 positions for 1,080 simulation ticks without a renderer. The [desktop check](../tools/qa-blood-crossing.py) compares cold RGB frames and checks the marked courier's timeline against independent coordinates. The [offline check](../tools/qa-blood-crossing.mjs) compares 96 colour frames, then uses live controls for the other detour, pause, camera reveal and reset. The courier reaches its destination at tick 82 in either detour.

Inspect `checks/crossing.png` and `checks/profiles/crossing-*.jsonl`. A `crossing` row records the tier counts, cumulative route samples excluding priming, the gate mask, marked courier position, visibility, arrival and a digest over all positions. The `frame` row records simulation time separately from drawing. Reduced decision counts alone do not predict frame rate.
