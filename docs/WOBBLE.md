# Water, fireworks and powder

These are original Blood implementations of four ideas from the
[Wobble FX labs by dxu](https://github.com/dxu/wobble-fx/tree/e0d4f9c363c3f3f4b617d8ed5cc71d0ea4950ecf).
The reference was the public description of each lab. All scenery is generated
in Blood. There are no imported browser assets, shaders or runtime dependencies.

Include `fxbase` and `wobble` to call
[the kernels](../native/modules/wobble/wobble.blood) directly from a Blood game.
Each gallery function takes `(x, y, t, strength)` as four `f64` values and returns
`FxRgb` in [0, 1]. Coordinates are centered, positive Y up, in half-heights.
Time is in seconds and strength ranges from 0 to 1.

| Gallery field | Strength control |
| --- | --- |
| `fx_realistic_water` | Ripple amplitude, wind waves and caustic brightness |
| `fx_stylized_water` | Nine equal bands in order from natural, cel, ukiyo-e, pixels, bioluminescence, synthwave, lava, ice to swamp |
| `fx_fireworks` | Expansion speed of three staggered shells over a suspension bridge |
| `fx_snow` | Falling flake density over a trail of fading footprints |

## Use game inputs

* Call `wobble_ripple(x, z, age, amplitude)` once per impact, with horizontal
  offsets and amplitude in metres. Sum the returned `height`, `dx` and `dz`
  separately. A normal is the normalized vector `(-dx, 1, -dz)`. Discard
  impacts after four seconds.
* Feed linear RGB samples into `wobble_water_light(bed, reflection, depth, view_cos)`.
  Depth is optical path length in metres and the cosine is the absolute
  normal–eye dot product. `wobble_caustic(u, v, time, jitter)` produces a
  procedural highlight mask in cell coordinates, with jitter in [0, 1].
  For art direction use `wobble_water_style(style, bed, sky, depth, view_cos,
  slope, caustic, crest, sun)`, passing an `i32` index from 0 to 8, two RGB
  samples and six scalars. Slope, crest and sun are typically in [0, 1].
  Tone-map or clamp the result when writing to a display.
* `wobble_star(vx, vy, age, life, drag, wind)` returns a star's displacement
  `x, y` in metres from the burst and normalized `heat`. Launch velocity and
  horizontal wind are in m/s, drag in inverse seconds. Sample twice with
  different ages for a trail. Positions freeze at expiry and heat becomes
  zero. The trajectory uses constant gravity and linear drag.
* Store a signed displacement per snow cell in metres. Once per step assign
  `h = wobble_powder(h, distance, radius, depth, refill, dt)`. Radius and
  positive indentation depth are in metres, refill is in m/s. Process cells
  out to 1.4 radii to include the raised rim. Pass zero radius to refill
  without stamping. With several contacts per step pass the elapsed time
  only once per cell and zero for any additional contacts.

The gallery samples a synthetic scene at each pixel. Its reflection, snow
tracks and rocket launches are analytic previews. A game supplies its own
reflection samples, impact list, emitter positions and persistent height map.
The kernels do not perform fluid simulation, conserve displaced snow volume
or create a 3D particle system. The original labs' interactive breakdown
controls are outside this module.
