"""Compare stock Blood binaries. Timings exclude the independent capture pass."""
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "checks/profiles"
GAMES = ("patrol", "quarry-hiz")


def read(game, platform):
    rows = list(map(json.loads, (OUT / f"hiz-{platform}-{game}.jsonl").read_text().splitlines()))
    assert rows[-1]["type"] == "result" and rows[-1]["ticks"] == 90
    assert rows[-2]["type"] == "summary" and rows[-2]["frames"] == 96
    groups = {}
    for row in rows[1:-2]:
        groups.setdefault(row["type"], []).append(row)
    assert all(len(series) == 96 for series in groups.values())
    return groups, rows[-1], rows[-2]


def check_patrol(a, b, cost, frame, control):
    assert a["active"] == b["active"] == 97
    assert a["tick"] == b["tick"] == frame["ticks"]
    for field in ("digest", "x_mm", "z_mm", "goal", "arrived", "frustum"):
        assert a[field] == b[field], (field, a, b)
    assert a["x_mm"] == min(5000, -5000 + 125*a["tick"]) and a["z_mm"] == -2000
    assert a["arrived"] == int(a["tick"] >= 80) and a["goal"] == 1
    assert a["frustum"] == cost["candidates"] == b["drawn"]
    assert cost["culled"] == a["hidden"] == b["drawn"] - a["drawn"]
    assert cost["saved"] == 172*a["hidden"]
    assert frame["draws"] == 4 + a["drawn"] and control["draws"] == 4 + b["drawn"]
    if 32 <= frame["frame"] <= 45:
        assert a["marked"] == 0 and b["marked"] == 1
    if frame["frame"] >= 46:
        assert a["marked"] == 1 and a["hidden"] == 0
    return a["digest"]


def check_pages(a, b, cost):
    for field in ("attempts", "loaded", "evicted", "frustum"):
        assert a[field] == b[field]
    assert a["frustum"] == cost["candidates"] == sum(x != 0 for x in b["cut"])
    assert all(x == 0 or x == y for x, y in zip(a["cut"], b["cut"], strict=True))
    assert cost["culled"] == a["frustum"] - sum(x != 0 for x in a["cut"])
    assert cost["saved"] == sum(map(abs, b["cut"])) - sum(map(abs, a["cut"]))
    return a["cut"]


def compare(game, platform):
    active, result, stats = read(game, platform)
    control, expected, baseline = read(game+"-control", platform)
    assert result == expected
    samples = active["hiz"]
    states = []
    for i, cost in enumerate(samples):
        zero = control["hiz"][i]
        for field in ("build_us", "query_us", "saved", "bytes", "culled"):
            assert zero[field] == 0 and cost[field] >= 0
        assert cost["bytes"] in (0, 78660)
        assert cost["mode"] == ("patrol" if game == "patrol" else "quarry")
        assert cost["candidates"] == zero["candidates"]
        frame = active["frame"][i]
        ref = control["frame"][i]
        assert frame["frame"] == ref["frame"] == i+1
        if game == "patrol":
            states.append(check_patrol(active["patrol"][i], control["patrol"][i], cost, frame, ref))
        else:
            states.append(check_pages(active["pages"][i], control["pages"][i], cost))
    assert max(x["bytes"] for x in samples) == 78660
    assert sum(x["saved"] for x in samples) > 0
    if game == "patrol":
        assert states[31] != states[38] and len(set(states[38:44])) == 1
        assert states[44] != states[38] and active["patrol"][44]["x_mm"] == 0
        assert active["patrol"][0]["marked"] == 1
        assert active["patrol"][45]["x_mm"] == 125
    for label, series, summary in (("reference", control, baseline), ("hiz", active, stats)):
        gpu = [r["gpu_us"] for r in series["frame"] if r["gpu_us"] is not None]
        print(platform, game, label,
              {k: sum(row[k] for row in series["hiz"]) for k in ("culled", "saved", "build_us", "query_us")},
              "worker total us", sum(f["jobs_us"] for f in series["frame"]),
              "GPU samples", len(gpu), "GPU median us", sorted(gpu)[len(gpu)//2] if gpu else None,
              "p95/p99 us", summary["p95_us"], summary["p99_us"])
    return result, states


def native(game):
    folder = ROOT / "dist-native" / game
    exe = folder / "Roina"
    data = subprocess.check_output([exe, "--benchmark"], cwd=folder, timeout=180)
    (OUT / f"hiz-native-{game}.jsonl").write_bytes(data)
    # Native captures use the same command path and sidecars as the package.
    with tempfile.TemporaryDirectory() as tmp:
        # Page paths are resolved relative to the executable.
        subprocess.run([exe, "--capture"], cwd=tmp, check=True, timeout=90)
        rgb = (Path(tmp) / "roina.ppm").read_bytes()
    assert len(set(rgb[64:])) > 48
    return rgb


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True, parents=True)
    for game in GAMES:
        if sys.argv[1:] == ["--compare"]:
            assert compare(game, "native") == compare(game, "web")
        else:
            pixels = native(game)
            assert pixels == native(game+"-control"), game
            print(game, "identical 1280x720 RGB", hashlib.sha256(pixels).hexdigest())
            compare(game, "native")
