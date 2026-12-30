# Frame pacing · portable Blood kernel · ABI 1

Use this to summarize a short window of **submitted-frame intervals**. It does not measure GPU execution, display presentation, the simulation tick rate, or time spent in a particular subsystem. It does not cap or change frame rate. This module has no game, Three.js, DOM, URL, storage, timer or worker dependency. The caller supplies timestamps and decides when to take a snapshot.

## Use without the lab

```js
import { FrameWindow } from './window.js';
import { makePacing } from './kernel.js';

// Pass () => makePacing(compiledModule) as the optional constructor argument
// for Blood. Passing no argument selects the independent JS reference.
const frames = new FrameWindow();
frames.push(1000);  // first completed draw, ms
frames.push(1018);  // 18 ms
frames.pause();     // skip the next gap; keep recorded samples
frames.push(9018);
frames.push(9052);  // 34 ms
const stats = frames.snapshot(); // frames = 2, p95Ms = 34, over33 = 1
frames.reset();     // new playthrough: no samples and no previous timestamp
```

- Feed `performance.now()` after submitting a draw, **not** clamped simulation `dt`. `push()` keeps the last 240 positive gaps in chronological order in a ring. It never sorts or allocates on the hot path. A reset or pause discards the next interval; a reset also empties the window. An empty snapshot is `null`.
- Frame rate = `1000 * frames / elapsedMs`. Percentiles are nearest rank: sorted index `ceil(p * count / 100) - 1`. Stalls are strict `>33` and `>50` milliseconds; one 51 ms gap counts in both. Short samples are noisy. At 60 fps the presentation budget is about 16.7 ms, not an instruction to force 60 fps. See [Hypercho: frame pacing](https://api.hypercho.com/dictionary/games?slug=frame-pacing&format=text) and [frame budget](https://api.hypercho.com/dictionary/games?slug=frame-budget&format=text).
- The in-game lab takes a snapshot about four times per second while playing and again on completion. The inspector labels `Blood`, `JS` or `JS fallback`. `?profile=0` disables this meter; `?kernel=js` selects JS; `?lab=0` skips the adapter. The browser streaming benchmark is independent and uses full-route, not rolling, intervals.
- Each meter owns one private instance and one reusable 16-byte-aligned arena. Share only compiled code. If opening or measuring fails, retire the trapped instance for this meter and recompute the **same window** from the ring in JS. Neither backend may mutate caller-owned inputs or expose the arena.

## ABI and upgrades

[Blood source](pacing.blood) · [Manifest](build.json) · [JS reference and host](kernel.js) · [Toolchain](../../docs/GEN2.md)

`roina_pacing(inputPtr, inputCount, outputPtr, outputCount)` receives byte pointers and element counts. Provide disjoint, aligned, in-bounds f64 buffers. The kernel sorts its scratch input in place. Input: 1–240 chronological intervals in ms, positive and at most 86,400,000; the host also validates finite FPS. Output: exactly eight f64 values in this order: elapsed ms, FPS, p50, p95, p99, max, number over 33, number over 50. Success returns the number of input intervals. A rejected shape or interval returns zero. Invalid raw slices outside linear memory may trap before the function body; use the validated host. It checks outputs, including count, finite values, ordering and strict thresholds, and reacquires views after possible memory growth.

From the repository root, with the [pinned compiler](../../docs/GEN2.md) and LLVM tools on PATH:

```sh
mkdir -p checks
(
  set -e
  cd engine/pacing
  blood --version
  blood check
  blood lint
  blood test --engine native
  blood build pacing --target wasm32-unknown --emit cdylib --release -o ../../checks/pacing-candidate.wasm
)
ROINA_PACING=checks/pacing-candidate.wasm node --test tests/pacing*.test.js
sha256sum engine/pacing/*.blood engine/pacing/pacing.wasm checks/pacing-candidate.wasm
npm run build && npm run qa:lab
```

The candidate is tested separately. The browser still runs the reviewed `.wasm` embedded in the HTML. Never promote a new compiler or binary just because it builds.
