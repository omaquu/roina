# Blood effects · R-034

## Find an effect

Search offline from the repository root. Add `--ready` to return only runnable modules. Windows users can substitute `./roina.cmd` for `./roina`.

```sh
./roina effects --ready
./roina effects portaali
./roina effects noise dissolve
./roina effects salama
python3 tools/modules.py effects --ready reunavalo
python3 tools/modules.py catalog
```

The [catalog](EFFECTS-CATALOG.md) indexes 54 upstream directories. Search matches every term against names, categories and curated English and Finnish tags. The JSON status **blood** means an agent can use the module in game.json and invoke its headless sample. **reference** means no port is available. Reference entries have a null module and no executable command. Follow their pinned source links only for further research. There is no runtime network dependency or automatic code download.

## Call an effect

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

Adapted from [GameDev-AI](https://github.com/csdjk/GameDev-AI/tree/7fed1ab6d3352e03a2fd4d4890074145889b2e53/skills) under its [MIT notice](../native/notices/GameDev-AI.txt). The three source IDs are fresnel-rim, noise-dissolve and vfx-portal. Roina uses a direct repeating lattice instead of a sampled noise texture, a shared analytic spiral profile and a procedural portal with an independent star mesh. The original Three.js scenes and assets are not bundled. The exporter includes the notice in qualifying desktop folders and the HTML Esc menu.

```sh
python3 tools/test-modules.py
python3 tools/test-blood-sdk.py
./roina test arcana
./roina build arcana both
mkdir -p checks
dist-native/arcana/Roina --benchmark > checks/arcana.jsonl
node tools/qa-blood-effects.mjs
```

The [offline QA](../tools/qa-blood-effects.mjs) compares 96 ticks, draws and upload samples plus final state with Linux, then tests all three controls at a matching animation time, pause, reset and the license panel.
