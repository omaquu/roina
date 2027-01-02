"""Save a real Outposts checkpoint, relaunch the packaged player and export the bytes for HTML QA."""
import os
from pathlib import Path
import struct
import subprocess
import sys
import tempfile

import blood


def exercise(folder):
    env = dict(os.environ, XDG_DATA_HOME=str(folder / "data"), BLOOD_THREADS="1")
    env.pop("ROINA_WORLD_SLOT", None)
    player = blood.ROOT / "dist-native/frontier-partition/Roina"
    save = folder / "data/Roina/Worlds/roina-world-v1-frontier-partition-731-0.bin"

    def run(exe):
        subprocess.run([exe, "--capture"], cwd=folder, env=env, check=True, timeout=30)
        frame = (folder / "roina.ppm").read_bytes()
        assert frame.startswith(b"P6\n1280 720\n255\n")
        return frame

    home = run(player)
    assert not save.exists()
    # Supply two fixed ticks to the same Blood player. All device effects
    # run through the regular entry. No test hooks ship with the game.
    stage = folder / "stage"
    stage.mkdir()
    blood.stage(stage, "frontier-partition", "native")
    entry = stage / "desktop.blood"
    entry.write_text(blood.substitute(entry.read_text(encoding="utf-8"), [
        ("let last = Host.now()", """let keys:[i32;11] = [0;11]
        game_tick(mut game.scene,keys)
        keys[5] = 1
        keys[6] = 1
        game_tick(mut game.scene,keys)
        let last = Host.now()""")
    ]), encoding="utf-8")
    scripted = folder / "scripted"
    subprocess.run(["blood", "build", "roina.main", "--release", "-o", str(scripted)],
                   cwd=stage, env=env, check=True)
    far = run(scripted)
    packet = save.read_bytes()
    name = b"frontier-partition"
    assert len(packet) == 76 + len(name) + 32*2 + 64
    header = struct.unpack_from("<4sIQIIQQIIQQII", packet)
    edge = 72057594037927935
    assert header == (b"RWLD", 1, 731, 0, len(name), 2, 1, 2, 1,
                      edge + 9007199254740993, edge - 9007199254740995, 50, 50)
    assert packet[72:72+len(name)] == name
    assert sum(a != b for a, b in zip(home[-1280*520*3:], far[-1280*520*3:])) > 500
    assert run(player) == far and save.read_bytes() == packet
    subprocess.run([player, "--replay"], cwd=folder, env=env, check=True, timeout=180)
    assert save.read_bytes() == packet
    # All device-selected slots have distinct filenames and embedded IDs.
    second = save.with_name("roina-world-v1-frontier-partition-731-15.bin")
    env["ROINA_WORLD_SLOT"] = "15"
    # The slot label changes only within the upper HUD. Check that the
    # actual scene remains identical, then compare the entire second save.
    def compare_slot(frame, reference):
        body = 1280 * 600 * 3
        assert frame[-body:] == reference[-body:]
        assert frame[:-body] != reference[:-body]
    compare_slot(run(player), home)
    assert not second.exists()
    second_far = run(scripted)
    compare_slot(second_far, far)
    assert run(player) == second_far
    assert struct.unpack_from("<I", second.read_bytes(), 16)[0] == 15
    second.write_bytes(packet)
    run(scripted)
    assert second.read_bytes() == packet
    for invalid in ("16", "01", "abc", "-1"):
        env["ROINA_WORLD_SLOT"] = invalid
        run(scripted)
        assert save.read_bytes() == packet and second.read_bytes() == packet
    assert set(save.parent.iterdir()) == {save, second}
    del env["ROINA_WORLD_SLOT"]
    for malformed in (packet[:-1], bytes(41101), b""):
        save.write_bytes(malformed)
        run(scripted)
        assert save.read_bytes() == malformed
    checks = blood.ROOT / "checks"
    checks.mkdir(exist_ok=True)
    (checks / "worldsave.bin").write_bytes(packet)
    print("Outposts restored far coordinates, both edits and the native image. Replays and corrupt slots stayed untouched.")


if __name__ == "__main__":
    if not sys.platform.startswith("linux"):
        raise SystemExit("Use Linux with a temporary XDG_DATA_HOME")
    with tempfile.TemporaryDirectory(prefix="roina-world-") as root:
        exercise(Path(root))
