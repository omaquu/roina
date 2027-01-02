# R-046 · Touch input in standalone games

Build a fresh HTML file with the [SDK](GAME-SDK.md). Older exports, including the first 0.1.0-alpha build, embed the older device adapter. They need a rebuild. No external files or game-specific input code are required.

Open the game in a WebAssembly and WebGL 2 browser. On a touch device, controls appear below the game. Hold W and A or D together in Sund Passage to steer while moving. For games that use combinations, the left and right buttons can be held together. C changes the view or mode, P pauses or resumes, R resets and ESC closes the game. Use Restart to play again or Browser Back to return to the gallery. The first interaction can enable audio where supported.

- ECO starts at up to one device pixel per CSS pixel with a 921,600 pixel budget. Tap ECO to select HD, up to 2× and a 2,073,600 pixel budget. The browser rounds each dimension to an integer. A low-density screen can look identical in both modes. The toggle preserves the simulation. Restart restores ECO.
- Append `?touch=1` to preview controls on desktop or `?touch=0` to hide them on a hybrid device. Fixed replays and benchmarks always use the standard layout.
- The [device adapter](../native/platform/web.js) owns contact IDs, capture, cancellation and canvas size. It passes the seven logical actions and exit in bits 16–23 of raw input word 13. The low 16 pad bits stay independent. The [Blood input mapper](../native/engine/controls.blood) combines simultaneous inputs with arrow, remapped keyboard and gamepad actions. The [runtime](../native/engine/runtime.blood) owns edges, fixed ticks and movement.
- A tap released between frames is retained for one input poll. Blur, page visibility changes and orientation changes drop held contacts. A cancelled pointer releases only its own action. Losing focus or closing the game clears input. A game should never poll browser events directly.

## Verify the exported games

```sh
./roina test relay
./roina build relay html
./roina build sund html
node tools/qa-blood-touch.mjs
```

The [offline regression](../tools/qa-blood-touch.mjs) uses Chromium touch emulation with software WebGL. Check the game in portrait and landscape on physical devices as well. Test notches, browser chrome, browser Back, split-screen resizing, audio unlock and interruption by an incoming call. Device latency and frame rates require hardware measurements.
