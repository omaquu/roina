# Linux Vulkan export

The default desktop export uses OpenGL. For the Vulkan 1.1 renderer, install the [native tools](BLOOD.md#build-from-source) and the additional development packages below on Ubuntu 24.04. A runtime needs SDL2, libvulkan.so.1 and a compatible driver. Select a device that supports a graphics and present queue, BGRA8 UNORM with nonlinear sRGB presentation, coherent host-visible memory and D32 float depth.

```sh
sudo apt-get install libvulkan-dev glslang-tools mesa-vulkan-drivers vulkan-validationlayers
./roina build relay vulkan
dist-native/relay-vulkan/Roina
```

The [CI package](https://github.com/omaquu/roina/actions/workflows/blood.yml) contains Relay, Lantern, Squad and Helio in `roina-vulkan-linux-x64`. Extract the inner tarball to preserve executable permissions. The Vulkan project directory has a -vulkan suffix, leaving the normal build intact. Use `./roina build relay both` to rebuild OpenGL and a single offline HTML client without Vulkan tools.

## Renderer contract

- Select `pbr` with standard unindexed triangle lists and optionally `lighting`. Add `shadowmap` for [Helio’s directional shadows](SHADOWMAP.md) and clear coat on devices supporting sampled D32 depth. Use the same Blood Scene and queue as the other exports. Games can update a mesh before its first draw each frame. Keep the 256 mesh IDs, 40-byte vertex, 48-float frame and optional 128-float light buffer. The per-object matrix occupies a 64-byte vertex push constant.
- At build time the [shader exporter](../native/platform/vulkan/export.blood) calls the original material generators. The [build adapter](../tools/blood_vulkan.py) assigns Vulkan bindings, maps Y and clip depth, then compiles SPIR-V. A shader contract mismatch stops the build. No shader compiler runs during gameplay.
- The [device](../native/platform/vulkan/device.h) owns GPU objects on the SDL thread. It selects a compatible queue, presents through a FIFO swapchain and recreates targets on resize. The offscreen test path renders into the same colour format without creating a surface. Captures require transfer-source support. No OpenGL context is created by the Vulkan player.
- The first implementation waits for a submission to finish before recycling command buffers, depth images and host-visible uploads. This limits throughput and avoids overwriting resources in use. GL timer queries are absent. Do not infer frame rate from software-device tests.
- Indexed banks, virtual texturing and WebGPU mesh compute are not supported by this export yet. Use the normal native and browser targets for those games. There is no Windows Vulkan package. If the driver cannot initialize, use the regular OpenGL binary.

## Reproduce the comparison

```sh
for game in relay lantern helio; do
  ./roina build "$game" native
  ./roina build "$game" vulkan
done
xvfb-run -a python3 tools/qa-blood-vulkan.py
```

The [comparison](../tools/qa-blood-vulkan.py) checks actual 1280 × 720 RGB captures and 96 recorded frames of draw counts, uploaded bytes, Blood decisions and results. It enables the Khronos validation layer when present. Run with `SDL_VIDEODRIVER=offscreen ROINA_VK_HEADLESS=1` for the offscreen case alone. On Mesa software devices the initial Relay and Lantern captures differed from GL by less than 0.002/255 mean absolute RGB error. On Helio, the animated hard-shadow masks overlapped by more than 99.98% at both tested poses on the software device. Check physical GPU performance, resize stress and device loss separately.
