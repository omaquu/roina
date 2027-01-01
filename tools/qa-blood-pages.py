"""Verify every drawn index against the cooked OBJ, including slot reuse."""
import base64
from collections import Counter
import json
from pathlib import Path
import re
import shutil
import struct
import subprocess
import tempfile

import blood


def packets(path, kind):
    return [json.loads(row) for row in Path(path).read_text().splitlines()
            if row.startswith('{"type":"' + kind + '"')]


def unpack(data):
    return list(struct.unpack(f"<{len(data)//2}H", data))


def border(ids):
    edges = Counter()
    for i, j, k in zip(*[iter(ids)]*3):
        assert len({i, j, k}) == 3 and max(i, j, k) < vertex_count
        for a, b in [(i, j), (j, k), (k, i)]:
            edges[a, b] += 1
            edges[b, a] -= 1
    return +edges


def stream(prefix):
    payload = re.search(prefix + r'_data\(\) -> str \{ "(.*?)"', source)[1]
    name = "cluster" if prefix == "index" else prefix
    directory = re.search(name + r'_ends\(\) -> \[i32;\d+\] \{ \[(.*?)\]', source)[1]
    ends = [0] + list(map(int, directory.rstrip(",").split(",")))
    data = base64.b64decode(payload, validate=True)
    assert 6*ends[-1] == len(data)
    return [unpack(data[6*a:6*b]) for a, b in zip(ends, ends[1:])]


package = Path("dist-native/quarry")
model = (package / "model.rgeo").read_bytes()
source = blood.cook_model(Path("native/samples/quarry/quarry.obj").read_bytes(), 96).decode()
vertex_count = len(base64.b64decode(re.search(r'vertex_data\(\) -> str \{ "(.*?)"', source)[1]))//40
coarse, fine = stream("coarse"), stream("index")
assert len(fine) == len(coarse) == 15
assert unpack(model) == sum(fine, [])
assert sum(map(len, coarse)) < len(model)//2
for low, high in zip(coarse, fine):
    assert 0 < len(low) <= len(high) and border(low) == border(high)
pages = re.findall(r'^\s*\d+ => "(.*?)"', source, re.M)
assert [unpack(base64.b64decode(page, validate=True)) for page in pages] == fine

cpu = packets("checks/quarry.jsonl", "pages")
assert cpu == packets("checks/quarry-gpu.jsonl", "pages")
gpu = packets("checks/quarry-gpu.log", "compute")
assert len(cpu) == len(gpu) == 96
hidden = 0
for row, device in zip(cpu, gpu):
    assert 0 <= row["evicted"] <= row["loaded"] == row["attempts"] <= 2
    assert len(row["cut"]) == len(fine)
    assert sum(count > 0 for count in row["cut"]) <= 8
    skipped = row["frustum"] - sum(count != 0 for count in row["cut"])
    assert skipped >= 0 and (row["cover"] or not skipped)
    hidden += skipped
    expected = []
    for i, triangles in enumerate(row["cut"]):
        part = fine[i] if triangles > 0 else coarse[i] if triangles < 0 else []
        assert abs(triangles)*3 == len(part)
        expected.extend(part)
        assert device["ends"][i] == len(expected)
    assert device["args"] == [len(expected), 1, 0, 0, 0]
    assert device["indices"] == expected
assert hidden > 0 and sum(row["evicted"] for row in cpu) > 0
print("Matched", sum(len(row["indices"]) for row in gpu), "indices,", hidden, "hidden clusters over 96 frames")

# Exercise the packaged binary at an unrelated path. Do not modify the
# working sidecar. A bad page must never publish a partially written slot.
with tempfile.TemporaryDirectory() as folder:
    root = Path(folder)
    exe = shutil.copy2(package / "Roina", root)
    for payload in [None, bytes(len(model))]:
        if payload is not None:
            (root / "model.rgeo").write_bytes(payload)
        result = subprocess.run([exe, "--benchmark"], check=True, text=True, stdout=subprocess.PIPE)
        rows = [json.loads(line) for line in result.stdout.splitlines() if line.startswith('{"type":"pages"')]
        assert len(rows) == len(cpu)
        assert 0 < sum(row["attempts"] for row in rows) <= len(fine)
        for actual, control in zip(rows, cpu):
            assert actual["loaded"] == 0 and actual["attempts"] <= 2
            assert actual["cut"] == [-len(coarse[i])//3 if n else 0 for i, n in enumerate(control["cut"])]
print("Missing and corrupt detail retained all visible coarse surfaces.")
