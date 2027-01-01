"""Run selected authoring commands from an explicitly trusted Bloodlathe checkout."""
import argparse
import json
from pathlib import Path
import re
import subprocess


BODIES = ("person", "animal", "fish", "beast", "snake", "crawler", "chain", "prop")
USAGE = {
    "questions": "[BODY]",
    "skeletons": "",
    "start": 'NAME PICTURE.png "description" ANSWERS.json',
    "orders": "NAME [SHEET ...]",
    "next": "NAME",
    "shape": "NAME good",
    "check": "NAME",
    "build": "NAME",
    "watch": "NAME",
    "result": "NAME [--json]",
    "far": "NAME [MOVE ...]",
}


def authoring_args(command, words):
    valid = False
    if command == "skeletons":
        valid = not words
    elif command == "questions":
        valid = not words or (len(words) == 1 and words[0] in BODIES)
    elif words and re.fullmatch(r"[a-z0-9][a-z0-9-]*", words[0]):
        if command == "start" and len(words) == 4:
            name, image, text, file = words
            picture = Path(image).expanduser().resolve(strict=True)
            answers = Path(file).expanduser().resolve(strict=True)
            with picture.open("rb") as stream:
                if stream.read(8) != b"\x89PNG\r\n\x1a\n":
                    raise ValueError("Bloodlathe start requires a PNG picture")
            with answers.open(encoding="utf-8") as stream:
                if not isinstance(json.load(stream), dict):
                    raise ValueError("Bloodlathe answers must be a JSON object")
            if not text.strip() or text.startswith("-") or "\n" in text or "\r" in text:
                raise ValueError("Provide a one-line character description")
            return [command, name, str(picture), text, str(answers)]
        if command in ("orders", "far"):
            valid = all(re.fullmatch(r"[a-zA-Z0-9][a-zA-Z0-9_-]*", word) for word in words[1:])
        elif command == "shape":
            # 'shape NAME' can ask an external image model. Only record an
            # explicit local review. Do not request or regenerate drawings.
            valid = words[1:] == ["good"]
        elif command != "start":
            valid = len(words) == 1
    if not valid:
        raise ValueError(f"Expected lathe {command} {USAGE[command]}")
    return [command, *words]


def run(argv):
    parser = argparse.ArgumentParser(
        prog="roina lathe", description=__doc__, allow_abbrev=False,
        epilog="\n".join(f"  {k} {v}".rstrip() for k, v in USAGE.items())
               + "\n  inspect MODEL.glb [--clip NAME]  (no --root required)",
        formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--root", required=True, type=Path, help="trusted local Bloodlathe source folder")
    parser.add_argument("--json", action="store_true", help="request machine-readable result output")
    parser.add_argument("command", choices=USAGE)
    parser.add_argument("words", nargs="*")
    args = parser.parse_intermixed_args(argv)
    if args.json and args.command != "result":
        parser.error("--json requires result")
    root = args.root.expanduser().resolve(strict=True)
    executable = root / "bloodlathe"
    if not executable.is_file():
        raise ValueError(f"No Bloodlathe executable at {executable}")
    words = authoring_args(args.command, args.words)
    if args.json:
        words.append("--json")
    # Path arguments were made absolute in the caller's directory. Keep
    # upstream stdout, stderr and nonzero exit status intact for agents.
    subprocess.run([str(executable), *words], cwd=root, check=True)
