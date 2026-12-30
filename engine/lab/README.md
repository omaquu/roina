# Trial API 1 · one measured interaction per game

Each prototype is both a playable game and an engine test. The engine runs an optional input tape through the same fixed-step method as a player. A tape is an example, **not** a success condition. The observer sees the resulting simulation state. It never writes to the game, teleports, seeds a fake completion, changes the timer, or dispatches DOM events. No lab assets, browser, Three.js objects or global state belong in this engine module. Removing the lab must not remove gameplay. Default tests run at the game's 60 Hz simulation step.

## Add a test

In `src/lab/trials/` export named object maps (keyed by existing game id) with values in this form:

```js
{
  feature: { fi: "Korkeuskenttä", en: "Height field" }, // distinct, <=26 chars
  how: { fi: "Pidä W pohjassa ja ylitä harjanne.", en: "Hold W and cross a ridge." }, // actionable instructions incl. exact key(s), <=74 chars
  proves: { fi: "...", en: "..." }, // what successful evidence means to a player, <=115 chars
  metric: { fi: "Nousu", en: "Rise" }, // concise, <=24 chars
  demo: [{ticks:40, keys:["KeyW"]}, {ticks:15}], // scripted controls, not engine state
  track(initial) {
    const start = initial.y; // copy baseline scalars, never depend on old mutable references
    return (s, input, game) => { // AFTER every real tick; input is the actual sampled controls for this tick
      const rise = s.y - start;
      return { value: `${rise.toFixed(1)} m`, progress: rise / 2, passed: rise >= 2 };
    };
  }
}
```

The example illustrates the interface, not the actual height-field test. `track` receives `game.s` after initialization. The function it returns observes `game.s`, the consumed input (before edge clearing) and optionally `game` after each simulation tick. Keep observers cheap, pure with respect to game state, and independent across sessions. A returned sample has **value** (short, language-neutral string of numbers/units, <=32 chars), **progress** (finite number 0..1, clamped by host), **passed** (explicit boolean true only after a real state transition, not just input), optional **error** (`{fi,en}` explaining an invariant breach). Null/undefined keeps the previous reading. Return nothing after detecting no change if it saves significant work. Show useful feedback before passing. Incorrect attempts should remain retryable without a reset. Only flag genuine invariant failures. Do not pass idle, on a keypress alone, on an arbitrary frame count, or on an unrelated state change. No special script-only conditions. Avoid tests that require rare RNG or a long wait.

`demo` contains segments of 1 or more integer **ticks**. Start at the unmodified `create()` state. Use valid physical codes in `keys` (including Mouse0, Mouse2); `tap`, `down`, `up` derive from rising, held and falling edges. Optional `action` is a real game HUD action id, emitted once on the segment's first tick. Optional absolute `cursor: [x,y]` in WebGL NDC, or `world: [x,y,z]` for an on-screen target projected with the active camera; never both. Optional relative `dx`, `dy` per tick are paired with `locked:true` **virtual input only**, never hardware pointer capture. `wheel` is in wheel-event units on the first tick. At most 900 ticks (15 s); usually aim for 120–360 ticks. Add a trailing neutral segment if a release or delayed effect matters. A trial ends at the first successful sample even if tape remains. Auto playback starts a fresh game and times out on the last segment if unconfirmed; gameplay remains independent. Use normal gameplay for manual testing. New observer sessions always reset, even after a previous pass.

## Tests

Use `import { Tape, Trial } from '../engine/lab/session.js'` under tests. `const t = new Trial(spec, state, true)` starts the example; false is manual. `const input = t.input(manualInput, project)` where `project([x,y,z])` returns `[ndcX,ndcY]` if world targeting is needed. Call the real `simulate(s,1/60,input,...args)` with the game's actual argument adapter, then `t.observe(s,input,game)` every tick. Read `t.status` (`waiting`, `running`, `passed`, `failed`, `cancelled`), `t.value`, `t.ticks`, `t.progress`, `t.auto`, and `t.done`. Manual input is returned untouched once a test is over. `new Tape(spec.demo).next(project)` can also generate standalone input: `input.world` retains the target array for Node adapters, never use it in the observer or in production simulation. `input.action`, `input.x`, `input.y`, `input.dx`, `input.dy`, `input.locked`, `input.wheel`, `input.down`, `input.tap`, `input.up` follow the production Input shape. Tests must include idle/negative playback and real positive playback; assert independent game outcomes, not only observer flags. Browser QA drives the real projection, draw and game lifecycle separately. Never exercise native pointer lock in tests.
