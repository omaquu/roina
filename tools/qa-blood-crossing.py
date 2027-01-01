"""Verify fixed-step navigation, visibility and simulation LOD across both exports."""
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "checks/profiles"
BUILDS = {"lod": "crossing", "full": "crossing-full"}


def native(mode):
    folder = ROOT / "dist-native" / BUILDS[mode]
    exe = folder / "Roina"
    data = subprocess.check_output([exe, "--benchmark"], cwd=folder, timeout=180)
    (OUT / f"crossing-native-{mode}.jsonl").write_bytes(data)
    with tempfile.TemporaryDirectory() as work:
        subprocess.run([exe, "--capture"], cwd=work, timeout=90, check=True)
        rgb = (Path(work) / "roina.ppm").read_bytes()
    assert rgb.startswith(b"P6\n1280 720\n255\n") and len(set(rgb[64:])) > 48
    return rgb


def route(t):
    # Independent timeline in mm. At tick 12 the central bridge closes.
    points = [(0, -8000, 0), (12, -4400, 0), (34, -2000, -4000),
              (48, 2000, -4000), (82, 8000, 0)]
    for (a, x, z), (b, u, v) in zip(points, points[1:]):
        if t <= b:
            # Signed division in Blood truncates towards zero.
            return x + int((u-x)*(t-a)/(b-a)), z + int((v-z)*(t-a)/(b-a))
    return 8000, 0


def read(platform, mode):
    path = OUT / f"crossing-{platform}-{mode}.jsonl"
    rows = list(map(json.loads, path.read_text().splitlines()))
    result, summary = rows[-1], rows[-2]
    assert result["type"] == "result" and result["ticks"] == 90
    assert summary["type"] == "summary" and summary["frames"] == 96
    states = [r for r in rows if r["type"] == "crossing"]
    frames = [r for r in rows if r["type"] == "frame"]
    assert len(states) == len(frames) == 96
    last = 0
    for i, (s, frame) in enumerate(zip(states, frames, strict=True), 1):
        tick = i - min(5, max(0, i-39)) - int(i == 96)
        assert frame["frame"] == i and s["tick"] == frame["ticks"] == tick
        assert (s["x_mm"], s["z_mm"]) == route(tick), (i, s, route(tick))
        assert s["gate"] == int(tick >= 12)
        assert s["bridge_z"] == (-4000 if tick >= 12 else 0)
        assert s["arrived"] == int(tick >= 82)
        assert 0 <= s["marked"] <= 1 and s["marked"] <= s["drawn"] <= 97
        assert frame["draws"] == s["drawn"] + 5 + int(s["gate"] == 1)
        assert sum(s[f"tier{k}"] for k in range(3)) == 97
        assert 0 <= s["total"] - last <= 97
        last = s["total"]
        if mode == "full":
            assert last == 97*tick
        if not frame["steps"]:
            assert s == states[i-2]
    assert states[0]["marked"] == 1
    assert all(not s["marked"] for s in states if s["tick"] >= 82)
    assert states[38]["digest"] != states[44]["digest"]
    if mode == "lod":
        assert all(any(s[f"tier{k}"] > 0 for s in states) for k in range(3))
        assert 0 < last < 0.6*97*90
    print(platform, mode, "route samples", last, "simulation us", sum(f["tick_us"] for f in frames),
          "p95/p99 frame us", summary["p95_us"], summary["p99_us"])
    return result, states, [(f["draws"], f["upload_bytes"]) for f in frames]


def compare(platform):
    lod = read(platform, "lod")
    full = read(platform, "full")
    assert lod[0] == full[0] and lod[2] == full[2]
    fields = ("tick", "x_mm", "z_mm", "gate", "bridge_z", "digest", "arrived", "marked", "drawn",
              "tier0", "tier1", "tier2")
    for a, b in zip(lod[1], full[1], strict=True):
        assert all(a[k] == b[k] for k in fields), (a, b)
    return lod, full


if __name__ == "__main__":
    OUT.mkdir(exist_ok=True, parents=True)
    if sys.argv[1:] == ["--compare"]:
        assert compare("native") == compare("web")
        print("Crossing matched across native and offline HTML for all 96 presentations")
    else:
        pixels = native("full")
        assert pixels == native("lod")
        print("Crossing identical native cold frames", hashlib.sha256(pixels).hexdigest())
        compare("native")
