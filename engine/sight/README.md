# Sight · portable Blood kernel · ABI 1

Use this for **persistent radius-based map visibility**. A tower, a moving unit or a sensor can reveal cells. This is not wall occlusion, detection by raycast, or a GPU pass. The caller owns the map, chooses friendly observers, decides when to update and decides what to draw. No game, Three.js, DOM, worker, storage, clock or URL dependency in the [kernel](kernel.js).

## Use without Iron Dominion

```js
import { makeSight, stepSightJS } from './kernel.js';

// Use makeSight(compiledWebAssemblyModule) instead for the Blood path.
const step = stepSightJS;
const grid = new Uint8Array(6);
const map = { width: 3, originX: -3, originZ: 1, spacing: 2 };
step(grid, new Float64Array([-3, 1, 1]), map); // 2 0 0 | 0 0 0
step(grid, new Float64Array([-1, 1, 1]), map); // 1 2 0 | 0 0 0
step(grid, new Float64Array(), map);           // 1 1 0 | 0 0 0
```

- `[x,z,radius]` triples use world units on the horizontal plane. The origin is the center of the first cell. `index = column + row * width`; positive rows follow +z. Radius must be positive to reveal anything. The strict test is `dx² + dz² < radius²`, so a cell exactly on the circle is out of sight. Observers combine by union. No observers is valid.
- `0` = never seen, `1` = explored but no longer visible, `2` = visible now. Each call ages previously nonzero cells to `1`, then marks visible cells `2`. Persist the grid, not the instance. Use a fresh zeroed grid for a new world. Share only the compiled module, not an instance or mutable memory.
- Up to 65,536 cells and 1,024 sensors. `Uint8Array` cells must form a nonempty rectangle. Triples in `Float64Array`, positive finite spacing, finite coordinates and radii. The host also bounds extreme magnitudes to keep squared distances finite. Inputs cannot overlap.
- The host checks both range and history transitions before committing a result. A new sensor can reveal a hidden cell directly, but not create an unexplained memory. An explored cell cannot become unknown. With no sensors nothing can be visible. These inexpensive guards are not a substitute for kernel parity tests.
- Raw `roina_sight(sensorPtr, sensorF64Count, historyPtr, cellCount, width, originX, originZ, spacing)` takes five unsigned 32-bit integers then three f64 scalars. Pointers are byte addresses, counts are **elements**, not bytes. Returns cell count or zero on bad shape. Do not bypass the host for unvalidated inputs. The host borrows private aligned scratch memory, reacquires views after the call and copies back only valid complete results. On a trap or invalid output, discard the instance and rerun the same step from the original grid in JS.

## Current consumer and opt-out

[Iron Dominion](../../src/games/iron/vision.js) has a 48 × 34 grid with first center (−47, −33), spacing 2, fixed sight radius 15 and mobile radius 12. It runs once at sector creation, then at 6 Hz from the fixed simulation. Saves still hold a plain array. A linear-filtered red texture uses values 255, 134, 0 for fog, memory and clear. Continuous unit targeting uses the same strict radius at the actual position, **not** the filtered visual. See [Hypercho: fog of war](https://api.hypercho.com/dictionary/games?slug=fog-of-war&format=text); the numeric settings here are specific to Roina.

Use `?game=iron&kernel=js` for a JS-only run. To remove the WASM dependency in a new consumer pass no compiled module and use `stepSightJS`; the standalone simulation also runs without an instance. Don't reuse explored state after switching games. Update the grid on the terminal tick even if the game stops between scheduled updates. Losing all observers must leave memory, not live vision. See the [toolchain and release notes](../../docs/GEN2.md).

Native and JS tests share a scout fixture. The optional [native replay](../../tools/qa-sight-native.mjs) also captures moving observers from seeded game simulations, encodes JS reference grids as runs, and checks every native cell at every sight update in a temporary project under `checks/`. This tests the same sight inputs, not a native port of the whole game. The built-file check moves real rovers with a right-click, verifies draw submissions, texture versions, restart, forced JS and blocked WASM. A separate [GPU readback](../../tools/sight-pixels.mjs) samples the actual fog mesh and shader in isolation at one pixel per world cell, then reverses it as a negative control. The live scene and its camera are unchanged.

```sh
# Optional; requires the pinned Blood and LLVM tools, not needed to play.
mkdir -p checks
(
  set -e
  cd engine/sight
  blood --version
  blood check
  blood lint
  blood test --engine native
  blood build sight --target wasm32-unknown --emit cdylib --release -o ../../checks/sight-candidate.wasm
)
ROINA_SIGHT=checks/sight-candidate.wasm node --test tests/sight.test.js
npm run qa:sight-native
sha256sum engine/sight/*.blood engine/sight/sight.wasm checks/sight-candidate.wasm
# The browser tests the shipped binary, not the loose candidate.
npm run build && npm run qa:sight
```
