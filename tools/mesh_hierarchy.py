"""Cook a three-tier Blood index tree from a triangulated OBJ."""
import argparse
import base64
import re
from functools import lru_cache
from pathlib import Path
import sys

import blood


@lru_cache(maxsize=1)
def cook(data, limit=96):
    if type(limit) is not int or not 1 <= limit <= 256:
        raise ValueError("Expected 1 to 256 triangles per leaf")
    return blood.run_obj_cooker(data, blood.prepare_mesh_cooker, "model.blood", f"tree:{limit}")


def split_packets(source):
    """Leave roots in the executable and pack the rest in directory order."""
    packets = list(re.finditer(rb'^        (\d+) => "([A-Za-z0-9+/=]+)"\n', source, re.M))
    count = len(packets)
    if not count or count % 21 or count > 168:
        raise ValueError("Invalid tree packet count")
    for i, record in enumerate(packets):
        if int(record[1]) != i or (i and packets[i-1].end() != record.start()):
            raise ValueError("Invalid tree packet order")
    first = count // 21
    data = b"".join(base64.b64decode(record[2], validate=True) for record in packets[first:])
    if len(data) > 2 * 16384 * 6 or len(data) % 6:
        raise ValueError("Invalid tree pack size")
    return source[:packets[first].start()] + source[packets[-1].end():], data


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
