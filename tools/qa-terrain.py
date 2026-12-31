"""Linux. Replay Sand Hopper through its actual serial and pooled CPU meshers."""
import hashlib
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile

import blood


TRACE = r"""
#define _GNU_SOURCE
#include <stdint.h>
#include <stdio.h>
#include <sys/syscall.h>
#include <unistd.h>

void roina_band(int32_t id) {
    fprintf(stderr, "%d %ld\n", id, syscall(SYS_gettid));
}

void roina_bed(const float *mesh, size_t count) {
    fprintf(stderr, "END\n");
    fwrite(mesh, sizeof(float), count, stdout);
}
"""

DRIVER = """
shareable extern service TerrainTrace {
    fn mark(id: i32) -> () = "roina_band"
    fn output(mesh: [f32]) -> () = "roina_bed"
}

pub fn main() {
    provide { TerrainTrace, std.tasks.PoolTasks } {
        let s = Scene {}
        start_trail(mut s)
        let keys: [i32;10] = [0;10]
        for frame in 0i32..4 {
            keys[3] = if frame == 1 { 1 } else { 0 }
            keys[4] = if frame > 1 { 1 } else { 0 }
            if frame > 0 {
                for _ in 0..32 { game_tick(mut s,keys) }
            }
            TerrainTrace.output(bed_mesh(s.height_mm))
        }
    }
}
"""


def build(folder):
    blood.stage(folder, "sand", "html")
    # Keep the real simulation, pinned sand kernel and CPU job functions only.
    for path in folder.glob("*.blood"):
        if path.name not in {"heightfield.blood", "ordered.blood", "sand.blood", "hopper.blood", "bands.blood"}:
            path.unlink()
    src = folder / "bands.blood"
    code = src.read_text().split('test "', 1)[0]
    for before, after in [
        ("needs { std.tasks.Tasks }", "needs { TerrainTrace, std.tasks.Tasks }"),
        ("return terrain.heightfield(", "TerrainTrace.mark(0)\n        return terrain.heightfield("),
        ("id => bed_band(mm,id)", "id => TerrainTrace.mark(id)\n        bed_band(mm,id)"),
    ]:
        if code.count(before) != 1:
            raise SystemExit("Update the instrumentation to match the live band mesher")
        code = code.replace(before, after)
    src.write_text(code + DRIVER)
    (folder / "trace.c").write_text(TRACE)
    (folder / "package.blood").write_text(f"""
Package {{
    name: "roina"
    version: "0.1.0"
    toolchain: "{blood.VERSION}"
    ffi: Ffi {{
        symbols: ["roina_*"]
        linux: Link {{ c_sources: ["trace.c"] }}
    }}
}}
""")
    subprocess.run(["blood", "build", "roina.main", "--release", "-o", "trace"], cwd=folder, check=True)


def measure(folder, width):
    p = subprocess.run(["./trace"], cwd=folder, check=True, capture_output=True,
                       env=dict(os.environ, BLOOD_THREADS=str(width)))
    frames = p.stderr.split(b"END\n")
    size = 64 * 64 * 60 * 4
    if len(frames) != 5 or len(p.stdout) != 4 * size:
        raise SystemExit(f"Expected four meshes. Got {len(p.stdout)} bytes and {p.stderr!r}")
    if len({p.stdout[i:i+size] for i in range(0, len(p.stdout), size)}) != 4:
        raise SystemExit("Sand did not change across all four captures")
    max_threads = 0
    for frame, trace in enumerate(frames[:-1]):
        stamps = sorted((int(i), int(tid)) for i, tid in re.findall(rb"^(\d+) (\d+)$", trace, re.M))
        if [i for i, _ in stamps] != list(range(1 if width == 1 else 8)):
            raise SystemExit(f"Missing or duplicate band at tick {frame * 32}: {trace!r}")
        ids = [tid for _, tid in stamps]
        if frame > 0:  # Prove a pooled rebuild during play independently of startup.
            max_threads = max(max_threads, len(set(ids)))
        print(f"BLOOD_THREADS={width} tick={frame * 32} OS thread IDs {ids}")
    print(f"{len(p.stdout)} bytes, SHA-256 {hashlib.sha256(p.stdout).hexdigest()}")
    return p.stdout, max_threads


if __name__ == "__main__":
    if not sys.platform.startswith("linux"):
        raise SystemExit("This trace requires Linux gettid")
    with tempfile.TemporaryDirectory() as tmp:
        folder = Path(tmp)
        build(folder)
        reference, _ = measure(folder, 1)
        for _ in range(3):
            candidate, threads = measure(folder, 4)
            if candidate != reference:
                raise SystemExit("Pooled and serial terrain differ")
            if threads > 1:
                break
        else:
            if len(os.sched_getaffinity(0)) > 1:
                raise SystemExit("No parallel rebuild observed across three playbacks")
            print("Single CPU available. Mesh parity passed, thread count skipped.")
