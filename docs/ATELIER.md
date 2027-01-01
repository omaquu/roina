# R-007A · Roina Anime Atelier

**Resume from another computer**

```sh
git clone --branch feature/r-007-forge-courier https://github.com/omaquu/roina.git
cd roina
npm ci
npm run build:atelier
npx playwright install chromium
node --test tests/anime*.test.js
npm run qa:atelier
```

Open `dist-atelier/atelier.html` directly, or serve this file alone on a static host. Use Node 24, npm and WebGL 2. No workstation files or network requests at runtime. The other targets still build the portal (`npm run build`) and the downhill demonstration (`npm run build:dune`). For shared work read [the current handoff](../HANDOFF.md) first. Do not deploy the site.

## Use the editor

The controls are in Finnish. Pick **Aila**, **Otso** or **Säde**. Drag the actor or turn the wheel; camera buttons show the body, portrait, side and back. **Kierto** toggles automatic rotation. Edit height, build, head and eye scale, three cuts, hair and coat length and five colours. Try **Kävely** (walk) and **Juoksu** (run), pause on a pose with **Pysäytä**. The actor is always dressed. **Tallenna JSON** is the editable source of truth; load it with **Avaa JSON**. JSON input is limited to 8 KiB and validated before replacement. **PNG** saves a transparent view. **Vie GLB** captures a static mesh pose with standard materials, not the live animator or the cel shader. Keep the JSON too.

## Play the character

Use [Forge for Dune Pilgrimage](FORGE.md) to load the saved recipe into the game. The editor and game use the same actor factory, colours and schema. The optional third and fourth arguments of `actor.pose(seconds, pace, phaseRadians, bankRadians)` let a game synchronize steps and fit the soles to a cross slope. The editor keeps its original cadence and level floor.

## GLB appearance

`src/atelier/bake.js` rasterizes the active portrait shader in the head's UV coordinates into a 1,024 × 1,024 embedded texture at export time. It omits the inverted ink shell so a front-face-only viewer cannot draw a black mask. The saved pose includes the current eyelid opening. Pause with eyes open for a neutral model. The QA script reads back the GLB and compares the embedded ink and eye-white regions. Export is static. Retain the recipe to change colours, pose or hair.

## API

```js
import { createCourier } from './engine/anime/index.js';
import { presets } from './engine/anime/recipe.js';
const actor = createCourier(presets[0]); // JS reference, no WASM needed
scene.add(actor.root);
actor.pose(1.25, 0.47); // absolute seconds, pace 0..1
actor.dispose();
```

`createCourier(raw, open)` accepts a factory returning a compiled `WebAssembly.Module`. See [the editor](../src/atelier/main.js) for the embedded version. Each actor has its own arena. `actor.loft.backend`, `bloodCalls` and `calls` record real invocations. `?kernel=js` selects JS. A failed instance retires and computes the same shape using JS. The source of all limits, the full schema-1 keys and examples are [recipe.js](../engine/anime/recipe.js).

[Blood 0.0.28](../engine/anime/anime.blood) validates and expands ascending rings `[y, radiusX, radiusZ, centerX, centerZ]` (metres) with sin/cos pairs from the host. Output is row-major XYZ; the seam is duplicated. See [build.json](../engine/anime/build.json) for exact hashes, tool versions, native checks and release flags. Rebuild only in a candidate directory. The host generates topology, normals and UVs. Three.js draws the 3D surfaces. The coat, hair, hand-drawn facial functions and motion use JS/GLSL; motion is procedural rather than captured or fully skinned. No prebuilt character or third-party drawing is loaded. Slider edits currently rebuild the actor once per dirty animation frame. A production consumer should update paint without changing geometry and test pose-dependent clearance before shipping.

**Reference, not imported code:** [Anime Pilot](https://github.com/andrewtdiz/anime-pilot/tree/acd77b1dc71295ae664a1c0c40779b85bf34cda2) demonstrates code-derived cross sections, shader eyes and procedural gait. These original couriers are not a Clay port or its pilot assets. See [Hypercho cel shading](https://api.hypercho.com/dictionary/games?slug=cel-shading&format=text) for light-band thresholds. This experiment requires neither Clay nor a model download.
