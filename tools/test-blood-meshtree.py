"""Check the real imported hierarchy, directed boundaries and ordered WASM cuts."""
import argparse
import base64
from collections import Counter
import hashlib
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
    return pages, vertices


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


def indices(data):
    return [v for v, in struct.iter_unpack("<H", data)]


def reference_pack(pages, vertices):
    # Rebuild the streamed layout independently from the old, fully resident
    # cooker. Root bytes can be shared. No split can borrow another slot.
    roots = len(pages) // 21
    pinned = list(dict.fromkeys(indices(b"".join(pages[:roots]))))
    prefix = {v: i for i, v in enumerate(pinned)}
    groups = []
    sizes = []
    for first in range(roots, len(pages), 4):
        ids = indices(b"".join(pages[first:first+4]))
        private = list(dict.fromkeys(v for v in ids if v not in prefix))
        local = {**prefix, **{v: len(prefix)+i for i, v in enumerate(private)}}
        payload = b"".join(vertices[v*40:v*40+40] for v in private)
        groups.append(struct.pack(f"<{len(ids)}H", *(local[v] for v in ids)) + payload)
        sizes.append(len(payload))
    return groups, sizes, len(pinned) * 40


# 96-frame ordered logical cuts from the original index-only device at f9f412c.
TAPES = {
    96: "7d00adfd28e6cce7999d750ce06f30f3e73fb9ea9d4278ba6f37e0c7c02e4feb",
    11: "e816db9a992c70b802016800e1b116271e653fc0b535c9e273b10e24df48e2f8",
}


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
        PFNGLGETBUFFERPARAMETERIVPROC query = (PFNGLGETBUFFERPARAMETERIVPROC)SDL_GL_GetProcAddress("glGetBufferParameteriv");
        if (!read || !query || !out) abort();
        pBindBuffer(GL_ARRAY_BUFFER, host.bank);
        GLint size = 0;
        query(GL_ARRAY_BUFFER, GL_BUFFER_SIZE, &size);
        if (size < 40 || size % 40 || size > 65536 * 40) abort();
        uint8_t *bank = malloc((size_t)size);
        if (!bank) abort();
        read(GL_ARRAY_BUFFER, 0, size, bank);
        if (!gl_ok("read vertices") || fwrite(&size, sizeof size, 1, out) != 1) abort();
        for (size_t j = 0; j < count; ++j) {
            uint16_t data[12288];
            if (sizes[j] < 3 || sizes[j] > 12288) abort();
            read(GL_ELEMENT_ARRAY_BUFFER, (GLintptr)offsets[j], sizes[j]*2, data);
            if (!gl_ok("read indices")) abort();
            for (GLsizei i = 0; i < sizes[j]; ++i) {
                if (data[i] >= size/40 || fwrite(bank+40*data[i],40,1,out) != 1) abort();
            }
        }
        free(bank);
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


def render(root, limit, pages, vertices):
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
    groups, sizes, pinned = reference_pack(pages, vertices)
    assert payload == b"".join(groups)
    capacity = pinned + min(2, roots)*max(sizes[:roots]) + 4*max(sizes[roots:])
    if roots == 8:
        assert capacity < len(vertices)
    subprocess.run([program, "--self-test"], check=True, cwd=program.parent)
    tape = root / "trace.jsonl"
    with tape.open("wb") as out:
        subprocess.run([program, "--benchmark"], check=True, cwd=program.parent, stdout=out,
                       env=dict(os.environ, ROINA_TREE_READBACK="1"))
    cuts = [row for row in map(json.loads, tape.read_text().splitlines()) if row["type"] == "meshtree"]
    actual = program.with_name("elements.bin").read_bytes()
    sequence = json.dumps([row["ids"] for row in cuts], separators=(",", ":")).encode()
    assert len(cuts) == 96 and hashlib.sha256(sequence).hexdigest() == TAPES[limit]
    pos = 0
    for row in cuts:
        assert row["vertex_capacity"] == capacity == struct.unpack_from("<i", actual, pos)[0]
        pos += 4
        for page in row["ids"]:
            expected = b"".join(vertices[v*40:v*40+40] for v in indices(pages[page]))
            assert actual[pos:pos+len(expected)] == expected
            pos += len(expected)
    assert pos == len(actual)
    print("GL reference", roots, "roots", pinned, "pinned and", capacity, "reserved vertex bytes")
    if roots == 1:
        live_native(program)
        pack.write_bytes(payload[:-1])

        def damaged():
            data = subprocess.check_output([program, "--benchmark"], cwd=program.parent)
            return [r for r in map(json.loads, data.splitlines()) if r["type"] == "meshtree"]

        short = damaged()
        assert any(r["failed"] == 4 for r in short)
        assert all(r["resident"] <= 20184 - 2100 and max(r["ids"]) < 17 for r in short)
        # Break the index data and private vertex data separately. The other
        # three groups still refine while the damaged branch stays visible.
        for offset in (len(groups[0]), len(groups[0])+len(groups[1])-1):
            damaged_pack = bytearray(payload)
            damaged_pack[offset] ^= 1
            pack.write_bytes(damaged_pack)
            corrupt = damaged()
            assert any(r["failed"] == 1 for r in corrupt)
            assert all(r["loaded"] != 1 for r in corrupt)
            assert any(r["ids"] == [1, *range(9, 21)] for r in corrupt)
        pack.unlink()
        missing = damaged()
        assert len(missing) == 96 and all(r["ids"] == [0] and r["resident"] == 5100 and
                                          r["vertex_resident"] == pinned for r in missing)
        pack.write_bytes(payload)
    expected = root / "pages.json"
    expected.write_text(json.dumps(dict(pages=list(map(indices, pages)), sizes=sizes, prefix=pinned,
                                        vertices=base64.b64encode(vertices).decode())))
    subprocess.run(["node", str(Path(__file__).with_name("qa-blood-meshtree.mjs")),
                    root / "dist-web/facets.html", tape, expected], check=True)

    if roots == 8:
        # A caller may deliberately budget for the fallback only. Check
        # rejection before compilation, then exercise the exact minimum.
        minimum = pinned + sum(map(len, pages[:roots]))
        with patch.object(blood, "ROOT", root), patch.object(blood, "SRC", src):
            config["tree_cache_bytes"] = minimum - 1
            spec.write_text(json.dumps(config))
            try:
                blood.build("facets", "native", False)
            except SystemExit as exc:
                assert f"cover the roots ({minimum} bytes)" in str(exc)
            else:
                raise AssertionError("Undersized bank accepted")
            config["tree_cache_bytes"] = minimum
            spec.write_text(json.dumps(config))
            blood.build("facets", "native", False)
        data = subprocess.check_output([program, "--benchmark"], cwd=program.parent)
        coarse = [r for r in map(json.loads, data.splitlines()) if r["type"] == "meshtree"]
        assert len(coarse) == 96
        for row in coarse:
            assert row["ids"] == list(range(roots)) and row["pending"] == row["failed"] == -1
            assert row["capacity"] + row["vertex_capacity"] == minimum
            assert row["uploaded"] == row["vertex_uploaded"] == 0


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--render", action="store_true", help="compare packaged Linux GL and offline WebGL")
    options = parser.parse_args()
    with tempfile.TemporaryDirectory() as name:
        folder = Path(name)
        modules.stage(folder, "meshtree")
        pages, vertices = inspect((folder / "imported.blood").read_bytes(), 1)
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
            render(folder, 96, pages, vertices)

    quarry = blood.model_bytes(blood.SRC / "samples/quarry/quarry.obj")
    dense, vertices = inspect(mesh_hierarchy.cook(quarry, 11), 8)
    assert sum(map(len, dense[40:])) == 1400 * 6
    if options.render:
        with tempfile.TemporaryDirectory() as name:
            render(Path(name), 11, dense, vertices)
    print("Verified 65 WASM cuts, up to 168 pages, seam preservation and nested bounds.")


if __name__ == "__main__":
    main()
