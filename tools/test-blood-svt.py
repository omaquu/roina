"""Check the optional Blood modules and exercise real desktop and Wasm exports."""
import os
from pathlib import Path
import shutil
import subprocess
import tempfile

import blood

MODULES = blood.SRC / "modules"
TOOLS = blood.ROOT / "tools"
OUTPUT = blood.ROOT / "checks" / "svt.wasm"


def run(folder, *args, lanes=4):
    subprocess.run(args, cwd=folder, env=dict(os.environ, BLOOD_THREADS=str(lanes)), check=True)


def package(folder, name, extra=""):
    (folder / "package.blood").write_text(
        f'Package {{ name: "{name}", version: "0.1.0", toolchain: "{blood.VERSION}"\n'
        + extra + "\n}\n", encoding="utf-8")


def check_modules(folder):
    package(folder, "svt")
    for module in ("svt", "visibility", "world", "clusterlod", "clustergrid", "clusterpages", "occlusion"):
        for path in (MODULES / module).rglob("*.blood"):
            shutil.copyfile(path, folder / path.name)
    shutil.copyfile(blood.SRC / "engine/frame.blood", folder / "frame.blood")
    run(folder, "blood", "check")
    run(folder, "blood", "lint")
    tests = ["blood", "test", "--engine", "native", "--release"]
    for lanes in (1, 4):
        run(folder, *tests, lanes=lanes)
    run(folder, *tests, "--seeds", "0:32")
    run(folder, *tests, "--guard")
    if os.environ.get("ROINA_SVT_ASAN") == "1":
        run(folder, *tests, "--asan")


def sparse_io(folder):
    package(folder, "svt")
    for path in (MODULES / "svt").glob("*.blood"):
        shutil.copyfile(path, folder / path.name)
    shutil.copyfile(TOOLS / "qa-blood-svt-io.blood", folder / "sparse.blood")
    with (folder / "image.rgba").open("wb") as file:
        file.seek(131072**2 * 4 - 4)
        file.write(bytes([23, 17, 31, 255]))
    run(folder, "blood", "build", "svt.main", "--release", "-o", "sparse")
    run(folder, "./sparse")


def gpu(folder):
    for name in ("layout", "cache", "io", "feedback", "shaders"):
        shutil.copyfile(MODULES / "svt" / f"{name}.blood", folder / f"{name}.blood")
    shutil.copyfile(TOOLS / "qa-blood-svt.blood", folder / "fixture.blood")
    package(folder, "svt", 'ffi: Ffi { symbols: ["roina_*"] }')
    run(folder, "blood", "check")
    run(folder, "blood", "lint")
    OUTPUT.parent.mkdir(exist_ok=True)
    run(folder, "blood", "build", "svt", "--emit", "cdylib", "--target", "wasm32-unknown",
        "--release", "-o", str(OUTPUT))
    if (blood.SRC / "vendor").exists():
        shutil.copytree(blood.SRC / "vendor", folder / "vendor")
    else:
        shutil.copytree("/usr/include/SDL2", folder / "vendor/include")
        (folder / "vendor/lib").mkdir()
    shutil.copyfile(blood.HOST / "host.c", folder / "host.c")
    for name in ("qa-blood-svt-gl.blood", "qa-blood-svt-gl.c"):
        shutil.copyfile(TOOLS / name, folder / name)
    package(folder, "svt", """
    entry: "svt.main"
    ffi: Ffi {
        symbols: ["roina_*"]
        linux: Link { c_sources: ["qa-blood-svt-gl.c"], include_dirs: ["vendor/include"],
                      lib_dirs: ["vendor/lib"], libs: ["SDL2"] }
    }""")
    run(folder, "blood", "build", "svt.main", "--release", "-o", "gl-test")
    run(folder, "./gl-test")


if __name__ == "__main__":
    for suite in (sparse_io, check_modules, gpu):
        with tempfile.TemporaryDirectory(prefix="roina-svt-") as directory:
            suite(Path(directory))
