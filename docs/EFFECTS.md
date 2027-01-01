# Blood effects

## Find an effect

Search offline from the repository root. Add `--ready` to return only runnable modules. Windows users can substitute `./roina.cmd` for `./roina`.

```sh
./roina effects --ready
./roina effects portaali
./roina effects wobble
./roina effects jalanjäljet
./roina effects noise dissolve
./roina effects salama
python3 tools/modules.py effects --ready reunavalo
python3 tools/modules.py catalog
```

The [catalog](EFFECTS-CATALOG.md) contains 58 runnable effects. The first 54 slots cover GameDev-AI and slots 55–58 cover [Wobble FX](WOBBLE.md). The search matches every term against names, categories and curated English and Finnish tags. Each result includes a one-based Spectrum slot, a headless command, a source path, game manifest packages, and a pinned upstream link. The search runs offline. No external code is fetched.

## Preview any effect

Copy an editable game or run the built-in one. The two exports use the same Blood sources.

```sh
./roina run spectrum
./roina new gallery --template spectrum
./roina build gallery both
```

Open dist-web/gallery.html or start Roina from dist-native/gallery. Tap A/D or left/right to step through the 58 effects, W/S to adjust power and C to switch between fit, zoom and split. Split uses zero strength on the left. P pauses and R resets. The list wraps in both directions. Set the default id in [gallery.blood](../native/samples/spectrum/gallery.blood) to open another slot. Select 24 to watch UV paint accumulate along a brush path.

## Use a field in a game

```sh
./roina effects salama
python3 tools/modules.py call vfx-dark-lightning '{"x":0.1,"y":0.2,"seconds":1.1,"strength":0.85}'
```

For the 55 RGB fields, use the result's **manifest** packages in game.json. For example, add fxbase and fxmagic once, then call this from Blood.

```blood
let pixel = fx_vfx_dark_lightning(x,y,elapsed_seconds,0.85)
```

All preview functions take f64 x and y measured in half-heights from centre, positive Y up, seconds since activation and strength from 0 to 1. The agent accepts x in [-2,2], y in [-1,1] and seconds in [0,3600]. Each call returns one display RGB sample clipped to [0,1]. Blood fields return an FxRgb and may exceed 1 before output. Values include scene backgrounds. For transparent overlays extract a mask or separate out the lighting terms. The [dispatcher](../native/samples/spectrum/plates.blood) shows the exact calls. The game owns time, damage, input, target selection and retained state.

| Game package | What to reuse |
|---|---|
| [fxbase](../native/modules/fxbase/fxbase.blood) | RGB operations, ramps, distances, repeatable noise and sky. Include with any of the five packs below. |
| [fxmagic](../native/modules/fxmagic/magic.blood) | Fifteen animated spell fields. Sample in local space with a per-cast clock. |
| [fxcombat](../native/modules/fxcombat/combat.blood) | Ten procedural strike fields with a three-second timeline. An animated parry hold leaves simulation time untouched. |
| [fxoptics](../native/modules/fxoptics/optics.blood) | Fourteen previews. Reuse optics_lut on a supplied cube, optics_exposure on measured luminance or optics_fxaa on nine colours. Local SMAA-style edge weights and four-sample coverage resolve illustrate filtering. They do not change driver settings or install a full renderer pass. |
| [fxworld](../native/modules/fxworld/world_fx.blood) | Twelve previews. fx_vision retains map exploration, fx_advect supplies two UV phases, fx_mesh_point samples animated triangles, fx_contact resolves a particle against a signed distance field and fx_paint_stamp writes into a caller-owned UV mask. Grass uses analytic blades. Elemental is a three-pane carousel. |
| [wobble](../native/modules/wobble/wobble.blood) | Water lighting and nine styles, ballistic fireworks and persistent snow displacement. See [Wobble FX](WOBBLE.md) for gameplay inputs. |

Select 55–58 in Spectrum to try the pond, water styles, fireworks and snow. Use W/S in slot 56 to change styles in nine equal bands. A game can call the same field with a fixed strength, or use the underlying functions with game-owned state.

```sh
python3 tools/modules.py call stylized-water '{"strength":0.65,"seconds":1.5}'
```

The fields are original Blood interpretations of the indexed techniques, including compact 2D versions of combat and spell scenes. The painter provides hit-to-UV interpolation and persistent brush strokes. A full model editor, 3D asset packs and renderer-wide postprocessing remain separate. Remove the calls and corresponding packages to opt out.

Spectrum samples a bounded 288 × 162 CPU plane at up to 30 unique animation frames per second plus setting changes. It reuses the same GPU texture across frames. Host.pixels accepts tightly packed RGBA8 rows from bottom to top, 1–4096 per side, on the owning thread. The GL 3.3 and WebGL 2 adapters expose the roinaPlane sampler on unit two, separate from Atlas units zero and one. The adapter borrows pixels only during upload. GPU compute for Prism has a separate shader interface. For production, profile the chosen fields and resolution on target hardware. Selecting a game package does not start a screen-size CPU pass.

## Arcana material calls

The three [agent wrappers](../native/api/) compile a single Blood kernel to Wasm without a graphics context. The returned values describe one sample. Render the complete scene using the SDK.

```sh
python3 tools/modules.py call fresnel '{"cosine":0.5,"power":2,"intensity":3}'
python3 tools/modules.py call dissolve '{"u":0.25,"v":0.5,"threshold":0.14,"width":0.1}'
python3 tools/modules.py call vortex '{"depth":0.5,"radius":1.65,"twist":2}'
```

| Manifest entry | Pure Blood call | Shader code from Blood |
|---|---|---|
| [fresnel](../native/modules/fresnel/rim.blood) | rim_gain(cosine, power, intensity) returns linear rim gain. The example returns 0.75. | rim_glsl() defines rimGain. Add its result times a colour to linear surface light. |
| [dissolve](../native/modules/dissolve/cutout.blood) | dissolve_at(u,v,threshold,width) returns noise, binary coverage and edge emission. UVs repeat at each integer. | dissolve_glsl() defines dissolveAt. Discard zero coverage and tint surviving edges. |
| [vortex](../native/modules/vortex/gate.blood) | vortex_path(depth,twist,radius) returns radius and axial distance in metres and angular offset in radians. | vortex_glsl() defines vortexPath and gateLight. Supply local XY divided by radius, seconds, twist, opening from 0 to 1, and two linear colours. |

Each module is independent and has no mutable global state. Append the selected shader functions once before your fragment main. Call the matching scalar functions in Blood for gameplay, mesh generation or CPU previews. The game owns time, user inputs, colour choices and mesh lifetimes. Avoid precision-sensitive gameplay decisions based on a single fragment. CPU f64 and shader f32 can differ at cut boundaries. To remove an effect, remove its calls, shader inclusion and manifest entry together.

## Run Arcana

```sh
./roina run arcana
./roina new gallery --template arcana
./roina test gallery
./roina build gallery both
```

The [sample](../native/samples/arcana/) combines the three modules on a procedural winged sword. C selects dissolve, Fresnel or vortex. W raises the selected level, S lowers it, A/D turns the sword, P pauses, R resets. Hold S in vortex mode to close the gate. Use the same keys in the offline HTML. The default game template stays Relay.

[Game logic](../native/samples/arcana/game.blood) sets the 48-word frame. [Shaders](../native/samples/arcana/shaders.blood) use word 19 for seconds and 20–23 for threshold, rim intensity, twist and opening. [Sparks](../native/samples/arcana/sparks.blood) sample the same Blood kernels. Up to 96 stars share one dynamic mesh. The client owns its material pipeline on OpenGL 3.3 and WebGL 2. The optional Prism WebGPU backend currently supports the meshasset PBR path only.

## Provenance and checks

[Wobble FX](WOBBLE.md) references the four labs by dxu. Projects that include `wobble` ship the [MIT notice](../native/notices/wobble-fx.txt).

Arcana adapts material techniques from [GameDev-AI](https://github.com/csdjk/GameDev-AI/tree/7fed1ab6d3352e03a2fd4d4890074145889b2e53/skills) under its [MIT notice](../native/notices/GameDev-AI.txt). The three source IDs are fresnel-rim, noise-dissolve and vfx-portal. Roina uses a direct repeating lattice instead of a sampled noise texture, a shared analytic spiral profile and a procedural portal with an independent star mesh. The original Three.js scenes and assets are not bundled. The exporter includes the notice in qualifying desktop folders and the HTML Esc menu.

```sh
python3 tools/test-modules.py
./roina test spectrum
./roina build spectrum both
mkdir -p checks
dist-native/spectrum/Roina --benchmark > checks/spectrum.jsonl
node tools/qa-blood-spectrum.mjs
python3 tools/test-blood-sdk.py
./roina test arcana
./roina build arcana both
mkdir -p checks
dist-native/arcana/Roina --benchmark > checks/arcana.jsonl
node tools/qa-blood-effects.mjs
```

The [offline QA](../tools/qa-blood-effects.mjs) compares 96 ticks, draws and upload samples plus final state with Linux, then tests all three controls at a matching animation time, pause, reset and the license panel.

The [Spectrum check](../tools/qa-blood-spectrum.mjs) compares the native and WebAssembly replay, visits every slot in the offline HTML, checks 58 distinct nonblank scene regions excluding the HUD, verifies motion in all four Wobble scenes and exercises wrap, power, split, pause and reset. The profiles artifact contains spectrum-all.png.
