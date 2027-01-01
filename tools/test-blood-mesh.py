"""Run the offline Blood importer in isolation, including its file boundary."""
import os
from pathlib import Path
import subprocess
import tempfile
import unittest

import blood


class Import(unittest.TestCase):
    def test_manifest(self):
        spec = {"modules": ["meshasset"], "model": "mesh.obj"}
        self.assertEqual(blood.model_options(spec), ("mesh.obj", 128))
        for value in ("../path.obj", "/tmp/file.obj", "a\\m.obj", "a.glb", "", None):
            with self.subTest(model=value), self.assertRaises(ValueError):
                blood.model_options(dict(spec, model=value))
        for value in (0, -1, 257, None, True, 1.5, "12"):
            with self.subTest(limit=value), self.assertRaises(ValueError):
                blood.model_options(dict(spec, cluster_triangles=value))
        with self.assertRaises(ValueError):
            blood.model_options(dict(spec, modules=[]))

    def test_file_boundaries(self):
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "mesh.obj"
            for data in (None, b"", b"x" * 8388609):
                if data is not None:
                    path.write_bytes(data)
                with self.assertRaises(ValueError):
                    blood.model_bytes(path)
            if os.name != "nt":
                link = path.with_name("link.obj")
                path.write_bytes(b"v 0 0 0")
                link.symlink_to(path)
                with self.assertRaises(ValueError):
                    blood.model_bytes(link)

    def test_cooker(self):
        with tempfile.TemporaryDirectory() as folder:
            root = Path(folder)
            blood.prepare_mesh_cooker(root)

            def run(*args):
                subprocess.run(["blood", *args], cwd=root, check=True)

            run("check")
            run("lint")
            test = ("test", "--engine", "native", "--release")
            run(*test, "--guard")
            run(*test, "--guard", "--seeds", "0:32")
            if os.environ.get("ROINA_MESH_ASAN") == "1":
                run(*test, "--asan")
            exe = root / ("cook.exe" if os.name == "nt" else "cook")
            run("build", "meshcook.main", "--release", "-o", str(exe))
            (root / "limit.txt").write_bytes(b"1")
            vertices = b'v 0 0 0\nv 1 0 0\nv 0 1 0\n'
            face = b'f 1 2 3\n'
            output = root / "model.blood"

            def cook(data):
                (root / "input.obj").write_bytes(data)
                return subprocess.run([exe], cwd=root, capture_output=True)

            for data in (b"f 0 0 0", vertices + face * 129):
                self.assertNotEqual(cook(data).returncode, 0)
                self.assertFalse(output.exists())
            self.assertEqual(cook(vertices + face).returncode, 0)
            expected = output.read_bytes()
            self.assertIn(b"asset_clusters()", expected)
            self.assertEqual(cook(b'o untrusted_"$input"\n' + vertices + face).returncode, 0)
            self.assertEqual(output.read_bytes(), expected)


if __name__ == "__main__":
    unittest.main()
