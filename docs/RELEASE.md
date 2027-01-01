# Preparing a Blood engine release

Development stays on `develop`. Treat `main` as a release decision. A push to main runs [Deploy ROINA](../.github/workflows/deploy.yml), which builds the existing browser lab and publishes its `dist/` directory on Pages. That workflow does not package or distribute the Blood SDK. Keep it unchanged unless replacing the live lab is an explicit release objective.

## Candidate checklist

1. Merge reviewed engine changes in dependency order into develop. Rebase or retarget stacked reviews after the parent lands. Verify the final develop commit and open a release PR from develop to main. Check the **whole** diff against main, especially Pages, assets, notices, generated binaries and workflows. Record the previous live commit.
2. Require [Gen 2](../.github/workflows/gen2.yml) and [Blood exports](../.github/workflows/blood.yml) to pass on that candidate. The workflows now also target PRs to main. Confirm the three platform artifacts come from the same tested revision. Build a fresh project with the documented pinned compiler and compare CPU fallback, optional compute, input, audio, pause, resize and reset.
3. Extract the packages on clean Windows and Linux machines. Verify SDL dependencies, notices and sidecars next to each executable. Exercise both offline HTML backends. Record hardware, driver, resolution, p50 and p95 frame time, peak memory and visible regressions. Use real hardware for performance decisions. CI software rendering only establishes correctness.
4. Decide the release scope and version, document experimental features and known limits, check redistribution rights and include build instructions and notices. The SDK currently ships as source with a pinned external compiler. The sample archives are runnable example games. A Steam release needs its own game packaging and storefront testing.
5. After owner approval merge the release PR, confirm the expected Pages site, and tag the exact tested release tree. If the tree differs, rebuild and verify before publishing. Attach durable versioned SDK source, desktop and HTML packages, checksums and release notes to a GitHub Release. CI artifacts expire after 14 days.

## After release

Continue normal feature PRs against develop. Merge any main-only fixes or release metadata back into develop. Use a separate reviewed release PR for the next version. For a live regression revert the release change on main through a reviewed PR and verify Pages. Retain the previous known-good packages and tag for users. Avoid rewriting branch history.
