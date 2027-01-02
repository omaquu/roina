# Vulkan export for Windows and Linux x64

The default desktop export uses OpenGL. The [CI packages](https://github.com/omaquu/roina/actions/workflows/blood.yml) `roina-vulkan-windows-x64` and `roina-vulkan-linux-x64` contain Relay, Lantern, Squad and Helio. Keep the executable, SDL dependencies and notices together. Each Vulkan build gets its own directory ending in `-vulkan`, leaving the standard package intact.

## Windows

Install the [Windows build prerequisites](BLOOD.md#build-from-source) and a graphics driver with a 64-bit Vulkan 1.1 loader (`vulkan-1.dll`). Use PowerShell 7 from an x64 developer shell.

```powershell
.\roina.cmd build helio vulkan
.\dist-native\helio-vulkan\Roina.exe
```

The [packager](../native/windows.ps1) downloads checksum-pinned Khronos headers, loader exports and glslang into a temporary directory. It uses lld-link to generate the x64 import library. The Vulkan SDK and shader compiler are unnecessary on the player's machine. The system graphics driver supplies the loader. If it is unavailable, launch the regular OpenGL package. Use `.\roina.cmd build helio both` for standard Windows and offline HTML exports.

Build and exercise the complete Windows Vulkan set with the following commands.

```powershell
.\native\windows.ps1 -Game all -Target vulkan
python tools/qa-blood-vulkan.py --smoke
```

The smoke test checks four offscreen 1280 × 720 RGB captures and Helio's 96-frame shadow replay. Windows CI uses a temporary SwiftShader device, excluded from the artifact. Verify presentation, resizing and performance on a Windows desktop with a physical GPU separately.

## Linux

For Vulkan 1.1 install the [native tools](BLOOD.md#build-from-source) and the additional development packages below on Ubuntu 24.04. A runtime needs SDL2, libvulkan.so.1 and a compatible driver. Extract the inner tarball of a downloaded Linux build to preserve executable permissions.

```sh
sudo apt-get install libvulkan-dev glslang-tools mesa-vulkan-drivers vulkan-validationlayers
./roina build relay vulkan
dist-native/relay-vulkan/Roina
```

## Renderer contract

Select a device that supports a graphics and present queue, BGRA8 UNORM with nonlinear sRGB presentation, coherent host-visible memory and D32 float depth.

- Select `pbr` with standard unindexed triangle lists and optionally `lighting`. Add `shadowmap` for [Helio’s directional shadows](SHADOWMAP.md) and clear coat on devices supporting sampled D32 depth. Use the same Blood Scene and queue as the other exports. Games can update a mesh before its first draw each frame. Keep the 256 mesh IDs, 40-byte vertex, 48-float frame and optional 128-float light buffer. The per-object matrix occupies a 64-byte vertex push constant.
- At build time the [shader exporter](../native/platform/vulkan/export.blood) calls the original material generators. The [build adapter](../tools/blood_vulkan.py) assigns Vulkan bindings, maps Y and clip depth, then compiles SPIR-V. A shader contract mismatch stops the build. No shader compiler runs during gameplay.
- The [device](../native/platform/vulkan/device.h) owns GPU objects on the SDL thread. It selects a compatible queue, presents through a FIFO swapchain and recreates targets on resize. The offscreen test path renders into the same colour format without creating a surface. Captures require transfer-source support. No OpenGL context is created by the Vulkan player.
- The first implementation waits for a submission to finish before recycling command buffers, depth images and host-visible uploads. This limits throughput and avoids overwriting resources in use. GL timer queries are absent. Do not infer frame rate from software-device tests.
- Indexed banks, virtual texturing and WebGPU mesh compute are not supported by this export yet. Use the normal native and browser targets for those games. If the driver cannot initialize, use the regular OpenGL binary.

## Reproduce the Linux comparison

```sh
for game in relay lantern helio; do
  ./roina build "$game" native
  ./roina build "$game" vulkan
done
xvfb-run -a python3 tools/qa-blood-vulkan.py
```

The [comparison](../tools/qa-blood-vulkan.py) checks actual 1280 × 720 RGB captures and 96 recorded frames of draw counts, uploaded bytes, Blood decisions and results. It enables the Khronos validation layer when present. Run with `SDL_VIDEODRIVER=offscreen ROINA_VK_HEADLESS=1` for the offscreen case alone. On Mesa software devices the initial Relay and Lantern captures differed from GL by less than 0.002/255 mean absolute RGB error. On Helio, the animated hard-shadow masks overlapped by more than 99.98% at both tested poses on the software device. Check physical GPU performance, resize stress and device loss separately.
