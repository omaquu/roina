# Dynamic lighting in Blood

[Lantern · Temple of the Solstice](../native/samples/lantern/) lets you move
an enamel orb through the light of a swinging lantern. A cool fill light
and the sun cast separate shadows. Six pillars stay fixed. Move with WASD
or the arrow keys. Press P to pause, then C to compare soft, hard and
disabled shadows on the same frame. R resets the scene.

```sh
./roina new observatory --template lantern
./roina test observatory
./roina build observatory both
```

Open `dist-web/observatory.html` offline or run the desktop executable
in `dist-native/observatory/`. The two builds share the Blood simulation,
light packets and GLSL lighting equations.

## Add moving lights to an SDK scene

Select both `pbr` and `lighting` in the modules array of `game.json`.
Keep the [six PBR slots](GAME-SDK.md#pbr-materials), vertex layout and
48-word frame. Set words 20–22 to a nonzero direction pointing *toward*
the sun and 23 to its nonnegative intensity. Zero intensity disables
direct sunlight. Build a fresh [LightRig](../native/modules/lighting/lights.blood)
in `profiled_draw` before submitting the scene. The caller owns the rig.

```blood
namespace roina

priv fn place_lights(x:f64,z:f64) -> bool needs { Host } {
    let rig = LightRig {}
    if !rig.point([-2.63,2.18,-0.96],[1.0,0.415,0.103],37.0,9.5,0.335) { return false }
    if !rig.sphere([x,0.832,z],0.82) { return false }
    if !rig.box([1.5,1.15,-3.18],[0.245,1.15,0.245]) { return false }
    rig.bind([0.11,0.17,0.39],0.019,0.0015,.Soft)
}
```

- `point(position,rgb,power,reach,radius)` adds one of four local sources.
  Use metres, linear RGB in [0,1] and intensity in [0,10⁶]. The range must
  be 0.001–10,000 m, with a nonnegative source radius below that range.
  Radius limits intensity near the source and controls shadow softness.
- `sphere(center,radius)` and `box(center,half)` register up to eleven
  opaque shadow casters in total. Box dimensions are axis-aligned half
  extents. Use world coordinates within ±10,000 m and dimensions from
  0.00001 to 10,000 m. Add casters independently of camera culling.
  Objects outside the view may still cast visible shadows. Registering
  a proxy has no effect on the visible mesh.
- `bind(ambient,sun_slope,bias,mode)` uploads a 512-byte block. Ambient RGB
  tints the indirect environment. The sun slope is the tangent of the
  angular radius in [0,1]. Bias offsets the receiver along its normal by
  0–0.1 m to reduce self-shadowing. Excessive bias can detach shadows.
  Choose `.Soft`, `.Hard` or `.Off`. Check the return value of each call.
  A rejected record leaves the counts and packet unchanged.
- `rig.visibility(index,point,unit_normal)` returns direct visibility in
  [0,1] for a bound point light, with zero for missing, back-facing or
  out-of-range sources. It uses the same proxy data in Blood without
  reading back GPU pixels. For simulation, keep authoritative light and
  caster positions in game state and use the pure ray queries below.

## Rendering and limits

The [fragment shader](../native/modules/lighting/analytic.blood) uses the
existing GGX, Smith and Schlick material response. Local light intensity
follows inverse-square falloff with a smooth cutoff at the selected range.
Only direct illumination receives shadows. Each fragment tests the segment
from the receiver to the source against spheres and axis-aligned boxes.
Soft mode smooths the signed separation over the light cone at each blocker
and takes the darkest visibility. Contact shadows sharpen as the blocker
approaches the receiver. This approximates a finite light source.

The work scales with visible fragments × lights × proxies. Disabled
shadows skip intersection tests. These bounds suit a small local light
set. For detailed moving silhouettes, select the optional
[directional shadow map and clear coat](SHADOWMAP.md). It replaces
the sun proxy tests with a triangle pass and retains the point lights.
Neither path traces indirect bounces.

| Lighting block at binding 1 | std140 vec4 indices |
|---|---|
| Light count, caster count, mode, sun slope | 0 |
| Ambient RGB and normal bias | 1 |
| Point XYZ and source radius | 2–5 |
| Linear RGB intensity and range | 6–9 |
| Caster XYZ and sphere radius, zero for boxes | 10–20 |
| Box half extents and padding | 21–31 |

The current targets are OpenGL 3.3 and WebGL 2. Selecting `lighting`
disables the optional WebGPU path. The paged mesh template requires that
path and is incompatible. A WGSL version and matching binding layout are
future work. Existing `pbr` projects keep their original shader and
require no lighting upload. To opt out, remove the rig and any visibility
queries from the game, then drop `lighting` from the manifest and keep `pbr`.

## Agent probe and checks

```sh
python3 tools/modules.py call lighting '{}'
python3 tools/modules.py call lighting '{"blocker_x":3,"roughness":0.2,"metallic":0.7}'
```

The [pure Blood reference](../native/modules/lighting/radiance.blood)
samples a horizontal receiver at (x, 0, z). A white source at
(lamp_x, 2, −1.5) has intensity 15 and range 10 m. A 0.42 m sphere
sits at (blocker_x, 1, −0.75). The default receiver is in full shadow.
The second example moves the sphere clear. Outputs are geometric
visibility, incident irradiance and linear direct RGB before tone mapping.
The same module exposes `sphere_visibility` and `box_visibility` with
a ray origin, unit direction, finite reach, cone slope, centre and size.

```sh
./roina test lantern
./roina build lantern both
mkdir -p checks
(cd dist-native/lantern && ./Roina --self-test && ./Roina --capture)
dist-native/lantern/Roina --benchmark > checks/lantern.jsonl
node tools/qa-blood-lighting.mjs
```

The [offline QA](../tools/qa-blood-lighting.mjs) compares 96 replay frames,
the tick-zero image at reduced resolution and the final state. It checks
the actual pillar and orb shadows, penumbra, animation, movement, pause and
reset. Software rendering validates behaviour. Measure frame time on the
target hardware before choosing a light budget.
