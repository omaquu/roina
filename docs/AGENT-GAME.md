# Build a Roina game with an agent

Use [the SDK](GAME-SDK.md) from the root of a source checkout. This exercise creates **Slipstream**, a copy of Relay with a speed boost after a successful gate. It keeps both exports on the same Blood source. The original Relay remains a regression control.

## Give the agent a playable target

> Create a new Blood game named slipstream from Relay. Clearing a nonfinal gate grants 12 simulation ticks of forward boost. Keep steering and reverse speed unchanged. Verify the boost expires and the course remains winnable. Test a packaged desktop game and a single offline HTML file. Report controls, paths, results and any device coverage still missing. Leave publishing to the owner.

For another game specify the player's goal, one repeatable action, how to win or lose and the target devices. Reuse an existing project when requested. Ask before replacing work.

## Choose a starter and inspect its sources

Install the [pinned build tools](BLOOD.md#build-from-source). Run the following in a POSIX shell. On Windows see the [PowerShell commands](GAME-SDK.md#first-game).

```sh
blood version
blood guide
./roina new --help
./roina modules
./roina examples ocean
./roina new slipstream --template relay --title "Slipstream"
```

Check for Blood **0.0.28**. Run `new` once. The CLI creates `native/samples/slipstream/` and refuses to overwrite a directory. Inspect the copied `game.json`, `game.blood`, `scene.blood` and `geometry.blood`. Keep your game in this folder. Register shared features in [native/modules](../native/modules/) only if they can be used independently of this game.

| Need | Starting point |
| --- | --- |
| Gates, PBR and progressively detailed meshes | `--template relay` |
| Navigation, including a walkable OBJ | `--template terrace` or `--template crossing` for planar routes |
| NPC culling and routes | `--template patrol` |
| Seeded river, hamlets, bridges and trees | [Valley](VALLEY.md) · `--template valley --seed 731` |
| Seeded streaming terrain and NPCs | `--template frontier --seed 731` |
| Physics or strand dynamics | `--template kinetic` or `--template silk` |
| Reusable visual effects | `--template arcana` or `--template spectrum` |
| Import your own mesh or animated actor | `--model scene.obj --paged` or `--lathe actor.glb` |
| Waves, sand deformation or stereo audio | `--template sund`, `--template sand` or `--template echo`. Sund and Echo use API 1. Keep their existing hooks or choose Relay for API 2. |

## Add one rule and its test

Edit **only** the copied `game.blood`. Add this field inside `Scene` after `gates`. The runtime restores defaults when the player presses R.

```blood
    boost: i32 = 0
```

In `game_tick`, replace the original `let distance = ...` line. Only forward motion gains speed. Idle and reverse ticks still run down the timer.

```blood
    let drive = keys[3]-keys[4]
    let speed = if drive > 0 && s.boost > 0 { 0.30f64 } else { 0.20f64 }
    if s.boost > 0 { s.boost -= 1 }
    let distance = s.progress+drive.to_f64()*speed
```

Replace the single line `if distance >= next { s.gates += 1 }` after the missed-gate check. Preserve the final clamp on progress.

```blood
    if distance >= next {
        s.gates += 1
        s.boost = if s.gates < 7 { 12 } else { 0 }
    }
```

Append this test at file scope. Keep the existing completion and missed-gate tests.

```blood
test "clearing a gate boosts the next twelve ticks" {
    let s = Scene { progress:6.9 }
    let keys: [i32;11] = [0;11]
    keys[3] = 1
    game_tick(mut s,keys)
    assert s.gates == 1 && s.boost == 12
    for _ in 0..12 { game_tick(mut s,keys) }
    assert s.boost == 0 && std.f64.abs(s.progress-10.7) < 0.000001
    game_tick(mut s,keys)
    assert std.f64.abs(s.progress-10.9) < 0.000001
}
```

## Verify both packages

```sh
./roina test slipstream
./roina build slipstream both
dist-native/slipstream/Roina --self-test
mkdir -p checks
dist-native/slipstream/Roina --benchmark > checks/slipstream.jsonl
```

The test command stages the modules and host, then runs Blood check, lint and native release tests. The packaged self-test runs `game_test`. The benchmark requires a working GL context. Preserve the whole desktop folder and open `dist-web/slipstream.html` with networking disabled. Both versions use W/S to drive, A/D to steer, P to pause, C to change view and R to reset.

1. Hold W and cross the first gate in the center. Steer left with A to reach the second gate. Pause, resume and reset. The counter must return to zero.
2. Check the replay by appending `?qa&benchmark` to the HTML URL. Compare the 96 mesh rows and final result in `roinaProfile.rows` with the native JSONL. The [Relay harness](../tools/qa-blood-sdk.mjs) shows the comparison. It has fixed Relay paths and expectations, so adapt it for your own client.
3. Exercise the new rule separately. The default tape stops short of the first gate. With W held from tick 1 in a fresh scene the craft must travel 7 m by tick 35, 10.6 m by tick 47 and 11.2 m by tick 50. Use the `?qa` entry point and `roina.metric()` with controlled frame steps to check this independently of screen refresh.

## How to extend the game

Use `let` for mutable locals. Blood parameters borrow by default. Write `mut` in the signature and at the call site for mutable borrows, as in `game_tick(mut s,keys)`. Use `move` when transferring ownership. Never keep borrowed buffers in persistent scene state. Use `.len()` on slices.

Keep gameplay decisions in the fixed 60 Hz simulation. Read the [resolved actions](../native/engine/controls.blood) from the tick slice. Keep simulation and NPC movement independent of draw visibility. Put uploads and submissions in setup and draw hooks with `needs { Host }`. The [runtime](../native/engine/runtime.blood) provides the host. A browser or SDL adapter only handles device operations. Keep disk access in host-side tools or explicit I/O boundaries.

Find reusable modules before writing a new one.

```sh
python3 tools/modules.py catalog
python3 tools/modules.py call navmesh '{"closed":1}'
./roina effects water
```

The catalog lists headless calls, their arguments, units and limits. The navigation probe returns four points on a detour across the bridge at −4000 mm. For an interactive game, inspect the matching sample manifest and copy the required module names and initialization into your project. The effects search returns a `manifest` list and an `example` command. Keep dependencies together, for example `vmesh` requires `clusterlod`. Follow the [game hook contract](GAME-SDK.md#contract-for-games-and-agents) and the [threading rules](BLOOD.md#threading-and-ownership).

Finish with a small source diff, the commands you actually ran, their outcomes and the package paths. Flag untested systems explicitly. A local game stays outside the public gallery until selected for publication.
