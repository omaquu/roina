"""Check an offline Yieldway run against geometric invariants on every tick."""
import json
from itertools import combinations
from pathlib import Path
import subprocess
import sys

ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "checks/profiles"


def sweep(before, after):
    for (x, z), (u, w) in zip(before, after, strict=True):
        assert (u-x)**2 + (w-z)**2 <= 250**2
        assert max(abs(u), abs(w)) <= 7900
    for i, j in combinations(range(20), 2):
        x, z = (before[i][k] - before[j][k] for k in range(2))
        u, w = (after[i][k] - after[j][k] for k in range(2))
        # Clamp the projected origin to the relative segment. Python integers
        # keep the rational point of closest approach exact even for a graze.
        dx, dz = u-x, w-z
        den = max(1, dx*dx + dz*dz)
        num = min(den, max(0, -x*dx-z*dz))
        assert (x*den + dx*num)**2 + (z*den + dz*num)**2 >= (900*den)**2, (i, j)


def verify(platform):
    rows = list(map(json.loads, (OUT / f"yieldway-{platform}.jsonl").read_text().splitlines()))
    result = rows[-1]
    assert result["type"] == "result" and result["ticks"] == 90
    states = [r for r in rows if r["type"] == "avoidance"]
    frames = [r for r in rows if r["type"] == "frame"]
    assert len(states) == len(frames) == 96
    before = [[x, z] for u in (0, 1700, -1700, 3400, -3400)
              for x, z in ((-7200, u), (7200, u), (u, -7200), (u, 7200))]
    goals = [before[i ^ 1] for i in range(20)]
    total = last = 0
    for i, (state, frame) in enumerate(zip(states, frames, strict=True), 1):
        tick = i - min(5, max(0, i-39)) - int(i == 96)
        assert frame["frame"] == i and state["tick"] == frame["ticks"] == tick
        after = state["pos"]
        if tick == last:
            assert after == before
        else:
            sweep(before, after)
            total += state["diverted"]
        assert state["lane"] == 0 and state["total"] == total
        assert 0 <= state["waiting"] <= state["diverted"] <= 20
        assert 0 <= state["neighbours"] <= state["tested"]-20 <= 380
        assert state["arrived"] == sum(a == b for a, b in zip(after, goals, strict=True))
        before, last = after, tick
    assert total > 0 and before == goals
    assert states[0]["drawn"] == 20 and 0 < states[-1]["drawn"] < 20
    assert any(r["drawn"] < 20 and r["diverted"] > 0 for r in states)
    print(platform, total, "diverted actor ticks, all delivered at",
          next(r["tick"] for r in states if r["arrived"] == 20))
    return states, result


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    if sys.argv[1:] == ["--compare"]:
        assert verify("native") == verify("web")
        print("Yieldway matched across native and offline HTML for all 96 presentations")
    else:
        folder = ROOT / "dist-native/yieldway"
        data = subprocess.check_output([folder / "Roina", "--benchmark"], cwd=folder, timeout=180)
        (OUT / "yieldway-native.jsonl").write_bytes(data)
        verify("native")
