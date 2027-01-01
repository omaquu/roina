"""Offline GLB transport for Bloodlathe. The runtime has no JSON or file I/O."""
import base64
import json
import math
import re
import struct
import zlib

LIMIT = 32 * 1024 * 1024
IDENTITY = tuple(int(i % 5 == 0) for i in range(16))
FORMATS = {5121: "B", 5123: "H", 5125: "I", 5126: "f"}


def require(ok, message):
    if not ok:
        raise ValueError(f"Bloodlathe: {message}")


def index(seq, n):
    require(type(n) is int and 0 <= n < len(seq), "index outside array")
    return seq[n]


def vector(row, length, lo=-100000, hi=100000):
    require(len(row) == length and all(type(v) in (float, int) and lo <= v <= hi for v in row),
            "invalid vector or non-finite value")
    return tuple(row)


def unit(row):
    n = math.sqrt(sum(x*x for x in row))
    require(n > 1e-8, "zero rotation or normal")
    return tuple(x/n for x in row)


def read(path):
    require(not path.is_symlink() and path.is_file() and path.stat().st_size <= LIMIT, "expected local GLB ≤32 MiB")
    data = path.read_bytes()
    if path.name.endswith(".glb.b64"):
        data = base64.b64decode(b"".join(data.split()), validate=True)
    return data


def filename(config):
    name = config.get("lathe")
    if "bloodlathe" not in config["modules"]:
        require("lathe" not in config, "select the bloodlathe module")
        return None
    require(isinstance(name, str) and re.fullmatch(r"[A-Za-z0-9_-]+\.glb(?:\.b64)?", name),
            "lathe must name a GLB in the game folder")
    return name


def chunks(data):
    require(28 <= len(data) <= LIMIT, "invalid file length")
    magic, version, length, n, tag = struct.unpack_from("<4sIII4s", data)
    require((magic, version, length, tag) == (b"glTF", 2, len(data), b"JSON")
            and n % 4 == 0 and n <= min(len(data)-28, 4*1024*1024), "invalid GLB 2.0 header")
    size, tag = struct.unpack_from("<I4s", data, 20+n)
    require(tag == b"BIN\0" and size % 4 == 0 and 28+n+size == length, "invalid binary chunk")
    doc = json.loads(data[20:20+n].decode("utf8"))
    require(doc["asset"]["version"] == "2.0" and not doc.get("extensionsRequired"), "unsupported glTF extension or version")
    buf, = doc["buffers"]
    used = buf["byteLength"]
    require(type(used) is int and 0 < used <= size <= used+3 and "uri" not in buf
            and all("uri" not in x for x in doc.get("images", [])), "only embedded data supported")
    return doc, memoryview(data)[28+n:28+n+used]


def png(data):
    """Read embedded, non-interlaced RGB(A)8 base colour only. Bound inflated data."""
    require(data[:8] == b"\x89PNG\r\n\x1a\n", "expected embedded PNG")
    pos, compressed, header = 8, bytearray(), None
    while pos+12 <= len(data):
        size, tag = struct.unpack_from(">I4s", data, pos)
        end = pos+8+size
        require(end+4 <= len(data) and zlib.crc32(data[pos+4:end]) == struct.unpack_from(">I", data, end)[0],
                "bad PNG chunk")
        if tag == b"IHDR":
            require(header is None and pos == 8, "bad PNG header")
            header = struct.unpack(">IIBBBBB", data[pos+8:end])
        elif tag == b"IDAT":
            compressed.extend(data[pos+8:end])
        elif tag == b"IEND":
            break
        pos = end+4
    require(header and tag == b"IEND", "incomplete PNG")
    w, h, depth, kind, a, b, interlace = header
    require(0 < w <= 4096 and 0 < h <= 4096 and depth == 8 and kind in (2, 6)
            and not (a or b or interlace), "expected RGB(A)8 PNG ≤4096")
    channels = 3 if kind == 2 else 4
    stride = w*channels+1
    decoder = zlib.decompressobj()
    raw = bytearray(decoder.decompress(compressed, h*stride+1))
    require(decoder.eof and len(raw) == stride*h, "bad PNG payload")
    for start in range(0, len(raw), stride):
        f = raw[start]
        require(f <= 4, "bad PNG filter")
        if not f:
            continue
        for i in range(start+1, start+stride):
            left = raw[i-channels] if i > start+channels else 0
            above = raw[i-stride] if start else 0
            if f == 4:
                corner = raw[i-stride-channels] if start and i > start+channels else 0
                p = left+above-corner
                d, e, g = abs(p-left), abs(p-above), abs(p-corner)
                pred = left if d <= e and d <= g else above if e <= g else corner
            else:
                pred = left if f == 1 else above if f == 2 else (left+above)//2
            raw[i] = (raw[i]+pred) & 255

    def sample(uv, wrap=(10497, 10497)):
        def coordinate(v, size, mode):
            if mode == 33071:
                u = max(0, min(1, v))
            elif mode == 33648:
                u = 1-abs(v % 2-1)
            else:
                u = v % 1
            return min(size-1, int(u*size))
        x, y = (coordinate(v, n, mode) for v, n, mode in zip(uv, (w, h), wrap))
        i = y*stride+1+x*channels
        return tuple(v/12.92 if v <= .04045 else ((v+.055)/1.055)**2.4 for v in
                     (c/255 for c in raw[i:i+3]))
    return sample


class Asset:
    def __init__(self, data):
        self.doc, self.bin = chunks(data)
        self.remaining = 5_000_000
        self.images = {}
        self.pixels = 0

    def view(self, n):
        v = index(self.doc["bufferViews"], n)
        a, b = v.get("byteOffset", 0), v["byteLength"]
        require(v["buffer"] == 0 and type(a) is type(b) is int and 0 <= a and 0 < b <= len(self.bin)-a,
                "invalid buffer view")
        return self.bin[a:a+b], v.get("byteStride")

    def get(self, n, shape, kinds=(5126,), length=None):
        a = index(self.doc["accessors"], n)
        kind, count, off = a["componentType"], a["count"], a.get("byteOffset", 0)
        require("sparse" not in a and a["type"] == shape and kind in kinds, "unsupported accessor")
        width = {"SCALAR":1, "VEC2":2, "VEC3":3, "VEC4":4, "MAT4":16}[shape]
        dtype = struct.Struct("<"+str(width)+FORMATS[kind])
        view, stride = self.view(a["bufferView"])
        stride = dtype.size if stride is None else stride
        require(type(count) is type(stride) is type(off) is int and 0 < count <= 196608 and off >= 0
                and dtype.size <= stride <= 252 and off+stride*(count-1)+dtype.size <= len(view)
                and length in (None, count), "bad accessor span or element count")
        self.remaining -= width*count
        require(self.remaining >= 0, "accessor budget exceeded")
        norm = a.get("normalized", False)
        require(type(norm) is bool and (not norm or (kind in (5121, 5123) and 5126 in kinds))
                and (kind == 5126 or 5126 not in kinds or norm), "bad component normalization")
        result = []
        for i in range(count):
            values = dtype.unpack_from(view, off+i*stride)
            if norm:
                values = tuple(x/(255 if kind == 5121 else 65535) for x in values)
            result.append(vector(values, width) if kind == 5126 else values)
        return result

    def texture(self, spec):
        require(spec.get("texCoord", 0) == 0 and not spec.get("extensions"), "expected TEXCOORD_0")
        texture = index(self.doc["textures"], spec["index"])
        sampler = index(self.doc["samplers"], texture["sampler"]) if "sampler" in texture else {}
        wrap = tuple(sampler.get(key, 10497) for key in ("wrapS", "wrapT"))
        require(all(mode in (10497, 33071, 33648) for mode in wrap), "bad texture wrapping")
        n = texture["source"]
        image = index(self.doc["images"], n)
        if n not in self.images:
            data, _ = self.view(image["bufferView"])
            w, h = struct.unpack_from(">II", data, 16)
            self.pixels += w*h
            require(self.pixels <= 4096**2, "texture budget exceeded")
            self.images[n] = png(data)
        return lambda uv: self.images[n](uv, wrap)

    def hierarchy(self):
        nodes = self.doc["nodes"]
        require(0 < len(nodes) <= 512 and len(self.doc.get("skins", [])) <= 1, "expected ≤512 nodes and one rig")
        parent = {}
        for i, node in enumerate(nodes):
            # Joint decomposition in Blender can round mathematical unit
            # scales by a few float32 ulps. Do not lose genuine scale.
            scale = vector(node.get("scale", [1]*3), 3)
            require("matrix" not in node and all(abs(v-1) <= 2e-6 for v in scale),
                    "bake scale/matrix to rigid TR")
            for child in node.get("children", []):
                index(nodes, child)
                require(child not in parent, "two parents for one node")
                parent[child] = i
        order = [i for i in range(len(nodes)) if i not in parent]
        for i in order:
            order.extend(nodes[i].get("children", []))
        require(len(order) == len(nodes), "cyclic node graph")
        scene = index(self.doc["scenes"], self.doc.get("scene", 0))
        active = set()
        for root in scene["nodes"]:
            index(nodes, root)
            require(root not in parent and root not in active, "expected unique scene roots")
            active.add(root)
        for i in order:
            if i in active:
                active.update(nodes[i].get("children", []))
        self.active = active
        remap = {id_: i for i, id_ in enumerate(order)}
        joints, bind = [], {}
        for skin in self.doc.get("skins", []):
            joints = skin["joints"]
            require(0 < len(joints) <= 256 and len(set(joints)) == len(joints), "invalid joint list")
            if "inverseBindMatrices" in skin:
                bind = dict(zip(joints, self.get(skin["inverseBindMatrices"], "MAT4", length=len(joints))))
            for n in joints:
                index(nodes, n)
        bones = bytearray()
        for i in order:
            node = nodes[i]
            t = vector(node.get("translation", [0]*3), 3)
            q = unit(vector(node.get("rotation", [0, 0, 0, 1]), 4))
            bones.extend(struct.pack("<I23f", remap[parent[i]]+1 if i in parent else 0, *t, *q, *bind.get(i, IDENTITY)))
        return bones, remap, joints

    def geometry(self, remap, joints):
        vertices, elements, palette = bytearray(), bytearray(), []
        for i, node in enumerate(self.doc["nodes"]):
            if i not in self.active or "mesh" not in node:
                continue
            skinned = "skin" in node
            require((skinned and node["skin"] == 0 and joints) or (not skinned and i not in joints),
                    "invalid mesh/skin binding")
            require(not skinned or set(joints) <= self.active, "skin outside selected scene")
            for part in index(self.doc["meshes"], node["mesh"])["primitives"]:
                attr = part["attributes"]
                require(part.get("mode", 4) == 4 and not part.get("targets") and "JOINTS_1" not in attr,
                        "expected triangles and at most four weights")
                mat = index(self.doc["materials"], part["material"]) if "material" in part else {}
                pbr = mat.get("pbrMetallicRoughness", {})
                rgb = vector(pbr.get("baseColorFactor", [1]*4), 4, 0, 1)[:3]
                pair = vector((pbr.get("roughnessFactor", 1), pbr.get("metallicFactor", 1)), 2, 0, 1)
                if pair not in palette:
                    require(len(palette) < 6, "at most six distinct PBR parameter pairs")
                    palette.append(pair)
                slot = palette.index(pair)
                pos = self.get(attr["POSITION"], "VEC3")
                n = len(pos)
                start = len(vertices)//64
                require(start+n <= 65535, "vertex budget exceeded")
                normals = self.get(attr["NORMAL"], "VEC3", length=n)
                if skinned:
                    ids = self.get(attr["JOINTS_0"], "VEC4", (5121, 5123), n)
                    weights = self.get(attr["WEIGHTS_0"], "VEC4", (5121, 5123, 5126), n)
                colors = [rgb]*n
                if "COLOR_0" in attr:
                    shape = index(self.doc["accessors"], attr["COLOR_0"])["type"]
                    require(shape in ("VEC3", "VEC4"), "expected vertex RGB or RGBA")
                    cols = self.get(attr["COLOR_0"], shape, (5121, 5123, 5126), n)
                    colors = [tuple(x*y for x,y in zip(rgb, vector(c, len(c), 0, 1))) for c in cols]
                if "baseColorTexture" in pbr:
                    sample = self.texture(pbr["baseColorTexture"])
                    uv = self.get(attr["TEXCOORD_0"], "VEC2", (5121, 5123, 5126), n)
                    colors = [tuple(x*y for x,y in zip(c, sample(t))) for c,t in zip(colors, uv)]
                for k in range(n):
                    bones = [remap[index(joints, j)] for j in ids[k]] if skinned else [remap[i]]*4
                    w = vector(weights[k], 4, 0, 1) if skinned else (1, 0, 0, 0)
                    total = sum(w)
                    require(total > 1e-6, "unweighted vertex")
                    vertices.extend(struct.pack("<10f4H4f", *pos[k], *unit(normals[k]), *colors[k], slot,
                                                *bones, *(x/total for x in w)))
                order = (self.get(part["indices"], "SCALAR", (5121, 5123, 5125))
                         if "indices" in part else [(k,) for k in range(n)])
                require(len(order)%3 == 0 and len(elements)+2*len(order) <= 6*65536, "triangle budget exceeded")
                for k, in order:
                    require(k < n, "index outside primitive")
                    elements.extend(struct.pack("<H", start+k))
        require(elements, "no triangle meshes")
        return vertices, elements, palette

    def pack(self, clip):
        bones, remap, joints = self.hierarchy()
        vertices, elements, palette = self.geometry(remap, joints)
        moves = self.doc.get("animations", [])
        names = [m.get("name", str(i)) for i, m in enumerate(moves)]
        require(all(isinstance(n, str) and n.isprintable() for n in names)
                and len(set(names)) == len(names), "expected unique printable clip names")
        require(clip is None or clip in names, "unknown animation")
        which = names.index(clip) if clip is not None else 0
        anim = moves[which] if moves else {}
        tracks, keys, used = bytearray(), bytearray(), set()
        seconds = 0
        for channel in anim.get("channels", []):
            sampler = index(anim["samplers"], channel["sampler"])
            target = channel["target"]
            dest, prop = target["node"], target["path"]
            index(self.doc["nodes"], dest)
            require(sampler.get("interpolation", "LINEAR") == "LINEAR" and prop in ("translation", "rotation")
                    and (dest, prop) not in used, "expected unique linear TR tracks")
            used.add((dest, prop))
            times = self.get(sampler["input"], "SCALAR")
            rotation = prop == "rotation"
            values = self.get(sampler["output"], "VEC4" if rotation else "VEC3", length=len(times))
            tracks.extend(struct.pack("<4I", remap[dest], rotation, len(times), len(keys)))
            last = -1
            for (time,), v in zip(times, values):
                require(time >= 0 and time > last, "invalid key times")
                last = time
                keys.extend(struct.pack("<5f", time, *(unit(v) if rotation else (*v, 0))))
            seconds = max(last, seconds)
        extras = anim.get("extras", {})
        loop = extras.get("loop", True)
        require(type(loop) is bool, "invalid loop flag")
        summary = dict(joints=len(joints), vertices=len(vertices)//64, triangles=len(elements)//6,
                       clips=names, selected=names[which] if names else None, seconds=seconds, loop=loop,
                       materials=len(palette), textures=len(self.images), tracks=len(used))
        header = struct.pack("<6IfI", len(remap), len(used), len(keys), summary["vertices"],
                             len(elements)//2, len(palette), seconds, loop)
        blob = header+bones+tracks+keys+vertices+elements+b"".join(struct.pack("<2f", *pair) for pair in palette)
        require(len(blob) <= 8*1024*1024, "packed asset exceeds 8 MiB")
        return summary, blob


def prepare(data, clip=None):
    try:
        return Asset(data).pack(clip)
    except (AttributeError, IndexError, KeyError, TypeError, RecursionError, struct.error,
            OverflowError, UnicodeError, zlib.error) as error:
        raise ValueError("Bloodlathe: malformed GLB") from error


def source(data, clip):
    info, blob = prepare(data, clip)
    limit = 2147483647 if info["loop"] and info["seconds"] > 0 else math.ceil(info["seconds"]*60)
    duration = str(limit).encode()
    # No names or user-supplied strings become source code.
    payload = base64.b64encode(blob)
    return (b'namespace roina\npub fn actor_last_tick() -> i32 { '+duration+b' }\npub fn actor_pose(time:f64, rest:bool) -> lathe.Pose {\n'
            b'    let bank = std.enc.base64_decode_vec(std.bytes.of_str("'+payload+b'"),.Standard) ?? []\n'
            b'    lathe.sample(bank,time,rest)\n}\n')
