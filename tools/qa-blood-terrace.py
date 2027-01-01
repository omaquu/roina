"""Verify the climb against the level geometry and compare both packaged clients."""
import json
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "checks/profiles"


def route(tick):
    # East portal midpoints in XYZ millimetres. Each leg budgets 180 mm of
    # Manhattan distance per tick, including the rise on the two ramp legs.
    stops = [(0, 0, 5000), (0, 0, 4000), (0, 0, 1500), (0, 0, 0),
             (1500, 0, 0), (3500, 1000, 0), (5500, 2000, 0), (7000, 2000, 0)]
    for start, end in zip(stops, stops[1:]):
        delta = [b - a for a, b in zip(start, end)]
        duration = (sum(map(abs, delta)) + 179) // 180
        if tick <= duration:
            # Blood integer division truncates toward zero on negative deltas.
            return tuple(a + int(d * tick / duration) for a, d in zip(start, delta))
        tick -= duration
    return stops[-1]


def check(platform):
    rows = list(map(json.loads, (OUT / f"terrace-{platform}.jsonl").read_text().splitlines()))
    states = [r for r in rows if r["type"] == "terrace"]
    frames = [r for r in rows if r["type"] == "frame"]
    summary, result = rows[-2:]
    assert len(states) == len(frames) == summary["frames"] == 96
    assert summary["type"] == "summary" and result["type"] == "result"
    assert (result["ticks"], result["paused"], result["view"]) == (90, 1, 1)
    tick = 0
    for i, (state, frame) in enumerate(zip(states, frames, strict=True), 1):
        steps = int(i < 40 or 45 <= i < 96)
        tick += steps
        assert frame["frame"] == i and frame["steps"] == steps
        assert state["tick"] == frame["ticks"] == tick
        assert state["faces"] == 12 and state["west"] == 0
        assert state["view"] == int(i >= 46)
        assert state["ticks"] == 81 and state["arrived"] == int(tick >= 81)
        xyz = state["x_mm"], state["y_mm"], state["z_mm"]
        assert xyz == route(tick), (platform, i, state, route(tick))
        assert frame["draws"] > 0
    print(platform, "Terrace reached 2000 mm at tick 72 and the east terrace at tick 81")
    return result, states, [(f["draws"], f["upload_bytes"]) for f in frames]


if __name__ == "__main__":
    if sys.argv[1:] == ["--compare"]:
        assert check("native") == check("web")
        print("Terrace matched across native and offline HTML for all 96 presentations")
    else:
        OUT.mkdir(exist_ok=True, parents=True)
        folder = ROOT / "dist-native/terrace"

        def run(mode):
            return subprocess.check_output([folder / "Roina", mode], cwd=folder, timeout=180)

        (OUT / "terrace-native.jsonl").write_bytes(run("--benchmark"))
        result, _, _ = check("native")
        assert json.loads(run("--replay")) == result
