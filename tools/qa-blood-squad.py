"""Fill a private loopback match with 62 TCP players, one WebSocket and a real SDL process."""
from contextlib import ExitStack
import os
from pathlib import Path
import socket
import struct
import subprocess
import time

from websockets.sync.client import connect

HOST = ("127.0.0.1", 8798)
STATE = struct.Struct("<322i")


def next_state(ws, predicate):
    until = time.monotonic() + 10
    while time.monotonic() < until:
        data = STATE.unpack(ws.recv(timeout=3))
        assert data[0] == 0x524F5302
        if predicate(data):
            return data
    raise AssertionError("no matching snapshot")


def command(seq, bits, tick=0, target=-1, generation=0):
    return struct.pack("<8i", 0x524F4902, seq, bits, tick, target, generation, 0, 0)


with ExitStack() as stack:
    ws = stack.enter_context(connect("ws://127.0.0.1:8797", origin="null", proxy=None))
    assert ws.recv(timeout=3) == bytes([3])
    clients = []
    for i in range(1, 63):
        tcp = stack.enter_context(socket.create_connection(HOST, timeout=3))
        assert tcp.recv(1) == bytes([i + 3])
        clients.append(tcp)
    program = Path("dist-native/squad/Roina").resolve()
    env = dict(os.environ, ROINA_SERVER="%s:%d" % HOST)
    if not env.get("DISPLAY"):
        env.setdefault("SDL_VIDEODRIVER", "offscreen")
    game = subprocess.Popen([program], cwd=program.parent, env=env)
    try:
        # Blood must have received and acknowledged a command from seat 64.
        full = next_state(ws, lambda d: d[321] > 0)
        assert all(full[2::5]) and game.poll() is None
        with socket.create_connection(HOST, timeout=3) as extra:
            assert extra.recv(1) == b""
        for client in clients:
            client.sendall(command(1, 1))
        ws.send(command(1, 8))
        active = next_state(ws, lambda d: all(d[6::5]))
        assert active[3] == 85 and active[9] == 75
        ws.send(command(2, 0, active[1], 1, active[7]))
        hit = next_state(ws, lambda d: d[6] == 2)
        assert hit[5] == 1
        ws.send(command(2, 8))
        ws.send(command(3, 32))
        quiet = next_state(ws, lambda d: d[1] > hit[1] + 6)
        assert quiet[3:7] == hit[3:7]
    finally:
        game.terminate()
        try:
            game.wait(timeout=4)
        except subprocess.TimeoutExpired:
            game.kill()
            game.wait()
    next_state(ws, lambda d: d[317] == 0)
    with socket.create_connection(HOST, timeout=3) as replacement:
        assert replacement.recv(1) == bytes([66])
        new = next_state(ws, lambda d: d[317] > 0)
        assert new[317] != full[317] and new[320:] == (0, 0)
print("Squad loopback passed with 64 players, overflow rejection, native acknowledgements and replacement.")
