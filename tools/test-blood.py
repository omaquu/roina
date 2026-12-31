"""Build isolation and source pin checks. Run with python3 tools/test-blood.py."""
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import shutil
import subprocess
import blood


class Packages(unittest.TestCase):
    def test_omit_ocean_physically(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for path in ("engine", "modules/hud", "modules/jobs", "platform", "samples/probe"):
                shutil.copytree(blood.SRC / path, root / path)
            out = root / "probe"
            out.mkdir()
            with patch.object(blood, "SRC", root), patch.object(blood, "HOST", root / "platform"):
                blood.stage(out, "probe", "html")
            self.assertTrue((out / "faces.blood").is_file())
            self.assertFalse((out / "surface.blood").exists())
            self.assertFalse((out / "host.c").exists())
            subprocess.run(["blood", "build", "roina", "--target", "wasm32-unknown",
                            "--emit", "cdylib", "--release", "-o", "probe.wasm"], cwd=out, check=True)

    def test_pin_failure(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            dest = root / "engine/voxel"
            dest.mkdir(parents=True)
            shutil.copyfile(blood.ROOT / "engine/voxel/build.json", dest / "build.json")
            (dest / "faces.blood").write_text("namespace changed", encoding="utf-8")
            with patch.object(blood, "ROOT", root):
                with self.assertRaisesRegex(SystemExit, "reviewed pin"):
                    blood.pinned("voxel")

    def test_existing_modules(self):
        with tempfile.TemporaryDirectory() as tmp:
            out = Path(tmp)
            config, files = blood.source_set("probe")
            for name in blood.PORTABLE:
                path = blood.pinned(name)
                if path not in files:
                    files.append(path)
            with patch.object(blood, "source_set", return_value=(config, files)):
                blood.stage(out, "probe", "native")
            subprocess.run(["blood", "test", "--engine", "native", "--release"], cwd=out, check=True)

    def test_independent_inputs(self):
        _, sund = blood.source_set("sund")
        self.assertFalse(any(path.name == "faces.blood" for path in sund))
        with self.assertRaises(SystemExit):
            blood.source_set("../probe")


if __name__ == "__main__":
    unittest.main()
