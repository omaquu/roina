# R-007B · Play an Atelier courier in Dune Pilgrimage

## Try the two offline files

Open the **Roina Gen 2 checks** run for this revision and download the **roina-courier** artifact after the courier job passes. Extract the ZIP. Each of the two HTML files works independently in a desktop browser with WebGL 2. To build the same pair from a checkout with Node 24, run the following commands.

```sh
npm ci
npm run build:atelier
npm run build:forge
```

1. Open `dist-atelier/atelier.html`. Edit a preset in [Anime Atelier](ATELIER.md). Choose **Tallenna JSON** to save a `.roina.json` file.
2. Open `dist-forge/index.html`. You start on the first dune with the original surveyor. Choose **Hahmo** (**Character**) by the compass or press **P**. Click **Tuo JSON** (**Import JSON**) and select the file. You can also try Aila, Otso or Säde directly.
3. Choose **Jatka** (**Resume**). Tap **C** twice from the follow camera to see the face. Walk with **W**, steer with **A/D**, slide with **Shift**, or fly with **Space**. Backquote shows the active loft backend and the number of completed Blood calls.
4. **Palauta** (**Restore**) brings back the original traveller at the current position. Restarting or leaving Dune clears the selection. The recipe stays on your device. The adapter writes no saves and sends no requests.

The importer accepts only a complete [schema 1 recipe](../engine/anime/recipe.js) of at most 8 KiB. GLB and PNG exports are for other viewers. Invalid data keeps the last working character. If a file finishes reading after a newer choice, reset or exit, the old result is discarded.

## Module boundary

The [Forge manifest](../engine/anime/forge.json) identifies `roina.courier` 1.0.0. The [host pin](../tools/forge-pin.mjs) checks the manifest, dependency and installed Three.js versions, Blood 0.0.28, ABI 1, build record and actual WASM digest before either optional build. A pin mismatch stops the build. A blocked or failed WASM instance at runtime computes the same loft using JS. Append `?kernel=js` to choose JS explicitly. The editor and game share a factory, with a separate arena for each actor. No Blood compilation or third-party assets are needed.

Only the Forge build substitutes [one Dune subclass](../src/forge/dune.js) in the game registry. It adapts the existing traveller interface. The original actor remains owned by the scene, hidden during a swap. [CourierSlot](../src/forge/slot.js) builds and poses the replacement before disposing the previous courier. On exit it drops the courier before normal scene disposal. The editor UI stays out of the game.

The [pose adapter](../src/forge/dune-pose.js) uses simulation seconds for blink and hair, and stride radians for gait. In `actor.pose(seconds, pace, phase, bank)` the optional phase defaults to the editor's cadence. The optional bank is the cross slope in local +X radians, zero on level ground. While walking, the pelvis lowers and the knees and ankles fit this slope without tilting the whole torso sideways. Pace reaches the editor's walk at 1.85 m/s and run at 7 m/s. The actor turns from +Z to Dune's −Z local forward, preserving the recipe scale. A staggered stance follows the mean of the two carved grooves in a slide. Foot placement on slopes and in reverse is approximate. Dune's original pressure planner still determines imprints, movement and collision.

## Verify or remove

```sh
npx playwright install chromium
node --test tests/forge*.test.js tests/anime*.test.js
npm run qa:forge
npm run verify
```

The [offline check](../tools/qa-forge.mjs) downloads an edited recipe, uses the game file picker and compares mesh buffers, vertex colours, iris uniforms, crown lining and scale. It checks swaps across rendered frames, reset, invalid data, movement, restart, return to hub, forced JS, blocked WebAssembly and disablement. Node tests cover the editor's pose on the same beat, late file reads, pin tampering and resource disposal.

- Use `?forge=0` on the Forge file for the original game class. Use `?game=hub` to start at the portal.
- Run `npm run build` for the standard hub or `npm run build:dune` for the original sand trial. Neither includes the courier module.
- To check physical removal, use a throwaway checkout with `engine/anime`, `src/atelier`, `src/forge` and `atelier.html` omitted. Keep the host verifier in `tools`. Build the stock hub and compare its HTML digest with a full checkout. The editor, Forge builds and their tests require the optional files. Restore them from the same revision to re-enable both consumers.
