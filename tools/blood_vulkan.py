"""Opt-in desktop PBR export. Compile the selected Blood shader source to SPIR-V."""
import os
from pathlib import Path
import re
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


# Keep the original 32-float SunMap packet. A std140 vec2 array would
# introduce an eight-byte gap after every coat entry, so pair them in vec4s.
SUN = """layout(std140,binding=2) uniform SunMap {
    mat4 sunClip;
    vec4 shadow;
    vec4 coatPairs[3];
};"""
MODEL = "layout(push_constant) uniform Object { mat4 model; };"


def sun_shader(source):
    source = once(source, "uniform sampler2D sunDepth;", "layout(binding=3) uniform sampler2D sunDepth;")
    source = once(source, "uniform mat4 sunClip;", SUN)
    source = once(source, "uniform vec4 shadow;", "")
    source = once(source, "uniform vec2 coats[6];", """vec2 getCoat(int i) {
        vec4 pair = coatPairs[i / 2];
        return (i & 1) == 0 ? pair.xy : pair.zw;
    }""")
    if source.count("coats[slot]") != 2:
        raise ValueError("Unexpected clear coat interface")
    return source.replace("coats[slot]", "getCoat(slot)")


def depth_stages(folder):
    # The depth shaders are the two literal arguments supplied by Blood to
    # shadow_open. Fail the build on a changed contract instead of guessing.
    source = (folder / "sunmap.blood").read_text(encoding="utf-8")
    found = re.findall(r'Host\.shadow_open\(edge,r#"(.*?)"#,r#"(.*?)"#\)', source, re.S)
    if len(found) != 1:
        raise ValueError("Missing or ambiguous directional depth shaders")
    vertex, fragment = found[0]
    vertex = once(vertex, "uniform mat4 sunClip;", SUN)
    vertex = once(vertex, "uniform mat4 model;", MODEL)
    # Both the writer and texelFetch index the image from row 0. Keep Y
    # unchanged. Only the screen-facing colour pass flips the Y coordinate.
    vertex = once(vertex, "gl_Position=sunClip*(model*vec4(position,1.0));",
                  "vec4 p=sunClip*(model*vec4(position,1.0)); gl_Position=vec4(p.xy,0.5*(p.z+p.w),p.w);")
    return [("sun_vert", "vert", once(vertex, "#version 330 core", "#version 450")),
            ("sun_frag", "frag", once(fragment, "#version 330 core", "#version 450"))]


def shader(source, stage):
    source = once(source, "#version 330 core", "#version 450")
    source = once(source, "layout(std140) uniform Frame", "layout(std140,binding=0) uniform Frame")
    if "uniform Lighting" in source:
        source = once(source, "layout(std140) uniform Lighting", "layout(std140,binding=1) uniform Lighting")
    if "uniform sampler2D sunDepth;" in source:
        source = sun_shader(source)
    if stage == "vert":
        source = once(source, "uniform mat4 model;", MODEL)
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


def link_loader(source, windows):
    # Edit one platform only. Squad has already added Winsock on Windows.
    linux, marker, win = source.partition("windows: Link")
    if not marker:
        raise ValueError("Missing Windows linker settings")
    if windows:
        win = once(win, 'libs: ["SDL2"', 'libs: ["SDL2","vulkan-1"')
    else:
        linux = once(linux, 'libs: ["SDL2"]', 'libs: ["SDL2","vulkan"]')
    return linux + marker + win


def compiler(folder):
    if sys.platform == "win32":
        if not os.environ.get("VULKAN_SDK"):
            raise SystemExit("Use roina.cmd build <game> vulkan to provision the Windows build tools")
        sdk = Path(os.environ["VULKAN_SDK"])
        vendor = folder / "vendor"
        # Stage headers and the import library beside SDL in this temporary
        # build only. A regular native package never acquires the dependency.
        for name in ("vulkan", "vk_video"):
            shutil.copytree(sdk / "include" / name, vendor / "include" / name,
                            dirs_exist_ok=True, ignore=shutil.ignore_patterns("*.hpp", "*.cppm"))
        shutil.copyfile(sdk / "Lib/vulkan-1.lib", vendor / "lib/vulkan-1.lib")
        for name in ("glslang.exe", "glslangValidator.exe"):
            exe = sdk / "Bin" / name
            if exe.is_file():
                return exe
        raise SystemExit("Windows glslang compiler missing from VULKAN_SDK/Bin")
    if sys.platform == "linux":
        exe = shutil.which("glslangValidator") or shutil.which("glslang")
        if exe:
            return exe
    raise SystemExit("Use Windows x64 or Linux with libvulkan-dev, glslang-tools and the native tools")


def stage(folder, modules):
    shadows = "shadowmap" in modules
    unsupported = {"meshasset", "clusterpages", "vtlive", "meshtree", "meshpages"}
    if "pbr" not in modules or unsupported.intersection(modules):
        raise SystemExit("Vulkan currently supports standard PBR triangles, analytic lights and directional shadow maps")
    glslang = compiler(folder)
    with tempfile.TemporaryDirectory(prefix="roina-spirv-") as directory:
        path = Path(directory)
        (path / "package.blood").write_text('Package {name:"roina",version:"0.1.0",toolchain:"0.0.28"}\n')
        sun = "filtered.blood" if shadows else "sun.blood"
        material = ["analytic.blood", sun] if "lighting" in modules else ["palette.blood"]
        for src in [folder / "pbr.blood", *(folder / file for file in material), PLATFORM / "export.blood"]:
            shutil.copyfile(src, path / src.name)
        export = path / ("export.exe" if sys.platform == "win32" else "export")
        subprocess.run(["blood", "build", "roina.main", "-o", export], cwd=path, check=True)
        pair = subprocess.check_output([export], cwd=path, encoding="utf-8").split("\n// ROINA_STAGE\n")
        if len(pair) != 2:
            raise ValueError("Missing PBR stage")
        stages = [(name, name, shader(body, name)) for name, body in zip(["vert", "frag"], pair)]
        if shadows:
            stages.extend(depth_stages(folder))
            shutil.copyfile(PLATFORM / "sun.h", folder / "sun.h")
        with (folder / "spirv.h").open("w") as header:
            for name, kind, body in stages:
                src = path / (name + "." + kind)
                src.write_text(body, encoding="utf-8")
                subprocess.run([glslang, "-V", src, "-o", "stage.spv"], cwd=path, check=True)
                words = struct.iter_unpack("<I", (path / "stage.spv").read_bytes())
                header.write(f"static const uint32_t {name}[] = {{\n")
                for i, (word,) in enumerate(words):
                    header.write(f"0x{word:08x}," + ("\n" if i % 8 == 7 else ""))
                header.write("\n};\n")
    shutil.copyfile(PLATFORM / "device.h", folder / "device.h")
    host = folder / "host.c"
    host.write_text("#define ROINA_VULKAN 1\n" + host.read_text(encoding="utf-8"), encoding="utf-8")
    manifest = folder / "package.blood"
    spec = link_loader(manifest.read_text(encoding="utf-8"), sys.platform == "win32")
    manifest.write_text(spec, encoding="utf-8")
