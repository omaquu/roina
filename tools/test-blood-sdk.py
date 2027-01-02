"""Project isolation and export routing without a compiler or display."""
import importlib.machinery
import importlib.util
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

loader = importlib.machinery.SourceFileLoader("sdk", str(Path(__file__).resolve().parents[1] / "roina"))
sdk = importlib.util.module_from_spec(importlib.util.spec_from_loader("sdk", loader))
sys.dont_write_bytecode = True
loader.exec_module(sdk)


class Projects(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name) / "workspace with spaces"
        self.samples = self.root / "native/samples"
        self.template = self.samples / "relay"
        self.template.mkdir(parents=True)
        self.spec = {"api": 2, "title": "Relay", "modules": ["pbr", "clusterlod", "vmesh"]}
        for name in self.spec["modules"]:
            folder = self.root / "native/modules" / name
            folder.mkdir(parents=True)
            (folder / f"{name}.blood").touch()
        (self.template / "game.json").write_text(json.dumps(self.spec), encoding="utf-8")
        (self.template / "play.blood").write_bytes(b"namespace roina\n")
        (self.template / "local.log").touch()
        for attr, value in (("ROOT", self.root), ("WINDOWS", False)):
            stub = patch.object(sdk, attr, value)
            stub.start()
            self.addCleanup(stub.stop)

    def test_create_and_edit_independently(self):
        title = 'Jää & tuli "1"'
        sdk.main(["new", "oma_peli-1", "--title", title])
        game = self.samples / "oma_peli-1"
        self.assertEqual(sorted(f.name for f in game.iterdir()), ["game.json", "play.blood"])
        self.assertEqual(json.loads((game / "game.json").read_text(encoding="utf-8")),
                         dict(self.spec, title=title))
        self.assertEqual((game / "play.blood").read_bytes(), b"namespace roina\n")
        (game / "play.blood").write_bytes(b"edited")
        self.assertEqual((self.template / "play.blood").read_bytes(), b"namespace roina\n")
        with self.assertRaises(FileExistsError):
            sdk.main(["new", "oma_peli-1"])
        self.assertEqual((game / "play.blood").read_bytes(), b"edited")
        sdk.main(["new", "second"])
        self.assertEqual(json.loads((self.samples / "second/game.json").read_text())["title"], "second")

    def test_valley_seed_clones_the_manifest(self):
        src = self.samples / "valley"
        src.mkdir()
        (src / "boat.blood").touch()
        for module in ("world", "landscape"):
            folder = self.root / "native/modules" / module
            folder.mkdir()
            (folder / "test.blood").touch()
        original = dict(self.spec, modules=["world", "landscape"], world_seed=731)
        (src / "game.json").write_text(json.dumps(original))
        sdk.main(["new", "inlet", "--template", "valley", "--seed", str(2**64 - 1)])
        self.assertEqual(sdk.manifest(self.samples / "inlet")["world_seed"], 2**64 - 1)
        self.assertEqual(sdk.manifest(src), original)
        with self.assertRaises(ValueError):
            sdk.main(["new", "badseed", "--template", "valley", "--seed", "-1"])
        self.assertFalse((self.samples / "badseed").exists())

    def test_frontier_seed_and_dependencies(self):
        src = self.samples / "frontier"
        src.mkdir()
        (src / "trail.blood").touch()
        spec = dict(self.spec, modules=["world"], world_seed=731)
        (src / "game.json").write_text(json.dumps(spec))
        world = self.root / "native/modules/world"
        world.mkdir()
        (world / "world.blood").touch()
        for seed in (0, 2**64 - 1):
            name = f"w{seed}"
            sdk.main(["new", name, "--template", "frontier", "--seed", str(seed)])
            self.assertEqual(sdk.manifest(self.samples / name)["world_seed"], seed)
            self.assertTrue((self.samples / name / "trail.blood").is_file())
        self.assertEqual(sdk.manifest(src)["world_seed"], 731)
        for args in (["--seed", "1"], ["--template", "frontier", "--seed", "-1"],
                     ["--template", "frontier", "--seed", str(2**64)]):
            with self.assertRaises(ValueError):
                sdk.main(["new", "invalid", *args])
            self.assertFalse((self.samples / "invalid").exists())
        with self.assertRaises(ValueError):
            sdk.main(["new", "frontier-adaptive"])
        with self.assertRaisesRegex(ValueError, "Reserved"):
            sdk.main(["new", "frontier-partition"])
        with self.assertRaisesRegex(ValueError, "partition needs world"):
            sdk.blood.model_options(dict(spec, modules=["partition"]))
        for seed in (True, 1.0, "123", -1, 2**64):
            with self.assertRaises(ValueError):
                sdk.blood.model_options(dict(spec, world_seed=seed))
        for modules in (["world", "population"], ["world", "region", "streaming"], ["spatial"]):
            with self.assertRaises(ValueError):
                sdk.blood.model_options(dict(spec, modules=modules))

    def test_worldsave_is_opt_in_and_slot_scoped(self):
        spec = dict(modules=["world", "worldsave"], world_seed=2**64 - 1)
        for slot in (0, 15):
            sdk.blood.model_options(dict(spec, world_slot=slot))
        for slot in (False, 1.0, "0", -1, 16):
            with self.assertRaisesRegex(ValueError, "world_slot"):
                sdk.blood.model_options(dict(spec, world_slot=slot))
        for invalid in (dict(modules=spec["modules"]), dict(modules=["world"], world_slot=0),
                        dict(spec, frontier_outposts=True), dict(spec, modules=spec["modules"]+["citysave"])):
            with self.assertRaises(ValueError):
                sdk.blood.model_options(invalid)
        with tempfile.TemporaryDirectory() as temporary:
            folder = Path(temporary)
            base = sdk.blood.stage(folder, "frontier", "html")
            self.assertNotIn("worldsave", base["modules"])
            self.assertFalse((folder / "world-sync.blood").exists())
            self.assertNotIn("world_status", (folder / "runtime.blood").read_text())
        config, files = sdk.blood.source_set("frontier-partition")
        config.update(world_slot=15, world_seed=spec["world_seed"])
        with tempfile.TemporaryDirectory() as temporary, patch.object(
                sdk.blood, "source_set", return_value=(config, files)):
            folder = Path(temporary)
            sdk.blood.stage(folder, "trip", "html")
            slot = (folder / "world-slot.blood").read_text()
            self.assertIn("WORLD_SLOT:u64 = 15u64", slot)
            self.assertIn('"trip"', slot)
            self.assertIn("18446744073709551615u64", (folder / "world-config.blood").read_text())
            self.assertTrue((folder / "browser_store.blood").exists())
            self.assertFalse((folder / "desktop_store.blood").exists())

    def test_terrace_copies_only_its_declared_walk_model(self):
        src = self.samples / "terrace"
        src.mkdir()
        (src / "play.blood").touch()
        folder = self.root / "native/modules/walkmesh"
        folder.mkdir()
        (folder / "walkmesh.blood").touch()
        spec = dict(self.spec, modules=["walkmesh"], walk_model="path.obj")
        (src / "game.json").write_text(json.dumps(spec))
        (src / "other.obj").touch()
        with self.assertRaises(ValueError):
            sdk.main(["new", "missing", "--template", "terrace"])
        self.assertFalse((self.samples / "missing").exists())
        (src / "path.obj").write_bytes(b"v -1.5 0 0")
        sdk.main(["new", "hill", "--template", "terrace"])
        game = self.samples / "hill"
        self.assertEqual((game / "path.obj").read_bytes(), b"v -1.5 0 0")
        self.assertFalse((game / "other.obj").exists())
        self.assertEqual(sdk.manifest(game)["walk_model"], "path.obj")
        for bad in [None, 42, "../path.obj", "/path.obj", "path.obj.blood", "x/y.obj"]:
            with self.assertRaises(ValueError):
                sdk.blood.model_options(dict(spec, walk_model=bad))
        with self.assertRaises(ValueError):
            sdk.blood.model_options(dict(spec, modules=[]))

    def test_comparison_variants_cannot_shadow_authored_projects(self):
        for name in ("crossing-full", "patrol-control", "quarry-hiz", "quarry-hiz-control",
                     "quarry-many", "quarry-many-control", "atlas-ridge-hiz"):
            with self.assertRaisesRegex(ValueError, "Reserved"):
                sdk.main(["new", name])
            self.assertFalse((self.samples / name).exists())

    def test_redirected_effect_search(self):
        for encoding in ("ascii", "cp1252"):
            data = subprocess.check_output(
                [sys.executable, sdk.__file__, "effects", "--ready", "portaali"],
                env={**os.environ, "PYTHONIOENCODING": encoding})
            hit, = json.loads(data)["effects"]
            self.assertEqual(hit["module"], "vortex")
            self.assertIn("pyörre", hit["tags"])

    def test_effect_template(self):
        arcana = self.samples / "arcana"
        arcana.mkdir()
        (arcana / "shaders.blood").write_bytes(b"namespace roina")
        (arcana / "game.json").write_text(json.dumps(self.spec))
        sdk.main(["new", "fire", "--template", "arcana"])
        self.assertEqual((self.samples / "fire/shaders.blood").read_bytes(), b"namespace roina")
        self.assertFalse((self.samples / "fire/play.blood").exists())
        self.assertEqual(sdk.manifest(self.samples / "fire")["title"], "fire")

    def test_hierarchy_template_and_asset_contract(self):
        module = self.root / "native/modules/meshtree"
        viewer = module / "viewer"
        viewer.mkdir(parents=True)
        (module / "hierarchy.blood").touch()
        (viewer / "facets.blood").touch()
        spec = dict(self.spec, modules=["meshtree", "clusterlod", "pbr"])
        (viewer / "game.json").write_text(json.dumps(spec))
        source = self.root / "user file.OBJ"
        source.write_bytes(b"v 0 0 0")
        sdk.main(["new", "museum", "--hierarchy", "--model", str(source)])
        game = self.samples / "museum"
        source.unlink()
        self.assertEqual((game / "model.obj").read_bytes(), b"v 0 0 0")
        config = sdk.manifest(game)
        self.assertEqual(config, dict(spec, title="museum", tree_model="model.obj", tree_limit=128))
        for args in (["--hierarchy"], ["--model", str(source), "--paged", "--hierarchy"]):
            with self.assertRaisesRegex(ValueError, "--hierarchy"):
                sdk.main(["new", "blocked", *args])
            self.assertFalse((self.samples / "blocked").exists())
        with self.assertRaisesRegex(ValueError, "Reserved"):
            sdk.main(["new", "quarry-tree"])
        for bad in (None, "../door.obj", "file.glb", "/door.obj", 42):
            with self.assertRaises(ValueError):
                sdk.blood.model_options(dict(config, tree_model=bad))
        for bad in (True, 1.0, "64", 0, 257):
            with self.assertRaises(ValueError):
                sdk.blood.model_options(dict(config, tree_limit=bad))
        for bad in (True, 1.0, "64", -1, 2**31):
            with self.assertRaises(ValueError):
                sdk.blood.model_options(dict(config, tree_stream=True, tree_cache_bytes=bad))
        with self.assertRaises(ValueError):
            sdk.blood.model_options(dict(config, tree_cache_bytes=8192))
        sdk.blood.model_options(dict(config, tree_stream=True, tree_cache_bytes=65536))
        for group in ([], ["meshtree"], ["clusterlod"], spec["modules"] + ["meshasset"],
                      spec["modules"] + ["vtlive"], spec["modules"] + ["clusterpages"]):
            with self.assertRaises(ValueError):
                sdk.blood.model_options(dict(config, modules=group))

    def test_model_template(self):
        template = self.samples / "prism"
        template.mkdir()
        (self.root / "native/modules/meshasset").mkdir()
        (self.root / "native/modules/meshasset/asset.blood").touch()
        spec = dict(self.spec, modules=["meshasset"], model="sample.obj", cluster_triangles=16)
        (template / "game.json").write_text(json.dumps(spec))
        (template / "viewer.blood").write_bytes(b"namespace roina")
        source = self.root / "user file.OBJ"
        cmd = ["new", "gallery", "--model", str(source)]
        with self.assertRaises(ValueError):
            sdk.main(cmd)
        source.write_bytes(b"v 0 0 0")
        sdk.main(cmd)
        source.write_bytes(b"v 1 1 1")
        with self.assertRaises(FileExistsError):
            sdk.main(cmd)
        game = self.samples / "gallery"
        self.assertEqual((game / "model.obj").read_bytes(), b"v 0 0 0")
        self.assertEqual((game / "viewer.blood").read_bytes(), b"namespace roina")
        self.assertEqual(sdk.manifest(game), dict(spec, title="gallery", model="model.obj",
                                                   cluster_triangles=128))

    def test_sun_map_is_opt_in(self):
        for selected in (["shadowmap"], ["pbr", "shadowmap"], ["lighting", "shadowmap"]):
            with self.assertRaises(ValueError):
                sdk.blood.model_options({"modules": selected})
        selected = {"modules": ["pbr", "lighting", "shadowmap"]}
        self.assertIsNone(sdk.blood.model_options(selected))
        self.assertNotIn("roina_shadow_pass", sdk.blood.web_host(None))
        self.assertIn("roina_shadow_pass", sdk.blood.web_host(None, shadowmap=True))

    def test_paged_import_requires_an_exclusive_pbr_bank(self):
        with self.assertRaisesRegex(ValueError, "--model"):
            sdk.main(["new", "gallery", "--paged"])
        for modules in (["meshpages"], ["meshpages", "meshasset"],
                        ["pbr", "meshasset", "meshpages", "clusterpages"]):
            with self.assertRaisesRegex(ValueError, "exclusive"):
                sdk.blood.model_options({"modules": modules, "model": "sample.obj"})

    def test_reserved_names_and_traversal(self):
        for name in ("../oops", "bad/name", "a\\b", "peli;", "foo.bar", "Upper", "con",
                     "lpt3", "com1", "aux", "nul", "prn", "all", "both", *sdk.blood.ATLAS):
            with self.subTest(name=name), self.assertRaises(ValueError):
                sdk.main(["new", name])
        self.assertEqual(list(self.samples.iterdir()), [self.template])
        with self.assertRaises(FileExistsError):
            sdk.main(["new", "relay"])

    def test_bad_manifest_never_copies_or_builds(self):
        manifest = self.template / "game.json"
        for content in ("{", "null", "[]", "{}", *[json.dumps(dict(self.spec, **fields)) for fields in (
            {"api": True}, {"api": 3}, {"title": 2}, {"title": "  "}, {"title": "{{HOST}}"},
            {"modules": "pbr"}, {"modules": [[]]}, {"modules": ["pbr", "pbr"]},
            {"modules": ["unknown"]}, {"modules": ["vmesh"]},
        )]):
            manifest.write_text(content)
            with self.subTest(content=content), patch.object(subprocess, "run") as run:
                for args in (["new", "sample"], ["build", "relay", "html"]):
                    with self.assertRaises(ValueError):
                        sdk.main(args)
                run.assert_not_called()
                self.assertFalse((self.samples / "sample").exists())

    def test_routes_and_launch_directory(self):
        with patch.object(subprocess, "run") as run:
            for target in ("native", "html", "both"):
                sdk.main(["build", "relay", target])
                self.assertEqual(run.call_args.args[0][-3:], ["build", "relay", target])
            sdk.main(["test", "relay"])
            self.assertEqual(run.call_args.args[0][-2:], ["test", "relay"])
            sdk.main(["run", "relay", "--self-test"])
            exe = self.root / "dist-native/relay/Roina"
            run.assert_called_with([exe, "--self-test"], cwd=exe.parent, check=True)
            run.reset_mock()
            with self.assertRaisesRegex(ValueError, "Windows"):
                sdk.main(["build", "relay", "windows"])
            run.assert_not_called()

    def test_windows_packager_and_custom_game(self):
        sdk.main(["new", "custom"])
        with patch.object(sdk, "WINDOWS", True), patch.object(subprocess, "run") as run:
            for target in ("windows", "native", "both", "vulkan"):
                sdk.main(["build", "custom", target])
                cmd = run.call_args.args[0]
                self.assertEqual(cmd[0], "pwsh")
                self.assertIn(self.root / "native/windows.ps1", cmd)
                self.assertIn("custom", cmd)
                self.assertEqual(cmd[-1], "native" if target == "windows" else target)
            sdk.main(["test", "custom"])
            self.assertEqual(run.call_args.args[0][-2:], ["-Target", "test"])
            sdk.main(["run", "custom"])
            exe = self.root / "dist-native/custom/Roina.exe"
            run.assert_called_with([exe], cwd=exe.parent, check=True)

    def test_vulkan_linker_keeps_platform_and_network_dependencies_separate(self):
        import blood_vulkan
        spec = (sdk.blood.HOST / "desktop.manifest").read_text()
        linux = blood_vulkan.link_loader(spec, False)
        self.assertIn('libs: ["SDL2","vulkan"]', linux.split("windows: Link")[0])
        self.assertIn('libs: ["SDL2"]', linux.split("windows: Link")[1])
        for network in (False, True):
            before, win = spec.split("windows: Link")
            if network:
                win = win.replace('libs: ["SDL2"]', 'libs: ["SDL2","ws2_32"]')
            linked = blood_vulkan.link_loader(before + "windows: Link" + win, True)
            linux, win = linked.split("windows: Link")
            self.assertEqual(linux, before)
            self.assertIn('libs: ["SDL2","vulkan-1"', win)
            self.assertEqual('"ws2_32"' in win, network)
        with self.assertRaises(ValueError):
            blood_vulkan.link_loader("unknown", True)

    def test_windows_vulkan_stages_only_build_inputs(self):
        import blood_vulkan
        kit = self.root / "kit"
        export = self.root / "source"
        (export / "vendor/lib").mkdir(parents=True)
        paths = ["include/vulkan/vulkan.h", "include/vk_video/test.h", "Lib/vulkan-1.lib",
                 "Bin/glslang.exe", "Bin/vulkan-1.dll"]
        for path in paths:
            (kit / path).parent.mkdir(exist_ok=True, parents=True)
            (kit / path).touch()
        with patch.object(sys, "platform", "win32"), patch.dict(os.environ, VULKAN_SDK=str(kit)):
            self.assertEqual(blood_vulkan.compiler(export), kit / "Bin/glslang.exe")
        self.assertEqual(sorted(p.relative_to(export).as_posix() for p in export.rglob("*") if p.is_file()),
                         ["vendor/include/vk_video/test.h", "vendor/include/vulkan/vulkan.h", "vendor/lib/vulkan-1.lib"])

    def test_failed_build_never_launches_old_binary(self):
        with patch.object(subprocess, "run", side_effect=subprocess.CalledProcessError(1, "build")) as run:
            with self.assertRaises(subprocess.CalledProcessError):
                sdk.main(["run", "relay"])
            run.assert_called_once()

    def test_yieldway_requires_the_spatial_index(self):
        src = self.samples / "yieldway"
        src.mkdir()
        (src / "game.blood").touch()
        for module in ("spatial", "avoidance"):
            root = self.root / "native/modules" / module
            root.mkdir()
            (root / f"{module}.blood").touch()
        spec = dict(self.spec, modules=["spatial", "avoidance"])
        (src / "game.json").write_text(json.dumps(spec))
        sdk.main(["new", "square", "--template", "yieldway"])
        self.assertEqual(sdk.manifest(self.samples / "square")["modules"], spec["modules"])
        with self.assertRaisesRegex(ValueError, "avoidance needs spatial"):
            sdk.blood.model_options(dict(spec, modules=["avoidance"]))

    def test_module_catalog(self):
        self.assertEqual(sdk.modules(), set(sdk.blood.PORTABLE) | set(self.spec["modules"]))


@unittest.skipUnless(os.environ.get("ROINA_SDK_ASAN") == "1", "requires native Blood and LeakSanitizer")
class Memory(unittest.TestCase):
    def test_partition(self):
        with tempfile.TemporaryDirectory() as folder:
            sdk.blood.stage(Path(folder), "frontier-partition", "native")
            subprocess.run(["blood", "test", "--engine", "native", "--release", "--asan",
                            "-k", "partition."], cwd=folder, check=True)

    def test_worldsave(self):
        with tempfile.TemporaryDirectory() as folder:
            sdk.blood.stage(Path(folder), "frontier-partition", "native")
            subprocess.run(["blood", "test", "--engine", "native", "--release", "--asan",
                            "-k", "worldsave."], cwd=folder, check=True)

    def test_yieldway(self):
        with tempfile.TemporaryDirectory() as folder:
            sdk.blood.stage(Path(folder), "yieldway", "native")
            subprocess.run(["blood", "test", "--engine", "native", "--release", "--asan"],
                           cwd=folder, check=True)

    def test_relay(self):
        with tempfile.TemporaryDirectory() as folder:
            sdk.blood.stage(Path(folder), "relay", "native")
            subprocess.run(["blood", "test", "--engine", "native", "--release", "--asan"],
                           cwd=folder, check=True)


if __name__ == "__main__":
    unittest.main()
