"""Replay the native packages with and without tracing, on one and four lanes."""
import json
import math
import os
from pathlib import Path
import subprocess

DIST = Path(__file__).resolve().parents[1] / "dist-native"
FRAMES = 96
ISLAND_BYTES = 7270 * 60 * 4
BED_BYTES = 64 * 64 * 60 * 4


def run(game, lanes, mode):
    env = dict(os.environ, BLOOD_THREADS=str(lanes))
    env.setdefault("SDL_AUDIODRIVER", "dummy")
    if not env.get("DISPLAY") and not env.get("WAYLAND_DISPLAY"):
        env.setdefault("SDL_VIDEODRIVER", "offscreen")
    result = subprocess.run(["./Roina", mode], cwd=DIST / game, env=env,
                            stdout=subprocess.PIPE, text=True, timeout=180, check=True)
    rows = [json.loads(line) for line in result.stdout.splitlines()]
    assert rows and rows[-1]["type"] == "result", (game, lanes, mode)
    assert rows[-1]["ticks"] > 0 and math.isfinite(rows[-1]["metric"]), rows[-1]
    if mode == "--benchmark":
        dest = DIST.parent / "checks/profiles"
        dest.mkdir(exist_ok=True, parents=True)
        (dest / f"linux-{game}-{lanes}.jsonl").write_text(result.stdout, encoding="utf-8")
    return rows


def counters(row, *keys):
    for key in keys:
        assert type(row[key]) is int and row[key] >= 0, (key, row)


def check_jobs(game, row, lanes):
    counters(row, "jobs", "jobs_us", "buffered_bytes", "upload_us", "upload_bytes", "total_us")
    assert row["dispatch_us"] is None and row["pool_width"] == lanes, row
    assert row["lanes"] == (lanes if row["jobs"] else 0), row
    assert row["total_us"] >= max(row["jobs_us"], row["upload_us"]), row
    assert row["upload_bytes"] >= row["buffered_bytes"], row
    if game == "probe" and row["frame"] == 0:
        expected = 9, ISLAND_BYTES
    elif game == "sand" and row["frame"] and row["jobs"]:
        expected = (1 if lanes == 1 else 8), BED_BYTES
    else:
        expected = 0, 0
    assert (row["jobs"], row["buffered_bytes"]) == expected, row
    if row["jobs"]:
        assert row["backend"] == ("serial" if lanes == 1 else "pool"), row
    else:
        assert row["backend"] == "none" and row["jobs_us"] == 0, row


def benchmark(game, lanes):
    startup, *frames, summary, result = run(game, lanes, "--benchmark")
    assert startup["type"] == "startup" and startup["frame"] == 0, startup
    assert type(startup["gpu_timer"]) is bool, startup
    assert startup["gpu_frame"] is None and startup["gpu_us"] is None, startup
    assert startup["upload_bytes"] > 0, startup
    check_jobs(game, startup, lanes)
    assert len(frames) == FRAMES, len(frames)
    previous_gpu = gpu_samples = batches = ticks = 0
    for i, row in enumerate(frames, 1):
        assert row["type"] == "frame" and row["frame"] == i, row
        check_jobs(game, row, lanes)
        batches += row["jobs"] > 0
        counters(row, "ticks", "steps", "tick_us", "draw_us", "present_us", "draws")
        # Replay advances one 60 Hz tick except on the two recorded pauses.
        step = 0 if 40 <= i <= 44 or i == 96 else 1
        ticks += step
        assert row["ticks"] == ticks and row["steps"] == step, row
        assert row["draws"] > 0 and row["gpu_timer"] is startup["gpu_timer"], row
        # Independently rounded intervals can each differ by one microsecond.
        spent = row["tick_us"] + row["draw_us"] + row["present_us"]
        assert spent <= row["total_us"] + 3 and row["upload_us"] <= row["draw_us"] + 1, row
        if row["gpu_us"] is None:
            assert row["gpu_frame"] is None, row
        else:
            counters(row, "gpu_us", "gpu_frame")
            assert startup["gpu_timer"] and previous_gpu < row["gpu_frame"] < i, row
            previous_gpu = row["gpu_frame"]
            gpu_samples += 1

    if game == "sand":
        assert batches >= 2, "No sand updates after the initial mesh"
    else:
        assert batches == 0, (game, batches)
    assert result["ticks"] == frames[-1]["ticks"], result
    assert summary["type"] == "summary" and summary["frames"] == FRAMES, summary
    peak = max(row["buffered_bytes"] for row in [startup, *frames])
    assert summary["peak_buffered_bytes"] == peak, summary
    values = sorted(row["total_us"] for row in frames)
    for pct in (50, 95, 99):
        rank = (pct * FRAMES + 99) // 100
        assert summary[f"p{pct}_us"] == values[rank - 1], (pct, values, summary)
    print(f"{game} lanes={lanes} gpu_samples={gpu_samples} runtime_batches={batches}", summary)
    return result


if __name__ == "__main__":
    for game in ("probe", "sand", "echo"):
        reference = run(game, 1, "--replay")
        assert len(reference) == 1, "Profiling disabled must emit only the final result"
        for lanes in (1, 4):
            observed = benchmark(game, lanes)
            assert observed == reference[0], (game, lanes, observed, reference)
        assert run(game, 4, "--replay") == reference, game
