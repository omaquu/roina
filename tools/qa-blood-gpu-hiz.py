"""Exercise the packaged GL compute path, with readback only in verification runs."""
import base64
import json
import os
from pathlib import Path
import re
import shutil
import struct
import subprocess
import tempfile

import blood


ROOT = blood.ROOT
CHECKS = ROOT / "checks"
OUT = CHECKS / "profiles"
GAMES = ("quarry-hiz", "quarry-many")


def clusters(source, bank, directory):
    payload = re.search(bank + r'_data\(\) -> str \{ "(.*?)"', source)[1]
    ends = re.search(directory + r'_ends\(\) -> \[i32;\d+\] \{ \[(.*?)\]', source)[1]
    offsets = [0] + [int(v) * 3 for v in ends.rstrip(",").split(",")]
    words = struct.unpack(f"<{offsets[-1]}H", base64.b64decode(payload, validate=True))
    return [words[i:j] for i, j in zip(offsets, offsets[1:])]


def run(exe, mode="", capture=False, fallback=False):
    env = dict(os.environ, ROINA_GPU=mode)
    if fallback:
        env["MESA_GL_VERSION_OVERRIDE"] = "3.3"
    elif mode and env.get("MESA_GL_VERSION_OVERRIDE") == "3.3":
        env["MESA_GL_VERSION_OVERRIDE"] = "4.3"
    with tempfile.TemporaryDirectory() as work:
        result = subprocess.run([exe, "--capture" if capture else "--benchmark"],
                                env=env, cwd=work, text=True, capture_output=True, timeout=180)
        if result.returncode:
            print(result.stderr[-2000:])
            result.check_returncode()
        assert ("GL mesh compute active" in result.stderr) == bool(mode and not fallback)
        if capture:
            pixels = (Path(work) / "roina.ppm").read_bytes()
            assert pixels.startswith(b"P6\n1280 720\n255\n") and len(set(pixels[64:])) > 48
            return pixels
        rows = [json.loads(line) for line in result.stdout.splitlines()]
        assert rows[-1]["type"] == "result" and rows[-1]["ticks"] == 90
        devices = [json.loads(line) for line in result.stderr.splitlines()
                   if line.startswith('{"type":"compute"')]
        assert len(devices) == (96 if mode == "verify" else 0)
        return rows, devices


def series(rows, name):
    return [row for row in rows if row["type"] == name]


def write(path, records):
    path.write_text("".join(json.dumps(r, separators=(",", ":")) + "\n" for r in records))


def verify(cpu, gpu, devices, coarse, fine, missing):
    assert series(cpu, "pages") == series(gpu, "pages")
    assert cpu[-1] == gpu[-1]
    assert len(devices) == len(series(cpu, "pages")) == 96
    total = 0
    for frame, (page, device) in enumerate(zip(series(cpu, "pages"), devices), 1):
        # Reconstruct the expected GPU command directly from the CPU cut and
        # cooked OBJ. A stale page may have the right length but wrong indices.
        indices, ends = [], []
        assert len(page["cut"]) == len(fine) == len(coarse)
        if missing:
            assert page["loaded"] == 0 and max(page["cut"]) <= 0
        for leaf, size in enumerate(page["cut"]):
            part = fine[leaf] if size > 0 else coarse[leaf] if size < 0 else ()
            assert len(part) == 3 * abs(size)
            indices.extend(part)
            ends.append(len(indices))
        assert device["ends"] == ends, (frame, device["ends"], ends)
        assert device["args"] == [len(indices), 1, 0, 0, 0], frame
        assert device["indices"] == indices, frame
        total += len(indices)
    return total


def check_profile(rows, cpu, expected):
    samples = series(rows, "gpu_hiz")
    assert len(samples) == len(series(rows, "frame")) == 96
    assert rows[-1] == cpu[-1] and series(rows, "pages") == series(cpu, "pages")
    for s, page in zip(samples, series(cpu, "pages"), strict=True):
        assert s["active"] == page["cover"]
        assert s["occluders"] == (expected if s["active"] else 0), s
        assert s["bytes"] == (78660 if s["active"] else 0)
        assert s["levels"] == (9 if s["active"] else 0)
        assert s["capacity"] == 49152 * 4 and s["submit_us"] >= 0
    active = sum(s["active"] for s in samples)
    assert active == (45 if expected else 0)
    for value in (True, False):
        group = [s for s in samples if s["active"] == value]
        if group:
            print("native", "Hi-Z" if value else "frustum", len(group), "frames, submit us",
                  sum(s["submit_us"] for s in group))
    print("native GPU samples", sum(f["gpu_us"] is not None for f in series(rows, "frame")))


def compare():
    OUT.mkdir(parents=True, exist_ok=True)
    source = blood.cook_model((ROOT / "native/samples/quarry/quarry.obj").read_bytes(), 96).decode()
    coarse = clusters(source, "coarse", "coarse")
    fine = clusters(source, "index", "cluster")
    for variant in GAMES:
        compare_pair(variant, coarse, fine)


def compare_pair(variant, coarse, fine):
    full, absent = [], []
    expected = 3 if variant == "quarry-many" else 1
    for game in (variant + "-control", variant):
        exe = ROOT / "dist-native" / game / "Roina"
        cpu, _ = run(exe)
        measured, _ = run(exe, "1")
        check_profile(measured, cpu, expected if game == variant else 0)
        write(OUT / f"gpu-hiz-native-{game}.jsonl", measured)
        gpu, commands = run(exe, "verify")
        total = verify(cpu, gpu, commands, coarse, fine, False)
        # Pass each verified gather to the separate browser check.
        write(CHECKS / f"gpu-hiz-{game}.jsonl", commands)
        cold = run(exe, capture=True)
        assert cold == run(exe, "1", capture=True)
        full.append((cold, total))
        if game == variant:
            fallback, _ = run(exe, "1", fallback=True)
            assert not series(fallback, "gpu_hiz")
            assert series(fallback, "pages") == series(cpu, "pages")
        with tempfile.TemporaryDirectory() as folder:
            # Resolve model.rgeo alongside the executable, without touching it.
            copy = shutil.copy2(exe, folder)
            cpu, _ = run(copy)
            gpu, commands = run(copy, "verify")
            assert sum(p["attempts"] for p in series(cpu, "pages")) > 0
            absent.append((run(copy, "1", capture=True),
                           verify(cpu, gpu, commands, coarse, fine, True)))
    for label, (control, active) in (("normal", full), ("missing fine pages", absent)):
        assert control[0] == active[0]
        assert control[1] > active[1] > 0
        print(variant, "GL compute", label, "matched RGB and CPU index order,",
              control[1], "to", active[1], "indices over 96 frames")


if __name__ == "__main__":
    compare()
