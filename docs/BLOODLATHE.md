# Bloodlathe actors in Roina

The [agent workflow](LATHE-AGENT.md) can create a GLB from drawings in a trusted, separate Bloodlathe checkout. When a GLB already exists, work entirely offline with Roina. No authoring tools, Python, Node or external GLB files are needed on the player's machine.

## Start with an animated asset

```sh
./roina lathe inspect native/samples/shoal/fish.glb.b64
./roina new swimmer --lathe native/samples/shoal/fish.glb.b64 --clip Swim
./roina test swimmer
./roina build swimmer both
```

Open `dist-web/swimmer.html` offline or start the native binary in `dist-native/swimmer/`. A/D orbits, W/S zooms, C cycles playback, rest and overhead, P pauses, R restarts. To preview the bundled project directly use `./roina run shoal`.

Use an ordinary `.glb` in place of the sample. Inspect lists clip names, the selected clip, duration, node track count, vertices, triangles, joints, PBR pairs and sampled textures as JSON. Choose one clip by exact name or omit it to use the first. Change `clip` in the generated game.json and rebuild to change moves. The new game gets its own asset copy. Removing the authoring checkout will not affect it.

## Integrate in an API 2 game

Select `bloodlathe` and set `"lathe": "actor.glb"` in game.json alongside your other modules. Choose a filename inside the game folder. The [build adapter](../tools/bloodlathe.py) validates binary spans, hierarchy, attribute ranges and animation data. It packs a read-only bank into a temporary Blood source file. The game never executes asset strings. Python handles glTF transport and PNG conversion at build time.

The [Blood sampler](../native/modules/bloodlathe/pose.blood) evaluates local translations, shortest-arc spherical rotations and parent transforms. It applies inverse binds, blends up to four joints per vertex and normalizes normals. Coordinates are in metres with Y up and +Z forward. `actor_pose(seconds, rest)` returns a temporary `lathe.Pose` with ten floats per triangle corner and linear PBR values in roughness/metallic pairs. Use the same material slots when binding the frame. The [viewer](../native/samples/shoal/shoal.blood) fits the bind pose once, updates a dynamic mesh on changed ticks and stops at `actor_last_tick()` for props and one-shot clips. The preview does CPU skinning and decodes the embedded bank for each new pose. For many identical actors share a pose and mesh. This client is intended for asset inspection.

A separate headless Blood call selects a zero-based view row and time column for a Bloodlathe far.json sheet. Set `loops` to 0 for a one-shot. The yaw is in radians from the actor's front towards its left. Supply the actual `seconds`, `sides` and `shots` from the asset.

```sh
python3 tools/modules.py call bloodlathe '{"time":0.5,"seconds":1,"yaw":1.57079633,"sides":32,"shots":8}'
```

This returns row 8, column 4 and phase 0.5. The caller owns texture loading and billboard drawing.

## Import limits

- Binary glTF 2.0 with embedded data, one selected scene and at most one skin. Up to 512 rigid TR nodes, 256 joints, 65,535 vertices and 65,536 triangles. Files up to 32 MiB, packed bank up to 8 MiB. Bake matrix transforms and non-unit scale before export. Components within 0.000002 of unit scale are treated as float32 rounding noise.
- Triangle positions and normals, optional RGB(A), normalized weights, inverse bind matrices and LINEAR translation or rotation channels. No compression, morphs, sparse accessors, animation blending, cloth, hit events or automatic movement from path metadata. The preview respects the Bloodlathe loop flag.
- Opaque surfaces. Up to six distinct roughness/metallic pairs. Embedded RGB(A)8 PNG base colour is sampled at vertices in linear colour space, with repeat, mirror or clamp. No per-pixel maps, alpha, normal layers or skin scattering. Images share a 16-megapixel budget.
- To remove the module, remove its calls, asset and manifest fields. The normal PBR, Prism and Quarry paths do not require a GLB.

## Reproduce

```sh
python3 tools/test-lathe-agent.py
python3 tools/test-bloodlathe.py
./roina test shoal
./roina build shoal both
mkdir -p checks
dist-native/shoal/Roina --benchmark > checks/shoal.jsonl
node tools/qa-blood-dynamics.mjs shoal
```

For broader manual coverage, use a checkout at the pinned upstream revision from the [agent workflow](LATHE-AGENT.md). The following two projects exercise float32 joint scale roundoff, a 51-joint walking rig and a stationary 65-joint mannequin. The model files remain in your own projects.

```sh
./roina new scout --lathe "$LATHE/library/parts/animals/fox/fox.glb" --clip Walk
./roina new mannequin --lathe "$LATHE/library/parts/humanoid/mannequin-m.glb"
./roina build scout both
./roina build mannequin both
```

[Quaternius Animated Fish](https://quaternius.com/packs/animatedfish.html) is CC0. The sample contains a base64 copy of [fish-finned.glb](https://github.com/Sstobo/bloodlathe/blob/8864552388465d9bc22cf5c5f23a01956e9171c6/library/parts/fish/fish-finned/fish-finned.glb) with 8 joints and 502 triangles. See [notices](../native/notices/Bloodlathe.txt) and the [upstream credits](https://github.com/Sstobo/bloodlathe/blob/8864552388465d9bc22cf5c5f23a01956e9171c6/THIRD-PARTY.md). Check distribution rights for your own imported art.
