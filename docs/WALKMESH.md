# Walkable 3D surfaces · Terrace

[Sky Gardens](../native/samples/terrace/) uses one [OBJ level](../native/samples/terrace/gardens.obj) for the visible bridge, its retaining walls and the courier's paths. The game specifies the start and two destinations. Blood selects the triangles and connects them automatically. The decorative islands, trees, lamps and gates have no collision geometry.

## Play or edit a copy

```sh
./roina new mygarden --template terrace
./roina test mygarden
./roina build mygarden both
./roina run mygarden
```

Open `dist-web/mygarden.html` offline or run the desktop executable. The prebuilt sample is `terrace.html` or the `terrace` desktop folder. Press **A** to send a courier from the dock to the west garden and **D** for the east garden. Switching directions starts a new delivery from the dock. **C** cycles the overview, follow camera and map. **P** pauses, **R** resets.

As an experiment, lower the grade limit in `dispatch_letter` from 500 to 499. Both 2 m climbs over 4 m runs drop out of the graph. The route assertions should fail. Restore 500 before playing. If you change the level, update the goals, test coordinates and decorative scenery to match.

## Use in a Blood project

Add `"walkmesh"` to the modules in `game.json`. Set `"walk_model": "gardens.obj"` for a file in that game directory. The [build-time converter](../native/modules/walkmesh/cook/level.blood) uses the engine's existing [OBJ reader](../native/modules/meshasset/cook/obj.blood). The only file access is on the build host. The game receives two constant arrays, `WALK_VERTICES` and `WALK_INDICES`. No file fetch, OBJ reader or model sidecar is needed at runtime.

```blood
let floor = walkmesh.bake(WALK_VERTICES,WALK_INDICES,500)
if floor.mesh.count==0 || floor.skipped_seams>0 { return false }
let path = walkmesh.find(floor,[0,0,5000],[7000,2000,0],50,850,180)
if path.count==0 { return false }
let actor = walkmesh.follow(path,55)
assert actor.valid && actor.pos==[3500,1000,0]
```

For procedural geometry, omit `walk_model` and pass indexed arrays directly. The [module](../native/modules/walkmesh/walkmesh.blood) has no host effects. The SDK includes the [shared A* graph](../native/modules/navmesh/navgraph.blood) once. Include `navmesh` too if the game uses the [planar authoring API](NAVIGATION.md).

### Geometry contract

- Model units are metres, Y up. Export a small walkable proxy with upward-facing floors. The OBJ reader accepts triangles and convex planar quads. It checks references and preserves triangle order. The converter welds identical XYZ after rounding to the nearest millimetre. It rejects collapsed triangles, more than 512 triangles after splitting quads, files larger than 8 MiB and referenced positions outside ±500 m per axis.
- Direct input uses `[[i32;3]]` local XYZ millimetres and a flat `[u32]` of zero-based vertex indices. The same coordinate limits apply. Supply at most 16,384 triangles. Grade is an integer from 0 to 4,000 in millimetres of rise per horizontal metre. Exactly matching slopes pass. Downward faces, walls, degenerate triangles and steeper slopes are ignored by the bake.
- Each region holds **64 walkable triangles**. A zero face count indicates no walkable surface or a rejected region. Invalid indices, tails, coordinate limits, repeated directed edges and overflow reject the whole region. `surface.source[id]` maps each accepted face to its original triangle number. A mesh must describe consistent nonintersecting surfaces. The bake does not test the entire volume for intersections, agent headroom or radius clearance.
- Join floors with complete shared edges in opposite order, including matching endpoint heights. Split T-junctions first. Distinct floors can overlap in XZ. A height discontinuity or shared corner alone creates no link. Use a 2 mm grid for XZ so each shared edge has an exact interior crossing in integer millimetres. If projected edge deltas have greatest common divisor 1, the edge remains disconnected and increments `surface.skipped_seams`. Inspect this counter on import.
- One portal crosses near the midpoint of each usable edge. Width is the projected opening in XZ. Keep clearance for walls and turns in the source model. This version does not create stairs, jumps or inter-region links.

### Planning and sampling

1. Bake once per immutable region or geometry change. Keep the surface on the simulation owner. A gate can close with `navmesh.gate(mut floor.mesh,a,b,true)`. Use `navmesh.area(mut floor.mesh,id,true)` to block a face. Replan affected paths immediately.
2. Call `walkmesh.find(surface,start,goal,snap_mm,min_width,speed)`. Endpoints have XYZ coordinates. The nearest open height at each XZ must fall within the vertical snap distance. An exact tie between distinct floors is rejected. A shared boundary at one height uses the lowest eligible face ID. Keep snap below half the separation between storeys. When closing a gate on a courier, start the next path inside the intended face.
3. Check `path.count`. Zero means no route and one means stationary. A* uses XYZ Manhattan travel through portal crossings between face centres. The XZ centre distance is a lower bound. Stable ties use input order. The result minimizes graph cost. Actual leg durations use the ceiling of XYZ Manhattan length divided by positive millimetres per tick.
4. Save the path snapshot and departure tick. Sample `walkmesh.follow(path,elapsed_ticks)` even when the actor was hidden or skipped optional decisions. The last point persists after arrival. Positions truncate toward the leg origin. A boundary sample can move one millimetre per horizontal axis to remain in its own triangle. Use a small vertical tolerance for replanning on slopes. Check `pose.valid` before using `pose.pos`. A sub-millimetre sliver can have no nearby representable sample.

Omit `walkmesh` and `walk_model` together to remove the 3D feature. The planar planner and [simulation cadence](SIMLOD.md) remain available independently.

## Verify

```sh
python3 tools/modules.py call walkmesh '{}'
python3 tools/modules.py call walkmesh '{"max_grade":499}'
python3 tools/modules.py call walkmesh '{"start_y_mm":51,"snap_mm":51,"tick":36}'
./roina test terrace
./roina build terrace both
dist-native/terrace/Roina --self-test
xvfb-run -a python3 tools/qa-blood-terrace.py
node tools/qa-blood-terrace.mjs
python3 tools/qa-blood-terrace.py --compare
```

The [headless probe](../native/api/walkmesh.blood) uses a separate six-triangle fixture. At tick 18 its courier is 1 m above the lower deck. The steeper restriction disconnects the decks. The third command reaches the upper deck at tick 36.

In Terrace, 12 of 16 triangles are walkable. The reference route passes the midpoint of the east ramp at tick 55, reaches 2 m at tick 72 and arrives at tick 81. Compare all 96 presentations, including pause and camera changes, in `checks/profiles/terrace-{native,web}.jsonl`. The offline check also sends a courier west and writes `checks/terrace.png`. Run the [Crossing comparison](NAVIGATION.md#verify) after changes to the common graph.
