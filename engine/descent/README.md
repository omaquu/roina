# Descent · Blood + JS · ABI 1

A removable scalar step for a **powered sand slide**. No scene, character controller, Three.js objects or sand store required. Each rider owns its own scalar speed in horizontal m/s and its own `Descent` instance. The caller supplies grade, steering, contact detection and a fixed time step. A controller can keep movement in JS while sharing the same acceleration rule with native builds.

## Try it

From the repository root, Node 24, ES modules:

```js
import { readFileSync } from 'node:fs';
import { Descent, makeDescent } from './engine/descent/kernel.js';
const module = new WebAssembly.Module(readFileSync('engine/descent/descent.wasm'));
const rider = new Descent(() => makeDescent(module));
let speed = 7;
for (let n = 0; n < 300; n++) speed = rider.step(speed, -0.53, 0, 1 / 60);
console.log(rider.backend, rider.bloodSteps, speed.toFixed(2));
// Blood 300 15.60
```

An omitted factory selects the reference (`JS`). A failed factory, trap or out-of-range answer retires only this instance, recomputes that same tick using JS and reports `JS fallback`. Invalid arguments throw **before** dispatch, with no change to counters. `reset()` clears counters but does not restore a failed instance. No global selection, automatic compiler upgrade, fetch, memory arena or cross-origin isolation is required. Pass a new factory to create a new rider. See the [actual browser adapter](../../src/games/dune/index.js).

## Numerical contract

`roina_descent(speed, grade, steer, dt) -> speed` uses four f64 values. Each must be finite. `speed` ∈ [−60,60] m/s; `grade` ∈ [−2,2] is vertical rise per horizontal metre along the heading (negative downhill); `steer` ∈ [−1,1], positive right; `dt` ∈ (0,0.12] s. Raw invalid calls return −999. Valid answers are clamped to [−6,23] m/s. The browser uses 1/60 s. Project gravitational acceleration along the tangent, then project back into the horizontal plane:

```text
g = -9.81 * grade / (1 + grade²)
drive = 8 * max(0, 1 - max(0, speed) / 9)
drag = 0.16 + 0.39 * abs(steer)
next = clamp(speed + dt * (g + drive - drag * speed - 0.003 * speed * abs(speed)), -6, 23)
```

This is not a passive rigid-body friction simulation. The low-speed drive lets a player initiate a slide and keep traversing the world on flatter sections. Above 9 m/s only downhill gravity can increase forward speed. Carving costs speed in either direction. The grade in [Dune](../../docs/DUNE.md) spans 1.7 m of the actual contact surface. It is measured along the travel heading, so sliding across a contour is not the same as pointing downhill. Walking, reverse braking, flight, banking, visible spray and groove formation are outside this module.

## Check or remove

`node --test tests/descent*.test.js tests/dune-descent.test.js` checks the pinned source and release, boundary cases, fallback and replay. `npm run qa:descent-native` requires the [pinned toolchain](../../docs/GEN2.md). It checks the native function on the grade and steering samples produced by a real trial. Build a candidate separately, never onto the known-good binary:

```sh
mkdir -p checks
(
  set -e
  cd engine/descent
  blood --version
  blood check
  blood lint
  blood test --engine native
  blood build descent --target wasm32-unknown --emit cdylib --release -o ../../checks/descent-candidate.wasm
)
ROINA_DESCENT=checks/descent-candidate.wasm node --test tests/descent.test.js
sha256sum engine/descent/*.blood engine/descent/descent.wasm checks/descent-candidate.wasm
```

Use `?game=dune&kernel=js` for a no-WASM run. Removing this dependency from a consumer means supplying another `(speed, grade, steer, dt) => speed` step to that consumer. The [sand module](../sand/README.md) is independent: **G** suspends physical marks, not steering or acceleration.
