"""Run packaged Atlas from outside the game folder, including missing assets."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile

import blood

GAME = blood.ROOT / "dist-native/atlas"
REFERENCE = GAME.with_name("atlas-reference")
OUTPUT = blood.ROOT / "checks/profiles"
TILE = 69696
SKY_BYTES = 36 * 40
MESH_BYTES = 257 * 129 * 40 + (8 * 704 + 32 * 576 + 128 * 512) * 6
REFERENCE_BYTES = 32 * 2048 * 3 * 40


def run(exe, name, lanes, mode="--benchmark"):
    process = subprocess.run([str(exe), mode], cwd=OUTPUT, check=True, timeout=150,
                             stdout=subprocess.PIPE, text=True, env=dict(os.environ, BLOOD_THREADS=str(lanes)))
    rows = [json.loads(line) for line in process.stdout.splitlines()]
    assert rows[-1]["type"] == "result"
    if mode == "--replay":
        assert len(rows) == 1
        return rows
    (OUTPUT / f"atlas-{name}.jsonl").write_text(process.stdout, encoding="utf-8")
    frames = [r for r in rows if r["type"] == "frame"]
    pages = [r for r in rows if r["type"] == "svt"]
    geometry = [r for r in rows if r["type"] == "geometry"]
    reference = name == "reference"
    assert len(pages) == len(frames) == 96
    assert len(geometry) == (0 if reference else 96)
    assert rows[0]["upload_bytes"] == SKY_BYTES + (REFERENCE_BYTES if reference else MESH_BYTES)
    assert pages[0]["feedback"] == pages[0]["uploads"] == 0
    assert pages[-1]["revision"] >= 4
    assert rows[-2]["type"] == "summary" and 0 < rows[-2]["p95_us"] <= rows[-2]["p99_us"]
    resident = 0
    for i, (p, frame) in enumerate(zip(pages, frames, strict=True), 1):
        assert i == p["frame"] == frame["frame"]
        assert 0 < p["patches"] <= (31 if reference else 128) and 0 <= p["pending"] <= 4
        assert p["bytes"] == p["uploads"] * TILE <= 2 * TILE
        assert p["misses"] == p["fallback"] + p["uncovered"] <= p["visible"]
        assert frame["upload_bytes"] >= p["bytes"]
        # Two ordinary draws (sky and HUD), then one terrain submission
        # per pass. The original build submits each visible patch separately.
        calls = p["patches"] if reference else 1
        assert frame["draws"] in (2 + calls, 2 + 2 * calls)
        if not reference:
            g = geometry[i - 1]
            assert g["frame"] == i and g["draws"] == p["patches"]
            assert g["draws"] == g["coarse"] + g["medium"] + g["fine"]
            assert g["triangles"] == 704 * g["coarse"] + 576 * g["medium"] + 512 * g["fine"]
            assert 0 < g["triangles"] <= g["budget"] and isinstance(g["selection"], int)
            assert g["resident_bytes"] == MESH_BYTES < REFERENCE_BYTES
        resident += p["bytes"] - p["evicted"] * TILE
        assert resident == p["resident_bytes"] <= 48 * TILE
    if name in ("full", "reference"):
        assert not any(p["errors"] for p in pages)
        assert any(p["feedback"] and p["fallback"] for p in pages)
        assert resident >= 10 * TILE
    else:
        assert any(p["errors"] for p in pages) and resident == 0
        assert pages[-1]["status"] == (2 if name == "short" else -1)
    print(name, "draw calls", sum(f["draws"] for f in frames),
          "logical patches", sum(p["patches"] for p in pages),
          "max queued", max(p["pending"] for p in pages), "resident bytes", resident,
          "patches", (min(p["patches"] for p in pages), max(p["patches"] for p in pages)), rows[-2])
    return rows


if __name__ == "__main__":
    OUTPUT.mkdir(parents=True, exist_ok=True)
    pack = (GAME / "atlas.rsvt").read_bytes()
    assert len(pack) == 36 + 171 * TILE
    assert blood.cook_atlas() == pack, "Single-lane and pool cooks differ"
    assert (REFERENCE / "atlas.rsvt").read_bytes() == pack
    baseline = run(REFERENCE / "Roina", "reference", 4)
    current = run(GAME / "Roina", "full", 4)
    expected = current[-1]
    assert baseline[-1] == expected
    reference_triangles = sum(p["patches"] * 2048 for p in baseline if p["type"] == "svt")
    triangles = sum(g["triangles"] for g in current if g["type"] == "geometry")
    assert triangles < reference_triangles, (triangles, reference_triangles)
    reference_calls = sum(f["draws"] for f in baseline if f["type"] == "frame")
    calls = sum(f["draws"] for f in current if f["type"] == "frame")
    assert calls < reference_calls, (calls, reference_calls)
    assert run(GAME / "Roina", "replay", 1, "--replay")[-1] == expected
    with tempfile.TemporaryDirectory(prefix="atlas-qa-") as directory:
        copy = Path(directory) / "Roina"
        shutil.copy2(GAME / "Roina", copy)
        assert run(copy, "absent", 1)[-1] == expected
        (copy.parent / "atlas.rsvt").write_bytes(pack[:36] + bytes(3))
        assert run(copy, "short", 4)[-1] == expected
