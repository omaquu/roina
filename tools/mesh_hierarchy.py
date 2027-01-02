"""Cook a three-tier Blood geometry tree from a triangulated OBJ."""
import argparse
import base64
from functools import lru_cache
from pathlib import Path
import sys

import blood


@lru_cache(maxsize=1)
def cook(data, limit=96, stream=False):
    if type(limit) is not int or not 1 <= limit <= 256:
        raise ValueError("Expected 1 to 256 triangles per leaf")
    mode = "pack" if stream else "tree"
    return blood.run_obj_cooker(data, blood.prepare_mesh_cooker, "model.blood", f"{mode}:{limit}")


def split_packets(source):
    """The Blood cooker emits one stream of index and private vertex bytes."""
    source, marker, encoded = source.partition(b"// rtree ")
    if not marker:
        raise ValueError("Missing tree pack")
    data = base64.b64decode(encoded.rstrip(b"\n"), validate=True)
    if not data or len(data) > 2 * 16384 * 126 or len(data) % 2:
        raise ValueError("Invalid tree pack size")
    return source, data


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("obj", type=Path)
    parser.add_argument("--limit", type=int, default=96, help="maximum triangles per leaf")
    options = parser.parse_args()
    try:
        model = cook(blood.model_bytes(options.obj), options.limit)
    except ValueError as exc:
        parser.error(str(exc))
    sys.stdout.buffer.write(model)


if __name__ == "__main__":
    main()
