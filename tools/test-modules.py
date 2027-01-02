"""Integration checks for the JSON interface. Run with python3 tools/test-modules.py."""
import json
import math
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

import blood
import modules


def cli(*args):
    return subprocess.run([sys.executable, str(Path(modules.__file__).resolve()), *args],
                          capture_output=True, text=True)


class HeadlessModules(unittest.TestCase):
    def invoke(self, name, **options):
        run = cli("call", name, json.dumps(options))
        self.assertEqual(run.returncode, 0, run.stderr)
        packet = json.loads(run.stdout)
        self.assertEqual(packet["api"], 1)
        self.assertEqual(packet["module"], name)
        self.assertEqual(packet["result"].keys(), modules.MODULES[name]["outputs"].keys())
        self.assertTrue(all(map(math.isfinite, packet["result"].values())))
        return packet["result"]

    def test_catalog_lists_accepted_defaults(self):
        run = cli("catalog")
        self.assertEqual(run.returncode, 0, run.stderr)
        catalog = json.loads(run.stdout)
        for name, spec in modules.EFFECTS.items():
            self.assertEqual(catalog["modules"].pop(name), spec)
            self.assertEqual([x["default"] for x in spec["inputs"].values()], modules.arguments(name, {}))
            with tempfile.TemporaryDirectory() as directory:
                dest = Path(directory)
                modules.stage(dest, name)
                expected = {"package.blood", "call.blood", Path(spec["source"]).name}
                if "function" in spec:
                    expected.add("fxbase.blood")
                    self.assertIn("pub fn " + spec["function"] + "(",
                                  (dest / Path(spec["source"]).name).read_text(encoding="utf-8"))
                self.assertEqual({p.name for p in dest.iterdir()}, expected)
        spec = catalog["modules"].pop("avoidance")
        self.assertEqual([x["default"] for x in spec["inputs"].values()], modules.arguments("avoidance", {}))
        with tempfile.TemporaryDirectory() as directory:
            dest = Path(directory)
            modules.stage(dest, "avoidance")
            self.assertEqual({p.name for p in dest.iterdir()},
                             {"package.blood", "call.blood", "grid.blood", "steer.blood"})
        # Simulation and spatial queries have their own source isolation checks.
        for name, kernel in (("bloodlathe", "rig"), ("dispatch", "dispatch_plan"),
                             ("navmesh", "navmesh"), ("walkmesh", "walkmesh"), ("simlod", "simlod"),
                             ("routes", "routes"), ("hiz", "pyramid"), ("landscape", "corridor"), ("city", "district"),
                             ("shadowmap", "projection"), ("lighting", "radiance"), ("spatial", "grid"), ("population", "field"),
                             ("rendezvous", "rooms"), ("netplay", "link"), ("squad", "session64"), ("queries", "cast"), ("symplect", "rigid"), ("strands", "strands"),
                             ("svt", "layout"), ("world", "world_grid"), ("partition", "cells"), ("worldsave", "snapshot"),
                             ("meshtree", "hierarchy"), ("meshbudget", "hierarchy"), ("clusterlod", "cut"),
                             ("clusterpages", "pool"), ("occlusion", "horizon"), ("adaptive", "adaptive")):
            spec = catalog["modules"].pop(name)
            self.assertEqual([x["default"] for x in spec["inputs"].values()], modules.arguments(name, {}))
            with tempfile.TemporaryDirectory() as directory:
                dest = Path(directory)
                modules.stage(dest, name)
                files = {"package.blood", "call.blood", kernel + ".blood"}
                if name in ("navmesh", "walkmesh"):
                    files.add("navgraph.blood")
                    self.assertEqual((dest / "navgraph.blood").read_bytes(),
                                     (blood.SRC / "modules/navmesh/navgraph.blood").read_bytes())
                if name in ("city", "partition", "worldsave"):
                    files.add("world_grid.blood")
                if name == "population":
                    files.update({"grid.blood", "world_grid.blood"})
                if name in ("meshtree", "meshbudget"):
                    files.update({"imported.blood", "cut.blood", "cache.blood", "budget.blood"})
                if name in ("clusterlod", "meshtree", "meshbudget"):
                    files.add("frame.blood")
                    self.assertEqual((dest / "frame.blood").read_bytes(),
                                     (blood.SRC / "engine/frame.blood").read_bytes())
                if name == "clusterpages":
                    files.add("indices.blood")
                    self.assertEqual((dest / "indices.blood").read_bytes(),
                                     (blood.SRC / "modules/clusterpages/indices.blood").read_bytes())
                if name in ("occlusion", "adaptive"):
                    files.update({"atlas-patterns.blood", "atlas-sections.blood", "atlas-box.blood",
                                  "horizon.blood"})
                    self.assertEqual((dest / "horizon.blood").read_bytes(),
                                     (blood.SRC / "modules/occlusion/horizon.blood").read_bytes())
                self.assertEqual({p.name for p in dest.iterdir()}, files)
                self.assertEqual((dest / (kernel + ".blood")).read_bytes(),
                                 (blood.ROOT / spec["source"]).read_bytes())
        self.assertEqual((catalog["api"], catalog["blood"]), (1, blood.VERSION))
        self.assertEqual(catalog["modules"].keys(), {"sand", "ocean", "audio", "stream"})
        for name, spec in catalog["modules"].items():
            self.assertTrue((blood.ROOT / spec["source"]).is_file())
            defaults = [entry["default"] for entry in spec["inputs"].values()]
            self.assertEqual(defaults, modules.arguments(name, {}))

    def test_worldsave_restore_and_atomic_rejection(self):
        limit = 2**53-1
        restored = self.invoke("worldsave", seed=limit, slot=15, tick=limit, x=-limit, z=limit)
        size = restored.pop("bytes")
        self.assertGreater(size, 0)
        self.assertEqual(restored, dict(loaded=1, tick=limit, state=17, edit=123, x=-limit, z=limit))
        for fault in (1, 2):
            self.assertEqual(self.invoke("worldsave", slot=15, fault=fault),
                             dict(loaded=0, bytes=size, tick=0, state=42, edit=0, x=0, z=0))
        for bad in (dict(slot=16), dict(x=1.5), dict(seed=-1), dict(tick=0), dict(fault=3)):
            with self.assertRaises(ValueError):
                modules.arguments("worldsave", bad)

    def test_city_shared_roads(self):
        north = self.invoke("city", x=-7, z=-1, corner=2)
        south = self.invoke("city", x=-7)
        self.assertEqual(int(north["roads"]) & 2, (int(south["roads"]) & 1) << 1)
        self.assertEqual(int(south["roads"]) & 12, 12)
        self.assertLess(north["radius_m"], 4)
        for args in ({"corner": 4}, {"x": -1000000001}, {"z": 1.5}, {"seed": -1}):
            with self.assertRaises(ValueError):
                modules.arguments("city", args)

    def test_landscape_seams_and_districts(self):
        town = self.invoke("landscape", sector=0, m=32)
        bridge = self.invoke("landscape", sector=1, m=0)
        self.assertEqual(town.pop("district"), 1)
        self.assertEqual(bridge.pop("district"), 2)
        self.assertEqual(town, bridge)
        other = self.invoke("landscape", seed=1, sector=-1, m=13.75)
        self.assertGreater(other["road_x_m"], other["river_x_m"] + other["half_width_m"])
        for bounds in ({"seed": 2**53}, {"sector": -1000000001}, {"m": 32.1}, {"m": -1}):
            with self.assertRaises(ValueError):
                modules.arguments("landscape", bounds)

    def test_meshbudget_storage(self):
        full = self.invoke("meshbudget")
        self.assertEqual(full, dict(minimum=31812, roots=8, branches=2, leaves=4,
                                    vertex_bytes=29400, index_bytes=8736))
        low = self.invoke("meshbudget", bytes=31812)
        self.assertEqual((low["roots"], low["branches"], low["leaves"]), (8, 0, 0))
        self.assertEqual(low["vertex_bytes"] + low["index_bytes"], low["minimum"])
        self.assertEqual(self.invoke("meshbudget", bytes=31811)["roots"], 0)

    def test_meshtree_sibling_fallback(self):
        result = self.invoke("meshtree", damaged=5)
        self.assertEqual((result["roots"], result["branches"], result["leaves"]), (0, 1, 12))
        self.assertEqual(result["triangles"], 1336)

    def test_no_game_or_host_sources(self):
        for name, source in [("sand", "sand"), ("ocean", "sampler"), ("audio", "mixer"),
                             ("stream", "window")]:
            with tempfile.TemporaryDirectory() as directory:
                dest = Path(directory)
                modules.stage(dest, name)
                self.assertEqual({p.name for p in dest.iterdir()},
                                 {"package.blood", "call.blood", source + ".blood"})
                self.assertNotIn("@export", (dest / (source + ".blood")).read_text(encoding="utf-8"))

    def test_effect_discovery(self):
        rows = modules.find_effects("", False)
        self.assertEqual(len(rows), 58)
        self.assertEqual(len({r["id"] for r in rows}), 58)
        self.assertEqual({r["module"] for r in rows if r["module"]}, set(modules.EFFECTS))
        for row in rows:
            self.assertEqual(row["status"], "blood" if row["module"] else "reference")
            self.assertEqual("example" in row, bool(row["module"]))
            if row["category"] == "wobble":
                self.assertEqual(row["upstream"], f"https://github.com/dxu/wobble-fx/tree/{modules.WOBBLE_REF}/{row['id']}")
                self.assertEqual(row["manifest"], ["fxbase", "wobble"])
            else:
                self.assertIn(modules.EFFECTS_REF, row["upstream"])
        wobble = {row["slot"]: row["module"] for row in modules.find_effects("wobble", True)}
        self.assertEqual(wobble, {55: "realistic-water", 56: "stylized-water", 57: "fireworks", 58: "snow"})
        for word, name in (("PORTAALI", "vortex"), ("reunavalo", "fresnel"),
                           ("jalanjäljet", "snow"), ("ilotulitus", "fireworks"),
                           ("HÄIVYTYS", "dissolve"), ("noise dissolve", "dissolve")):
            result = cli("effects", "--ready", word)
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertEqual([r["module"] for r in json.loads(result.stdout)["effects"]], [name])
        self.assertTrue(modules.find_effects("salama", False))
        self.assertTrue(modules.find_effects("salama", True))
        self.assertEqual(rows, modules.find_effects("", True))
        self.assertEqual(sorted(r["slot"] for r in rows), list(range(1, 59)))
        plates = (blood.SRC / "samples/spectrum/plates.blood").read_text(encoding="utf-8")
        for row in rows:
            self.assertTrue(row["manifest"])
            for module in row["manifest"]:
                self.assertTrue((blood.SRC / "modules" / module).is_dir())
            kernel = "fx_" + row["id"].replace("-", "_")
            self.assertIn(f' {row["slot"]} => {kernel}(x,y,t,strength)', plates)
            self.assertEqual(row["example"][3:], [row["module"], "{}"])

    def test_spectrum_fields(self):
        for name in ("crimson-cross", "vfx-dark-lightning", "fog-of-war", "fxaa",
                     "realistic-water", "stylized-water", "fireworks", "snow"):
            rgb = self.invoke(name, seconds=1.5, x=-0.2, y=0.1)
            self.assertEqual(set(rgb), {"red", "green", "blue"})
            self.assertTrue(all(0 <= channel <= 1 for channel in rgb.values()))
        self.assertNotEqual(cli("call", "fog-of-war", '{"strength":1.1}').returncode, 0)

    def test_material_kernels(self):
        self.assertEqual(self.invoke("fresnel", cosine=0.5, power=2, intensity=3), {"gain": 0.75})
        self.assertEqual(self.invoke("fresnel", cosine=1, power=0, intensity=3), {"gain": 3})
        a = self.invoke("dissolve", u=0.25, v=0.5, threshold=0)
        b = self.invoke("dissolve", u=-0.75, v=1.5, threshold=1)
        self.assertAlmostEqual(a["mask"], 0.16379460448554117)
        self.assertEqual(a["mask"], b["mask"])
        self.assertEqual((a["visible"], b["visible"], b["edge"]), (1, 0, 0))
        self.assertGreater(self.invoke("dissolve", threshold=0.14)["edge"], 1)
        self.assertEqual(self.invoke("vortex", depth=0, radius=4),
                         dict(radius_m=4, axial_m=0, angle_rad=0))
        self.assertAlmostEqual(self.invoke("vortex", depth=1, radius=2)["axial_m"], 2.8)
        for name, arg in (("vortex", {"depth":2}), ("dissolve", {"width":-1}),
                          ("fresnel", {"cosine":True})):
            self.assertNotEqual(cli("call", name, json.dumps(arg)).returncode, 0)

    def test_lathed_actor(self):
        self.assertEqual(self.invoke("bloodlathe", time=1.5, yaw=-1.57079632679),
                         dict(row=24, column=4, phase=.5))
        self.assertEqual(self.invoke("bloodlathe", time=1, loops=0)["column"], 7)

    def test_avoidance(self):
        pair = self.invoke("avoidance")
        self.assertGreater(pair["turns"], 0)
        self.assertGreaterEqual((pair["x"] - pair["other_x"])**2 + (pair["z"] - pair["other_z"])**2, 920**2)
        floors = self.invoke("avoidance", layout=2)
        self.assertFalse(any(floors.values()))
        self.assertEqual(self.invoke("avoidance", layout=1, ticks=90)["arrived"], 2)
        self.assertNotEqual(cli("call", "avoidance", '{"radius":0}').returncode, 0)

    def test_navigation_and_simulation_lod(self):
        direct = self.invoke("navmesh")
        self.assertEqual((direct["ticks"], direct["cost"], direct["bridge_z"]), (54, 12000, 0))
        self.assertEqual(self.invoke("navmesh", closed=1)["bridge_z"], -4000)
        self.assertEqual(self.invoke("navmesh", closed=3)["bridge_z"], 4000)
        self.assertEqual(self.invoke("navmesh", closed=7)["found"], 0)
        self.assertEqual(self.invoke("navmesh", min_width=1600)["cost"], 20000)
        self.assertEqual(self.invoke("navmesh", weight=10)["cost"], 20000)
        self.assertEqual(self.invoke("simlod"), dict(tier=2, stride=16, updates=4, last_tick=64, due=1))
        self.assertEqual(self.invoke("simlod", x_mm=0)["updates"], 64)
        self.assertEqual(self.invoke("simlod", x_mm=6000)["updates"], 16)
        self.assertEqual(self.invoke("simlod", urgent_tick=37)["updates"], 5)

    def test_walkmesh_ramp(self):
        middle = self.invoke("walkmesh")
        self.assertEqual(middle, dict(faces=6, links=5, found=1, ticks=36,
                                      x_mm=0, y_mm=1000, z_mm=0, arrived=0))
        end = self.invoke("walkmesh", start_y_mm=51, snap_mm=51, min_width=2000, tick=36)
        self.assertEqual(end, dict(middle, x_mm=3500, y_mm=2000, arrived=1))
        early = self.invoke("walkmesh", speed=125, tick=24)
        self.assertEqual(early, dict(middle, ticks=72, x_mm=-1000, y_mm=500))
        # A steep ramp leaves both decks intact but disconnected.
        steep = self.invoke("walkmesh", max_grade=499)
        self.assertEqual(steep, dict(faces=4, links=2, found=0, ticks=0,
                                     x_mm=0, y_mm=0, z_mm=0, arrived=0))
        for options in ({"min_width": 2001}, {"start_y_mm": -51}):
            self.assertEqual(self.invoke("walkmesh", **options), dict(steep, faces=6, links=5))
        for options in ({"max_grade": 4001}, {"speed": 0}, {"tick": 1.5},
                        {"snap_mm": -1}, {"start_y_mm": False}):
            with self.assertRaises(ValueError):
                modules.arguments("walkmesh", options)

    def test_route_and_depth_are_independent(self):
        self.assertEqual(self.invoke("routes"), dict(x_mm=0, z_mm=-2000, goal=1, arrived=0))
        self.assertEqual(self.invoke("routes", tick=80), dict(x_mm=5000, z_mm=-2000, goal=1, arrived=1))
        self.assertEqual(self.invoke("routes", tick=130, back=80, dwell=10)["x_mm"], 0)
        self.assertEqual(self.invoke("hiz")["hidden"], 1)
        self.assertEqual(self.invoke("hiz", gap=0.00001)["hidden"], 0)
        self.assertEqual(self.invoke("hiz", z=0.4)["hidden"], 0)
        with self.assertRaises(ValueError):
            modules.arguments("routes", {"duration": 0})

    def test_population_edits_survive_reuse(self):
        hit = self.invoke("population")
        old = self.invoke("population", collect=0)
        self.assertEqual((hit["hits"], hit["nearest_id"], hit["picked"]), (1, 5, 5))
        self.assertEqual((hit["active"], hit["saved"], old["active"]), (143, 1, 144))
        self.assertNotEqual(hit["digest"], old["digest"])
        self.assertEqual(self.invoke("population", radius=96, cell_x=9007199254740991,
                                     cell_z=-9007199254740991)["hits"], 144)
        with self.assertRaises(ValueError):
            modules.arguments("population", {"cell_z": 9007199254740992})

    def test_realtime_modules(self):
        self.assertEqual(self.invoke("dispatch", missing=0)["jobs"], 0)
        self.assertEqual(self.invoke("dispatch", workers=0)["parallel"], 0)
        self.assertEqual(self.invoke("dispatch")["parallel"], 1)
        self.assertEqual(self.invoke("lighting")["visible"], 0)
        light = self.invoke("lighting", blocker_x=3)
        self.assertEqual(light["visible"], 1)
        self.assertGreater(light["red"], light["blue"])
        local = self.invoke("spatial")
        self.assertEqual((local["hits"], local["tested"], local["nearest_id"]), (13, 64, 2079))
        self.assertEqual(self.invoke("spatial", radius=256)["hits"], 4096)

    def test_directional_depth(self):
        self.assertEqual(self.invoke("shadowmap"), dict(u=.5, v=.5, depth=.5, inside=1))
        self.assertEqual(self.invoke("shadowmap", x=-8, y=4, z=8), dict(u=0, v=0, depth=.25, inside=1))
        self.assertEqual(self.invoke("shadowmap", x=8.01)["inside"], 0)
        with self.assertRaises(ValueError):
            modules.arguments("shadowmap", {"sun_y": 0})

    def test_one_time_room(self):
        self.assertEqual(list(self.invoke("rendezvous").values()), [1, 1, 1, -1, -1])
        self.assertEqual(self.invoke("rendezvous", join_delay=90)["joined"], -1)
        self.assertEqual(self.invoke("rendezvous", sender=3)["answered"], -1)

    def test_network_input_order_and_silence(self):
        self.assertEqual(self.invoke("squad")["x"], 515)
        self.assertEqual(self.invoke("squad", z=100, ticks=64, buttons=1)["z"], 0)
        self.assertEqual(self.invoke("netplay", silent=11)["held"], 8)
        self.assertEqual(self.invoke("netplay", silent=12)["held"], 0)
        self.assertEqual(self.invoke("netplay", latest=2, sequence=1)["accepted"], 0)
        self.assertEqual(self.invoke("netplay", latest=2147483647, sequence=1)["accepted"], 1)

    def test_finite_physics_queries(self):
        hit = self.invoke("queries")
        self.assertEqual((hit["id"], hit["distance"], hit["x"], hit["px"], hit["nx"]),
                         (10, 2.75, -1.25, -1, -1))
        box = self.invoke("queries", mask=2, radius_mm=0)
        self.assertEqual((box["id"], box["distance"], box["fraction"]), (20, 6, 0.6))
        plane = self.invoke("queries", mask=4, x1=-4, y1=-3)
        self.assertEqual((plane["id"], plane["y"], plane["py"], plane["ny"]), (30, 0.25, 0, 1))
        miss = self.invoke("queries", mask=2, y0=2.2, y1=2.2, z0=1.2, z1=1.2)
        self.assertEqual(miss["id"], -1)
        for kwargs in ({"mask": 8}, {"radius_mm": -1}, {"mask": 0.5}, {"x1": math.inf}):
            with self.assertRaises(ValueError):
                modules.arguments("queries", kwargs)

    def test_sphere_and_strand_calls(self):
        start = self.invoke("symplect", steps=0)
        self.assertEqual(list(start.values()), [0, 2, 0, 2, 0, 0, 2, 0, 0])
        drop = self.invoke("symplect")
        self.assertGreaterEqual(drop["y"], 0.25)
        self.assertEqual(drop["impacts"], 1)
        self.assertGreater(drop["peak"], 0)
        loose = self.invoke("strands")
        tied = self.invoke("strands", wetness=1, wind=-3, tie=1)
        self.assertNotEqual(loose["tip_x"], tied["tip_x"])
        for lock in (loose, tied):
            self.assertGreaterEqual(lock["clearance_min"], -1e-6)
            self.assertLess(lock["stretch_max"], 0.01)
        for key, value in (("symplect", {"height": 0.24}), ("strands", {"tie": 2})):
            with self.assertRaises(ValueError):
                modules.arguments(key, value)

    def test_partition_rings_and_return(self):
        self.assertEqual(self.invoke("partition"),
                         dict(active=9, dormant=21, loaded=5, evicted=0, reloaded=0, woke=3, elapsed=119, mark=1))
        self.assertEqual(self.invoke("partition", cx=1-2**53, cz=2**53-1, distance=9, tick=300),
                         dict(active=9, dormant=16, loaded=25, evicted=25, reloaded=25, woke=0, elapsed=300, mark=1))
        with self.assertRaisesRegex(ValueError, "active <= load <= keep"):
            modules.arguments("partition", dict(active=3, load=2))

    def test_spatial_queries(self):
        self.assertEqual(self.invoke("svt", udim=1002, v=0.5),
                         dict(page_id=6, x=2, y=1, pages=11, last_mip=2, bytes=69696))
        self.assertNotEqual(cli("call", "svt", '{"width": 129}').returncode, 0)
        self.assertEqual(self.invoke("world", seed=17, cx=-1, x=32, z=17),
                         self.invoke("world", seed=17, cx=0, x=0, z=17))

    def test_clusterlod_residency_and_projected_error(self):
        parent = dict(split=0, draws=1, triangles=576)
        self.assertEqual(self.invoke("clusterlod", distance_m=32, budget=2048),
                         dict(split=1, draws=4, triangles=2048))
        for options in (dict(distance_m=100), dict(missing_child=1), dict(budget=2047),
                        dict(height=360), dict(tolerance_px=7), dict(error_m=0)):
            with self.subTest(**options):
                self.assertEqual(self.invoke("clusterlod", **options), parent)

    def test_occlusion_uses_cooked_patch_bounds_at_each_level(self):
        # Fine patch 118 and its 16 m parent fit behind the ridge. The
        # larger 32 m root does not. Raising the eye reveals the fine patch.
        self.assertEqual(self.invoke("occlusion"), dict(hidden=1, saved_triangles=512, size_m=8))
        self.assertEqual(self.invoke("occlusion", patch=31), dict(hidden=1, saved_triangles=576, size_m=16))
        self.assertEqual(self.invoke("occlusion", patch=7), dict(hidden=0, saved_triangles=0, size_m=32))
        self.assertEqual(self.invoke("occlusion", eye_y=33), dict(hidden=0, saved_triangles=0, size_m=8))

    def test_adaptive_stationary_and_high_pass(self):
        self.assertEqual(self.invoke("adaptive"), dict(tests=1, reused=7, skipped=0, hidden_frames=8))
        self.assertEqual(self.invoke("adaptive", eye_y=33, frames=96, eye_z=-32, step_z=0.5),
                         dict(tests=0, reused=0, skipped=96, hidden_frames=0))

    def test_adaptive_movement_and_cooldown(self):
        # Patch 2 spans the eye's X coordinate. Three unproductive tests
        # trigger a four-frame break. A large jump always retests.
        self.assertEqual(self.invoke("adaptive", patch=2, step_z=0.25),
                         dict(tests=4, reused=0, skipped=4, hidden_frames=0))
        self.assertEqual(self.invoke("adaptive", patch=2, step_z=-2),
                         dict(tests=8, reused=0, skipped=0, hidden_frames=0))

    def test_clusterpages_priorities_and_limits(self):
        self.assertEqual(self.invoke("clusterpages"),
                         dict(missing=2, retained=1, first=2, second=3, minimum_frames=1, bytes=24576))
        for resident, wanted, priority, expected in (
            (0, 0, 0, (0, 0, -1, -1, 0)),
            (0, 0x80000005, 31, (3, 0, 31, 0, 2)),
            (0x80000000, 0x80000001, 31, (1, 1, 0, -1, 1)),
            (0xffff, 0xffff, 9, (0, 16, -1, -1, 0)),
            (0xffff, 0xffff0000, 31, (16, 0, 31, 16, 8)),
        ):
            with self.subTest(resident=resident, wanted=wanted, priority=priority):
                result = self.invoke("clusterpages", resident_mask=resident, wanted_mask=wanted,
                                     priority=priority)
                missing, retained, first, second, frames = expected
                self.assertEqual(result, dict(missing=missing, retained=retained, first=first,
                                              second=second, minimum_frames=frames, bytes=missing * 12288))

    def test_bad_pin_blocks_sand_before_staging(self):
        with tempfile.TemporaryDirectory() as directory:
            dest = Path(directory)
            with patch.object(blood, "pinned", side_effect=SystemExit("bad pin")):
                with self.assertRaisesRegex(SystemExit, "bad pin"):
                    modules.stage(dest, "sand")
            self.assertFalse(any(dest.iterdir()))

    def test_validation_precedes_build(self):
        with patch.object(subprocess, "check_output", side_effect=AssertionError("ran compiler")):
            for name, payload in [
                ("../ocean", {}), ("sand", []), ("sand", {"kind": False}),
                ("sand", {"steps": 0}), ("sand", {"steps": 129}), ("sand", {"talus": 1.5}),
                ("audio", {"kind": -1}), ("audio", {"gain": 0}), ("audio", {"pan": 1.5}),
                ("ocean", {"x": math.inf}), ("ocean", {"t": math.nan}), ("ocean", {"z": "1"}),
                ("ocean", {"script": "path"}),
                ("clusterlod", {"distance_m": 15}), ("clusterlod", {"height": 720.5}),
                ("clusterlod", {"budget": 575}), ("clusterlod", {"missing_child": 2}),
                ("clusterlod", {"tolerance_px": 0}), ("clusterlod", {"error_m": math.nan}),
                ("clusterpages", {"resident_mask": -1}), ("clusterpages", {"wanted_mask": 2**32}),
                ("clusterpages", {"resident_mask": 0x1ffff}), ("clusterpages", {"wanted_mask": 0xffffffff}),
                ("clusterpages", {"priority": 32}), ("clusterpages", {"priority": True}),
                ("occlusion", {"eye_x": -65}), ("occlusion", {"eye_y": math.nan}),
                ("occlusion", {"eye_z": 33}), ("occlusion", {"patch": -1}),
                ("occlusion", {"patch": 168}), ("occlusion", {"patch": 7.5}),
                ("adaptive", {"patch": 168}), ("adaptive", {"frames": 0}),
                ("adaptive", {"frames": 97}), ("adaptive", {"frames": 3.5}),
                ("adaptive", {"step_z": math.inf}), ("adaptive", {"step_z": 4}),
                ("adaptive", {"eye_z": -32, "step_z": -0.01}),
                ("stream", {"previous_z": -2048}), ("stream", {"previous_x": 2048}),
                ("stream", {"x": -2048}), ("stream", {"z": 1.5}),
                ("stream", {"uploads": 0}), ("stream", {"uploads": True}),
                ("stream", {"max_inflight": 4}), ("stream", {"max_inflight": -1}),
            ]:
                with self.subTest(name=name, payload=payload), self.assertRaises(ValueError):
                    modules.call(name, payload)
        for payload in ["{", "null", '{"steps": 5000000}', '{"kind":0,"kind":1}']:
            run = cli("call", "sand", payload)
            self.assertNotEqual(run.returncode, 0)
            self.assertEqual(run.stdout, "")
            self.assertNotIn("Traceback", run.stderr)

    def test_sand_settles_without_loss(self):
        mark = self.invoke("sand", kind=0, steps=3)
        settled = self.invoke("sand", kind=0, steps=128)
        self.assertEqual(mark["depth_mm"], 63)
        self.assertEqual(mark["balance_ml"], 0)
        self.assertEqual(settled["balance_ml"], 0)
        self.assertGreater(mark["rim_mm"], settled["rim_mm"])
        self.assertGreater(mark["last_flow_ml"], settled["last_flow_ml"])
        self.assertEqual(settled["last_flow_ml"], 0)
        self.assertEqual(mark["displaced_ml"], settled["displaced_ml"])

    def test_ocean_normal_and_phase(self):
        start = self.invoke("ocean")
        later = self.invoke("ocean", x=7.5, z=-3, t=5)
        self.assertEqual(start["height_m"], 0)
        self.assertAlmostEqual(later["height_m"], 0.10679748612940473)
        self.assertGreater(later["ny"], 0)
        self.assertAlmostEqual(sum(later[k] ** 2 for k in ("nx", "ny", "nz")), 1)

    def test_audio_pan_and_gain(self):
        left = self.invoke("audio", kind=1, gain=0.25, pan=-1)
        right = self.invoke("audio", kind=1, gain=0.5, pan=1)
        self.assertEqual((left["peak_r"], right["peak_l"]), (0, 0))
        self.assertTrue(0 < right["peak_r"] <= 1)
        self.assertAlmostEqual(left["peak_l"] * 2, right["peak_r"])

    def test_stream_settled_window_and_reversal(self):
        still = self.invoke("stream", previous_x=-5, x=-5)
        self.assertEqual(still, dict(missing=0, retained=9, jobs=0, first_x=0,
                                     first_z=0, minimum_frames=0))
        outward = self.invoke("stream", x=1)
        self.assertEqual(outward, dict(missing=3, retained=6, jobs=3, first_x=2,
                                       first_z=0, minimum_frames=1))
        back = self.invoke("stream", previous_x=1)
        self.assertEqual(back, dict(outward, first_x=-1))

    def test_stream_limits_and_jump(self):
        diagonal = self.invoke("stream", x=-1, z=1, max_inflight=2)
        self.assertEqual(diagonal, dict(missing=5, retained=4, jobs=2, first_x=-2,
                                        first_z=1, minimum_frames=3))
        jump = self.invoke("stream", previous_x=2047, previous_z=-2047,
                           x=-2047, z=2047, uploads=1)
        self.assertEqual(jump, dict(missing=9, retained=0, jobs=1, first_x=-2047,
                                    first_z=2047, minimum_frames=9))


if __name__ == "__main__":
    unittest.main()
