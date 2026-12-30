# Roina Engine Lab · 20 playable tests

[Remote handoff](../HANDOFF.md) · [Contributor instructions](../AGENTS.md) · [Add a test](../engine/lab/README.md) · [Frame meter](../engine/pacing/README.md)

**Start here:** open the built `dist/index.html` in a desktop browser. Choose **Näytä koe** to see a [walk and downhill slide](DUNE.md) or **Testaa itse** to play. Hold **W** to the crest. When the measured value reads **SHIFT**, hold **Shift** to carve 70 m. **P** pauses or restarts; **F8** demonstrates the same goal from a fresh start. The **EN** button switches the test interface and instructions to English. The Dune field guide is bilingual too. Some original game text remains in English.

## What the controls do

- Select a portal with the arrow keys, A/D, the mouse wheel or a thumbnail. The header tells you **what is being tested**; the short instruction tells you how. **All tests** opens a grid with the feature on every card. Clicking one launches manual play.
- **Try it yourself** keeps the original game playable. The test bar measures a result, not a keypress or time survived. When the test passes, play can continue. A normal game loss is not a successful test. A check mark means that this interaction passed, not that every feature, frame or level is correct.
- **Run example** (**F8**) starts a new session and feeds the same controls through the regular 60 Hz simulation. It shows held keys and, where needed, a projected pointer target. An example can fail. A gameplay key, click or wheel interrupts it; a partial attempt cannot turn into an automatic pass. Choose **Try it yourself** to start a clean manual measurement. Use **F2** or the chevron to collapse the bar. **P** pauses, including during a batch. Resume or retry that step from the pause menu.
- **Run all 20** clears old readings and runs the examples one by one. Keep the tab visible. The test holds its last frame briefly, then the engine disposes that game before starting the next one. **Stop** returns only completed readings. The report opens on completion. **Results** reopens it from the hub. Click a row to replay that test. **Save JSON** downloads `roina-tests.json` without contacting a server. A browser or sandbox can restrict downloads; open the local HTML directly if needed.
- **Test settings** (sliders icon) changes subsequent tests in the current tab. Switch the compute path, terrain workers, the optional refill experiment and frame analysis there. **Defaults** previews the standard choices; **Apply settings** activates them. Closing without applying discards edits. Reload to restore the initial URL options. Results retain the settings used for each run. Language is the only preference saved by the lab when browser storage is available.
- **Backquote** opens the existing developer inspector. It distinguishes terrain workers, actual sight backend and the frame analysis backend. Free camera suspends simulation and sampling. **M** toggles audio. No sound is necessary for the tests.

## What counts as a pass

Each row is a production adapter in [the trial catalog](../src/lab/specs.js). Most are integration tests of game logic running on the shared clock, controls and renderer, **not** claims that every mechanic is already a reusable Blood module. Their order follows the portal hub.

| Game / URL id | Focus | Try it | Evidence required |
|---|---|---|---|
| Dune Pilgrimage · `dune` | Sand sliding and tracks | W until the SHIFT prompt, then hold Shift down the slope. A/D steers. | 12 physical steps, a retained print and real settling, then one accelerating 70 m slide with ≥16 m drop and two surviving ruts. |
| Relic of the Sunken Temple · `temple` | Climb and checkpoint | WASD to each brazier, E at both, Space by the ledge. | Both lit, positive climb, new checkpoint at the upper position. |
| Cyber Breach · `cyber` | Recoil and reload | A briefly, Space to shoot, R to reload. | Kick and ammunition change on the shot, then a completed reload restores 18 rounds. |
| Aether Lanes · `aether` | Group proximity | Start moving with W+D alongside the blue wave. | Accumulate 6 m east while three moving middle-lane allies are within 6 m. |
| Iron Dominion · `iron` | Fog of war and map memory | D to pan, right-click east of the squad. | Ordered rovers move over 5 m and still see at least 30 cells they newly revealed since that order. Previously visible ground becomes remembered. |
| Crypt of Ash · `crypt` | Area spell reach | Hold W for 1.5 s, stop and wait for [X]. Press X, then Q. | Frost damages and slows two targets on opposite sides of 5.35 m. Sunburst hits the nearer one and spares the farther one. Ring graphics alone are insufficient. |
| Skybound Clockwork · `skybound` | Double jump | Space from the ground, Space in midair, land. | Spend and recover a midair jump across the three movement stages. |
| Chronicles of Vael · `vael` | Quest state machine | 1, **Take the quest**, G, 1. | Talk, accept, open roads, travel and enter the Willow Ford battle. |
| Shattered Crown · `crown` | Roll and stamina | A + Space, then wait. | Protection ends before the roll; the 24 stamina cost recovers. |
| Horizon Wilds · `wilds` | Swim transition | Walk straight into the lake with W. | Enter swimming from land and travel 5 m in the water. |
| Deep Core 2.5D · `deep` | Mining and loot | Hold S + F. | Remove three blocks and receive the corresponding resources. |
| BlockCraft Infinite · `block` | Terrain streaming | Hold W + left Shift straight ahead. | Move two chunk boundaries, drain the pending work and verify the full 61-tile disk at the new center. |
| Zero Hour Extraction · `extraction` | Pack slots and weight | W to the case, E, choose Iridium (1–3), then X. | Return the same iridium to its source case; six occupied slots and 7 kg are released. |
| Nordic Flight · `nordic` | Takeoff and flight arc | Space to start, Space at **SPACE NOW**, wait for landing. | Lift above the lip, then record distance on contact with the snow. |
| Arcana Duel · `arcana` | Summon and end turn | 1 picks the owl, D places it, Space resolves. | A card becomes a unit, costs mana, and a new round refreshes mana. |
| Gridopolis Sim · `grid` | Road connectivity | 2 to build a house one empty tile away from the road; 1 to bridge the gap. | The same disconnected house comes online and population capacity increases. |
| Apex Striker · `apex` | Ball deceleration | Hold D + Space at kickoff. | A free shot travels at least 4 m and slows before the next possession. |
| The Hollow Signal · `hollow` | Footstep noise | Sprint with W + Shift, switch to W + C. | Alert the listener, then move 1.5 m quietly with reduced detection range. |
| Cretaceous & Dust · `frontier` | World state recall | W for 1 s, E, V, H, V, V. | Each world resumes at the saved position and time with its own tracked or mounted state. |
| Tide Choir · `tide` | Ring timing window | A/D to line up, Space at **NOW**. | A scored ring inside the window; the signed error in ms distinguishes early and late. |

## Reproducible entry points

Append the query to a file URL or local HTTP path, for example `file:///…/dist/index.html?game=iron&demo=1&lang=en`. A plain file path with a `?` typed into a file manager is not a URL.

| Query | Meaning |
|---|---|
| `?demo=all` | Run the complete tour from a clean report. |
| `?game=dune&demo=1` | Walk in close view, compare relief, then carve downhill. **C** camera, **L** sunlight, **V** micro-relief, **G** physical deformation. |
| `?game=iron&demo=1` | Replay the scouting order with the [sight grid](../engine/sight/README.md). |
| `?game=block&jobs=4&refill=1&demo=1` | Four terrain workers; [bounded refills](REFILL.md) explicitly enabled. |
| `?game=block&jobs=0` | Synchronous JS terrain, no worker; does not force the independent meter to JS. |
| `?kernel=js&demo=all&lang=en` | English tour with JS compute. No game-wide renderer swap. |
| `?profile=0` | No lab frame analyzer, percentiles or exported pacing. The inspector still has its separate, smoothed FPS estimate. |
| `?lab=0` | Original hub, full drawing viewport, no observer/tape/scoreboard/meter. |

The normal renderer is **Three.js / WebGL 2**. Five embedded WASM modules use Blood 0.0.28: BlockCraft's worker face mask, Iron's sight grid, the shared [frame meter](../engine/pacing/README.md), Dune's [sand pressure and flow](../engine/sand/README.md) and its [downhill acceleration](../engine/descent/README.md). Remaining game logic runs in JS. Failed workers revert to synchronous JS; other failed instances retire and replay the same input in JS. A passing gameplay test on a fallback is valid gameplay evidence, **not** proof that Blood ran. Check each actual backend in the export, including `sand.slide`. A dedicated WebGPU compute test is separate from the renderer.

## Verify from a clean checkout

```sh
npm ci
npx playwright install chromium
npm run verify
npm run qa:lab
npm run qa:lab -- --tour-only --js
npm run qa:lab-layout
npm run qa:dune
npm run qa:dune-layout
npm run qa -- --memory
node tools/subpath.mjs --memory
# Optional second implementation
npx playwright install firefox
npm run qa:lab -- --tour-only --firefox
```

`qa:lab -- --smoke` covers real keyboard input, both languages, restart, projection, settings and download. The full command also checks interruption, retry during a batch hold, mixed backends, disabled profiling, blocked WASM, opt-out and an uninstrumented `file:` tour with **no `?qa`**. The tour checks every visible pass against the downloaded report. `--tour-only` runs the tour without the control checks; `--js` additionally selects four JS terrain workers and the experimental refill policy for that tour. Browser QA suppresses native pointer capture, never the game's regular keyboard or pointer input. It writes ignored, build-identified reports under `checks/lab/`. It does not publish or upload results.

### Reading the report

`qa:lab-layout` is a separate geometry check. It reflows actual localized copy in the production interface, checks control hit targets and measures overlaps at representative desktop, narrow and portrait sizes. It never writes a gameplay result. `qa:lab-state` deliberately controls a separate local instance to test a resize on a click tick, free camera, a forced loss during a tour, and the pause and meter boundaries. Neither test counts as a tour result.

`schema: 1` retains one latest completed row per game in catalog order. `status` is `complete`, `running`, `stopped` or `manual`; **complete does not imply passed**. Check `passed`, `failed`, `total`, every row's status, `example`, fixed `ticks`, `value` and optional failure `reason`. A single replay replaces its row and makes the list a manual collection, not an untouched batch. Rows include requested `options`, actual `pipeline`, optional `terrain` and `sight`, and `pacing` at the moment the goal settled, or `null` when disabled or no gap exists. `pacing.backend` is the analyzer, not the renderer or the game implementation. `frames` counts up to 240 intervals between completed draw submissions. These are CPU-side submission intervals, excluding pauses and free camera, not GPU or display timing. They are not a benchmark of kernel speed. Use the [separate streaming protocol](STREAMING.md) to compare scheduling, and never pool different builds, browsers or hardware.

The bar consumes its own part of the viewport, with matching camera and input coordinates. The supported play target remains a WebGL 2 desktop browser, keyboard and mouse. A responsive menu does not imply touch controls, a native Steam build or a mobile export.
