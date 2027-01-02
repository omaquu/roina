# Roina 0.2.0-alpha · release and distribution

[Gallery](https://omaquu.github.io/roina/) · [SDK](GAME-SDK.md) · [Agent tutorial](AGENT-GAME.md) · [Main builds](https://github.com/omaquu/roina/actions/workflows/blood.yml?query=branch%3Amain)

Version 0.2.0-alpha adds multiplayer, streamed model indices, persistent city junctions, directional shadows and an optional Linux Vulkan build. The gallery shows 28 playable examples and nine comparison builds. New SDK projects stay private to the checkout until they are added to the [catalog](../hub/catalog.json).

## Confirm the version on a phone

Look for **0.2.0-alpha** in the header and City, Squad and Helio in the first three featured positions. If you see the earlier version, reload the [versioned gallery](https://omaquu.github.io/roina/?v=0.2.0-alpha). The release query on the gallery assets changes with the SDK version. For offline play replace any old downloaded HTML with a new export. The version is independent of the pinned Blood compiler.

## What to download

| Need | Use |
| --- | --- |
| Play in a browser | Open the gallery, select a demo, read the controls and launch it. Browser Back returns to the list. For touch devices check the [HTML input guide](TOUCH.md) and build revision. WebAssembly and WebGL 2 are required. |
| Play offline | Download `roina-html` from a successful main export run. Each HTML file works on its own. Optional WebGPU depends on browser and adapter support. |
| Play on desktop | Download `roina-linux-x64` or `roina-windows-x64`. Extract the complete package, including the inner Linux tarball, and launch the selected game's executable. See [runtime requirements](BLOOD.md#get-the-builds). |
| Try Vulkan on Windows from a build containing R-057 | Extract `roina-vulkan-windows-x64` and keep each executable alongside its SDL2 library. See [Windows prerequisites](VULKAN.md). |
| Try Vulkan on Linux | Extract the inner tarball from `roina-vulkan-linux-x64` and run the [supported examples](VULKAN.md). The standard package stays independent of the Vulkan loader. |
| Host a network game | Download `roina-duet-server-linux-x64` and follow [Duet](DUET-SERVER.md) or [Squad](SQUAD.md). Use matching client and server revisions. |
| Create a game | Use a source checkout, [install the tools](BLOOD.md#build-from-source) and follow [the tutorial](AGENT-GAME.md). Keep your game source and manifest in version control. |
| Compare performance | Download `roina-profiles` for the run, then repeat the [recordings](PROFILER.md) on the target machine. |

GitHub Actions retains the export artifacts for 14 days. Sign in to GitHub to download them. For an older build use the desired commit and rebuild from source. Pages hosts HTML and previews. It does not host native packages.

## Release procedure

1. Work on feature branches targeting `develop`. Read [AGENTS.md](../AGENTS.md) and [the handoff](../HANDOFF.md). Confirm the owner authorized promotion before merging a release PR to `main`.
2. Check the candidate tree, the version in [package.json](../package.json), the gallery version, the example descriptions and the links. Keep generated binaries and previews out of Git. Run `git diff --check`, `npm ci`, `npx playwright install chromium` and `npm run verify` with Node 24 and the pinned Blood tools.
3. Review the [gallery checks](../.github/workflows/gen2.yml) and [export checks](../.github/workflows/blood.yml) on the exact candidate. Check both desktop packages, the standalone HTML and the recorded traces. The gallery test opens local files and a nested HTTP URL, checks the manifest and exercises mobile and desktop layouts in Chromium.
4. Promote the tested tree via PR. Check that the release tree still matches the reviewed tree. A main push starts [Deploy ROINA](../.github/workflows/deploy.yml) and [Blood exports](../.github/workflows/blood.yml). Only the Pages deploy job gets deployment permissions. Confirm the deployment revision, [live manifest](https://omaquu.github.io/roina/manifest.json), sample launch and download artifacts. Continue work on `develop`.

## Scope of the alpha

CI checks Windows x64 startup in self-test mode, Linux x64 software graphics, offline HTML and the individual regression recordings. Software graphics can establish output parity. It cannot establish physical GPU throughput, power use, input or audio latency. Check a real controller, headphones, resize, context recovery, a clean install and both rendering paths on target hardware before shipping a game.

[GPU occlusion](MULTI-HIZ.md) needs caller-supplied opaque rectangles. Indexed geometry can fall back to a coarse cut. General scene depth, unrestricted LOD trees and stable cross-version APIs remain open. The published 0.2.0-alpha stores City junctions. Builds containing R-058 also offer [local world saves](WORLD-SAVE.md) in Outposts. No Steam deployment or redistributable installer is included. Review asset rights and [notices](../native/notices/) per package.

## Migration and rollback

The former Three.js games and Atelier launcher were retired from the current source and public build. Their [last pre-migration develop snapshot](https://github.com/omaquu/roina/tree/048c0b82af4dd9609f0b84a7a84786e8e5258c32) remains available. Old game links may change. The new gallery uses `games/<id>.html` relative to the project root.

For a gallery failure, first compare the failing HTML with the checksum in the built `manifest.json`. Reproduce from a clean checkout and check the Pages deployment log. Prefer a small fix on develop and a new release PR. To withdraw the entire alpha with owner approval, revert the release merge on a branch off main, check the tree against the [previous release](https://github.com/omaquu/roina/tree/12b03ef8adfa95b52096e34930cb7547711f7e69), and review the rollback PR before merging. That rollback restores the old site. Keep develop intact and preserve public history.
