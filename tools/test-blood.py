"""Build isolation and source pin checks. Run with python3 tools/test-blood.py."""
from pathlib import Path
import tempfile
import os
import json
import unittest
from unittest.mock import patch
import shutil
import subprocess
import blood


class Packages(unittest.TestCase):
    def test_frontier_policy_and_module_isolation(self):
        for name, budget in (("frontier", 0), ("frontier-adaptive", 600), ("frontier-partition", 0), ("probe", None)):
            with self.subTest(name=name), tempfile.TemporaryDirectory() as tmp:
                folder = Path(tmp)
                blood.stage(folder, name, "html")
                config = folder / "world-config.blood"
                for source in (config, folder / "field.blood", folder / "region.blood"):
                    self.assertEqual(source.is_file(), budget is not None)
                self.assertEqual((folder / "cells.blood").is_file(), name == "frontier-partition")
                if budget is not None:
                    text = config.read_text()
                    self.assertIn("WORLD_SEED: u64 = 731u64", text)
                    self.assertIn(f"WORLD_OWNER_US: i32 = {budget}", text)

    def test_omit_ocean_physically(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for path in ("engine", "modules/hud", "modules/jobs", "modules/streaming", "platform", "samples/probe"):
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

    def test_legacy_client_without_hud_or_optional_modules(self):
        # A client written against API 1 may request Tasks during setup.
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for path in ("engine", "platform"):
                shutil.copytree(blood.SRC / path, root / path)
            sample = root / "samples/minimal"
            sample.mkdir(parents=True)
            spec = sample / "game.json"
            spec.write_text(json.dumps({"api": 1, "modules": []}), encoding="utf-8")
            (sample / "fixture.blood").write_text("""
namespace roina
@repr(C)
pub struct Scene { value: i32 = 0 }
pub fn game_setup() -> bool needs { Host, std.tasks.Tasks } { std.tasks.Tasks.width() >= 1 }
pub fn game_tick(mut s: Scene, keys: [i32]) { s.value += 1 }
pub fn game_draw(mut s: Scene, w: i32, h: i32, pause: i32, view: i32) -> bool needs { Host } { true }
pub fn game_metric(s: Scene) -> f64 { s.value.to_f64() }
pub fn game_test() -> bool { true }
pub fn vertex_shader() -> str { "" }
pub fn fragment_shader() -> str { "" }
""", encoding="utf-8")
            out = root / "out"
            out.mkdir()
            with patch.object(blood, "SRC", root), patch.object(blood, "HOST", root / "platform"):
                blood.stage(out, "minimal", "html")
                spec.write_text(json.dumps({"api": 99, "modules": []}), encoding="utf-8")
                with self.assertRaisesRegex(SystemExit, "Unsupported Roina API"):
                    blood.source_set("minimal")
            self.assertTrue((out / "nohud.blood").is_file())
            self.assertFalse((out / "font.blood").exists())
            subprocess.run(["blood", "check"], cwd=out, check=True)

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

    def test_geometry_paging_is_optional(self):
        for name, mode in (("atlas", "paged"), ("atlas-static", "fixed"), ("atlas-reference", "reference")):
            config, files = blood.source_set(name)
            sources = {path.name for path in files}
            self.assertIn(mode + ".blood", sources)
            self.assertEqual("clusterpages" in config["modules"], mode == "paged")
            self.assertEqual("detail.blood" in sources, mode != "reference")
            self.assertEqual("pool.blood" in sources, mode == "paged")

    def test_ridge_opt_in(self):
        for name in ("atlas", "atlas-reference", "atlas-static", "atlas-ridge", "atlas-ridge-full", "atlas-ridge-control"):
            config, files = blood.source_set(name)
            sources = {path.name for path in files}
            enabled = name in ("atlas-ridge", "atlas-ridge-full")
            self.assertEqual("ridge.blood" in sources, name.startswith("atlas-ridge"))
            self.assertEqual("horizon.blood" in sources, enabled)
            self.assertEqual("occlusion" in config["modules"], enabled)

    def test_optional_walk_geometry_and_shared_navigation(self):
        for name in ("terrace", "crossing", "relay"):
            with self.subTest(name=name), tempfile.TemporaryDirectory() as tmp:
                folder = Path(tmp)
                blood.stage(folder, name, "html")
                self.assertEqual(name != "relay", (folder / "navgraph.blood").is_file())
                self.assertEqual(name == "crossing", (folder / "navmesh.blood").is_file())
                self.assertEqual(name == "terrace", (folder / "walkmesh.blood").is_file())
                self.assertEqual(name == "terrace", (folder / "walk-model.blood").is_file())
                self.assertFalse((folder / "obj.blood").exists())
                self.assertFalse((folder / "level.blood").exists())
                if name == "terrace":
                    text = (folder / "walk-model.blood").read_text()
                    self.assertIn("WALK_VERTICES", text)
                    self.assertIn("WALK_INDICES", text)
        with tempfile.TemporaryDirectory() as tmp:
            folder = Path(tmp)
            blood.prepare_walk_cooker(folder)
            subprocess.run(["blood", "check"], cwd=folder, check=True)
            subprocess.run(["blood", "lint"], cwd=folder, check=True)
            subprocess.run(["blood", "test", "--engine", "native", "--release"], cwd=folder, check=True)
            if os.environ.get("ROINA_WALK_ASAN") == "1":
                subprocess.run(["blood", "test", "--engine", "native", "--release", "--asan"],
                               cwd=folder, check=True)
        with self.assertRaisesRegex(ValueError, "Invalid"):
            blood.cook_walk_model(b"v 0 0 0\nf 1 1 1")

    def test_both_navigation_modules_share_one_astar_graph(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for path in ("engine", "modules/navmesh", "modules/walkmesh", "platform"):
                shutil.copytree(blood.SRC / path, root / path)
            game = root / "samples/testwalk"
            game.mkdir(parents=True)
            config = {"api": 2, "modules": ["navmesh", "walkmesh"]}
            (game / "game.json").write_text(json.dumps(config), encoding="utf-8")
            with patch.object(blood, "SRC", root), patch.object(blood, "HOST", root / "platform"):
                _, sources = blood.source_set("testwalk")
            self.assertEqual(sum(f.name == "navgraph.blood" for f in sources), 1)
            out = root / "unit"
            out.mkdir()
            for f in sources:
                if f.parent.name in config["modules"]:
                    shutil.copyfile(f, out / f.name)
            (out / "package.blood").write_text('Package { name: "walkmesh" }\n', encoding="utf-8")
            test = ["blood", "test", "--engine", "native", "--release"]
            subprocess.run([*test, "--guard"], cwd=out, check=True)
            if os.environ.get("ROINA_WALK_ASAN") == "1":
                subprocess.run([*test, "--asan"], cwd=out, check=True)

    def test_crossing_template_controls_only_simulation_cadence(self):
        for name in ("crossing", "crossing-full", "patrol", "relay"):
            with self.subTest(name=name), tempfile.TemporaryDirectory() as tmp:
                folder = Path(tmp)
                config = blood.stage(folder, name, "html")
                crossing = name.startswith("crossing")
                self.assertEqual(name != "relay", "couriers" in config["modules"])
                for source in ("simlod.blood", "navmesh.blood", "simulation-config.blood"):
                    self.assertEqual((folder / source).is_file(), crossing)
                if crossing:
                    mode = "true" if name.endswith("-full") else "false"
                    self.assertIn("FULL_SIMULATION: bool = " + mode, (folder / "simulation-config.blood").read_text())

    def test_depth_and_routes_are_opt_in(self):
        for name in ("patrol", "patrol-control", "quarry-hiz", "quarry-hiz-control", "atlas-ridge-hiz",
                     "quarry-many", "quarry-many-control",
                     "quarry", "prism", "atlas-ridge", "atlas-ridge-control", "frontier"):
            with self.subTest(name=name):
                config, files = blood.source_set(name)
                enabled = name.startswith(("patrol", "quarry-many")) or "hiz" in name
                self.assertEqual(enabled, "hiz" in config["modules"])
                self.assertEqual(enabled, "pyramid.blood" in {f.name for f in files})
                self.assertEqual(name.startswith(("quarry-hiz", "quarry-many")),
                                 blood.SRC / "modules/hiz/gpu/packet.blood" in files)
                self.assertEqual(name.startswith("patrol"), "routes" in config["modules"])
                self.assertTrue(all(f.exists() for f in files))
                if "meshpages" in config["modules"]:
                    hook = "active.blood" if enabled else "control.blood"
                    self.assertIn(blood.SRC / "modules/meshpages/hiz" / hook, files)
                if name == "atlas-ridge-hiz":
                    self.assertNotIn("occlusion", config["modules"])
                    self.assertIn(blood.SRC / "samples/atlas/views/hiz.blood", files)

    def test_pure_pool_does_not_require_atlas(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            for path in ("engine", "modules/clusterpages", "platform"):
                shutil.copytree(blood.SRC / path, root / path)
            sample = root / "samples/custom"
            sample.mkdir(parents=True)
            spec = {"api": 2, "modules": ["clusterpages"]}
            (sample / "game.json").write_text(json.dumps(spec), encoding="utf-8")
            out = root / "out"
            out.mkdir()
            with patch.object(blood, "SRC", root), patch.object(blood, "HOST", root / "platform"):
                blood.stage(out, "custom", "html")
            self.assertTrue((out / "pool.blood").is_file())
            self.assertFalse((out / "atlas.rgeo").exists())

    def test_independent_inputs(self):
        _, sund = blood.source_set("sund")
        self.assertFalse(any(path.name == "faces.blood" for path in sund))
        with self.assertRaises(SystemExit):
            blood.source_set("../probe")


if __name__ == "__main__":
    unittest.main()
