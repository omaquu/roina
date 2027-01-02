# Directional shadow maps and clear coat

[Helio · Sun Catcher](../native/samples/helio/) is a playable lighting test.
Fly the scarab to the amber pad, then follow the next two beacons. The
scarab and wind wheels cast shadows from their animated triangles. Use
WASD, arrows or the touch deck. P pauses the exact pose. C cycles through
soft, hard and disabled sun shadows even while paused. R resets all pads.

```sh
./roina new garden --template helio
./roina test garden
./roina build garden both
```

Open `dist-web/garden.html` offline or run the executable in
`dist-native/garden/`. These default exports use OpenGL 3.3 and WebGL 2.

## Connect a Blood game

1. Select `pbr`, `lighting` and `shadowmap` in the API 2 manifest.
   Keep [the material palette](GAME-SDK.md#pbr-materials) and
   [LightRig](LIGHTING.md). Call `open_sun_map(1024)` once from
   `profiled_setup` after opening the graphics device. Check its result.
2. On the render owner each frame, supply the direction **toward** the
   sun at words 20–22 and intensity at 23. Build an opaque caster queue
   with the same model matrices as the colour pass. Include off-camera
   objects that can cast onto visible receivers.
3. Call `SunMap.cast` before `submit`. Append receiver-only geometry,
   bind the light rig and submit the camera queue. Draw the HUD last.
   The [full sample](../native/samples/helio/helio.blood) moves both
   the sun and the occluders. This smaller example assumes mesh 1 is
   an opaque object and mesh 2 is a floor, both centred at the origin.

```blood
namespace roina

priv fn draw_sun(camera:[f64],mut frame:[f32]) -> bool needs { Host } {
    if frame.len()!=48 { return false }
    frame[20]=0.5
    frame[21]=1.0
    frame[22]= -0.75
    frame[23]=3.0
    let map = SunMap { extent:8.0, bias:0.002, mode:.Soft }
    if !map.coat(2,0.8,0.22) { return false }
    let q = Queue {}
    q.add(1,transform(0.0,1.0,0.0,0.0,1.0),1.0)
    if map.cast(frame,q)<0 { return false }
    q.add(2,transform(0.0,0.0,0.0,0.0,1.0),7.0)
    let rig = LightRig {}
    if !rig.bind([0.41,0.58,0.91],0.0,0.002,.Off) { return false }
    submit(q,camera,mut frame)
}
```

Set the base materials before calling this example. In the example the
sun uses a filtered map and local analytic shadow tests are off.

## Contract

- One depth texture per device, square edge 128–2048 pixels.
  OpenGL and WebGL use 24-bit depth and reserve texture unit 3.
  The owner releases the texture, framebuffer and depth program on close.
  Allocation or shader failure and repeated opens return false. Stop
  setup on failure and restart the device to change resolution or recover
  after context loss.
- `SunMap.center` is the world-space centre of a light-aligned cube.
  `extent` is its half-width in metres, 0.1–10,000. Centre coordinates
  and sun components must be finite and within ±10,000. The sun vector
  must have length ≥0.000001, with intensity in [0, 1000000]. Use local
  coordinates for fine details. Receivers outside the map are fully lit.
  Keep a margin for the filter and caster bounds around the play area.
- `SunMap.cast(frame,casters)` returns a draw count or −1 on failure.
  Up to 256 queue entries are accepted. Use conservative world-space
  bounding spheres, rotation and uniform scale. Blood culls the spheres
  against the light volume in submission order, independently of camera
  culling. Empty passes clear stale depth. The GL adapters draw the
  selected vertex arrays or indexed ranges into a depth-only framebuffer.
  Device calls borrow inputs only until return. No depth readback occurs.
- `.Hard` compares the nearest depth. `.Soft` averages nine depth
  comparisons with a subpixel tent filter. `.Off` skips the depth pass.
  Receiver bias is in metres, 0–0.1. A slope-dependent normal offset
  scales with texel size. Excessive bias can detach shadows. The
  profiler includes the depth pass in draw counts and GPU timing when
  supported. As with other draws, uniforms are separate from bulk uploads.
- `SunMap.coat(slot,weight,roughness)` selects a second dielectric GGX
  lobe over one of six materials. Both inputs are in [0,1]. Invalid
  writes return false and leave the palette unchanged. Zero weight is
  the default. The coat attenuates the base through Schlick Fresnel and
  reflects the same approximate sky. Direct light, ambient occlusion
  and emission remain separate.
- Sun shadowing uses triangles. Point lights retain the analytic
  sphere and box tests, including their own `LightRig.bind` mode.
  Simulation and scoring never depend on GPU visibility. The map covers
  one local volume with opaque geometry. Cascades, translucent casters,
  per-pixel surface maps, baked probes and WebGPU shadow passes are open.

To opt out, remove the map setup, layer calls and shadow submission, then
drop `shadowmap`. The original analytic sun and point lights remain under
`lighting`. Use [Lantern](LIGHTING.md) to compare that path.

## Linux Vulkan 1.1 export

Install the native Linux build tools, Vulkan headers, loader and
`glslangValidator`. A Vulkan 1.1 graphics device with a sampleable
`D32_SFLOAT` depth attachment is required for this variant.

```sh
./roina build helio vulkan
dist-native/helio-vulkan/Roina --self-test
dist-native/helio-vulkan/Roina
```

On a headless Linux machine with a Vulkan driver, capture a PPM image
without opening a visible window.

```sh
mkdir -p checks/vulkan
(cd checks/vulkan && SDL_VIDEODRIVER=offscreen ROINA_VK_HEADLESS=1 ../../dist-native/helio-vulkan/Roina --capture)
```

Use the same Blood API and the same scene. The
[exporter](../tools/blood_vulkan.py) compiles the Blood shader sources to
SPIR-V. Descriptor binding 2 carries one 128-byte packet containing the
matrix, settings and six coat pairs. Binding 3 samples the depth image. The
[Vulkan pass](../native/platform/vulkan/sun.h) maps the light projection
to [0,1] depth. Its writer and reader use the same row order. Only
the screen pass flips Y, including the HUD.

Call `cast` once before `submit` even in disabled mode. Both passes
share a command buffer. A depth write follows any previous shader reads
and completes before sampling in the colour pass. Keep the submitted
meshes intact until presentation. One 1024² map uses 4 MiB of depth
texels before device alignment and stays allocated across window resizes.
The Vulkan path accepts standard non-indexed triangle meshes. The default
OpenGL and WebGL variants also accept indexed ranges.

## Agent probe and regression checks

The [projection probe](../native/api/shadowmap.blood) uses the same
[orthographic transform](../native/modules/shadowmap/projection.blood)
as the client. A volume centred at the origin returns unclamped U, V,
depth and an inside flag. The default sun points up. With extent 8,
a point four metres above the centre has depth 0.25.

```sh
python3 tools/modules.py call shadowmap '{"y":4}'
./roina test helio
./roina build helio both
mkdir -p checks
(cd dist-native/helio && ./Roina --self-test && ./Roina --capture)
dist-native/helio/Roina --benchmark > checks/helio.jsonl
node tools/qa-blood-shadowmap.mjs
```

Run the native graphics steps under Xvfb or an offscreen SDL driver on
headless Linux. The [browser checks](../tools/qa-blood-shadowmap.mjs)
compare all 96 native replay frames, a reduced-resolution image and
the final metric. They observe the WebGL depth target and draw count,
compare wing and vane shadows with the filter off and on, remove clear
coat for a visual control, exercise all pads, lose and recreate the
context, and drive the portrait touch controls. Software rendering
checks correctness. Measure frame times on physical devices separately.
