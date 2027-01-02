"""Opt-in Linux PBR export. Compile the selected Blood shader source to SPIR-V."""
from pathlib import Path
import shutil
import struct
import subprocess
import sys
import tempfile

PLATFORM = Path(__file__).resolve().parents[1] / "native/platform/vulkan"


def once(source, old, new):
    if source.count(old) != 1:
        raise ValueError(f"Vulkan shader contract changed at {old!r}")
    return source.replace(old, new)


def shader(source, stage):
    source = once(source, "#version 330 core", "#version 450")
    source = once(source, "layout(std140) uniform Frame", "layout(std140,binding=0) uniform Frame")
    if "uniform Lighting" in source:
        source = once(source, "layout(std140) uniform Lighting", "layout(std140,binding=1) uniform Lighting")
    if stage == "vert":
        source = once(source, "uniform mat4 model;", "layout(push_constant) uniform Object { mat4 model; };")
        # Vulkan has downward screen Y and already expects Roina's [0,1] depth.
        source = once(source, "position.xy,-1.0,1.0", "position.x,-position.y,0.0,1.0")
        source = once(source, "p.xy, slot == -1 ? p.w : 2.0*p.z-p.w", "p.x,-p.y, slot == -1 ? p.w : p.z")
    else:
        source = once(source, "out vec4 fragment;", "layout(location=0) out vec4 fragment;")
    direction = "out" if stage == "vert" else "in"
    for index, field in enumerate(["vec3 world", "vec3 axis", "vec3 pigment", "int slot"]):
        declaration = ("flat " if index == 3 else "") + direction + " " + field + ";"
        source = once(source, declaration, f"layout(location={index}) " + declaration)
    return source


def stage(folder, modules):
    if sys.platform != "linux" or not shutil.which("glslangValidator"):
        raise SystemExit("Vulkan requires Linux, libvulkan-dev, glslang-tools and the regular native tools")
    unsupported = {"meshasset", "clusterpages", "vtlive", "shadowmap", "meshtree", "meshpages"}
    if "pbr" not in modules or unsupported.intersection(modules):
        raise SystemExit("Vulkan currently supports standard PBR triangles and analytical lighting")
    with tempfile.TemporaryDirectory(prefix="roina-spirv-") as directory:
        path = Path(directory)
        (path / "package.blood").write_text('Package {name:"roina",version:"0.1.0",toolchain:"0.0.28"}\n')
        material = ["analytic.blood", "sun.blood"] if "lighting" in modules else ["palette.blood"]
        for src in [folder / "pbr.blood", *(folder / file for file in material), PLATFORM / "export.blood"]:
            shutil.copyfile(src, path / src.name)
        subprocess.run(["blood", "build", "roina.main", "-o", "export"], cwd=path, check=True)
        pair = subprocess.check_output([path / "export"], cwd=path, text=True).split("\n// ROINA_STAGE\n")
        if len(pair) != 2:
            raise ValueError("Missing PBR stage")
        with (folder / "spirv.h").open("w") as header:
            for name, body in zip(["vert", "frag"], pair):
                src = path / ("shader." + name)
                src.write_text(shader(body, name))
                subprocess.run(["glslangValidator", "-V", src, "-o", "stage.spv"], cwd=path, check=True)
                words = struct.iter_unpack("<I", (path / "stage.spv").read_bytes())
                header.write(f"static const uint32_t {name}[] = {{\n")
                for i, (word,) in enumerate(words):
                    header.write(f"0x{word:08x}," + ("\n" if i % 8 == 7 else ""))
                header.write("\n};\n")
    shutil.copyfile(PLATFORM / "device.h", folder / "device.h")
    host = folder / "host.c"
    host.write_text("#define ROINA_VULKAN 1\n" + host.read_text())
    manifest = folder / "package.blood"
    manifest.write_text(manifest.read_text().replace('libs: ["SDL2"]', 'libs: ["SDL2","vulkan"]', 1))
