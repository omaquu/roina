"""Linux only. Trace the Voxel Citadel mesher in an isolated instrumented build."""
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
#include <unistd.h>
#include <sys/syscall.h>

void roina_trace(int32_t chunk) {
    fprintf(stderr, "%d %ld\n", chunk, syscall(SYS_gettid));
}

void roina_output(const float *mesh, size_t count) {
    fwrite(mesh, sizeof(float), count, stdout);
}
"""

DRIVER = """
shareable extern service WorkerTrace {
    fn mark(id: i32) -> () = "roina_trace"
    fn output(mesh: [f32]) -> () = "roina_output"
}
pub fn main() {
    provide { WorkerTrace, std.tasks.PoolTasks } {
        let mesh = island()
        WorkerTrace.output(mesh)
    }
}
"""


def build(folder):
    # Stage using the real source pin. Only the CPU mesher and job pool are needed.
    blood.stage(folder, "probe", "html")
    for path in folder.glob("*.blood"):
        if path.name not in ("faces.blood", "ordered.blood", "probe.blood"):
            path.unlink()
    src = folder / "probe.blood"
    # Instrument the actual dispatched closure, leaving its CPU work intact.
    code = src.read_text().split("pub fn profiled_setup(", 1)[0]
    if code.count("id => island_chunk(id)") != 1:
        raise SystemExit("Update the thread probe to match the island job call")
    code = code.replace("needs { std.tasks.Tasks }", "needs { WorkerTrace, std.tasks.Tasks }")
    code = code.replace("id => island_chunk(id)", "id => WorkerTrace.mark(id)\n        island_chunk(id)")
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
    stamps = sorted((int(i), int(tid)) for i, tid in re.findall(rb"^(\d+) (\d+)$", p.stderr, re.M))
    if [i for i, _ in stamps] != list(range(9)) or not p.stdout or len(p.stdout) % 240:
        raise SystemExit(f"Invalid frame, chunk count or trace: {p.stderr!r}")
    ids = [tid for _, tid in stamps]
    print(f"BLOOD_THREADS={width}: chunks 0..8 -> {ids}, {len(set(ids))} OS threads, "
          f"{len(p.stdout)} bytes, SHA-256 {hashlib.sha256(p.stdout).hexdigest()}")
    return p.stdout, len(set(ids))


def can_run_concurrently():
    if len(os.sched_getaffinity(0)) <= 1:
        return False
    # Some Linux containers expose many CPUs but cap the entire process at one.
    limit = Path("/sys/fs/cgroup/cpu.max")
    if limit.is_file():
        quota, period = limit.read_text().split()
        if quota != "max" and int(quota) <= int(period):
            return False
    return True


if __name__ == "__main__":
    if not sys.platform.startswith("linux"):
        raise SystemExit("The diagnostic relies on Linux gettid")
    with tempfile.TemporaryDirectory() as tmp:
        folder = Path(tmp)
        build(folder)
        reference, threads = measure(folder, 1)
        if threads != 1:
            raise SystemExit("The serial path ran on multiple threads")
        # A busy worker can finish all nine small jobs before others wake.
        # Compare *every* buffer and allow fresh scheduling before failing.
        for _ in range(5):
            candidate, threads = measure(folder, 4)
            if candidate != reference:
                raise SystemExit("Mesh bytes differ")
            if threads > 1:
                break
            if not can_run_concurrently():
                print("Single CPU available. Byte parity passed, thread count check skipped.")
                break
        else:
            raise SystemExit("No second thread observed in five runs")
