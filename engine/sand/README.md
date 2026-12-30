# Soft sand · Blood + JS · ABI 1

Use this module to leave **physical depressions** in a height field. A boot pushes some of the surface into a rim. Loose material flows down steep edges after the boot has lifted. A sliding foot banks material to its sides instead of plugging its own groove. The same sampler drives movement, foot placement and terrain. No Three.js, DOM, renderer, file access or player model is needed for the simulation.

This is a local height-field approximation, not an individual particle solver, a soil density model or a rigid body library. The visible spray is an independent effect. It does not add or subtract terrain mass.

## Start without the renderer

Run this module example from the repository root with Node 24 (ES modules):

```js
import { readFileSync } from 'node:fs';
import { SoftSand } from './engine/sand/soft.js';
import { makeSand, stepSandJS } from './engine/sand/kernel.js';

const open = () => makeSand(new WebAssembly.Module(readFileSync('engine/sand/sand.wasm')));
const ground = new SoftSand((x, z) => -0.3 * z, stepSandJS, open);
ground.press({ x: 0, z: 0, yaw: 0, kind: 'step' });
for (let tick = 0; tick < 60; tick++) ground.advance();
console.log(ground.backend, ground.height(0, 0), ground.store.sum, ground.active);
// Blood -0.048 0 0
```

Omit `open` for the same result with the JS reference. For a bundled web game, share a compiled module, **not** an instance; use `embeddedModule(bytes)` with `?url&inline` as in [Dune Pilgrimage](../../src/games/dune/index.js). A failed initialization, trap or rejected result retires the instance. The host re-reads the unchanged patch and replays the operation in JS, not on top of any partial output. `backend` then reads `JS fallback`. Count `bloodStamps` separately from `bloodSteps`: a flow-only ABI can use the JS pressure stencil. Reset the world on level change with `ground.reset()`. This clears marks and counters, not a failed instance's retirement.

## Contract

- Supply a finite, immutable bed elevation in **metres**, within ±1,000 m, for each `(x,z)` during a level. The simulation plane is right `+x`, forward `+z`, yaw in radians from `+z` toward `+x`. Dune renders `(x, height, -z)`. The 40 mm lattice is world-locked. All cells of a contact patch must be inside `[-2^20, 2^20)` on both axes.
- Call `advance()` once per 60 Hz simulation tick. Use `press` once per real `step` or `land` event, not per rendered frame. For `surf`, sample a swept runner on each side as it moves. Do not call it on airborne or stationary steps. `press` returns whether the contact actually moved material. Use `height(x,z)` for gameplay, `store.offset(x,z)` for the signed change alone, and `store.mm(i,j)` at integer lattice sites. The offset is piecewise linear on the same triangles as the near mesh.
- [Blood](sand.blood) exports `roina_sole(brushPtr, count, ox, oz, fx, fz, kind)`. `ox,oz` are f64 metre offsets from the nearest lattice point (±0.02 m); `fx,fz` are a unit forward vector. Kinds 0, 1, 2 are step, landing, slide. The 33 × 33 i32 output uses positive target depth and negative rim capacity. Nominal maxima are 63, 88 and 40 mm respectively; the actual settled depth depends on orientation, slope, existing deformation and available rim capacity.
- `roina_sand(bedPtr, n, deltaPtr, n, brushPtr, n, reportPtr, 3, width, talus, phase)` accepts disjoint row-major i32 slices (`i + j * width`); width and height independently 3–65. Pointers are byte addresses; lengths count **elements**. Bed within ±1,000,000 mm, delta and brush within ±120 mm. Talus is 1–100 mm per edge, phase 0 or 1. Both exports return the cell count or zero on rejected inputs. Use [the validated host](kernel.js); a malformed raw pointer or slice may trap in the generated boundary code before kernel validation.
- Each cut equals its bank deposit: distribute the smaller of demand and available capacity using differences of integer prefix ratios. After this, exchange up to 3 mm per edge, in alternating traversal directions. For the higher and lower surface, flow requires `surfaceDrop > max(talus, bedDrop)`. This leaves the undisturbed base alone. Roina uses 25 mm over 40 mm (about 32°). A zero brush allows settling without another pressure impulse. See [landscape sculpting and thermal erosion](https://api.hypercho.com/dictionary/games?slug=landscape-sculpting&format=text); the parameters above are project choices.
- `report = [pressed, acrossEdges, towardLowerBed]` is in summed mm per cell. Multiply each by 0.0016 to get litres at this pitch. A moving volume may cross multiple edges. Cumulative flows are **not** a count of distinct litres or a conservation test. Check `store.sum + store.retired === 0` separately. `depthMM` and `rimMM` are peaks recorded on contact, not a live depth probe. `releasedFlow` counts edge transfers on passes without pressure.
- Only 12 patches can settle at once. Each does at most 16 additional sweeps at 30 Hz; calm patches sleep early. Nearby stamps can renew a patch. Bed samples are cached, **not** the mutable displacement. Only changed pages are stored: 2,048 pages × 32 × 32 signed bytes (2 MiB cell payload, plus metadata and scratch). Oldest modified pages are retired at the limit; camera reads do not refresh age. History is session-local and bounded; retired marks are not retrievable. A region can stop updating at the sweep budget even if not in static equilibrium.

## Removal and verification

A new game can keep its own sampler without importing any of these modules. `?game=dune&kernel=js` selects JS for computation. `sand=0` starts with firm ground; **G** suspends/restores both collision deformation and visible tracks without clearing history. **V** only changes shading. The optional [material](material.js) depends on Three.js r187; the numerical module does not. See the [showcase guide](../../docs/DUNE.md) for the controls and evidence.

```sh
# Normal checkout, no Blood installation required.
node --test tests/sand*.test.js tests/dune*.test.js tests/stride.test.js
npm run qa:sand-route
npm run build && npm run qa:dune

# Optional toolchain check. Keep candidate binary separate until reviewed.
mkdir -p checks
(
  set -e
  cd engine/sand
  blood --version
  blood check
  blood lint
  blood test --engine native
  blood build sand --target wasm32-unknown --emit cdylib --release -o ../../checks/sand-candidate.wasm
)
ROINA_SAND=checks/sand-candidate.wasm node --test tests/sand.test.js tests/sand-imprint.test.js
npm run qa:sand-native
sha256sum engine/sand/*.blood engine/sand/sand.wasm checks/sand-candidate.wasm
```

The native replay builds extra fixtures in a temporary project. The browser always exercises the binary embedded in the last HTML build. A candidate pass is not approval to replace the pin; compare it to [the manifest](build.json) and follow [the toolchain policy](../../docs/GEN2.md).
