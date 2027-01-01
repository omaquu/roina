"""Replay Frontier on native builds, then compare the four device modes per tape."""
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
from unittest.mock import patch

import blood

ROOT = blood.ROOT
STRESS = ROOT / "checks/frontier"
TRACES = ROOT / "checks/profiles"
GAMES = ("frontier", "frontier-adaptive", "frontier-partition")
TAPES = ("standard", "stress")
DEVICES = ("native-1", "native-4", "web-blocked", "web-workers")
STAGE = blood.stage
FAR = (9007199254740993, -9007199254740995)
CELL_BYTES = 720000


def stress_stage(folder, name, target):
    # Isolate all outputs from packaged binaries. Preserve the checked-in
    # source set, compiler pin and selected policy, replacing only the tape.
    with patch.object(blood, "ROOT", ROOT):
        config = STAGE(folder, name, target)
    shutil.copyfile(Path(__file__).with_suffix(".blood"), folder / "recording.blood")
    runtime = folder / "runtime.blood"
    source = runtime.read_text()
    assert source.count("recorded_input(") == 1
    runtime.write_text(source.replace("recorded_input(", "frontier_recording("))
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
        (TRACES / f"frontier-{label}.jsonl").write_text(data)
        check(rows, label, tape, f"native-{lanes}")
    return rows[-1]


def verify_stress(actors, geometry):
    # The remote keys require more precision than a JavaScript Number.
    # Check every signed crossing and retention of origin edits after eviction.
    for i, a in enumerate(actors, 1):
        home = i < 21 or i >= 66
        crossing = 41 <= i <= 64 and i % 2 == 1
        x, z = (0, 0) if home else (FAR[0]-crossing, FAR[1]-crossing)
        mm = 16000 if home else (32000+50-354 if crossing else 50)
        assert (a["x"], a["z"], a["mx"], a["mz"]) == (str(x), str(z), mm, mm), (i, a)
        if i in (21, 66):
            assert a["retained"] == 0
        # This seed's only pickup on the stress route is the guide at home.
        # It must stay gone after return without occupying a remote slot.
        assert a["saved"] == 1 and a["active"] == (143 if home else 144)
    assert geometry[(0, 0)] != geometry[FAR]


def verify_partition(rows, actors, frames):
    # Independent reference using unbounded tuples, sets and Python integers.
    # A full eviction discards cursors. Only the time of first visit survives.
    def ring(x, z, radius):
        return {(x + dx, z + dz) for dz in range(-radius, radius+1) for dx in range(-radius, radius+1)}

    def patrol(key, tick):
        distance = (tick - lit.get(key, 0)) * (53 if key in lit else 23) % 16000
        return 12000 + min(distance, 16000 - distance)

    active, resident = set(), set()
    lit, last = {}, {}
    previous = expected = None
    revision = 0
    assert len(rows) == len(frames)
    for row, actor, frame in zip(rows, actors, frames):
        key = (int(actor["x"]), int(actor["z"]))
        tick = frame["ticks"]
        if expected and tick == expected["tick"]:
            assert row == expected
            continue
        if key != previous:
            revision += 1
            previous = key
        awake = ring(*key, 1)
        loaded = ring(*key, 2) | (resident & ring(*key, 3))
        for gone in resident - loaded:
            last.pop(gone, None)
        elapsed = tick - last.get(key, lit.get(key, 0))
        lit.setdefault(key, tick)
        expected = dict(type="partition", revision=revision, active=len(awake), resident=len(loaded),
                        loaded=len(loaded - resident), evicted=len(resident - loaded),
                        woke=len(awake & (resident - active)), lit=len(lit), since=lit[key],
                        elapsed=elapsed, tick=tick, x_mm=patrol(key, tick),
                        sum_mm=sum(patrol(cell, tick) for cell in awake))
        assert row == expected, (frame["frame"], row, expected)
        last.update(dict.fromkeys(awake, tick))
        resident, active = loaded, awake


def check(rows, label, tape, device):
    adaptive = "adaptive" in label
    start, *body, summary, final = rows
    frames = [r for r in body if r["type"] == "frame"]
    actors = [r for r in body if r["type"] == "frontier"]
    events = [r for r in body if r["type"] == "dispatch"]
    assert start["type"] == "startup" and summary["type"] == "summary"
    assert len(frames) == len(actors) == summary["frames"] == 96
    partition = [r for r in body if r["type"] == "partition"]
    if "frontier-partition" in label:
        verify_partition(partition, actors, frames)
    else:
        assert not partition
    assert len(body) == len(events) + len(frames) + len(actors) + len(partition)
    assert final["type"] == "result" and final["ticks"] == (95 if tape == "stress" else 90)
    assert final["paused"] == 1 and final["view"] == int(tape == "standard")
    assert final["metric"] == actors[-1]["digest"]*1024 + actors[-1]["saved"]
    assert final["terrain_missing"] == 0 and final["terrain_digest"] == frames[-1]["stream"]["digest"]
    assert frames[-1]["stream"]["inflight"] == 0
    assert all(f["pool_width"] == (4 if device == "native-4" else 1) for f in frames)
    times = sorted(f["total_us"] for f in frames)
    assert (times[91], times[95]) == (summary["p95_us"], summary["p99_us"])
    states, geometry, batches, elapsed = [], {}, [], []
    saved = revision = peak = 0
    last = None
    opened = None
    for i, (f, a) in enumerate(zip(frames, actors), 1):
        s = f["stream"]
        assert i == f["frame"] and a["seed"] == "731"
        assert isinstance(a["x"], str) and isinstance(a["z"], str)
        key = (int(a["x"]), int(a["z"]))
        assert 0 <= a["mx"] < 32000 and 0 <= a["mz"] < 32000
        assert 0 <= a["drawn"] <= a["hits"] <= a["tested"] <= a["active"] <= 144
        assert a["nearest"] == -1 if a["hits"] == 0 else 0 <= a["nearest"] < 144
        assert saved <= a["saved"] <= saved+1
        saved = a["saved"]
        assert 0 <= a["ready"] == 9 - s["missing"] <= 9
        assert 0 <= a["retained"] == a["ready"] - s["uploads"]
        assert 0 <= s["inflight"] <= 3
        assert 0 <= s["resident_bytes"] <= 9*CELL_BYTES
        assert max(peak, s["resident_bytes"]) <= a["peak_bytes"] <= 10*CELL_BYTES
        peak = a["peak_bytes"]
        assert 0 <= s["evicted"] <= s["uploads"] == f["jobs"] <= s["budget"] <= 3
        assert 0 <= f["buffered_bytes"] <= f["jobs"]*CELL_BYTES
        assert 0 <= s["stale"] <= 3 and s["queue_us"] >= 0
        assert f["tick_us"] >= 0 and f["draw_us"] >= 0 and f["upload_us"] >= 0
        if f["jobs"]:
            batches.append(f)
        # Exclude scheduling, presentation and render readiness from simulation parity.
        states.append((f["ticks"], key, a["mx"], a["mz"], a["active"], saved,
                       a["digest"], a["hits"], a["nearest"], a["tested"]))
        if key != last:
            opened = i
            last = key
            revision += 1
        assert s["revision"] == revision, (label, i, s)
        if not s["missing"] and not s["inflight"]:
            assert geometry.setdefault(key, s["digest"]) == s["digest"], (label, i, key)
            if opened is not None:
                elapsed.append((opened, i-opened+1))
                opened = None
    assert len(geometry) >= 2 and max(a["drawn"] for a in actors) > 0
    assert any(a["retained"] > 0 for a in actors)
    assert any(f["stream"]["evicted"] for f in frames)
    if tape == "stress":
        verify_stress(actors, geometry)
        assert all(any(start == i for start, _ in elapsed) for i in (1, 21, 66))
    else:
        # Cross north and back. The intervening pause freezes the population.
        assert (actors[32]["z"], actors[32]["mz"]) == ("-1", 31500)
        assert (actors[46]["z"], actors[46]["mz"]) == ("0", 0)
        assert (actors[-1]["mx"], actors[-1]["mz"]) == (11920, 6420)
        assert all(state == states[38] for state in states[39:44])
    assert len(events) == len(batches) > 0
    for event, frame in zip(events, batches):
        assert event["revision"] == frame["stream"]["revision"]
        assert event["jobs"] == frame["jobs"] and event["bytes"] == frame["buffered_bytes"] > 0
        assert event["workers"] == (frame["backend"] in ("async", "web"))
        assert event["budget_us"] == (600 if adaptive else 0)
        assert all(event[k] >= 0 for k in ("queue_us", "submit_us", "build_us", "read_us", "publish_us"))
    if device in ("native-1", "web-blocked"):
        assert not any(e["workers"] for e in events)
        assert all(f["stream"]["inflight"] == 0 for f in frames)
    elif not adaptive:
        assert any(e["workers"] for e in events), (label, "no worker installation")
    elif not any(f["stream"]["inflight"] for f in frames):
        # Slow uploads can keep every planned return above the 600 us
        # owner budget. Reject a failed transport masquerading as this case.
        assert not any(f["stream"]["fallback"] for f in frames[:-1]), label
    intervals = sorted(f["interval_us"] for f in frames[1:])
    print(label, "frame p95/p99 us", *[summary[k] for k in ("p95_us", "p99_us")],
          "interval p95/p99 us", intervals[90], intervals[94],
          "peak bytes", peak, "max queue us", max(f["stream"]["queue_us"] for f in frames),
          "max drawn", max(a["drawn"] for a in actors),
          "max in flight", max(f["stream"]["inflight"] for f in frames),
          "worker installs", sum(e["workers"] for e in events),
          "discarded", sum(f["stream"]["stale"] for f in frames),
          "settled (start, frames)", elapsed)
    return final, states, geometry


def compare():
    for tape in TAPES:
        reference = None
        for game in GAMES:
            for device in DEVICES:
                label = f"{tape}-{game}-{device}"
                data = (TRACES / f"frontier-{label}.jsonl").read_text()
                rows = [json.loads(line) for line in data.splitlines()]
                final, states, geometry = check(rows, label, tape, device)
                if reference is None:
                    reference = (final, states, geometry)
                    continue
                assert final == reference[0], (label, final)
                for frame, (actual, expected) in enumerate(zip(states, reference[1]), 1):
                    assert actual == expected, (label, frame, actual, expected)
                # Compare each completed neighbourhood with the single-lane
                # reference. Fast reversals can cancel a revision before it settles.
                assert geometry.items() <= reference[2].items(), (label, geometry, reference[2])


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
                    if root == ROOT and game == "frontier-adaptive" and lanes == 4:
                        assert native(root, game, lanes, replay=True) == reference
