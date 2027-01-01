# Effect catalog

The [local index](../native/api/effects.json) covers all 54 directories in the [GameDev-AI snapshot](https://github.com/csdjk/GameDev-AI/tree/7fed1ab6d3352e03a2fd4d4890074145889b2e53/skills). The category names and English and Finnish search tags are curated for Roina. Search by an effect ID or terms such as `reunavalo`, `liukeneminen` and `portaali`.

## Runnable Blood adaptations

Only these three entries have callable Roina modules. See the [effects API](EFFECTS.md) for parameters and usage.

| Source ID | Blood module | Use |
|---|---|---|
| `fresnel-rim` | `fresnel` | Highlight surfaces at grazing angles |
| `noise-dissolve` | `dissolve` | Erode a surface while retaining a bright cut edge |
| `vfx-portal` | `vortex` | A swirling aperture with a luminous rim |

## References

The remaining 51 entries have a null module field. Use these as implementation references. Check the upstream license and any asset terms before porting code or content.

### Camera

| Source ID | Technique |
|---|---|
| `auto-exposure` | Adjust exposure as brightness changes |
| `film-grain` | Simulate grain in a camera image |
| `lens-distortion` | Warp the view through a simulated lens |
| `lens-flare` | Bright reflections inside a lens |
| `panini-projection` | Control stretching in wide views |
| `vignette` | Dim the corners of the image |

### Color

| Source ID | Technique |
|---|---|
| `color-curves` | Shape tonal response with curves |
| `color-grading-lut` | Apply a palette through a lookup table |
| `lift-gamma-gain` | Balance dark, middle and bright tones |
| `white-balance` | Adjust colour temperature and tint |

### Combat

| Source ID | Technique |
|---|---|
| `crimson-cross` | Crossing sword marks on the ground |
| `ink-slash` | Brush strokes following a sword swing |
| `molten-cleave` | A strike that splits a volcanic ring |
| `perfect-parry` | A brief pause followed by an arc of sparks |
| `rift-strike` | An electrified cut opening into space |
| `rising-flame` | An upward swing trailing fire |
| `thunder-flash` | A sword cut with a delayed separation |
| `tide-cut` | Water trailing a blade through a return swing |
| `vfx-dimensional-rend` | A cut that fractures the entire view |
| `water-strike` | Three cuts ending in a water dragon |

### Environment

| Source ID | Technique |
|---|---|
| `fog-of-war` | Hide unexplored areas and unseen opponents |
| `instanced-grass` | Render repeated blades of grass |
| `lava-flow` | Molten rock flowing around obstacles |
| `rose-shafts` | Sunlight filtering through an underwater scene |

### Magic

| Source ID | Technique |
|---|---|
| `astral-seal` | Rotating runes and a column of light |
| `basalt-tide` | A fissure that raises basalt spires |
| `ember-brand` | Fire creeping over a character |
| `frost-shatter` | Break an icy shell around a character |
| `leaf-cyclone` | A dragon circling a whirlwind of leaves |
| `meteor-fall` | A falling fireball and its impact wave |
| `mirror-fracture` | A broken mirror revealing a nebula |
| `prism-shockwave` | Repeated energy pulses breaking an obstacle |
| `rainbow-black-hole` | A multicoloured gravity well |
| `rose-aegis` | A segmented shield that ripples on impact |
| `tidal-lance` | A jet of water deflected by a target |
| `vfx-black-hole` | Light bending around an accretion disk |
| `vfx-colorful-big-explosion` | A meteor impact that forms luminous wings |
| `vfx-dark-lightning` | A storm with a sequence of lightning strikes |
| `vfx-dark-pillar-burst` | A dark column tearing a planet apart |

### Materials

| Source ID | Technique |
|---|---|
| `flow-map` | Steer surface details with a vector field |
| `matcap-lookdev` | Preview surface shading from a material capture |
| `parallax-foil` | Card foil that shifts with the viewpoint |
| `triplanar-mapping` | Blend texture samples from three axes |

### Particles

| Source ID | Technique |
|---|---|
| `mesh-particles` | Emit particles from an animated mesh |
| `sdf-particle-collision` | Test particle contacts against a distance field |

### Rendering

| Source ID | Technique |
|---|---|
| `fxaa` | Filter jagged edges in screen space |
| `image-sharpening` | Enhance local image detail |
| `msaa` | Sample geometry edges multiple times |
| `smaa` | Detect edge patterns before smoothing |

### Tools

| Source ID | Technique |
|---|---|
| `elemental` | Shared host for effect examples |
| `mesh-painter` | Paint a model in surface and UV space |
