"""Verify the asset boundary without a GPU, network or Bloodlathe install."""
from copy import deepcopy
import json
from pathlib import Path
import runpy
import shutil
import struct
import tempfile
import unittest
import zlib

import bloodlathe as glb

ROOT = Path(__file__).resolve().parents[1]
FISH = ROOT / "native/samples/shoal/fish.glb.b64"


def encode(doc, payload):
    raw = json.dumps(doc).encode()
    raw += b" "*(-len(raw) % 4)
    payload += b"\0"*(-len(payload) % 4)
    return (struct.pack("<4sIII4s", b"glTF", 2, 28+len(raw)+len(payload), len(raw), b"JSON")
            + raw + struct.pack("<I4s", len(payload), b"BIN\0") + payload)


class TestAssets(unittest.TestCase):
    def setUp(self):
        self.data = glb.read(FISH)
        self.doc, data = glb.chunks(self.data)
        self.payload = data.tobytes()

    def test_integration(self):
        info, bank = glb.prepare(self.data, "Swim")
        self.assertEqual((info["joints"], info["tracks"], info["triangles"]), (8, 5, 502))
        self.assertEqual(struct.unpack_from("<6I", bank)[:2], (9, 5))
        self.assertAlmostEqual(info["seconds"], 4/3)
        self.assertEqual(glb.prepare(self.data)[1], bank)
        with self.assertRaises(ValueError):
            glb.prepare(self.data, "missing")
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            samples = root/"native/samples"
            shutil.copytree(FISH.parent, samples/"shoal")
            for module in ("pbr", "hud", "bloodlathe"):
                dest = root/"native/modules"/module
                dest.mkdir(parents=True)
                (dest/"test.blood").touch()
            sdk = runpy.run_path(str(ROOT/"roina"))
            sdk["create"].__globals__["ROOT"] = root
            sdk["create"](samples, "swimmer", "Swimmer", lathe=FISH, clip="Swim")
            game = samples/"swimmer"
            self.assertEqual((game/"actor.glb").read_bytes(), self.data)
            self.assertFalse((game/FISH.name).exists())
            self.assertEqual(sdk["manifest"](game)["clip"], "Swim")
            with self.assertRaises(ValueError):
                sdk["create"](samples, "wrong", "Wrong", lathe=FISH, clip="Walk")
            self.assertFalse((samples/"wrong").exists())

    def test_prop(self):
        self.doc.pop("skins")
        self.doc.pop("animations")
        self.doc["nodes"] = [{"mesh": 0, "translation": [2, 1, 0]}]
        self.doc["scenes"] = [{"nodes": [0]}]
        for prim in self.doc["meshes"][0]["primitives"]:
            for key in ("WEIGHTS_0", "JOINTS_0"):
                del prim["attributes"][key]
        info, bank = glb.prepare(encode(self.doc, self.payload))
        self.assertEqual((info["joints"], info["tracks"], info["selected"]), (0, 0, None))
        self.assertEqual(struct.unpack_from("<3f", bank, 36), (2, 1, 0))

    def test_exporter_scale_roundoff(self):
        # Real unit scales from the Bloodlathe mannequin and fox exports.
        self.doc["nodes"][0]["scale"] = [1, 0.9999996423721313, 1.0000014305114746]
        self.assertEqual(glb.prepare(encode(self.doc, self.payload)), glb.prepare(self.data))
        for scale in ([1, 1, 1.0001], [1, .99, 1], [1, 1], [0, 0, 0]):
            self.doc["nodes"][0]["scale"] = scale
            with self.assertRaises(ValueError):
                glb.prepare(encode(self.doc, self.payload))

    def test_selected_scene(self):
        self.doc["nodes"].append(dict(mesh=0, skin=0))
        self.assertEqual(glb.prepare(encode(self.doc, self.payload))[0]["triangles"], 502)
        self.doc["scene"] = 100
        with self.assertRaises(ValueError):
            glb.prepare(encode(self.doc, self.payload))

    def test_bad_inputs(self):
        for size in (0, 12, 27, 128, len(self.data)-1):
            with self.assertRaises(ValueError):
                glb.prepare(self.data[:size])
        for change in (
                lambda d: d["buffers"][0].update(uri="external.bin"),
                lambda d: d["nodes"][0].update(children=[0]),
                lambda d: d["nodes"][0].update(scale=[1, 2, 1]),
                lambda d: d["skins"][0].update(joints=[-1]),
                lambda d: d["bufferViews"][0].update(byteOffset=-1),
                lambda d: d["bufferViews"][0].update(byteStride=999),
                lambda d: d["accessors"][0].update(count=10**8),
                lambda d: d["accessors"][0].update(sparse={}),
                lambda d: d["animations"][0]["samplers"][0].update(interpolation="CUBICSPLINE")):
            doc = deepcopy(self.doc)
            change(doc)
            with self.assertRaises(ValueError):
                glb.prepare(encode(doc, self.payload))
        for accessor, value in ((0, struct.pack("<f", float("nan"))), (2, b"\xff"), (4, b"\xff"*4)):
            a = self.doc["accessors"][accessor]
            at = self.doc["bufferViews"][a["bufferView"]].get("byteOffset", 0)+a.get("byteOffset", 0)
            raw = bytearray(self.payload)
            raw[at:at+len(value)] = value
            with self.assertRaises(ValueError):
                glb.prepare(encode(self.doc, bytes(raw)))
        for name in ("../model.glb", "/tmp/file.glb", "x.txt"):
            with self.assertRaises(ValueError):
                glb.filename(dict(modules=["bloodlathe"], lathe=name))

    def test_filtered_rgb(self):
        def chunk(tag, data):
            return struct.pack(">I", len(data))+tag+data+struct.pack(">I", zlib.crc32(tag+data))
        header = b"\x89PNG\r\n\x1a\n"+chunk(b"IHDR", struct.pack(">IIBBBBB", 2, 1, 8, 2, 0, 0, 0))
        data = header+chunk(b"IDAT", zlib.compress(b"\x01\xff\0\0\x01\xff\0"))+chunk(b"IEND", b"")
        sample = glb.png(data)
        self.assertEqual(sample((0, 0)), (1, 0, 0))
        self.assertEqual(sample((1, 0), (33071, 10497)), (0, 1, 0))
        self.assertEqual(sample((1.1, 0), (33648, 10497)), (0, 1, 0))
        self.assertEqual(sample((-.25, 0)), (0, 1, 0))
        with self.assertRaises(ValueError):
            glb.png(data[:-4])


if __name__ == "__main__":
    unittest.main()
