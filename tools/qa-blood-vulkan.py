"""Exercise packaged Vulkan 1.1 builds or compare Linux Vulkan and OpenGL.

Pass --smoke for standalone Vulkan packages on Windows or Linux. Run the
Linux parity suite under Xvfb, or set ROINA_VK_HEADLESS=1 without X.
"""
import argparse
import ctypes as C
import json
import math
import os
from pathlib import Path
import re
import shutil
import subprocess
import tempfile

DIST = Path(__file__).resolve().parents[1] / "dist-native"
LAYER = "VK_LAYER_KHRONOS_validation"


def validation_available():
    # Ask the Vulkan loader so custom VK_LAYER_PATHs and system installs work.
    class Layer(C.Structure):
        _fields_ = [("name", C.c_char * 256), ("specification", C.c_uint32),
                    ("implementation", C.c_uint32), ("description", C.c_char * 256)]

    layers = C.CDLL("libvulkan.so.1").vkEnumerateInstanceLayerProperties
    layers.argtypes = [C.POINTER(C.c_uint32), C.POINTER(Layer)]
    layers.restype = C.c_int32
    n = C.c_uint32()
    if layers(C.byref(n), None) != 0:
        raise RuntimeError("Failed to query Vulkan layers")
    entries = (Layer * n.value)()
    if layers(C.byref(n), entries) != 0:
        raise RuntimeError("Failed to enumerate Vulkan layers")
    return any(item.name == LAYER.encode() for item in entries)


def run(program, mode, env, folder, backend):
    result = subprocess.run([program, mode], cwd=folder, env=env, text=True,
                            capture_output=True, timeout=180)
    # Loader and layer versions differ in whether they log to stdout or stderr.
    console = result.stderr + "\n" + result.stdout
    error = re.search(r"Validation Error|VUID-|\bERROR\s*[:\[]", console, re.I)
    if error:
        raise AssertionError(f"{program} {mode}: {console[error.start():error.start() + 3000]}")
    if result.returncode or backend not in result.stderr:
        raise AssertionError(f"{program} {mode}: expected {backend}, exit {result.returncode}\n{console[:3000]}")
    if backend == "Vulkan 1.1":
        path = "offscreen" if env.get("ROINA_VK_HEADLESS") == "1" else "SDL swapchain"
        assert any(line.startswith("Vulkan 1.1, ") and line.endswith(", " + path)
                   for line in result.stderr.splitlines()), (path, result.stderr)
    return result.stdout


def capture(program, mode, backend, env):
    # A fresh directory rules out stale captures and preserves user screenshots.
    with tempfile.TemporaryDirectory() as folder:
        run(program, mode, env, folder, backend)
        ppm = (Path(folder) / "roina.ppm").read_bytes()
    header, dimensions, peak, rgb = ppm.split(b"\n", 3)
    assert (header, dimensions, peak) == (b"P6", b"1280 720", b"255"), (program, backend, ppm[:32])
    assert len(rgb) == 1280 * 720 * 3 and len(set(rgb)) >= 64, (program, backend, "blank or short image")
    return rgb


# Test-only desktop entry. Keep the packaged game logic, renderer and shaders.
# The first OFF draw must work with a pristine depth image. On the animated
# path, reuse that image after drawing both an unshadowed and a shadowed pose.
POSES = """namespace roina

pub fn main() -> u8 needs { std.sys.Env } {
    let arg = std.sys.Env.arg(0) ?? ""
    let moved = arg == "moved-hard" || arg == "moved-off"
    provide { Host } {
        let game = Runtime {}
        if launch(mut game,0,0.0) != 1 { return 1 }
        if moved {
            game.view = 2
            if step(mut game,0.0,0) != 0 { stop(); return 1 }
            game.view = 0
            if step(mut game,0.2,0) != 0 { stop(); return 1 }
        }
        game.view = if arg == "hard" || arg == "moved-hard" { 1 } else { 2 }
        let dt = if moved { 0.2 } else { 0.0 }
        let status = step(mut game,dt,1)
        stop()
        if status != 0 || game.scene.tick != (if moved { 24 } else { 0 }) { 1 } else { 0 }
    }
}
"""


def poses(backend, env):
    import blood
    import blood_vulkan
    with tempfile.TemporaryDirectory() as folder:
        src = Path(folder)
        spec = blood.stage(src, "helio", "native")
        if backend == "Vulkan 1.1":
            blood_vulkan.stage(src, spec["modules"])
        (src / "desktop.blood").write_text(POSES)
        program = src / "poses"
        subprocess.run(["blood", "build", "roina.main", "--release", "-o", str(program)],
                       cwd=src, check=True, timeout=180)
        return {key: capture(program, key, backend, env)
                for key in ("off", "hard", "moved-off", "moved-hard")}


def sample(game, backend, env):
    program = DIST / (game if backend == "OpenGL" else game + "-vulkan") / "Roina"
    images = {"startup": capture(program, "--capture", backend, env)}
    with tempfile.TemporaryDirectory() as folder:
        output = run(program, "--benchmark", env, folder, backend)
    rows = [json.loads(line) for line in output.splitlines() if line.startswith("{")]
    startup, *pairs, summary, result = rows
    assert startup["type"] == "startup" and startup["frame"] == 0 and startup["upload_bytes"] > 0, startup
    assert summary["type"] == "summary" and summary["frames"] == summary["end"] == 96, summary
    assert result["type"] == "result" and result["ticks"] == 90 and math.isfinite(result["metric"]), result
    assert (result["paused"], result["view"]) == (1, 1), result
    assert len(pairs) == 192, (game, backend, "incomplete replay", len(pairs))
    tape = []
    for i, (decision, frame) in enumerate(zip(pairs[::2], pairs[1::2]), 1):
        assert frame["type"] == "frame" and frame["frame"] == i and frame["draws"] > 0, frame
        if game == "relay":
            assert decision["type"] == "mesh" and decision["triangles"] > 0 and decision["draw_ids"], decision
        elif game == "helio":
            assert decision["type"] == "sunmap" and decision["casts"] == 8, decision
            assert frame["draws"] == 20 and frame["upload_bytes"] >= 512, frame
        else:
            assert decision["type"] == "lighting" and frame["upload_bytes"] >= 512, frame
        # Compare actual host counters separately from the Blood draw plan.
        # Wall time and asynchronous GPU timestamps are device-specific.
        tape.append((decision, frame["ticks"], frame["steps"], frame["draws"], frame["upload_bytes"]))
    if game == "relay":
        assert any(row[0]["loaded"] for row in tape)
    else:
        assert {row[0]["mode"] for row in tape} == {0, 1}
    if game == "helio":
        assert len({row[0]["sun"] for row in tape}) == 90
        assert len({row[0]["roll"] for row in tape}) > 8
        images.update(poses(backend, env))
    return images, startup["upload_bytes"], tape, result


def compare(label, reference, candidate):
    old, startup, tape, result = reference
    new, uploaded, observed, final = candidate
    assert uploaded == startup, (label, "initial bytes", startup, uploaded)
    assert final == result, (label, result, final)
    for i, (expected, actual) in enumerate(zip(tape, observed), 1):
        assert expected == actual, (label, "frame", i, expected, actual)

    assert old.keys() == new.keys()
    for pose in old:
        image_error(f"{label} {pose}", old[pose], new[pose])
    if "hard" in old:
        expected = shadow_masks(label + " reference", old)
        actual = shadow_masks(label, new)
        for pose, a, b in zip(("hard", "moved-hard"), expected, actual):
            overlap = len(a & b) / len(a | b)
            print(f"{label} {pose}: shadow mask overlap {overlap:.4%}")
            assert overlap >= 0.96, (label, pose, "shadow mask overlap", overlap)
    print(f"{label}: 96 frames, {sum(row[3] for row in tape)} draws, metric {result['metric']:.6g}")


def image_error(label, old, new):
    # Allow small rounding differences and isolated boundary fragments.
    # Check both global error and the proportion of visibly different pixels.
    total = outliers = 0
    for i in range(0, len(old), 3):
        r = abs(old[i] - new[i])
        g = abs(old[i+1] - new[i+1])
        b = abs(old[i+2] - new[i+2])
        total += r + g + b
        outliers += max(r, g, b) > 8
    mean = total / len(old)
    fraction = outliers / (len(old) // 3)
    print(f"{label}: RGB mean error {mean:.5f}/255, pixels over 8 levels {fraction:.4%}")
    assert mean <= 1.0 and fraction <= 0.005, (label, "image mismatch", mean, fraction)


def shadow_masks(label, images):
    # Exclude HUD strips. The same pose with the sun pass disabled isolates
    # shadowed fragments from changes in materials, animation and local light.
    def darkened(a, b):
        mask = set()
        for i in range(110 * 1280 * 3, 630 * 1280 * 3, 3):
            delta = a[i] - b[i] + a[i+1] - b[i+1] + a[i+2] - b[i+2]
            if delta > 12:
                mask.add(i // 3)
            assert delta >= -12, (label, "shadow pass brightened a pixel", i // 3)
        return mask

    first = darkened(images["off"], images["hard"])
    moved = darkened(images["moved-off"], images["moved-hard"])
    soft = darkened(images["off"], images["startup"])
    penumbra = first ^ soft
    assert min(len(first), len(moved)) > 6000, (label, "missing shadows")
    assert len(first ^ moved) > 4000, (label, "stale depth image")
    assert 300 < len(penumbra) < len(first) // 2, (label, "filter change", len(penumbra))
    for name, x, y, w, h in [("wing", 490, 392, 172, 90), ("vane", 406, 280, 160, 104)]:
        assert sum(x <= i % 1280 < x+w and y <= i // 1280 < y+h for i in first) > 500, (label, name)
    print(f"{label}: {len(first)} shadow pixels, {len(first ^ moved)} changed after 24 ticks")
    return first, moved


def smoke(swiftshader, work):
    # Exercise the distributed binaries and embedded shaders without a desktop
    # or a GL context. This includes the colour and sampled depth attachments.
    env = dict(os.environ, SDL_AUDIODRIVER="dummy", SDL_VIDEODRIVER="dummy", ROINA_VK_HEADLESS="1")
    for game in ("relay", "lantern", "squad", "helio"):
        folder = DIST / (game + "-vulkan")
        program = folder / ("Roina.exe" if os.name == "nt" else "Roina")
        if os.name == "nt":
            assert {f.name.lower() for f in folder.glob("*.dll")} == {"sdl2.dll"}, folder
            assert (folder / "notices/SDL2-LICENSE.txt").is_file()
        assert (folder / "LICENSE-Blood.txt").is_file()
        if swiftshader:
            # Use SwiftShader's direct loader mode in a disposable copy. The
            # Windows worker's system loader may ignore ICD environment paths.
            copy = shutil.copytree(folder, work / game)
            shutil.copyfile(swiftshader, copy / "vulkan-1.dll")
            program = copy / program.name
        rgb = capture(program, "--capture", "Vulkan 1.1", env)
        print(f"{game}: Vulkan 1280x720 RGB, {len(set(rgb))} intensity levels")
        if game == "helio":
            with tempfile.TemporaryDirectory() as directory:
                trace = run(program, "--benchmark", env, directory, "Vulkan 1.1")
            rows = [json.loads(line) for line in trace.splitlines() if line.startswith("{")]
            frames = [row for row in rows if row["type"] == "frame"]
            lights = [row for row in rows if row["type"] == "sunmap"]
            assert len(frames) == len(lights) == 96
            assert all(row["draws"] == 20 for row in frames)
            assert len({row["sun"] for row in lights}) == 90
            assert rows[-1]["type"] == "result" and rows[-1]["ticks"] == 90
            print("helio: 96 frames, 90 sun positions, 1,920 draws")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--smoke", action="store_true", help="check the four packaged Vulkan games offscreen")
    parser.add_argument("--swiftshader", type=Path, help="Windows CI software device for disposable smoke copies")
    args = parser.parse_args()
    if args.swiftshader and (os.name != "nt" or not args.smoke):
        parser.error("--swiftshader requires --smoke on Windows")
    if args.smoke:
        with tempfile.TemporaryDirectory() as work:
            return smoke(args.swiftshader, Path(work))
    if os.name == "nt":
        parser.error("Use --smoke on Windows")
    env = dict(os.environ)
    env.setdefault("SDL_AUDIODRIVER", "dummy")
    if not env.get("DISPLAY") and not env.get("WAYLAND_DISPLAY"):
        env.setdefault("SDL_VIDEODRIVER", "offscreen")
    only_headless = env.pop("ROINA_VK_HEADLESS", "") == "1" or env.get("SDL_VIDEODRIVER") in ("offscreen", "dummy")
    validate = validation_available()
    print("Vulkan validation:", LAYER if validate else "layer unavailable")
    for game in ("relay", "lantern", "helio"):
        reference = sample(game, "OpenGL", env)
        for headless in ([True] if only_headless else [False, True]):
            config = env.copy()
            if validate:
                config["VK_INSTANCE_LAYERS"] = LAYER
                # Check the barriers between depth writes and texture reads
                # on validation layer versions supporting synchronization QA.
                config.setdefault("VK_LAYER_ENABLES", "VK_VALIDATION_FEATURE_ENABLE_SYNCHRONIZATION_VALIDATION_EXT")
            if headless:
                config["ROINA_VK_HEADLESS"] = "1"
            label = game + (" headless" if headless else " swapchain")
            compare(label, reference, sample(game, "Vulkan 1.1", config))


if __name__ == "__main__":
    main()
