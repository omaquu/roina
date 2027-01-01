"""Measure ordered RGBA8 extraction on one and four native Blood lanes.

The timed call includes validation, allocation, gutter sampling and the join.
Each result is checked byte for byte outside that interval. No GPU or disk IO
is part of the measurement.
"""
import argparse
import csv
import math
import os
from pathlib import Path
import shutil
import statistics
import subprocess
import tempfile

import blood

DRIVER = r"""
namespace svt

pub fn main() -> u8 fails { std.Malformed, std.sys.IoError } {
    provide { std.sys.Host, std.tasks.PoolTasks } {
        let lanes = std.tasks.Tasks.width()
        let pixels = Vec.with_capacity<u8>(1024*1024*4)
        for y in 0u64..1024 {
            for x in 0u64..1024 {
                pixels.push_bytes([(x%251).to_u8(),(y%253).to_u8(),((x+y*17)%239).to_u8(),255u8])
            }
        }
        for tile in [128i32,256] {
            let l = Layout { width:1024, height:1024, tile, border:2 }
            let ids: Vec<i32> = []
            let expected: Vec<Vec<u8>> = []
            let span = 1024/tile
            for i in [0i32,15,3,12,5,10,6,9,1,14,2,13,4,11,7,8] {
                let x = (i%4)*(span-1)/3
                let y = (i/4)*(span-1)/3
                ids.push(page_id(l,x,y,0))
                expected.push(extract_tile(l,x,y,0,pixels)?)
            }
            if tile == 128 {
                for j in 0u64..16 {
                    let x = (2*j%8).to_i32()+1
                    let y = (2*(j/4)).to_i32()+1
                    ids.push(page_id(l,x,y,0))
                    expected.push(extract_tile(l,x,y,0,pixels)?)
                }
            }
            let sizes = [1u64,2,4,8,16,32]
            let cases = if tile == 128 { 6u64 } else { 5u64 }
            for sample in 0u64..TOTAL {
                for j in 0u64..cases {
                    let count = sizes[(j+sample)%cases]
                    let start = std.sys.Clock.now()
                    let out = extract_batch(l,0,pixels,ids.view_of()[0..count])?
                    let ns = std.sys.Clock.now()-start
                    if out.len() != count { return 1 }
                    let sum = 0u64
                    for k in 0u64..count {
                        if out[k] != expected[k] { return 2 }
                        for byte in out[k] { sum += byte.to_u64()*(k+1) }
                    }
                    if sample >= WARMUP {
                        let parallel = parallel_batch(count,tile_bytes(l).to_u64(),lanes)
                        std.sys.Stdio.write_out("$lanes,$tile,$count,$sample,$parallel,$ns,$sum\n")?
                    }
                }
            }
        }
        0
    }
}
"""


def bench(folder, warmup, samples, sweep):
    for name in ("layout", "io", "parallel"):
        shutil.copyfile(blood.SRC / "modules" / "svt" / f"{name}.blood", folder / f"{name}.blood")
    if sweep:
        # Force every multi-tile case through the pool in the temporary copy.
        module = folder / "parallel.blood"
        code = module.read_text(encoding="utf-8")
        gate = "count*size >= PARALLEL_BYTES"
        if code.count(gate) != 1:
            raise SystemExit("Update benchmark after a dispatch policy change")
        module.write_text(code.replace(gate, "count*size > 0"), encoding="utf-8")
    (folder / "package.blood").write_text(
        f'Package {{ name: "svt", version: "0.1.0", toolchain: "{blood.VERSION}" }}\n', encoding="utf-8")
    (folder / "run.blood").write_text(
        DRIVER.replace("TOTAL", str(warmup + samples)).replace("WARMUP", str(warmup)), encoding="utf-8")
    env = dict(os.environ, BLOOD_CPU="generic")
    exe = folder / ("bench.exe" if os.name == "nt" else "bench")
    subprocess.run(["blood", "build", "svt.main", "--release", "-o", str(exe)], cwd=folder, env=env, check=True)
    rows = []
    for run, lanes in enumerate((1, 4, 4, 1)):
        result = subprocess.run([str(exe)], cwd=folder, env=dict(env, BLOOD_THREADS=str(lanes)),
                                stdout=subprocess.PIPE, text=True, timeout=180, check=True)
        for row in csv.reader(result.stdout.splitlines()):
            if int(row[0]) != lanes or int(row[5]) <= 0:
                raise SystemExit(f"Unexpected pool width or timing: {row}")
            rows.append([run, *row])
    return rows


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--smoke", action="store_true", help="Short parity run")
    parser.add_argument("--sweep", action="store_true", help="Force four lanes for all batches of two or more")
    args = parser.parse_args()
    smoke = args.smoke
    warmup, samples = (1, 3) if smoke else (5, 25)
    with tempfile.TemporaryDirectory(prefix="svt-bench-") as tmp:
        rows = bench(Path(tmp), warmup, samples, args.sweep)
    print(f"Tile, count, 4-lane path, median/p95 us at 1 and 4 lanes, median ratio ({samples*2} runs each)")
    for tile in (128, 256):
        for count in (1, 2, 4, 8, 16, 32):
            if tile == 256 and count == 32:
                continue
            group = [r for r in rows if int(r[2]) == tile and int(r[3]) == count]
            if len({r[7] for r in group}) != 1:
                raise SystemExit("Order-dependent pixel sum mismatch")
            timings = [sorted(int(r[6])/1000 for r in group if int(r[1]) == n) for n in (1, 4)]
            if any(len(ts) != 2*samples for ts in timings):
                raise SystemExit("Missing samples")
            path = "pool" if any(r[5] == "true" for r in group) else "inline"
            print(tile, count, path, *(f"{statistics.median(t):.1f}/{t[math.ceil(.95*len(t))-1]:.1f}"
                                       for t in timings),
                  f"{statistics.median(timings[0])/statistics.median(timings[1]):.2f}x")
    stem = "svt-sweep" if args.sweep else "svt"
    dest = blood.ROOT / "checks" / (stem + ("-smoke.csv" if smoke else ".csv"))
    dest.parent.mkdir(exist_ok=True)
    with dest.open("w", newline="", encoding="utf-8") as out:
        writer = csv.writer(out)
        writer.writerow(["run", "lanes", "tile", "count", "sample", "parallel", "ns", "ordered_sum"])
        writer.writerows(rows)
    print(dest)
