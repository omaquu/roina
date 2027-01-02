"""Live Linux Duet test. Run at repo root with an empty loopback server and a built native game."""
from contextlib import contextmanager
import json
import os
from pathlib import Path
import select
import socket
import struct
import subprocess
import time

from websockets.exceptions import ConnectionClosed
from websockets.sync.client import connect

TCP = ("127.0.0.1", 8788)
WS = "ws://127.0.0.1:8787"
FRAME = struct.Struct("<8i")
INPUT, SNAPSHOT = 0x524F4901, 0x524F5301
W, S, A, D = 1, 2, 4, 8
START = (250, 500, 750, 500, 0, 0)


def command(seq, buttons):
    return FRAME.pack(INPUT, seq, buttons, 0, 0, 0, 0, 0)


def tcp_read(sock, length):
    data = b""
    while len(data) < length:
        chunk = sock.recv(length - len(data))
        assert chunk, "unexpected TCP close"
        data += chunk
    return data


def full_room():
    with socket.create_connection(TCP, timeout=2) as third:
        assert third.recv(1) == b"", "a third connection got a seat"


@contextmanager
def guest():
    # A connection which just ended may still be winding down on the server.
    deadline = time.monotonic() + 2
    while True:
        with connect(WS, origin="null", compression=None, proxy=None,
                     open_timeout=2, close_timeout=1, max_size=32) as ws:
            try:
                role = ws.recv(timeout=2)
            except ConnectionClosed:
                if time.monotonic() >= deadline:
                    raise
                time.sleep(.025)
                continue
            assert role == b"\x04", "expected second seat"
            yield ws
            return


class Pair:
    """Compare the two streams by authority tick, allowing skipped snapshots."""
    def __init__(self, tcp, ws):
        self.read = [lambda: tcp_read(tcp, FRAME.size), lambda: ws.recv(timeout=2)]
        self.last = [0, 0]

    def snapshot(self, index):
        packet = self.read[index]()
        assert isinstance(packet, bytes) and len(packet) == FRAME.size
        state = FRAME.unpack(packet)
        assert state[0] == SNAPSHOT and state[1] > self.last[index], state
        self.last[index] = state[1]
        return state

    def shared(self):
        state = [self.snapshot(0), self.snapshot(1)]
        deadline = time.monotonic() + 2
        while self.last[0] != self.last[1]:
            assert time.monotonic() < deadline, self.last
            lagging = self.last.index(min(self.last))
            state[lagging] = self.snapshot(lagging)
        assert state[0] == state[1], state
        return state[0][2:]

    def settle(self, expected):
        deadline = time.monotonic() + 2
        while (state := self.shared()) != expected:
            assert time.monotonic() < deadline, (expected, state)
        self.unchanged(expected)

    def unchanged(self, expected):
        for _ in range(5):
            actual = self.shared()
            assert actual == expected, (expected, actual)


def controls(tcp, ws):
    pair = Pair(tcp, ws)
    pair.unchanged(START)
    full_room()
    # A single packet must move each ship for exactly 12 six-unit ticks.
    tcp.sendall(command(7, D))
    ws.send(command(17, A))
    inward = (322, 500, 678, 500, 0, 0)
    pair.settle(inward)

    # Deliver invalid inputs in separate windows so a later valid input
    # cannot mask a bad one in the room's single-packet mailbox.
    tcp.sendall(command(7, W))
    ws.send(command(16, S))
    pair.unchanged(inward)
    tcp.sendall(FRAME.pack(SNAPSHOT, 101, 2, 3, 4, 5, 999, 99))
    ws.send(FRAME.pack(INPUT, 102, W, 0, 0, 0, 100, 1))
    pair.unchanged(inward)
    tcp.sendall(command(103, 16 | W))
    ws.send(command(104, 16 | S))
    pair.unchanged(inward)

    # The invalid high sequences must not consume the next valid sequence.
    tcp.sendall(command(8, A))
    ws.send(command(18, D))
    pair.settle(START)
    for step in range(1, 5):
        tcp.sendall(command(8 + step, W))
        ws.send(command(18 + step, S))
        score = int(step == 4)
        pair.settle((250, 500 - 72 * step, 750, 500 + 72 * step, score, score))


def packaged_client():
    # Wait for actual rendered frames before trying a third connection.
    # Probing earlier could steal the seat from the non-retrying client.
    program = Path("dist-native/duet/Roina").resolve()
    env = dict(os.environ, ROINA_SERVER="%s:%d" % TCP)
    if not env.get("DISPLAY"):
        env.setdefault("SDL_VIDEODRIVER", "offscreen")
    with subprocess.Popen([program, "--profile"], cwd=program.parent, env=env,
                          stdout=subprocess.PIPE, bufsize=0) as game:
        try:
            deadline = time.monotonic() + 8
            while True:
                left = deadline - time.monotonic()
                assert left > 0, "Duet startup timeout"
                assert select.select([game.stdout], [], [], left)[0], "no Duet frames"
                row = game.stdout.readline()
                assert row, f"Duet exited at startup ({game.poll()})"
                report = json.loads(row)
                if report["type"] == "frame" and report["frame"] >= 5:
                    assert report["draws"] > 0
                    break
            full_room()
            assert game.poll() is None
        finally:
            game.terminate()
            try:
                game.wait(timeout=3)
            except subprocess.TimeoutExpired:
                game.kill()
                game.wait(timeout=2)


def main():
    with socket.create_connection(TCP, timeout=2) as tcp:
        assert tcp_read(tcp, 1) == b"\x03", "expected first seat"
        with guest() as ws:
            controls(tcp, ws)
        tcp.sendall(command(13, 0))
        packaged_client()
        # The native process released seat two. Its replacement keeps the
        # shared score and starts an independent sequence space at one.
        with guest() as ws:
            pair = Pair(tcp, ws)
            pair.unchanged((250, 212, 750, 788, 1, 1))
            ws.send(command(1, D))
            pair.settle((250, 212, 822, 788, 1, 1))
    print("Duet room passed: TCP + WebSocket, 12-tick expiry, invalid input, paired score, "
          "native seat, capacity and reconnect.")


if __name__ == "__main__":
    main()
