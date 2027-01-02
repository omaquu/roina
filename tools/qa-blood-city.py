"""Exercise Blood file persistence and relaunch the original Linux city player."""
import os
from pathlib import Path
import struct
import subprocess
import sys
import tempfile

import blood


def exercise(folder):
    env = dict(os.environ, XDG_DATA_HOME=str(folder / "data"))
    player = blood.ROOT / "dist-native/city/Roina"
    save = folder / "data/Roina/City/roina-city-v1-city-1079.bin"

    def run(exe):
        subprocess.run([exe, "--capture"], cwd=folder, env=env, check=True, timeout=30)
        frame = (folder / "roina.ppm").read_bytes()
        assert frame.startswith(b"P6\n1280 720\n255\n")
        return frame

    dark = run(player)
    assert not save.exists()
    # The test build supplies one keyboard chord in place of waiting for
    # input. All save hooks and both reads in the shipped player are real.
    src = folder / "scripted"
    src.mkdir()
    blood.stage(src, "city", "native")
    entry = src / "desktop.blood"
    entry.write_text(blood.substitute(entry.read_text(encoding="utf-8"), [
        ("let last = Host.now()", """let keys:[i32;11] = [0;11]
        keys[5] = 1
        keys[6] = 1
        for _ in 0..18 { game_tick(mut game.scene,keys) }
        let last = Host.now()""")
    ]), encoding="utf-8")
    scripted = folder / "scripted-game"
    subprocess.run(["blood", "build", "roina.main", "--release", "-o", str(scripted)],
                   cwd=src, env=env, check=True)
    run(scripted)
    packet = save.read_bytes()
    assert len(packet) == 536
    assert struct.unpack_from("<4sIQIII", packet) == (b"RCIT", 1, 1079, 1, 10**9, 10**9)
    bright = run(player)
    # Verify a physical change away from the top HUD, using the same clock.
    assert sum(a != b for a, b in zip(bright[-1280*520*3:], dark[-1280*520*3:])) > 500
    assert packet == save.read_bytes()
    run(scripted)
    assert run(player) == dark
    save.write_bytes(packet[:30])
    run(scripted)
    assert save.read_bytes() == packet[:30]
    print("City saved an edit, rendered it after relaunch, removed it and protected a truncated save")


if __name__ == "__main__":
    if not sys.platform.startswith("linux"):
        raise SystemExit("Use Linux with a temporary XDG_DATA_HOME")
    with tempfile.TemporaryDirectory(prefix="roina-city-") as root:
        exercise(Path(root))
