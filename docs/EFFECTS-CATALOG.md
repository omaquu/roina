# Effect catalog

The [local index](../native/api/effects.json) covers all 54 directories in the [GameDev-AI snapshot](https://github.com/csdjk/GameDev-AI/tree/7fed1ab6d3352e03a2fd4d4890074145889b2e53/skills) and all four [Wobble FX labs](https://github.com/dxu/wobble-fx/tree/e0d4f9c363c3f3f4b617d8ed5cc71d0ea4950ecf). The category names and English and Finnish search tags are curated for Roina. Search by an effect ID or terms such as `reunavalo`, `liukeneminen`, `portaali` and `jalanjäljet`.

## Available in both exports

Every entry has an offline agent call and a numbered preview in [Spectrum](../native/samples/spectrum/). The [integration guide](EFFECTS.md) explains the difference between preview fields, material shaders and reusable calculations. Read the manifest list from the search result before adding a call to a game.

| Slot | Category | Agent call | Game package | Technique |
|---:|---|---|---|---|
| 1 | magic | astral-seal | [fxmagic](../native/modules/fxmagic/) | Rotating runes and a column of light |
| 2 | camera | auto-exposure | [fxoptics](../native/modules/fxoptics/) | Adjust exposure as brightness changes |
| 3 | magic | basalt-tide | [fxmagic](../native/modules/fxmagic/) | A fissure that raises basalt spires |
| 4 | color | color-curves | [fxoptics](../native/modules/fxoptics/) | Shape tonal response with curves |
| 5 | color | color-grading-lut | [fxoptics](../native/modules/fxoptics/) | Apply a palette through a lookup table |
| 6 | combat | crimson-cross | [fxcombat](../native/modules/fxcombat/) | Crossing sword marks on the ground |
| 7 | tools | elemental | [fxworld](../native/modules/fxworld/) | Shared host for effect examples |
| 8 | magic | ember-brand | [fxmagic](../native/modules/fxmagic/) | Fire creeping over a character |
| 9 | camera | film-grain | [fxoptics](../native/modules/fxoptics/) | Simulate grain in a camera image |
| 10 | materials | flow-map | [fxworld](../native/modules/fxworld/) | Steer surface details with a vector field |
| 11 | environment | fog-of-war | [fxworld](../native/modules/fxworld/) | Hide unexplored areas and unseen opponents |
| 12 | materials | fresnel | [fresnel](../native/modules/fresnel/) | Highlight surfaces at grazing angles |
| 13 | magic | frost-shatter | [fxmagic](../native/modules/fxmagic/) | Break an icy shell around a character |
| 14 | rendering | fxaa | [fxoptics](../native/modules/fxoptics/) | Filter jagged edges in screen space |
| 15 | rendering | image-sharpening | [fxoptics](../native/modules/fxoptics/) | Enhance local image detail |
| 16 | combat | ink-slash | [fxcombat](../native/modules/fxcombat/) | Brush strokes following a sword swing |
| 17 | environment | instanced-grass | [fxworld](../native/modules/fxworld/) | Render repeated blades of grass |
| 18 | environment | lava-flow | [fxworld](../native/modules/fxworld/) | Molten rock flowing around obstacles |
| 19 | magic | leaf-cyclone | [fxmagic](../native/modules/fxmagic/) | A dragon circling a whirlwind of leaves |
| 20 | camera | lens-distortion | [fxoptics](../native/modules/fxoptics/) | Warp the view through a simulated lens |
| 21 | camera | lens-flare | [fxoptics](../native/modules/fxoptics/) | Bright reflections inside a lens |
| 22 | color | lift-gamma-gain | [fxoptics](../native/modules/fxoptics/) | Balance dark, middle and bright tones |
| 23 | materials | matcap-lookdev | [fxworld](../native/modules/fxworld/) | Preview surface shading from a material capture |
| 24 | tools | mesh-painter | [fxworld](../native/modules/fxworld/) | Paint a model in surface and UV space |
| 25 | particles | mesh-particles | [fxworld](../native/modules/fxworld/) | Emit particles from an animated mesh |
| 26 | magic | meteor-fall | [fxmagic](../native/modules/fxmagic/) | A falling fireball and its impact wave |
| 27 | magic | mirror-fracture | [fxmagic](../native/modules/fxmagic/) | A broken mirror revealing a nebula |
| 28 | combat | molten-cleave | [fxcombat](../native/modules/fxcombat/) | A strike that splits a volcanic ring |
| 29 | rendering | msaa | [fxoptics](../native/modules/fxoptics/) | Sample geometry edges multiple times |
| 30 | materials | dissolve | [dissolve](../native/modules/dissolve/) | Erode a surface with a luminous cut edge |
| 31 | camera | panini-projection | [fxoptics](../native/modules/fxoptics/) | Control stretching in wide views |
| 32 | materials | parallax-foil | [fxworld](../native/modules/fxworld/) | Card foil that shifts with the viewpoint |
| 33 | combat | perfect-parry | [fxcombat](../native/modules/fxcombat/) | A brief pause followed by an arc of sparks |
| 34 | magic | prism-shockwave | [fxmagic](../native/modules/fxmagic/) | Repeated energy pulses breaking an obstacle |
| 35 | magic | rainbow-black-hole | [fxmagic](../native/modules/fxmagic/) | A multicoloured gravity well |
| 36 | combat | rift-strike | [fxcombat](../native/modules/fxcombat/) | An electrified cut opening into space |
| 37 | combat | rising-flame | [fxcombat](../native/modules/fxcombat/) | An upward swing trailing fire |
| 38 | magic | rose-aegis | [fxmagic](../native/modules/fxmagic/) | A segmented shield that ripples on impact |
| 39 | environment | rose-shafts | [fxworld](../native/modules/fxworld/) | Sunlight filtering through an underwater scene |
| 40 | particles | sdf-particle-collision | [fxworld](../native/modules/fxworld/) | Test particle contacts against a distance field |
| 41 | rendering | smaa | [fxoptics](../native/modules/fxoptics/) | Detect edge patterns before smoothing |
| 42 | combat | thunder-flash | [fxcombat](../native/modules/fxcombat/) | A sword cut with a delayed separation |
| 43 | magic | tidal-lance | [fxmagic](../native/modules/fxmagic/) | A jet of water deflected by a target |
| 44 | combat | tide-cut | [fxcombat](../native/modules/fxcombat/) | Water trailing a blade through a return swing |
| 45 | materials | triplanar-mapping | [fxworld](../native/modules/fxworld/) | Blend texture samples from three axes |
| 46 | magic | vfx-black-hole | [fxmagic](../native/modules/fxmagic/) | Light bending around an accretion disk |
| 47 | magic | vfx-colorful-big-explosion | [fxmagic](../native/modules/fxmagic/) | A meteor impact that forms luminous wings |
| 48 | magic | vfx-dark-lightning | [fxmagic](../native/modules/fxmagic/) | A storm with a sequence of lightning strikes |
| 49 | magic | vfx-dark-pillar-burst | [fxmagic](../native/modules/fxmagic/) | A dark column tearing a planet apart |
| 50 | combat | vfx-dimensional-rend | [fxcombat](../native/modules/fxcombat/) | A cut that fractures the entire view |
| 51 | magic | vortex | [vortex](../native/modules/vortex/) | Spiral portal with a luminous rim |
| 52 | camera | vignette | [fxoptics](../native/modules/fxoptics/) | Dim the corners of the image |
| 53 | combat | water-strike | [fxcombat](../native/modules/fxcombat/) | Three cuts ending in a water dragon |
| 54 | color | white-balance | [fxoptics](../native/modules/fxoptics/) | Adjust colour temperature and tint |
| 55 | wobble | realistic-water | [wobble](../native/modules/wobble/) | Pond with adjustable ripples and caustics |
| 56 | wobble | stylized-water | [wobble](../native/modules/wobble/) | Water in nine styles selected by strength |
| 57 | wobble | fireworks | [wobble](../native/modules/wobble/) | Rocket bursts with adjustable expansion speed |
| 58 | wobble | snow | [wobble](../native/modules/wobble/) | Snowfall over a trail of footprints |
