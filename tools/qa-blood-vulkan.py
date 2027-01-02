"""Compare the packaged Linux Vulkan 1.1 and OpenGL exports of Relay and Lantern.

Run under Xvfb to check both presentation and offscreen rendering. Set
ROINA_VK_HEADLESS=1 for just the offscreen path on a machine without X.
"""
import ctypes as C
import json
import math
import os
from pathlib import Path
import re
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


def sample(game, backend, env):
    program = DIST / (game if backend == "OpenGL" else game + "-vulkan") / "Roina"
    # A fresh directory rules out stale captures and preserves user screenshots.
    with tempfile.TemporaryDirectory() as folder:
        run(program, "--capture", env, folder, backend)
        ppm = (Path(folder) / "roina.ppm").read_bytes()
        header, dimensions, peak, rgb = ppm.split(b"\n", 3)
        assert (header, dimensions, peak) == (b"P6", b"1280 720", b"255"), (game, backend, ppm[:32])
        assert len(rgb) == 1280 * 720 * 3 and len(set(rgb)) >= 64, (game, backend, "blank or short image")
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
        else:
            assert decision["type"] == "lighting" and frame["upload_bytes"] >= 512, frame
        # Compare actual host counters separately from the Blood draw plan.
        # Wall time and asynchronous GPU timestamps are device-specific.
        tape.append((decision, frame["ticks"], frame["steps"], frame["draws"], frame["upload_bytes"]))
    if game == "relay":
        assert any(row[0]["loaded"] for row in tape)
    else:
        assert {row[0]["mode"] for row in tape} == {0, 1}
    return rgb, startup["upload_bytes"], tape, result


def compare(label, reference, candidate):
    old, startup, tape, result = reference
    new, uploaded, observed, final = candidate
    assert uploaded == startup, (label, "initial bytes", startup, uploaded)
    assert final == result, (label, result, final)
    for i, (expected, actual) in enumerate(zip(tape, observed), 1):
        assert expected == actual, (label, "frame", i, expected, actual)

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
    print(f"{label}: RGB mean error {mean:.5f}/255, pixels over 8 levels {fraction:.4%}, "
          f"96 frames, {sum(row[3] for row in tape)} draws, metric {result['metric']:.6g}")
    assert mean <= 1.0 and fraction <= 0.005, (label, "image mismatch", mean, fraction)


def main():
    env = dict(os.environ)
    env.setdefault("SDL_AUDIODRIVER", "dummy")
    if not env.get("DISPLAY") and not env.get("WAYLAND_DISPLAY"):
        env.setdefault("SDL_VIDEODRIVER", "offscreen")
    only_headless = env.pop("ROINA_VK_HEADLESS", "") == "1" or env.get("SDL_VIDEODRIVER") in ("offscreen", "dummy")
    validate = validation_available()
    print("Vulkan validation:", LAYER if validate else "layer unavailable")
    for game in ("relay", "lantern"):
        reference = sample(game, "OpenGL", env)
        for headless in ([True] if only_headless else [False, True]):
            config = env.copy()
            if validate:
                config["VK_INSTANCE_LAYERS"] = LAYER
            if headless:
                config["ROINA_VK_HEADLESS"] = "1"
            label = game + (" headless" if headless else " swapchain")
            compare(label, reference, sample(game, "Vulkan 1.1", config))


if __name__ == "__main__":
    main()
