# Saffron Tide · Dune Pilgrimage

This is a playable pressure, lighting and downhill control test, not a prerendered clip. It retains all nine realms. A new wind cartographer crosses the ridge of a buried observatory, runs between the fins of a sun dial and leaves two furrows in the slip face.

## Run locally or away from the original machine

Node 24.14.0, `npm ci`, `npm run build:dune`, open **`dist-dune/index.html`**. No server, PHP, compiler, extra assets or fetch required. The normal `npm run build` opens the portal hub instead. Select **Dune Pilgrimage → Run example** or use `?game=dune&demo=1`. For manual testing use `?game=dune&demo=0` or restart the example in manual mode. On a static host keep relative paths. No public deployment is required.

| Input | What to see |
| --- | --- |
| W, or X + W for slow steps | Separate toe and heel impressions with a raised edge. Watch the edge relax as the sole lifts. |
| Hold Shift as soon as the meter reads SHIFT | Keep holding on the first slope. The chase camera sweeps to the side. The body banks, the boots part the surface, and two grooves remain after the loose particles disappear. |
| A / D, S, Space | Carve, brake or fly. Lifting off breaks the continuous-slide attempt. Use the retry control if you miss the crest. |
| C | Follow, tracks, explorer and vista cameras. |
| L | Dawn, high sun or dusk. The sky, cast shadows and crystalline highlights use the same light. |
| V | Parallax → surface normals → smooth. This does **not** disable physical relief. |
| G | Swap between firm and yielding terrain. Existing marks go dormant and reappear; a firm-sand run cannot pass. |
| Q, E, 1–4 | Face the current glyph, send a pulse and echo tones at the gate. |
| F8 / F2 / backquote | Replay / collapse the test strip / inspect the actual backends. |

## What counts as a pass

`src/lab/trials/motion.js` observes the game after each 1/60 s simulation step. The example uses key inputs, never a teleport or a pre-set result. The first glyph and 12 real footfalls are required. An earlier stamp must still be at least 10 mm deep after 32 ticks and 1.5 m of separation. One **uninterrupted** grounded run must cover at least 70 horizontal metres, drop at least 16 m in bed elevation, gain over 3 m/s, exceed 11 m/s, include at least 120 carving ticks, and leave **both** sampled runner cuts at least 5 mm deep after the player moves away. The flow and mass checks must also pass. Early Shift, walking alone, flight and unrelated short segments do not add up to a win. The exported `sand.slide` is a snapshot at the passing tick. Speeds are stored in m/s; the test bar reports km/h. A successful demonstration is not a GPU benchmark.

## Implementation

- [Pressure, thermal transfer and bounded sparse storage](../engine/sand/README.md): 40 mm grid, signed displacement in millimetres. Each boot pushes material to the sides. Only disturbed patches relax (30 Hz, limited lifetime). Positive and negative displaced volume cancel, accounting for retired pages. The HUD's downhill volume sums edge transfers, not unique particles. This is a conservative height field rather than a full granular rigid-body solver.
- [Descent](../engine/descent/README.md): project gravity along the measured grade. Low-speed drive tapers off at 9 m/s. Carving increases resistance. Separate Blood instances with independent JS fallbacks. Try `?game=dune&kernel=js` and compare the same route. No Blood compiler upgrade.
- The 409 × 409 [terrain sheet](../src/games/dune/ground.js) uses world-aligned samples and increasing grid spacing. Near the rider the same heights drive boot contacts, movement and the visible surface. Marks fade in coarser rings rather than expanding into giant polygons. A 2,048-page limit bounds resident displacement. A new realm or retry clears it. Saved recipes do not contain deformation.
- [Stride](../engine/motion/stride.js) locks support points in world space. A two-link knee solve seats the boots on the slope; two small oriented ambient occlusion lobes complement the real sun shadow. A bounded spray and wake provide visual motion only. GPU [material](../engine/sand/material.js) relief uses a generated repeating data tile, a view-dependent parallax search, normal variation, shadow-aware quartz highlights and distance filtering. None of these pixels are inputs to the pass logic.
- Limitations: finite-lived local relaxation, discrete 4 cm samples, decorative non-colliding ruins, no persistent world save and no touch locomotion. Use `?game=dune&sand=0&pom=0` to isolate the base surface. The shared renderer is Three.js WebGL 2, not a Blood rasterizer. The GPU compute probe is independent.

## Repeat the checks

```sh
npm ci
npx playwright install chromium
npm run verify
npm run qa:dune
npm run qa:dune-layout
npm run qa:sand-route
npm run qa:lab
node tools/subpath.mjs --memory
# Only with the pinned compiler available:
npm run qa:sand-native
npm run qa:descent-native
```

The Dune browser test checks manual input, replay, disabled tracks, failure and retry. Fixed-pose differences isolate the mesh, micro-relief, cast shadows, boot shading, mineral glints, subpixel motion and spray. It also checks the five shared rendering styles. `checks/` is local evidence; do not commit generated files. For the other games see the [lab guide](LAB.md).

## Technical and visual references

[Hypercho: parallax occlusion mapping](https://api.hypercho.com/dictionary/games?slug=parallax-occlusion-mapping&format=text), [landscape sculpting](https://api.hypercho.com/dictionary/games?slug=landscape-sculpting&format=text), [physics materials](https://api.hypercho.com/dictionary/games?slug=physics-materials&format=text), [foot IK](https://api.hypercho.com/dictionary/games?slug=foot-ik&format=text) and [camera smoothing](https://api.hypercho.com/dictionary/games?slug=camera-smoothing&format=text). [Alan Zucconi's sand shading series](https://www.alanzucconi.com/2019/10/08/journey-sand-shader-1/) informed the separation of grazing reflections, small grains and large relief. The character, material and geometry are original to this example. No reference footage, drawings, soundtrack or source textures are included.

Photographs studied only for light, scale and wind marks: [Winnemucca](https://commons.wikimedia.org/wiki/File:2012-10-14_04_Footprints_across_the_Winnemucca_Sand_Dunes_north_of_Winnemucca,_Nevada.jpg), Famartin, CC BY-SA 3.0; [Great Sand Dunes](https://commons.wikimedia.org/wiki/File:Dune_footprints_at_Great_Sand_Dunes_National_Park.jpg), Raechel Romero 1, CC0; [Moonlight](https://commons.wikimedia.org/wiki/File:Moonlight_in_the_Sahara.jpg) and [Caravan](https://commons.wikimedia.org/wiki/File:Caravan_in_the_desert.jpg), Sergey Pesterev, CC BY-SA 4.0. Not redistributed.
