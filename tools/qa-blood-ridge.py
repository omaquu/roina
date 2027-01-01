"""Compare frustum-only, always-on, adaptive and Hi-Z Ridge Pass on the same route."""
import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import tempfile

import blood

GAME = blood.ROOT / "dist-native/atlas-ridge"
OFF, FULL, ADAPTIVE, HIZ = range(4)
SUFFIX = ("-control", "-full", "", "-hiz")
BUILDS = [GAME.with_name(GAME.name + suffix) for suffix in SUFFIX]
OUTPUT = blood.ROOT / "checks/profiles"
TRIANGLES = [704] * 8 + [576] * 32 + [512] * 128
HIGH_FRAME = 46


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


def check_policy(c, g, mode):
    assert c["mode"] == mode and c["enabled"] == int(mode != OFF)
    assert c["bytes"] == (0 if mode == OFF else 65 * 32 * 2)
    for key in ("cpu_us", "tests", "reused", "skipped", "deferred", "reason"):
        assert type(c[key]) is int and c[key] >= 0, (c["frame"], key)
    assert c["tests"] + c["reused"] + c["skipped"] == c["before"]
    assert c["culled"] <= c["tests"] + c["reused"]
    assert c["deferred"] <= g["wanted"] <= 16
    if mode == OFF:
        assert c["reason"] == 3 and c["deferred"] == 0
    elif mode == FULL:
        assert c["reason"] == 0 and c["tests"] == c["before"] and c["deferred"] == 0
    elif mode == HIZ:
        assert c["reason"] in (0, 3)
        if c["frame"] >= HIGH_FRAME:
            assert c["reason"] == 3 and c["tests"] == 0
    elif c["frame"] >= HIGH_FRAME:
        assert c["reason"] == 1, "Expected immediate height bypass"
    else:
        assert c["reason"] in (0, 2)
    if c["reason"] != 0:
        assert c["skipped"] == c["before"] and not c["hidden"]


def benchmark(exe, mode, missing=False):
    name = "atlas-ridge-native" + ("-missing" if missing else "") + SUFFIX[mode]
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
        check_policy(c, g, mode)
        ids, hidden = c["ids"], c["hidden"]
        assert ids == sorted(set(ids)) and all(0 <= n < 168 for n in ids)
        assert len(set(hidden)) == len(hidden) == c["culled"] and set(hidden) <= set(ids)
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
        if i < HIGH_FRAME:
            hidden_cells.update(cells(hidden))
        else:
            assert not hidden, "Occlusion leaked into the high camera"
            revealed.update(hidden_cells & covered)

    if mode == HIZ:
        samples = [r for r in rows if r["type"] == "hiz"]
        assert len(samples) == 96
        for c, sample in zip(culls, samples, strict=True):
            assert sample["mode"] == "ridge"
            assert sample["bytes"] == (78660 if c["reason"] == 0 else 0)
            assert sample["culled"] == c["culled"] and sample["candidates"] == c["before"]
            assert sample["saved"] == c["triangles_before"] - c["triangles_after"]
            assert min(sample["build_us"], sample["query_us"]) >= 0
        print(name, "Build/query us", sum(s["build_us"] for s in samples), sum(s["query_us"] for s in samples))
    assert any(p["feedback"] and p["visible"] for p in pages)
    if missing:
        assert any(g["errors"] for g in geometry)
        assert all(g["uploads"] == g["fine"] == 0 for g in geometry)
    else:
        assert not any(g["errors"] for g in geometry) and any(g["fine"] for g in geometry)
    if mode != OFF:
        assert revealed, "No hidden terrain returned in the high view"
    print(name, dict(culled=sum(c["culled"] for c in culls), revealed_cells=len(revealed),
                     tests=sum(c["tests"] for c in culls), reused=sum(c["reused"] for c in culls),
                     skipped=sum(c["skipped"] for c in culls), deferred=sum(c["deferred"] for c in culls),
                     low_cpu_us=sum(c["cpu_us"] for c in culls if c["frame"] < HIGH_FRAME),
                     high_cpu_us=sum(c["cpu_us"] for c in culls if c["frame"] >= HIGH_FRAME),
                     before=sum(c["triangles_before"] for c in culls),
                     after=sum(c["triangles_after"] for c in culls), with_feedback=submitted,
                     calls=sum(f["draws"] for f in frames), extra_bytes=culls[0]["bytes"],
                     p95_us=summary["p95_us"], p99_us=summary["p99_us"]))
    return (result, [g["target"] for g in geometry]), culls


def compare(executables, missing=False):
    runs = [benchmark(exe, mode, missing) for mode, exe in enumerate(executables)]
    # The ideal pre-cull selection is independent of disk timing. When the
    # fine pack is absent the actual selection is deterministic too.
    baseline, control = runs[OFF]
    assert baseline == runs[FULL][0] == runs[ADAPTIVE][0] == runs[HIZ][0]
    full, adaptive = runs[FULL][1], runs[ADAPTIVE][1]
    assert 0 < sum(c["tests"] for c in adaptive) < sum(c["tests"] for c in full)
    for off, old, new, depth in zip(control, full, adaptive, runs[HIZ][1], strict=True):
        if missing:
            assert off["ids"] == old["ids"] == new["ids"] == depth["ids"]
        if old["ids"] == new["ids"]:
            # A bypass may keep extra terrain. A cache hit must never
            # remove a patch that the full proof would keep.
            assert set(new["hidden"]) <= set(old["hidden"]), new["frame"]
            if not new["skipped"]:
                assert new["hidden"] == old["hidden"], new["frame"]
    return baseline


if __name__ == "__main__":
    OUTPUT.mkdir(parents=True, exist_ok=True)
    for asset in ("atlas.rsvt", "atlas.rgeo"):
        reference = (GAME / asset).read_bytes()
        assert all((folder / asset).read_bytes() == reference for folder in BUILDS)
    executables = [folder / "Roina" for folder in BUILDS]
    control = capture(executables[OFF])
    for exe in executables[1:]:
        rgb = capture(exe)
        assert rgb == control, f"{exe}: {sum(x != y for x, y in zip(rgb, control))} RGB bytes differ"
    print("Identical native 1280 x 720 RGB", hashlib.sha256(control).hexdigest())
    baseline = compare(executables)
    with tempfile.TemporaryDirectory() as work:
        shutil.copyfile(GAME / "atlas.rsvt", Path(work) / "atlas.rsvt")
        # All four executables see identical textures but no atlas.rgeo.
        isolated = [shutil.copy2(exe, Path(work) / exe.parent.name) for exe in executables]
        absent = compare(isolated, missing=True)
        assert baseline == absent
