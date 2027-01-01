# Bloodlathe authoring for Roina agents

Use [Bloodlathe](https://github.com/Sstobo/bloodlathe/tree/8864552388465d9bc22cf5c5f23a01956e9171c6) when creating a character, creature or prop from a reference. Use `./roina lathe inspect model.glb` directly if you already have the asset. Building and playing a Roina project from that GLB does not require the authoring checkout.

## Local workflow

The [agent command](../tools/lathe_agent.py) runs the executable from the trusted folder you supply on every call. Use a checkout you have reviewed and prepared separately. Bloodlathe requires its own setup, including Node 22 or newer and Blood. Its Windows workflow uses WSL. The launcher passes arguments directly, runs in that checkout, preserves standard output and returns the tool's exit status. It never clones a repository, runs setup or orders drawings. Upstream code runs with your permissions. Upstream `build` may launch its local loopback viewer.

```sh
LATHE=/path/to/bloodlathe
./roina lathe --root "$LATHE" skeletons
./roina lathe --root "$LATHE" questions person > hero-schema.json
```

Choose the skeleton by the figure's shape and motion. The supported question sets are `person`, `animal`, `fish`, `beast`, `snake`, `crawler`, `chain` and `prop`. Inspect the reference and answer the schema in a separate JSON object, here `hero-answers.json`. A schema lists the questions. It cannot substitute for the answers.

```sh
./roina lathe --root "$LATHE" start hero hero.png "A courier in a blue coat" hero-answers.json
./roina lathe --root "$LATHE" next hero
./roina lathe --root "$LATHE" orders hero body
```

Use a lowercase name with digits or hyphens, beginning with a letter or digit. The picture and answer paths are resolved relative to the calling directory. `start` writes inside the authoring checkout. Follow `next` for the chosen skeleton. `orders NAME [SHEET ...]` prints drawing requests. Review the drawings, save them in the indicated source directory, and check the shape against the reference before approving it. For a body that matches, `./roina lathe --root "$LATHE" shape hero good` records that review. The shortcut that asks another model to review a drawing is excluded. Props also need the measurements described in the [upstream guide](https://github.com/Sstobo/bloodlathe/blob/8864552388465d9bc22cf5c5f23a01956e9171c6/docs/props.md).

```sh
./roina lathe --root "$LATHE" orders hero
./roina lathe --root "$LATHE" check hero
./roina lathe --root "$LATHE" build hero
./roina lathe --root "$LATHE" result hero --json
./roina lathe --root "$LATHE" far hero
```

Use `watch hero` in another terminal during a build. Read any nonzero build or result status before importing. `far NAME [MOVE ...]` is optional and prepares lighter assets and views in the checkout. The GLB import takes the selected model and clip. It does not automatically add the far views to your scene.

## Use the exported model

Check the path printed by Bloodlathe. The example uses its figure directory. Creatures and props have different output folders.

```sh
MODEL="$LATHE/out/figure/hero/hero.glb"
./roina lathe inspect "$MODEL"
./roina new hero --lathe "$MODEL"
./roina test hero
./roina build hero both
```

Choose an animation with `--clip` on `inspect` and `new` when needed. The game keeps its own asset copy. Removing the external authoring tools leaves this project usable.

## Verification

`python3 tools/test-lathe-agent.py` checks argument handling, subprocess behavior and rejected commands without a model generator. All eight question schemas were also read through the CLI using the upstream launcher and its required script/data files at the revision above. The schema check did not run a complete image-to-model build.
