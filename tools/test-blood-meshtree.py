"""Check the real imported hierarchy, directed boundaries and ordered WASM cuts."""
import argparse
import base64
from collections import Counter
import json
import math
import os
from pathlib import Path
import re
import select
import struct
import shutil
import subprocess
import tempfile
import time
from unittest.mock import patch

import blood
import mesh_hierarchy
import modules


def digest(stream):
    value = 2166136261
    for byte in stream:
        value = (value ^ byte) * 16777619 & 0xFFFFFFFF
    return value


def border(payload):
    edges = Counter()
    for a, b, c in struct.iter_unpack("<HHH", payload):
        assert len({a, b, c}) == 3
        for u, v in ((a, b), (b, c), (c, a)):
            edges[u, v] += 1
            edges[v, u] -= 1
    return +edges


def inspect(data, roots):
    # Decode the compiler-generated records independently of the runtime.
    vertices = base64.b64decode(re.search(rb'tree_vertices\(\) -> str \{ "(.*?)"', data)[1], validate=True)
    records = re.findall(rb'triangles:(\d+),digest:(\d+)u32,sphere:\[(.*?)\],error_m:(.*?) \}', data)
    packets = re.findall(rb'^\s*\d+ => "(.*?)"', data, re.M)
    pages = [base64.b64decode(raw, validate=True) for raw in packets]
    assert len(records) == len(pages) == 21 * roots
    bounds = []
    for i, (n, check, sphere, error) in enumerate(records):
        assert len(pages[i]) == 6 * int(n) and digest(pages[i]) == int(check)
        values = [struct.unpack("<d", struct.pack("<Q", int(bits)))[0]
                  for bits in re.findall(rb'from_bits\((\d+)u64\)', sphere + error)]
        x, y, z, radius, displacement = values
        assert radius > 0 and displacement >= 0
        for (v,) in struct.iter_unpack("<H", pages[i]):
            assert v < len(vertices) // 40
            point = struct.unpack_from("<fff", vertices, 40 * v)
            assert math.dist((x, y, z), point) <= radius
        if i >= roots:
            parent = bounds[(i - roots) // 4]
            assert parent[4] >= displacement
            assert math.dist(parent[:3], values[:3]) + radius <= parent[3]
        if i < 5 * roots:
            first = roots + 4 * i
            assert border(pages[i]) == border(b"".join(pages[first:first + 4]))
        else:
            assert displacement == 0
        bounds.append(values)
    return pages


def wasm(folder, pages):
    def probe(distance=4, budget=1400, received=20, missing=0, damaged=0):
        payload = {"args": [distance, 1080, 1, budget, received, missing, damaged], "count": 6}
        values = json.loads(subprocess.check_output(
            ["node", str(modules.API / "run.mjs")], cwd=folder, text=True,
            input=json.dumps(payload), timeout=10))
        ready = set(range(received + 1)) - {n for n in (missing, damaged) if n}
        if not ready.issuperset(range(1, 5)) or budget < 1114 or distance == 10000:
            ids = [0]
        else:
            ids = []
            for mid in range(1, 5):
                group = range(1 + 4 * mid, 5 + 4 * mid)
                ids.extend(group if ready.issuperset(group) else [mid])
        data = b"".join(pages[i] for i in ids)
        assert border(data) == border(pages[0])
        assert values == [ids.count(0), sum(1 <= i < 5 for i in ids), sum(i >= 5 for i in ids),
                          len(data) // 6, sum(len(pages[i]) for i in ready), digest(data)], (values, ids)

    for i in range(21):
        probe(received=i)
        probe(missing=i)
        probe(damaged=i)
    probe(distance=10000)
    probe(budget=1113)


def qa_host(src):
    # This temporary host is never packaged for a user. Capture the bytes
    # consumed by glMultiDrawElements, independent of the Blood ID trace.
    platform = src / "platform"
    shutil.copytree(blood.HOST, platform)
    host = platform / "host.c"
    marker = "    pMultiDrawElements(GL_TRIANGLES, sizes, GL_UNSIGNED_SHORT, offsets, (GLsizei)count);"
    capture = r"""
    if (getenv("ROINA_TREE_READBACK")) {
        PFNGLGETBUFFERSUBDATAPROC read = (PFNGLGETBUFFERSUBDATAPROC)SDL_GL_GetProcAddress("glGetBufferSubData");
        FILE *out = fopen("elements.bin", "ab");
        if (!read || !out) abort();
        for (size_t j = 0; j < count; ++j) {
            uint16_t data[12288];
            if (sizes[j] < 3 || sizes[j] > 12288) abort();
            read(GL_ELEMENT_ARRAY_BUFFER, (GLintptr)offsets[j], sizes[j]*2, data);
            if (!gl_ok("read indices") || fwrite(data, 2, sizes[j], out) != (size_t)sizes[j]) abort();
        }
        fclose(out);
    }
"""
    host.write_text(blood.substitute(host.read_text(), [(marker, marker + capture)]))
    return platform


def live_native(program):
    # Exercise SDL asynchronous delivery separately from deterministic replay.
    with subprocess.Popen([program, "--profile"], cwd=program.parent,
                          stdout=subprocess.PIPE, bufsize=0) as game:
        try:
            deadline = time.monotonic() + 30
            while True:
                left = deadline - time.monotonic()
                assert left > 0 and select.select([game.stdout], [], [], left)[0], "no Facets frames"
                row = json.loads(game.stdout.readline())
                if row["type"] == "meshtree":
                    assert row["failed"] == -1
                    if row["loaded"] == 0:
                        assert row["uploaded"] == 6684
                        break
        finally:
            game.terminate()
            try:
                game.wait(timeout=3)
            except subprocess.TimeoutExpired:
                game.kill()
                game.wait(timeout=2)


def render(root, limit, pages):
    roots = len(pages) // 21
    # Keep generated source and packages outside the creator's sample list.
    src = root / "native"
    for item in ("modules", "engine", "vendor"):
        if (blood.SRC / item).exists():
            (src / item).parent.mkdir(exist_ok=True)
            (src / item).symlink_to(blood.SRC / item, target_is_directory=True)
    sample = src / "samples/facets"
    shutil.copytree(blood.SRC / "modules/meshtree/viewer", sample)
    shutil.copyfile(blood.SRC / "samples/quarry/quarry.obj", sample / "model.obj")
    spec = sample / "game.json"
    config = json.loads(spec.read_text())
    config.update(tree_model="model.obj", tree_limit=limit)
    spec.write_text(json.dumps(config))
    with patch.object(blood, "ROOT", root), patch.object(blood, "SRC", src), patch.object(blood, "HOST", qa_host(src)):
        if roots == 1:
            blood.build("facets", "native", True)
        blood.build("facets", "native", False)
        blood.build("facets", "html", False)
    program = root / "dist-native/facets/Roina"
    pack = program.with_name("model.rtree")
    payload = pack.read_bytes()
    assert payload == b"".join(pages[roots:])
    subprocess.run([program, "--self-test"], check=True, cwd=program.parent)
    tape = root / "trace.jsonl"
    with tape.open("wb") as out:
        subprocess.run([program, "--benchmark"], check=True, cwd=program.parent, stdout=out,
                       env=dict(os.environ, ROINA_TREE_READBACK="1"))
    cuts = [row for row in map(json.loads, tape.read_text().splitlines()) if row["type"] == "meshtree"]
    actual = program.with_name("elements.bin").read_bytes()
    assert actual == b"".join(pages[i] for row in cuts for i in row["ids"])
    if roots == 1:
        live_native(program)
        pack.write_bytes(payload[:-1])

        def damaged():
            data = subprocess.check_output([program, "--benchmark"], cwd=program.parent)
            return [r for r in map(json.loads, data.splitlines()) if r["type"] == "meshtree"]

        short = damaged()
        assert any(r["failed"] == 4 for r in short)
        assert all(r["resident"] <= 20184 - 2100 and max(r["ids"]) < 17 for r in short)
        damaged_pack = bytearray(payload)
        damaged_pack[6684] ^= 1
        pack.write_bytes(damaged_pack)
        corrupt = damaged()
        assert any(r["failed"] == 1 for r in corrupt)
        assert any(r["ids"] == [1, *range(9, 21)] for r in corrupt)
        pack.unlink()
        missing = damaged()
        assert len(missing) == 96 and all(r["ids"] == [0] and r["resident"] == 5100 for r in missing)
        pack.write_bytes(payload)
    expected = root / "pages.json"
    expected.write_text(json.dumps([[v[0] for v in struct.iter_unpack("<H", p)] for p in pages]))
    subprocess.run(["node", str(Path(__file__).with_name("qa-blood-meshtree.mjs")),
                    root / "dist-web/facets.html", tape, expected], check=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--render", action="store_true", help="compare packaged Linux GL and offline WebGL")
    options = parser.parse_args()
    with tempfile.TemporaryDirectory() as name:
        folder = Path(name)
        modules.stage(folder, "meshtree")
        pages = inspect((folder / "imported.blood").read_bytes(), 1)
        assert [len(b"".join(block)) // 6 for block in (pages[:1], pages[1:5], pages[5:])] == [850, 1114, 1400]

        def run(*args):
            subprocess.run(["blood", *args], cwd=folder, check=True)

        run("check")
        run("lint")
        for mode in ("--guard", "--ubsan"):
            run("test", "--engine", "native", "--release", mode)
            run("test", "--engine", "native", "--release", mode, "--seeds", "0:128")
        run("build", "roina", "--emit", "cdylib", "--target", "wasm32-unknown",
            "--release", "-o", "module.wasm")
        wasm(folder, pages)
        if options.render:
            render(folder, 96, pages)

    quarry = blood.model_bytes(blood.SRC / "samples/quarry/quarry.obj")
    dense = inspect(mesh_hierarchy.cook(quarry, 11), 8)
    assert sum(map(len, dense[40:])) == 1400 * 6
    if options.render:
        with tempfile.TemporaryDirectory() as name:
            render(Path(name), 11, dense)
    print("Verified 65 WASM cuts, up to 168 pages, seam preservation and nested bounds.")


if __name__ == "__main__":
    main()
