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
STATIC = GAME.with_name("atlas-static")
OUTPUT = blood.ROOT / "checks/profiles"
TILE = 69696
SKY_BYTES = 36 * 40
GROUP = 4 * 512 * 6
BASE_BYTES = 257 * 129 * 40 + (8 * 704 + 32 * 576) * 6
MESH_BYTES = BASE_BYTES + 32 * GROUP
POOL_BYTES = BASE_BYTES + 16 * GROUP
REFERENCE_BYTES = 32 * 2048 * 3 * 40


def run(exe, name, lanes, mode="--benchmark", ideal=None):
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
    startup = {"reference": REFERENCE_BYTES, "static": MESH_BYTES}.get(name, BASE_BYTES)
    assert len(pages) == len(frames) == 96
    assert len(geometry) == (0 if reference else 96)
    assert rows[0]["upload_bytes"] == SKY_BYTES + startup
    assert pages[0]["feedback"] == pages[0]["uploads"] == 0
    assert pages[-1]["revision"] >= 4
    assert rows[-2]["type"] == "summary" and 0 < rows[-2]["p95_us"] <= rows[-2]["p99_us"]
    resident = 0
    mesh = BASE_BYTES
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
            if name == "static":
                assert g["resident_bytes"] == g["allocated_bytes"] == MESH_BYTES
            else:
                # The disk completion frame may vary. Every target must agree
                # with the preloaded cut, even while a parent is covering it.
                target = ideal[i - 1]
                assert g["target"] == target["selection"]
                assert g["settled"] == int(g["selection"] == g["target"])
                if g["settled"]:
                    for key in ("draws", "triangles", "coarse", "medium", "fine"):
                        assert g[key] == target[key], (i, key)
                assert 0 <= g["pending"] <= 2 and 0 <= g["age"] <= i
                assert 0 <= g["evicted"] <= g["uploads"] <= 2
                assert g["bytes"] == g["uploads"] * GROUP
                assert frame["upload_bytes"] >= p["bytes"] + g["bytes"]
                mesh += g["bytes"] - g["evicted"] * GROUP
                assert mesh == g["resident_bytes"] <= g["allocated_bytes"] == POOL_BYTES
        resident += p["bytes"] - p["evicted"] * TILE
        assert resident == p["resident_bytes"] <= 48 * TILE
    if name not in ("absent", "short"):
        assert not any(p["errors"] for p in pages)
        assert any(p["feedback"] and p["fallback"] for p in pages)
        assert resident >= 10 * TILE
    else:
        assert any(p["errors"] for p in pages) and resident == 0
        assert pages[-1]["status"] == (2 if name == "short" else -1)
    if name == "full":
        assert not any(g["errors"] for g in geometry)
        assert any(g["settled"] and g["fine"] > 0 for g in geometry)
    if name in ("absent", "short", "wrong"):
        assert any(g["errors"] for g in geometry)
        assert all(g["uploads"] == g["fine"] == 0 and g["medium"] + g["coarse"] > 0 for g in geometry)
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
    assert (REFERENCE / "atlas.rsvt").read_bytes() == (STATIC / "atlas.rsvt").read_bytes() == pack
    geometry = (GAME / "atlas.rgeo").read_bytes()
    assert len(geometry) == 32 * GROUP
    assert blood.cook_grid()[1] == geometry, "Single-lane and pool geometry packs differ"
    baseline = run(REFERENCE / "Roina", "reference", 4)
    static = run(STATIC / "Roina", "static", 4)
    cuts = [r for r in static if r["type"] == "geometry"]
    current = run(GAME / "Roina", "full", 4, ideal=cuts)
    expected = current[-1]
    assert baseline[-1] == static[-1] == expected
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
        assert run(copy, "absent", 1, ideal=cuts)[-1] == expected
        (copy.parent / "atlas.rsvt").write_bytes(pack[:36] + bytes(3))
        (copy.parent / "atlas.rgeo").write_bytes(geometry[:GROUP - 1])
        assert run(copy, "short", 4, ideal=cuts)[-1] == expected
        # Valid indices and length but from a different group. Reject before
        # publication, keeping both the texture stream and parents usable.
        (copy.parent / "atlas.rsvt").write_bytes(pack)
        (copy.parent / "atlas.rgeo").write_bytes(geometry[GROUP:] + geometry[:GROUP])
        assert run(copy, "wrong", 4, ideal=cuts)[-1] == expected
