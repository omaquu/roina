"""Build the same selected Blood sources against one of two tiny platform hosts."""
import argparse
import base64
from functools import lru_cache
import hashlib
import html
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "native"
HOST = SRC / "platform"
NOTICE = ROOT / "engine/voxel/LICENSE-Blood"
VERSION = "0.0.28"
# 0 = frustum only, 1 = every patch, 2 = adaptive, 3 = opaque strips with Hi-Z
RIDGE = {"atlas-ridge-control": 0, "atlas-ridge-full": 1, "atlas-ridge": 2, "atlas-ridge-hiz": 3}
ATLAS = ("atlas", "atlas-static", "atlas-reference", *RIDGE)
PORTABLE = {"voxel": "faces", "pacing": "pacing", "sight": "sight", "descent": "descent",
            "sand": "sand", "anime": "anime"}


def pinned(module):
    path = ROOT / "engine" / module / (PORTABLE[module] + ".blood")
    info = json.loads(path.with_name("build.json").read_text(encoding="utf-8"))
    if (info["blood"] != VERSION or info["abi"] != 1
            or hashlib.sha256(path.read_bytes()).hexdigest() != info["sha256"][path.name]):
        raise SystemExit(f"The {module} source does not match the reviewed pin")
    return path


QUARRY_MANY = ("quarry-many", "quarry-many-control")
QUARRY_HIZ = ("quarry-hiz", "quarry-hiz-control", *QUARRY_MANY)


def sample_name(name):
    if name in QUARRY_HIZ or name == "quarry-tree":
        return "quarry"
    if name == "crossing-full":
        return "crossing"
    if name == "patrol-control":
        return "patrol"
    if name == "frontier-partition":
        return "frontier"
    if name in ("probe-adaptive", "frontier-adaptive"):
        return name.removesuffix("-adaptive")
    return "atlas" if name in ATLAS else name


def source_set(name):
    if not re.fullmatch(r"[a-z][a-z0-9_-]*", name):
        raise SystemExit("Invalid sample name")
    sample = SRC / "samples" / sample_name(name)
    config = json.loads((sample / "game.json").read_text(encoding="utf-8"))
    if name == "quarry-tree":
        quarry = config
        sample = SRC / "modules/meshtree/viewer"
        config = json.loads((sample / "game.json").read_text(encoding="utf-8"))
        # Use all eight roots to exercise real eviction during an orbit.
        config.update(tree_model=quarry["model"], tree_limit=11)
    if name == "frontier-partition":
        config["title"] = "Frontier · Outposts"
        config["modules"].extend(["partition", "worldsave"])
    if name in QUARRY_HIZ or name == "atlas-ridge-hiz":
        config["modules"].append("hiz")
    if name in RIDGE:
        if not {"clusterlod", "clusterpages", "vtlive"} <= set(config["modules"]):
            raise SystemExit("The ridge comparison needs the streamed Atlas hierarchy")
        config["title"] = "Atlas · Ridge Pass"
        if RIDGE[name] in (1, 2) and "occlusion" not in config["modules"]:
            config["modules"].append("occlusion")
    if name == "atlas-reference":
        config["modules"] = [m for m in config["modules"] if m != "clusterlod"]
    if sample.name == "atlas" and (name == "atlas-static" or "clusterlod" not in config["modules"]):
        config["modules"] = [m for m in config["modules"] if m != "clusterpages"]
    if config["api"] not in (1, 2):
        raise SystemExit("Unsupported Roina API")
    files = sorted((SRC / "engine").glob("*.blood")) + [HOST / "driver.blood"]
    files.append(HOST / ("sound.blood" if "audio" in config["modules"] else "silent.blood"))
    if config["api"] == 1:
        files.append(HOST / "api1.blood")
    if "hud" not in config["modules"]:
        files.append(HOST / "nohud.blood")
    for module in config["modules"]:
        if not re.fullmatch(r"[a-z][a-z0-9_-]*", module):
            raise SystemExit("Invalid module name")
        if module in PORTABLE:
            files.append(pinned(module))
        else:
            extra = sorted((SRC / "modules" / module).glob("*.blood"))
            if not extra:
                raise SystemExit(f"Missing module {module}")
            files.extend(extra)
    if config.get("tree_stream"):
        files.append(SRC / "modules/meshtree/stream/cache.blood")
        files.append(SRC / "modules/meshtree/stream/budget.blood")
    if "netplay" in config["modules"]:
        if "squad" in config["modules"]:
            raise ValueError("Choose one network protocol")
        files.append(SRC / "modules/netplay/device/network.blood")
    if "squad" in config["modules"]:
        files.append(SRC / "modules/squad/device/network.blood")
    if "walkmesh" in config["modules"] and "navmesh" not in config["modules"]:
        files.append(SRC / "modules/navmesh/navgraph.blood")
    if "pbr" in config["modules"] and "lighting" not in config["modules"]:
        files.append(SRC / "modules/pbr/default/palette.blood")
    if "lighting" in config["modules"] and "shadowmap" not in config["modules"]:
        files.append(SRC / "modules/lighting/default/sun.blood")
    files.extend(sorted(sample.glob("*.blood")))
    if config.get("frontier_outposts"):
        hook = "outposts_active.blood" if "partition" in config["modules"] else "outposts_control.blood"
        files.append(SRC / "samples/frontier/outposts" / hook)
        if "worldsave" in config["modules"]:
            files.append(SRC / "samples/frontier/outposts/save.blood")
    if sample.name == "probe":
        policy = "adaptive.blood" if name == "probe-adaptive" else "fixed.blood"
        files.append(sample / "policy" / policy)
    if sample.name == "atlas":
        views = sample / "views"
        files.append(views / ("ridge.blood" if name in RIDGE else "survey.blood"))
        if name in RIDGE:
            files.append(views / ("hiz.blood" if RIDGE[name] == 3 else
                                  "active.blood" if RIDGE[name] else "control.blood"))
        variant = "reference"
        if "clusterlod" in config["modules"]:
            files.append(sample / "geometry/detail.blood")
            variant = "paged" if "clusterpages" in config["modules"] else "fixed"
        files.append(sample / "geometry" / (variant + ".blood"))
    if "meshpages" in config["modules"]:
        hook = "active.blood" if "hiz" in config["modules"] else "control.blood"
        files.append(SRC / "modules/meshpages/hiz" / hook)
        if "hiz" in config["modules"]:
            files.append(SRC / "modules/hiz/gpu/packet.blood")
    return config, files


def model_options(config):
    selected = set(config["modules"])
    if "meshtree" in selected and "clusterlod" not in selected:
        raise ValueError("meshtree needs clusterlod")
    if type(config.get("tree_stream", False)) is not bool or config.get("tree_stream") and "meshtree" not in selected:
        raise ValueError("tree_stream must be a boolean and requires meshtree when enabled")
    if "tree_cache_bytes" in config:
        budget = config["tree_cache_bytes"]
        if not config.get("tree_stream") or type(budget) is not int or not 0 <= budget <= 2**31-1:
            raise ValueError("tree_cache_bytes requires tree_stream and a nonnegative i32 byte count")
    if "tree_model" in config or "tree_limit" in config:
        name = config.get("tree_model")
        limit = config.get("tree_limit", 128)
        if "meshtree" not in selected or selected & {"meshasset", "clusterpages", "vtlive"}:
            raise ValueError("tree_model needs meshtree and an exclusive vertex bank")
        if not isinstance(name, str) or not re.fullmatch(r"[a-zA-Z0-9_-]+\.obj", name, re.ASCII | re.I):
            raise ValueError("tree_model must be an OBJ filename in the game folder")
        if type(limit) is not int or not 1 <= limit <= 256:
            raise ValueError("tree_limit must be an integer from 1 to 256")
    if "walk_model" in config:
        level = config["walk_model"]
        if "walkmesh" not in selected or not isinstance(level, str) or not re.fullmatch(
                r"[a-zA-Z0-9_-]+\.obj", level, re.ASCII | re.I):
            raise ValueError("walk_model needs walkmesh and an OBJ filename in the game folder")
    if "worldsave" in selected:
        if "world" not in selected or "world_seed" not in config:
            raise ValueError("worldsave needs world and world_seed")
        if "citysave" in selected:
            raise ValueError("Choose one save device")
        if config.get("frontier_outposts") and "partition" not in selected:
            raise ValueError("Frontier worldsave needs partition")
        slot = config.get("world_slot", 0)
        if type(slot) is not int or not 0 <= slot <= 15:
            raise ValueError("world_slot must be an integer from 0 to 15")
    elif "world_slot" in config:
        raise ValueError("world_slot needs worldsave")
    if "citysave" in selected and ("city" not in selected or "world_seed" not in config):
        raise ValueError("citysave needs city and world_seed")
    if "city" in selected and "world" not in selected:
        raise ValueError("city needs world")
    if "partition" in selected and "world" not in selected:
        raise ValueError("partition needs world")
    if "population" in selected and not {"spatial", "world"} <= selected:
        raise ValueError("population needs spatial and world")
    if "region" in selected and not {"world", "streaming", "jobs"} <= selected:
        raise ValueError("region needs world, jobs and streaming")
    if "world_seed" in config:
        seed = config["world_seed"]
        if "world" not in selected or type(seed) is not int or not 0 <= seed < 2**64:
            raise ValueError("world_seed needs world and an unsigned 64-bit integer")
    if "avoidance" in selected and "spatial" not in selected:
        raise ValueError("avoidance needs spatial")
    if "lighting" in config["modules"] and "pbr" not in config["modules"]:
        raise ValueError("lighting needs the pbr material module")
    if "shadowmap" in selected and not {"pbr", "lighting"} <= selected:
        raise ValueError("shadowmap needs pbr and lighting")
    if "meshpages" in config["modules"] and not supports_webgpu(config):
        raise ValueError("meshpages needs meshasset + pbr and an exclusive vertex bank")
    if "meshasset" not in config["modules"]:
        if "model" in config or "cluster_triangles" in config:
            raise ValueError("Select meshasset to import a model")
        return None
    name = config.get("model")
    limit = config.get("cluster_triangles", 128)
    if not isinstance(name, str) or not re.fullmatch(r"[a-zA-Z0-9_-]+\.obj", name, re.ASCII | re.I):
        raise ValueError("model must be an OBJ filename in the game folder")
    if type(limit) is not int or not 1 <= limit <= 256:
        raise ValueError("cluster_triangles must be an integer from 1 to 256")
    return name, limit


def model_bytes(path):
    if path.is_symlink() or not path.is_file() or path.suffix.lower() != ".obj":
        raise ValueError(f"Expected a regular OBJ file at {path}")
    with path.open("rb") as source:
        data = source.read(8388609)
    if not 0 < len(data) <= 8388608:
        raise ValueError("Expected 1 byte to 8 MiB of OBJ data")
    return data


def prepare_mesh_cooker(folder, sources=None):
    if sources is None:
        sources = (SRC / "modules/meshasset/cook").glob("*.blood")
    for path in sources:
        shutil.copyfile(path, folder / path.name)
    (folder / "package.blood").write_text(
        f'Package {{ name: "meshcook", version: "0.1.0", toolchain: "{VERSION}" }}\n', encoding="utf-8")


def prepare_walk_cooker(folder):
    prepare_mesh_cooker(folder, (SRC / "modules/meshasset/cook/obj.blood",))
    shutil.copyfile(SRC / "modules/walkmesh/cook/level.blood", folder / "convert.blood")


def run_obj_cooker(data, prepare, output, limit=None):
    with tempfile.TemporaryDirectory(prefix="roina-mesh-") as directory:
        folder = Path(directory)
        prepare(folder)
        exe = folder / ("cook.exe" if os.name == "nt" else "cook")
        subprocess.run(["blood", "build", "meshcook.main", "--release", "-o", str(exe)],
                       cwd=folder, check=True, stdout=sys.stderr)
        (folder / "input.obj").write_bytes(data)
        if limit is not None:
            (folder / "limit.txt").write_text(str(limit), encoding="ascii")
        result = subprocess.run([str(exe)], cwd=folder, stdout=subprocess.PIPE, text=True)
        if result.returncode:
            raise ValueError(result.stdout.strip() or "Blood model import failed")
        return (folder / output).read_bytes()


@lru_cache(maxsize=1)
def cook_model(data, limit):
    """Reuse identical cooked bytes for both targets in a single build."""
    return run_obj_cooker(data, prepare_mesh_cooker, "model.blood", limit)


@lru_cache(maxsize=1)
def cook_walk_model(data):
    return run_obj_cooker(data, prepare_walk_cooker, "level.blood")


def supports_webgpu(config):
    modules = set(config["modules"])
    return {"meshasset", "pbr"} <= modules and not modules & {"vtlive", "clusterpages", "lighting"}


def substitute(source, hooks):
    for marker, value in hooks:
        if source.count(marker) != 1:
            raise SystemExit(f"Expected exactly one device hook for {marker}")
        source = source.replace(marker, value)
    return source


def city_storage_stage(folder, native):
    # The desktop program root grants file access. Browser exports only
    # receive the narrow storage device. The replay skips both entirely.
    if native:
        shutil.copyfile(HOST / "city.h", folder / "city.h")
        with (folder / "host.c").open("a", encoding="utf-8") as host:
            host.write('\n#include "city.h"\n')
        entry = folder / "desktop.blood"
        io = "if flags<2 { city_sync(mut game.scene.save) }"
        entry.write_text(substitute(entry.read_text(encoding="utf-8"), [
            ("provide { Host }", "provide { Host, CityStore, std.sys.Host }"),
            ("let last = Host.now()", io + "\n        let last = Host.now()"),
            ("if result != 0 || capture", io + "\n            if result != 0 || capture"),
        ]), encoding="utf-8")
        sync = folder / "citysync.blood"
        sync.write_text(substitute(sync.read_text(encoding="utf-8"), [
            ("needs { CityStore }", "needs { CityStore, std.sys.Fs }")
        ]), encoding="utf-8")
    runtime = folder / "runtime.blood"
    # Reset returns the driver home, preserving edits even if storage failed.
    reset = ("let saved = std.mem.replace(mut app.scene.save,CitySave {})\n"
             "        app.scene = Scene {save:move saved}")
    hooks = [("app.scene = Scene {}", reset)]
    if not native:
        io = "if app.profile.replay==0 { provide { CityStore } { city_sync(mut app.scene.save) } }"
        call = "draw_frame(mut app,dt,snapshot)"
        hooks.append(("{ " + call + " }", f"""{{
        {io}
        let result = {call}
        {io}
        result
    }}"""))
    runtime.write_text(substitute(runtime.read_text(encoding="utf-8"), hooks), encoding="utf-8")


def world_storage_stage(folder, name, config, native):
    if len(name) > 64:
        raise ValueError("worldsave project names must fit 64 bytes")
    device = SRC / "modules/worldsave/device"
    store = "desktop_store.blood" if native else "browser_store.blood"
    for file in (store, "world-slot.blood", "world-sync.blood"):
        if (folder / file).exists():
            raise SystemExit(f"Conflicting source file {file}")
    shutil.copyfile(device / store, folder / store)
    slot = config.get("world_slot", 0)
    (folder / "world-slot.blood").write_text(
        f'namespace roina\npriv const WORLD_SLOT:u64 = {slot}u64\n'
        f'priv fn world_project() -> str {{ "{name}" }}\n', encoding="utf-8")
    sync = (device / "sync.blood").read_text(encoding="utf-8")
    runtime = folder / "runtime.blood"
    hooks = [
        ("scene: Scene = Scene {}", "scene: Scene = Scene {}\n    world_status:i32 = 0\n"
         "    world_reset:bool = false\n    world_slot:u64 = 0"),
        # A latched pair of taps in one frame never arms a destructive reset.
        ("app.scene = Scene {}", "world_reset_game(mut app,keys[9]!=0 && (edge & 4)==0)"),
    ]
    if native:
        # Keep the exported browser ABI free of filesystem dependencies.
        shutil.copyfile(HOST / "worldsave.h", folder / "worldsave.h")
        with (folder / "host.c").open("a", encoding="utf-8") as host:
            host.write('\n#include "worldsave.h"\n')
        sync = sync.replace("needs { WorldStore }", "needs { WorldStore, std.sys.Fs }")
        entry = folder / "desktop.blood"
        entry.write_text(substitute(entry.read_text(encoding="utf-8"), [
            ("provide { Host }", "provide { Host, WorldStore, std.sys.Host }"),
            ("let last = Host.now()", "world_begin(mut game)\n        let last = Host.now()"),
            ("if result != 0 || capture", "if result>=0 { world_flush(mut game,result==1) }\n"
             "            if result != 0 || capture"),
        ]), encoding="utf-8")
    else:
        call = "draw_frame(mut app,dt,snapshot)"
        hooks.extend([
            ("{ " + call + " }", f"""{{
        provide {{ WorldStore }} {{ world_begin(mut app) }}
        let result = {call}
        if result==0 {{ provide {{ WorldStore }} {{ world_flush(mut app,false) }} }}
        result
    }}"""),
            ("pub fn finish(mut app: Runtime) needs { Host } {",
             "pub fn finish(mut app: Runtime) needs { Host, WorldStore } {\n"
             "    world_flush(mut app,true)"),
        ])
    (folder / "world-sync.blood").write_text(sync, encoding="utf-8")
    runtime.write_text(substitute(runtime.read_text(encoding="utf-8"), hooks), encoding="utf-8")


def network_stage(folder, native, squad):
    runtime = folder / "runtime.blood"
    runtime.write_text(substitute(runtime.read_text(encoding="utf-8"), [
        ("provide { Host, std.tasks.PoolTasks } { draw_frame", "provide { Host, NetDevice, std.tasks.PoolTasks } { draw_frame"),
        ("snapshot: i32) -> i32 needs { Host, std.tasks.Tasks }", "snapshot: i32) -> i32 needs { Host, NetDevice, std.tasks.Tasks }"),
        ("// NETPLAY_READ", "if app.profile.replay == 0 { network_read(mut app,mut keys) }"),
        ("// NETPLAY_WRITE", "if app.profile.replay == 0 && sample.steps > 0 { network_write(mut app.scene.link) }"),
    ]), encoding="utf-8")
    if native:
        shutil.copyfile(HOST / "netplay.h", folder / "netplay.h")
        host = folder / "host.c"
        profile = "#define ROINA_SQUAD 1\n" if squad else ""
        host.write_text(profile + "#define ROINA_NETWORK 1\n" + host.read_text(encoding="utf-8"), encoding="utf-8")
        manifest = folder / "package.blood"
        spec = manifest.read_text(encoding="utf-8")
        before, sep, windows = spec.partition("windows: Link")
        if not sep:
            raise SystemExit("Missing Windows linker settings")
        windows = substitute(windows, [('libs: ["SDL2"]', 'libs: ["SDL2","ws2_32"]')])
        manifest.write_text(before + sep + windows, encoding="utf-8")


def network_html(page, squad):
    config = "const squadMode = " + ("true" if squad else "false") + ";\n"
    return substitute(page, [
        ("// NETPLAY_DEVICE", config + (HOST / "netplay.js").read_text(encoding="utf-8")),
        ("env: host.imports", "env: { ...host.imports, ...netDevice.imports }"),
        ("// NETPLAY_CLOSE", "netDevice.close();"),
        ("// NETPLAY_START", "if (!replay) netDevice.start();"),
        ("// NETPLAY_INSPECT", "net: (i) => wasm.roina_net_inspect(state, i),"),
    ])


def stage(folder, name, target):
    config, files = source_set(name)
    try:
        model = model_options(config)
        if config.get("tree_stream") and "tree_model" not in config:
            raise ValueError("tree_stream requires tree_model")
        if "tree_model" in config:
            import mesh_hierarchy
            obj = SRC / "samples" / sample_name(name) / config["tree_model"]
            data = mesh_hierarchy.cook(model_bytes(obj), config.get("tree_limit", 128),
                                       stream=config.get("tree_stream", False))
            if config.get("tree_stream"):
                data, payload = mesh_hierarchy.split_packets(data)
                budget = config.get("tree_cache_bytes", 0)
                minimum = re.search(rb"fn tree_min_bytes\(\) -> i32 \{ (\d+) \}", data)
                if minimum is None:
                    raise ValueError("Missing tree root byte count")
                if 0 < budget < int(minimum[1]):
                    raise ValueError(f"tree_cache_bytes must cover the roots ({int(minimum[1])} bytes)")
                data += f"\npriv const TREE_CACHE_BYTES: i32 = {budget}\n".encode()
                (folder / "model.rtree").write_bytes(payload)
            (folder / "imported.blood").write_bytes(data)
        if "walk_model" in config:
            obj = SRC / "samples" / sample_name(name) / config["walk_model"]
            (folder / "walk-model.blood").write_bytes(cook_walk_model(model_bytes(obj)))
        if "simlod" in config["modules"]:
            (folder / "simulation-config.blood").write_text(
                "namespace roina\n"
                f"priv const FULL_SIMULATION: bool = {str(name == 'crossing-full').lower()}\n", encoding="utf-8")
        if "hiz" in config["modules"]:
            (folder / "depth-config.blood").write_text(
                "namespace roina\n"
                f"priv const QUARRY_HIZ: bool = {str(name not in ('quarry-hiz-control', 'quarry-many-control')).lower()}\n"
                f"priv const QUARRY_MANY: bool = {str(name in QUARRY_MANY).lower()}\n"
                f"priv const PATROL_HIZ: bool = {str(name != 'patrol-control').lower()}\n", encoding="utf-8")
        if "world_seed" in config:
            budget = 600 if name == "frontier-adaptive" else 0
            persistent = str("worldsave" in config["modules"]).lower()
            (folder / "world-config.blood").write_text(
                f"namespace roina\npriv const WORLD_SEED: u64 = {config['world_seed']}u64\n"
                f"priv const WORLD_OWNER_US: i32 = {budget}\n"
                f"priv const WORLD_PERSISTENT: bool = {persistent}\n", encoding="utf-8")
        import bloodlathe
        lathe = bloodlathe.filename(config)
        if lathe:
            data = bloodlathe.read(SRC / "samples" / sample_name(name) / lathe)
            (folder / "actor.blood").write_bytes(bloodlathe.source(data, config.get("clip")))
        if model:
            backend = "cpu"
            if supports_webgpu(config):
                backend = "compute" if target == "native" else "webgpu"
                files.extend(sorted((SRC / "modules/meshasset/gpu").glob("*.blood")))
            files.extend(sorted((SRC / "modules/meshasset" / backend).glob("*.blood")))
            filename, limit = model
            data = model_bytes(SRC / "samples" / sample_name(name) / filename)
            cooked = cook_model(data, limit)
            if "meshpages" in config["modules"]:
                files.append(SRC / "modules/meshpages" / backend / "payload.blood")
                if target == "native":
                    # Exact bytes emitted by Blood. The executable only references
                    # the coarse data, bounds, range directory and checksums.
                    payload = re.search(rb'fn index_data\(\) -> str \{ "([A-Za-z0-9+/=]+)"', cooked)
                    if not payload:
                        raise ValueError("Missing full-resolution mesh stream")
                    (folder / "model.rgeo").write_bytes(base64.b64decode(payload[1], validate=True))
            (folder / "cooked-model.blood").write_bytes(cooked)
    except ValueError as exc:
        raise SystemExit(f"{name}: {exc}") from exc
    native = target == "native"
    if "citysave" in config["modules"]:
        files.append(SRC / "modules/citysave/device" / ("native.blood" if native else "html.blood"))
        key = f"roina-city-v1-{name}-{config['world_seed']}.bin"
        (folder / "city-file.blood").write_text(
            'namespace roina\npriv fn city_file() -> str { "' + key + '" }\n', encoding="utf-8")
    if native:
        files += [HOST / "host.c", HOST / "desktop.blood"]
        vendor = SRC / "vendor"
        if vendor.exists():
            shutil.copytree(vendor, folder / "vendor")
        else:
            include = Path("/usr/include/SDL2")
            if not include.is_dir():
                raise SystemExit("Install libsdl2-dev or use native/windows.ps1")
            shutil.copytree(include, folder / "vendor/include")
            (folder / "vendor/lib").mkdir()
    manifest = HOST / ("desktop.manifest" if native else "browser.manifest")
    shutil.copyfile(manifest, folder / "package.blood")
    for path in files:
        dest = folder / path.name
        if dest.exists():
            raise SystemExit(f"Conflicting source file {path.name}")
        if path == HOST / "host.c" and "streaming" in config["modules"]:
            dest.write_text("#define ROINA_STREAM_WORKERS 1\n" + path.read_text(encoding="utf-8"), encoding="utf-8")
        elif path.parent.parent == ROOT / "engine":
            # 0.0.28 disallows calling a foreign ABI export from regular functions.
            # Remove only its host annotation, after verifying the original bytes.
            text = path.read_text(encoding="utf-8")
            dest.write_text(re.sub(r'^@export\("roina_[a-z_]+"\)$', '', text, flags=re.M), encoding="utf-8")
        else:
            shutil.copyfile(path, dest)
    if {"netplay", "squad"}.intersection(config["modules"]):
        network_stage(folder, native, "squad" in config["modules"])
    if native and config.get("tree_stream"):
        shutil.copyfile(HOST / "tree.h", folder / "tree.h")
        host = folder / "host.c"
        source = substitute(host.read_text(encoding="utf-8"), [
            ("void roina_close(void) {", "static void tree_close(void);\nvoid roina_close(void) {\n    tree_close();"),
        ])
        host.write_text(source + '\n#include "tree.h"\n', encoding="utf-8")
    if "citysave" in config["modules"]:
        city_storage_stage(folder, native)
    if "worldsave" in config["modules"]:
        world_storage_stage(folder, name, config, native)
    if native and "shadowmap" in config["modules"]:
        shutil.copyfile(HOST / "shadow.h", folder / "shadow.h")
        host = folder / "host.c"
        host.write_text("#define ROINA_SHADOW 1\n" + host.read_text(encoding="utf-8"), encoding="utf-8")
    if native and model and supports_webgpu(config):
        shutil.copyfile(HOST / "mesh-compute.h", folder / "mesh-compute.h")
        host = folder / "host.c"
        host.write_text("#define ROINA_COMPUTE 1\n" + host.read_text(encoding="utf-8"), encoding="utf-8")
    if name in RIDGE:
        (folder / "ridge-mode.blood").write_text(
            f"namespace roina\n\npriv const RIDGE_MODE: i32 = {RIDGE[name]}\n", encoding="utf-8")
    if name in ATLAS and "clusterlod" in config["modules"]:
        patterns, pages = cook_grid(folder if RIDGE.get(name) else None)
        (folder / "atlas-patterns.blood").write_bytes(patterns)
        if "clusterpages" in config["modules"]:
            if len(pages) != 32 * 12288:
                raise SystemExit("Invalid Atlas geometry pack")
            (folder / "atlas.rgeo").write_bytes(pages)
            if native:
                host = folder / "host.c"
                host.write_text("#define ROINA_GEO 1\n" + host.read_text(encoding="utf-8"), encoding="utf-8")
    if "vtlive" in config["modules"]:
        if config.get("texture") != "atlas" or "svt" not in config["modules"]:
            raise SystemExit("Select the svt module and the atlas texture profile for vtlive")
        if native:
            shutil.copyfile(HOST / "vt.h", folder / "vt.h")
            host = folder / "host.c"
            host.write_text("#define ROINA_VT 1\n" + host.read_text(encoding="utf-8"), encoding="utf-8")
    return config


def cook_grid(ridge=None):
    """Generate matching topology, node bounds and grouped leaf index pages."""
    return cook("atlas-grid.blood", "clustergrid", "atlas-patterns.blood", "atlas.rgeo", ridge)


def cook_atlas():
    pack = cook("atlas-cook.blood", "svt", "atlas.rsvt")
    if len(pack) != 36 + 171 * 69696 or not pack.startswith(b"RSVT"):
        raise SystemExit("Invalid Atlas pack")
    return pack


def cook(entry, module, output, secondary=None, ridge=None):
    """Run the pinned Blood cooker in isolation. Only its output ships."""
    with tempfile.TemporaryDirectory(prefix="roina-cook-") as directory:
        folder = Path(directory)
        for file in [ROOT / "tools" / entry, SRC / "samples/atlas/terrain.blood",
                     *(SRC / "modules" / module).glob("*.blood")]:
            shutil.copyfile(file, folder / file.name)
        (folder / "package.blood").write_text(
            f'Package {{ name: "roina", version: "0.1.0", toolchain: "{VERSION}" }}\n', encoding="utf-8")
        exe = folder / ("cook.exe" if os.name == "nt" else "cook")
        subprocess.run(["blood", "build", "roina.main", "--release", "-o", str(exe)],
                       cwd=folder, check=True, stdout=sys.stderr)
        subprocess.run([str(exe)], cwd=folder, check=True)
        if ridge is not None:
            shutil.copyfile(folder / "atlas-sections.blood", ridge / "atlas-sections.blood")
        result = (folder / output).read_bytes()
        return (result, (folder / secondary).read_bytes()) if secondary else result


def web_host(pack, pages=None, webgpu=False, tree=None, shadowmap=False):
    source = (HOST / "web.js").read_text(encoding="utf-8")
    if shadowmap:
        source = substitute(source, [
            ("// SHADOW_DEVICE", (HOST / "shadow.js").read_text(encoding="utf-8")),
            ("// SHADOW_IMPORTS", "...shadowImports,"),
            ("// SHADOW_RELEASE", "shadowClose();"),
        ])
    if webgpu:
        marker = "// MESH_DEVICE"
        if source.count(marker) != 1:
            raise SystemExit("Missing WebGPU adapter hook")
        source = source.replace(marker, (HOST / "mesh-gpu.js").read_text(encoding="utf-8"))
    if tree is not None:
        if pack is not None or webgpu or source.count("// VT_RELEASE") != 2:
            raise SystemExit("Tree streaming requires an exclusive device")
        encoded = base64.b64encode(tree).decode("ascii")
        device = (HOST / "tree.js").read_text(encoding="utf-8")
        return substitute(source, [
            ("// VT_DEVICE", f'const treeEncoded = "{encoded}";\n' + device),
            ("// VT_IMPORTS", "...treeImports,"),
        ]).replace("// VT_RELEASE", "treeClose();")
    if pack is None:
        return source
    encoded = base64.b64encode(pack).decode("ascii")
    device = (HOST / "vt.js").read_text(encoding="utf-8")
    if pages is not None:
        device = 'const geoEncoded = "' + base64.b64encode(pages).decode("ascii") + '";\n' + device
    for marker, count, value in (("// VT_DEVICE", 1, f'const vtEncoded = "{encoded}";\n' + device),
                                 ("// VT_IMPORTS", 1, "...vtImports,"),
                                 ("// VT_RELEASE", 2, "vtClose();")):
        if source.count(marker) != count:
            raise SystemExit(f"Unexpected VT hook count for {marker}")
        source = source.replace(marker, value)
    return source


def build(name, target, test, pack=None):
    with tempfile.TemporaryDirectory(prefix="roina-") as directory:
        folder = Path(directory)
        vulkan = target == "vulkan"
        if vulkan:
            if (SRC / "samples" / (name+"-vulkan")).exists():
                raise SystemExit("Vulkan output collides with an existing sample")
            target = "native"
        config = stage(folder, name, target)
        if vulkan:
            import blood_vulkan
            blood_vulkan.stage(folder, config["modules"])
        def blood(*args):
            subprocess.run(["blood", *args], cwd=folder, check=True)
        if test:
            blood("check")
            blood("lint")
            blood("test", "--engine", "native", "--release")
            return
        if "vtlive" in config["modules"] and pack is None:
            pack = cook_atlas()
        pages = (folder / "atlas.rgeo").read_bytes() if name in ATLAS and "clusterpages" in config["modules"] else None
        licenses = {"Bloodlathe": {"bloodlathe"}, "GameDev-AI": {"fresnel", "vortex", "dissolve"},
                    "wobble-fx": {"wobble"}, "symplect3d": {"symplect"}}
        notices = {key: SRC / f"notices/{key}.txt" for key, sources in licenses.items()
                   if sources.intersection(config["modules"])}
        if target == "native":
            dest = ROOT / "dist-native" / (name+"-vulkan" if vulkan else name)
            dest.mkdir(exist_ok=True, parents=True)
            out = dest / ("Roina.exe" if os.name == "nt" else "Roina")
            blood("build", "roina.main", "--release", "-o", str(out))
            shutil.copyfile(NOTICE, dest / "LICENSE-Blood.txt")
            for key in licenses:
                path = dest / f"LICENSE-{key}.txt"
                if key in notices:
                    shutil.copyfile(notices[key], path)
                else:
                    path.unlink(missing_ok=True)
            if "meshpages" in config["modules"]:
                shutil.copyfile(folder / "model.rgeo", dest / "model.rgeo")
            else:
                (dest / "model.rgeo").unlink(missing_ok=True)
            if config.get("tree_stream"):
                shutil.copyfile(folder / "model.rtree", dest / "model.rtree")
            else:
                (dest / "model.rtree").unlink(missing_ok=True)
            if pack is not None:
                (dest / "atlas.rsvt").write_bytes(pack)
            if pages is not None:
                (dest / "atlas.rgeo").write_bytes(pages)
            elif name == "atlas":
                (dest / "atlas.rgeo").unlink(missing_ok=True)
        else:
            out = ROOT / "dist-web" / (name + ".html")
            out.parent.mkdir(exist_ok=True)
            wasm = folder / "program.wasm"
            blood("build", "roina", "--emit", "cdylib", "--target", "wasm32-unknown",
                  "--release", "-o", str(wasm))
            page = (HOST / "index.html").read_text(encoding="utf-8")
            if {"netplay", "squad"}.intersection(config["modules"]):
                page = network_html(page, "squad" in config["modules"])
            if {"worldsave", "citysave"}.intersection(config["modules"]):
                storage = "worldsave.js" if "worldsave" in config["modules"] else "city.js"
                init = "host = createHost(freshCanvas(), receive, freshCanvas);"
                page = substitute(page, [(init, init + "\n" + (HOST / storage).read_text(encoding="utf-8"))])
            if config.get("frontier_outposts") and "worldsave" in config["modules"]:
                page = substitute(page, [
                    ("R restarts.", "R returns home. Hold C and press R to replace the save."),
                    ('aria-label="Reset (R)"', 'aria-label="Return home (R)"'),
                ])
            for key, path in notices.items():
                notice = html.escape(path.read_text(encoding="utf-8"))
                marker = "{{NOTICE}}</details>"
                if page.count(marker) != 1:
                    raise SystemExit("Missing license panel")
                page = page.replace(marker, marker + f"\n        <details><summary>{key} license</summary>"
                                    + notice + "</details>")
            for key, value in {
                "TITLE": html.escape(config["title"]),
                "NOTICE": html.escape(NOTICE.read_text(encoding="utf-8")),
                "HOST": web_host(pack, pages, supports_webgpu(config),
                                 (folder / "model.rtree").read_bytes() if config.get("tree_stream") else None,
                                 shadowmap="shadowmap" in config["modules"]),
                "WASM": base64.b64encode(wasm.read_bytes()).decode("ascii"),
            }.items():
                token = "{{" + key + "}}"
                if token not in page:
                    raise SystemExit(f"Missing HTML field {token}")
                page = page.replace(token, value)
            out.write_text(page, encoding="utf-8", newline="\n")
        print(hashlib.sha256(out.read_bytes()).hexdigest(), out.name)
        return pack


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("action", choices=["build", "test"])
    parser.add_argument("game", help="folder under native/samples")
    parser.add_argument("target", choices=["native", "html", "both", "vulkan"], nargs="?", default="both")
    args = parser.parse_args()
    version = subprocess.check_output(["blood", "--version"], text=True).split()
    if version[:2] != ["blood", VERSION]:
        raise SystemExit(f"Use Blood {VERSION}")
    os.environ.setdefault("BLOOD_CPU", "generic")
    if args.action == "test":
        build(args.game, "native", True)
    else:
        pack = None
        for target in (["native", "html"] if args.target == "both" else [args.target]):
            pack = build(args.game, target, False, pack)
