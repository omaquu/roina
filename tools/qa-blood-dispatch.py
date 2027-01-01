"""Replay packaged Probe, then the same binaries rebuilt with a stress input tape."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
from unittest.mock import patch

import blood

ROOT = blood.ROOT
STRESS = ROOT / "checks/dispatch"
TRACES = ROOT / "checks/profiles"
GAMES = ("probe", "probe-adaptive")
STAGE = blood.stage


def stress_stage(folder, name, target):
    # Keep pins and inputs anchored to the repository. Only the staged tape
    # and fixed-control trace flag differ. Never overwrite the packaged games.
    with patch.object(blood, "ROOT", ROOT):
        config = STAGE(folder, name, target)
    shutil.copyfile(Path(__file__).with_suffix(".blood"), folder / "recording.blood")
    runtime = folder / "runtime.blood"
    source = runtime.read_text()
    assert source.count("recorded_input(") == 1
    runtime.write_text(source.replace("recorded_input(", "dispatch_recording("))
    if name == "probe":
        policy = folder / "fixed.blood"
        policy.write_text(policy.read_text().replace("StreamLimits {}", "StreamLimits {trace_costs:1}"))
    return config


def native(root, game, lanes, replay=False):
    env = dict(os.environ, BLOOD_THREADS=str(lanes))
    env.setdefault("SDL_AUDIODRIVER", "dummy")
    if not env.get("DISPLAY") and not env.get("WAYLAND_DISPLAY"):
        env.setdefault("SDL_VIDEODRIVER", "offscreen")
    data = subprocess.check_output(["./Roina", "--replay" if replay else "--benchmark"],
        cwd=root / "dist-native" / game, env=env, text=True, timeout=180)
    rows = [json.loads(line) for line in data.splitlines()]
    if replay:
        assert len(rows) == 1
    else:
        tape = "stress" if root == STRESS else "standard"
        label = f"{tape}-{game}-native-{lanes}"
        (TRACES / f"dispatch-{label}.jsonl").write_text(data)
        check(rows, label, game, lanes > 1, root == STRESS)
    return rows[-1]


def check(rows, label, game, parallel, stress):
    startup, *body, summary, final = rows
    frames = [r for r in body if r["type"] == "frame"]
    events = [r for r in body if r["type"] == "dispatch"]
    assert startup["type"] == "startup" and len(frames) == summary["frames"] == 96
    assert len(body) == len(events) + len(frames)
    assert final["type"] == "result" and final["ticks"] == (95 if stress else 90)
    assert final["terrain_missing"] == 0 and final["terrain_digest"] == frames[-1]["stream"]["digest"]
    assert frames[-1]["stream"]["inflight"] == 0
    assert any(r["backend"] in ("async", "web") for r in frames) == parallel
    assert any(r["stream"]["evicted"] for r in frames)
    assert bool(events) == (stress or game == "probe-adaptive")
    if stress:
        assert [r["stream"]["z"] for r in frames[49:73]] == [0, -1]*12
    opened, settled, geometry = {}, {}, {}
    stamp = 0
    batches = []
    for i, frame in enumerate(frames, 1):
        s = frame["stream"]
        assert frame["frame"] == i and 0 <= s["inflight"] <= 3 and 0 <= s["missing"] <= 9
        assert 0 <= s["evicted"] <= s["uploads"] == frame["jobs"] <= s["budget"] == 3
        assert 0 <= frame["buffered_bytes"] <= frame["jobs"] * 786432
        assert s["resident_bytes"] <= 9 * 786432
        if frame["jobs"]:
            batches.append(frame)
        rev = s["revision"]
        opened.setdefault(rev, (i, stamp))
        stamp += frame["total_us"]
        if not s["missing"] and not s["inflight"]:
            key = (s["x"], s["z"])
            assert geometry.setdefault(key, s["digest"]) == s["digest"]
            start, time = opened[rev]
            settled.setdefault(rev, (i-start+1, stamp-time))
    assert len(geometry) >= 2
    fields = ("queue_us", "submit_us", "build_us", "read_us", "publish_us")
    if events:
        assert len(events) == len(batches)
        for event, frame in zip(events, batches):
            assert event["revision"] == frame["stream"]["revision"]
            assert event["workers"] == (frame["backend"] in ("async", "web"))
            assert event["budget_us"] == (600 if game == "probe-adaptive" else 0)
            assert event["jobs"] == frame["jobs"] and event["bytes"] == frame["buffered_bytes"] > 0
            assert 0 < event["cell_estimate_us"] <= 1000000
            assert all(isinstance(event[k], int) and event[k] >= 0 for k in fields)
            if not event["workers"]:
                assert event["submit_us"] == event["read_us"] == 0
    print(label, "frame p95/p99 us", summary["p95_us"], summary["p99_us"],
          "worker batches", sum(r["backend"] in ("async", "web") for r in batches),
          "settled (frames, active us)", list(settled.values()),
          "superseded", len(opened)-len(settled),
          "batch totals us", {k: sum(e[k] for e in events) for k in fields} if events else "untraced")
    return final, geometry


def compare():
    for tape in ("standard", "stress"):
        reference = None
        for game in GAMES:
            devices = ["native-1", "native-4", "web-blocked", "web-workers"]
            if game == "probe-adaptive":
                devices.append("web-single")
            for device in devices:
                label = f"{tape}-{game}-{device}"
                data = (TRACES / f"dispatch-{label}.jsonl").read_text()
                rows = [json.loads(line) for line in data.splitlines()]
                result = check(rows, label, game, device in ("native-4", "web-workers"), tape == "stress")
                if reference is None:
                    reference = result
                # Slow workers may miss a stop before a new revision supersedes it.
                # Compare every settled cell with the one-lane fixed oracle.
                end, geometry = result
                assert end == reference[0]
                assert geometry.items() <= reference[1].items(), (label, result, reference)
                if tape == "stress":
                    assert geometry == reference[1]


if __name__ == "__main__":
    if sys.argv[1:] == ["--compare"]:
        compare()
    else:
        TRACES.mkdir(exist_ok=True, parents=True)
        STRESS.mkdir(exist_ok=True, parents=True)
        os.environ.setdefault("BLOOD_CPU", "generic")
        with patch.object(blood, "ROOT", STRESS), patch.object(blood, "stage", stress_stage):
            for game in GAMES:
                for target in ("native", "html"):
                    blood.build(game, target, False)
        for root in (ROOT, STRESS):
            reference = None
            for game in GAMES:
                for lanes in (1, 4):
                    result = native(root, game, lanes)
                    if reference is None:
                        reference = result
                    assert result == reference
                    if root == ROOT and game == "probe-adaptive":
                        assert native(root, game, lanes, replay=True) == reference
