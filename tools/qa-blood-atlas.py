"""Run packaged Atlas from outside the game folder, including missing assets."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile

import blood

GAME = blood.ROOT / "dist-native/atlas"
OUTPUT = blood.ROOT / "checks/profiles"
TILE = 69696


def run(exe, name, lanes, mode="--benchmark"):
    process = subprocess.run([str(exe), mode], cwd=OUTPUT, check=True, timeout=150,
                             stdout=subprocess.PIPE, text=True, env=dict(os.environ, BLOOD_THREADS=str(lanes)))
    rows = [json.loads(line) for line in process.stdout.splitlines()]
    assert rows[-1]["type"] == "result"
    if mode == "--replay":
        assert len(rows) == 1
        return rows[-1]
    (OUTPUT / f"atlas-{name}.jsonl").write_text(process.stdout, encoding="utf-8")
    frames = [r for r in rows if r["type"] == "frame"]
    pages = [r for r in rows if r["type"] == "svt"]
    assert len(pages) == len(frames) == 96
    assert pages[0]["feedback"] == pages[0]["uploads"] == 0
    assert pages[-1]["revision"] >= 4
    assert rows[-2]["type"] == "summary" and 0 < rows[-2]["p95_us"] <= rows[-2]["p99_us"]
    resident = 0
    for i, (p, frame) in enumerate(zip(pages, frames, strict=True), 1):
        assert i == p["frame"] == frame["frame"]
        assert 0 < p["patches"] < 32 and 0 <= p["pending"] <= 4
        assert p["bytes"] == p["uploads"] * TILE <= 2 * TILE
        assert p["misses"] == p["fallback"] + p["uncovered"] <= p["visible"]
        assert frame["upload_bytes"] >= p["bytes"]
        assert frame["draws"] in (2 + p["patches"], 2 + 2 * p["patches"])
        resident += p["bytes"] - p["evicted"] * TILE
        assert resident == p["resident_bytes"] <= 48 * TILE
    if name == "full":
        assert not any(p["errors"] for p in pages)
        assert any(p["feedback"] and p["fallback"] for p in pages)
        assert resident >= 10 * TILE
    else:
        assert any(p["errors"] for p in pages) and resident == 0
        assert pages[-1]["status"] == (2 if name == "short" else -1)
    print(name, "max queued", max(p["pending"] for p in pages), "resident bytes", resident,
          "patches", (min(p["patches"] for p in pages), max(p["patches"] for p in pages)), rows[-2])
    return rows[-1]


if __name__ == "__main__":
    OUTPUT.mkdir(parents=True, exist_ok=True)
    pack = (GAME / "atlas.rsvt").read_bytes()
    assert len(pack) == 36 + 171 * TILE
    assert blood.cook_atlas() == pack, "Single-lane and pool cooks differ"
    expected = run(GAME / "Roina", "full", 4)
    assert run(GAME / "Roina", "replay", 1, "--replay") == expected
    with tempfile.TemporaryDirectory(prefix="atlas-qa-") as directory:
        copy = Path(directory) / "Roina"
        shutil.copy2(GAME / "Roina", copy)
        assert run(copy, "absent", 1) == expected
        (copy.parent / "atlas.rsvt").write_bytes(pack[:36] + bytes(3))
        assert run(copy, "short", 4) == expected
