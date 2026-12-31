# Roina Blood engine · API 1

Games here are executable tests of reusable modules. Start with the [Blood runtime](../native/engine/runtime.blood), [draw queue](../native/engine/renderer.blood) and [host interface](../native/platform/driver.blood). The older JavaScript lab of 20 games remains available independently. No game from that lab is required to build the new runtime.

## Get the builds

Open **Actions → Roina Blood exports** at the desired code commit. The [first verified build](https://github.com/omaquu/roina/actions/runs/52950340171) is from 0205ce1. Documentation-only commits can reuse a previous build. The read-only workflow creates three downloads for 14 days.

| Artifact | Launch |
|---|---|
| roina-html | Extract and open either HTML file in a desktop browser with WebGL 2 and WebAssembly. Works offline. |
| roina-windows-x64 | Extract the whole archive. Launch Roina.exe in either sample folder. Keep SDL2.dll and notices alongside it. Requires OpenGL 3.3 and the x64 Visual C++ runtime (VCRUNTIME140.dll). |
| roina-linux-x64 | Extract the inner tar.gz to retain execute bits. Run ./Roina inside either sample folder. Requires x86-64 Linux, glibc compatible with the Ubuntu 24.04 build, SDL2 and OpenGL 3.3. |

Each desktop folder is a possible depot input. Choose the executable inside that folder as the launch target. No Steam credentials, Steamworks features, store listing, uploader or deployment are included. Verify graphics, controller support, redistributables and clean-machine startup on the intended platforms before release. Windows CI runs the binary without opening a window. Linux CI captures a frame with software GL.

**Sund Passage** tests three-wave displacement, normals, floating transforms, hull collision and five gates. Hold W for forward speed or S for reverse. Steer with A/D. Pass between the two tall markers in order toward negative Z. Turn around and approach again if you miss a gate.

**Voxel Citadel** exercises nine adjacent fields with one shared Blood face-mask implementation. Turn with A/D and zoom with W/S. Both samples accept arrow keys, C for view, P or Space for pause, R for reset and Escape to exit.

## Build from source

Use [Blood 0.0.28](https://github.com/anomalyco/blood/releases/tag/v0.0.28) on PATH and Python 3.10+. Linux CI uses Clang and lld 19, including wasm-ld, and libsdl2-dev. A standalone HTML build only needs the compiler, linker and Python. Windows packaging uses PowerShell 7, Python, Clang, lld-link, the Visual Studio C++ tools and Windows SDK. The script downloads the pinned Windows compiler and SDL2 development archive and verifies both digests. The exact Linux setup is in [the workflow](../.github/workflows/blood.yml).

```sh
python3 tools/blood.py build sund html
python3 tools/blood.py build probe native
python3 tools/blood.py build sund both
pwsh -File native/windows.ps1 -Game both
```

The [packager](../tools/blood.py) assembles a fresh temporary package for each target. Output goes to dist-web/NAME.html or dist-native/NAME/. Python and Node are absent from the shipped runtime. The native executable has no JavaScript, WASM or browser dependency. The HTML embeds the Blood WASM and a small adapter for browser events, memory, frame scheduling and WebGL 2 calls. The desktop C adapter binds SDL2, the clock and GL calls. GLSL executes on the graphics device. Blood creates the shaders and controls state, camera, fixed simulation, culling, meshes, HUD and submissions. No Three.js or simulated GPU service is used by these targets.

## Add a sample or reusable module

1. Put a new test in native/samples/NAME with its own game.json. Copy the [voxel descriptor](../native/samples/probe/game.json) as a starting point. The build accepts API 1 and includes only the selected module names. Give source files distinct basenames.
2. In namespace roina, provide a flat @repr(C) Scene with defaults. Supply game_setup, game_tick, game_draw, game_test and game_metric with the signatures in [the sample](../native/samples/probe/probe.blood). Supply vertex_shader and fragment_shader directly or through a module. The build checks these hooks at compile time. Keep reusable features out of the samples.
3. For an optional shared feature add native/modules/NAME/*.blood. Avoid collisions with the existing portable modules voxel, sight, pacing, sand, descent and anime. These six are loaded from their existing source paths after checking compiler, ABI and digest. The packager removes the foreign export attributes only in its temporary copy so ordinary Blood functions may call the kernels. The original source and WASM remain intact.
4. Maintain the [driver contract](../native/platform/driver.blood). A vertex holds ten f32 values for XYZ, normal and linear RGB plus material kind. Submit complete triangles, 0–255 mesh IDs, a column-major model transform and a world-space bounding radius in metres. The camera looks along negative Z with Y up. The projection uses depth 0–1, remapped to GL clip space by the vertex shader. The first 16 floats of the 48-float frame block are the matrix, the next three hold the eye position. The shader owns the rest. Replacing a mesh reuses its slot. Closing the context releases all resources.
5. The host samples drawable dimensions, quit and keys. Tick receives W, S, A and D at indices 3–6. The engine owns pause, reset and camera edges. Simulation runs at 60 Hz with a 15-tick catch-up cap. Use a fresh instance per run and keep persistent scene fields free of borrowed addresses. Games use no network services.

## Evidence and regression checks

```sh
python3 tools/test-blood.py
python3 tools/blood.py test sund
python3 tools/blood.py test probe
python3 tools/blood.py build sund both
python3 tools/blood.py build probe both
dist-native/sund/Roina --self-test
dist-native/probe/Roina --self-test
npm ci
npx playwright install chromium
node tools/qa-blood.mjs
node tools/qa-water.mjs
```

Run a desktop binary with --capture in a writable directory to write roina.ppm. The Linux runner uses Xvfb. The [isolation tests](../tools/test-blood.py) build the voxel sample with the ocean and sailing sample physically absent, reject a changed pin and test all six pre-existing modules together. [Chromium checks](../tools/qa-blood.mjs) exercise real keyboard input, pause, resize, reset, exit, context loss and restart. [Water QA](../tools/qa-water.mjs) reads the shipped vertex shader with transform feedback. Across 588 samples the allowed height error is 0.2 mm and the unit-normal vector tolerance is 0.0001. A deliberately wrong amplitude must fail. Software-rendering correctness results do not measure gaming performance.
