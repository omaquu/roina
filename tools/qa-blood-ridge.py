"""Compare the two packaged ridge cameras on the same recorded inputs."""
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import tempfile

import blood

GAME = blood.ROOT / "dist-native/atlas-ridge"
CONTROL = GAME.with_name("atlas-ridge-control")
OUTPUT = blood.ROOT / "checks/profiles"
TRIANGLES = [704] * 8 + [576] * 32 + [512] * 128


def capture(exe):
    # No asynchronous results are consumed on this first presentation.
    with tempfile.TemporaryDirectory() as work:
        subprocess.run([exe, "--capture"], cwd=work, check=True, timeout=60)
        ppm = (Path(work) / "roina.ppm").read_bytes()
    header = b"P6\n1280 720\n255\n"
    assert ppm.startswith(header) and len(ppm) == len(header) + 1280 * 720 * 3
    rgb = ppm[len(header):]
    assert len(set(rgb)) > 32, "Blank terrain capture"
    return rgb


def cells(ids):
    # Compare coverage on the common 16 x 8 grid even if the LOD changes.
    result = set()
    for patch in ids:
        first, step = (0, 4) if patch < 8 else (8, 2) if patch < 40 else (40, 1)
        z, x = divmod(patch - first, 16 // step)
        for dz in range(step):
            for dx in range(step):
                cell = (x * step + dx, z * step + dz)
                assert cell not in result, "Overlapping parent and child"
                result.add(cell)
    return result


def benchmark(exe, enabled, missing=False):
    name = "atlas-ridge-native" + ("-missing" if missing else "") + ("" if enabled else "-control")
    run = subprocess.run([exe, "--benchmark"], cwd=OUTPUT, check=True, timeout=150, stdout=subprocess.PIPE)
    (OUTPUT / (name + ".jsonl")).write_bytes(run.stdout)
    rows = [json.loads(line) for line in run.stdout.splitlines()]
    summary, result = rows[-2:]
    assert result["type"] == "result" and result["ticks"] == 90 and result["view"] == 1
    assert summary["type"] == "summary" and 0 < summary["p95_us"] <= summary["p99_us"]
    frames, geometry, culls, pages = [
        [r for r in rows if r["type"] == key] for key in ("frame", "geometry", "occlusion", "svt")
    ]
    assert len(frames) == len(geometry) == len(culls) == len(pages) == 96
    hidden_cells = set()
    revealed = set()
    submitted = 0
    for i, (frame, g, c, p) in enumerate(zip(frames, geometry, culls, pages, strict=True), 1):
        assert frame["frame"] == g["frame"] == c["frame"] == p["frame"] == i
        assert c["enabled"] == int(enabled) and c["bytes"] == (65 * 32 * 2 if enabled else 0)
        ids, hidden = c["ids"], c["hidden"]
        assert ids == sorted(set(ids)) and all(0 <= n < 168 for n in ids)
        assert len(set(hidden)) == len(hidden) == c["culled"] and set(hidden) <= set(ids)
        assert enabled or not hidden
        digest = 2166136261
        for n in ids:
            digest = ((digest ^ n) * 16777619) & 0xffffffff
        assert digest == g["selection"] and len(ids) == g["draws"] == c["before"]
        assert g["coarse"] == sum(n < 8 for n in ids)
        assert g["medium"] == sum(8 <= n < 40 for n in ids)
        assert g["fine"] == sum(n >= 40 for n in ids)
        assert sum(TRIANGLES[n] for n in ids) == g["triangles"] == c["triangles_before"] <= g["budget"]
        visible = set(ids) - set(hidden)
        assert 0 < len(visible) == c["after"] == p["patches"]
        assert sum(TRIANGLES[n] for n in visible) == c["triangles_after"] <= g["budget"]
        # The two other submissions draw the sky and HUD. A busy feedback
        # fence can skip the second terrain pass on either run.
        passes = frame["draws"] - 2
        assert passes in (1, 2) and p["errors"] == 0
        submitted += passes * c["triangles_after"]
        covered = cells(ids)
        if i < 46:
            hidden_cells.update(cells(hidden))
        else:
            assert not hidden, "Occlusion leaked into the high camera"
            revealed.update(hidden_cells & covered)

    assert any(p["feedback"] and p["visible"] for p in pages)
    if missing:
        assert any(g["errors"] for g in geometry)
        assert all(g["uploads"] == g["fine"] == 0 for g in geometry)
    else:
        assert not any(g["errors"] for g in geometry) and any(g["fine"] for g in geometry)
        if enabled:
            assert revealed, "No hidden terrain returned in the high view"
    print(name, dict(culled=sum(c["culled"] for c in culls), revealed_cells=len(revealed),
                     before=sum(c["triangles_before"] for c in culls),
                     after=sum(c["triangles_after"] for c in culls), with_feedback=submitted,
                     calls=sum(f["draws"] for f in frames), extra_bytes=culls[0]["bytes"],
                     p95_us=summary["p95_us"], p99_us=summary["p99_us"]))
    # The ideal pre-cull selection is independent of disk timing. When the
    # fine pack is absent the actual selection is deterministic too.
    return result, [g["target"] for g in geometry], [g["selection"] for g in geometry]


if __name__ == "__main__":
    OUTPUT.mkdir(parents=True, exist_ok=True)
    for asset in ("atlas.rsvt", "atlas.rgeo"):
        assert (CONTROL / asset).read_bytes() == (GAME / asset).read_bytes()
    control = capture(CONTROL / "Roina")
    current = capture(GAME / "Roina")
    assert current == control, f"{sum(x != y for x, y in zip(current, control))} RGB bytes differ"
    print("Identical native 1280 x 720 RGB", hashlib.sha256(current).hexdigest())
    baseline = benchmark(CONTROL / "Roina", False)
    assert baseline[:2] == benchmark(GAME / "Roina", True)[:2]
    with tempfile.TemporaryDirectory() as work:
        exe = Path(work) / "Roina"
        shutil.copyfile(GAME / "atlas.rsvt", exe.parent / "atlas.rsvt")
        shutil.copy2(CONTROL / "Roina", exe)
        absent = benchmark(exe, False, missing=True)
        shutil.copy2(GAME / "Roina", exe)
        assert baseline[:2] == absent[:2]
        assert absent == benchmark(exe, True, missing=True)
