"""One private Duet or Squad room. Python owns sockets and timing, Blood owns the match."""
import argparse
import asyncio
import ctypes as C
from collections import deque
from ipaddress import IPv4Address, IPv4Network
from pathlib import Path
import shutil
import subprocess
import sys
import re
import time
import secrets
import json
import tempfile

from websockets.asyncio.server import serve
from websockets.exceptions import ConnectionClosed

PACKAGED = False
ROOT = Path(__file__).resolve().parents[1]
I32 = C.c_int32
WORDS = C.POINTER(I32)


def build(folder, game):
    scene = ROOT / "native/samples" / game
    if not re.fullmatch(r"[a-z][a-z0-9_-]*", game) or not (scene / "world.blood").is_file():
        raise ValueError("Expected a Duet-compatible project with world.blood")
    package = 'Package {name:"%s",version:"0.1.0",toolchain:"0.0.28",ffi:Ffi {symbols:["roina_room_*"]}}\n'
    for name, sources in [
        ("roina", ["modules/netplay/link.blood", f"samples/{game}/world.blood",
                   "samples/duet/server/authority.blood"]),
        ("squad", ["modules/squad/session64.blood", "samples/squad/world.blood",
                   "samples/squad/server/authority.blood"]),
        ("rendezvous", ["modules/rendezvous/rooms.blood", "modules/rendezvous/server/bridge.blood"]),
    ]:
        with tempfile.TemporaryDirectory(prefix="roina-build-") as tmp:
            src = Path(tmp)
            for path in sources:
                shutil.copyfile(ROOT / "native" / path, src / Path(path).name)
            (src / "package.blood").write_text(package % name)
            out = folder / (name + ".so")
            for cmd in (["check"], ["lint"], ["test", "--engine", "native", "--release"],
                        ["build", name, "--emit", "cdylib", "--release", "-o", str(out)]):
                subprocess.run(["blood", *cmd], check=True, cwd=src)


def load_room(folder, players=None):
    lib = C.CDLL(str(folder / ("squad.so" if players else "roina.so")))
    lib.roina_room_size.argtypes = []
    lib.roina_room_size.restype = C.c_uint32
    lib.roina_room_open.argtypes = [C.c_void_p]
    lib.roina_room_open.restype = None
    lib.roina_room_step.argtypes = [C.c_void_p, I32, WORDS, C.c_size_t, WORDS, C.c_size_t]
    lib.roina_room_step.restype = I32
    return lib


class Room:
    def __init__(self, lib, players=None):
        self.lib = lib
        self.state = C.create_string_buffer(lib.roina_room_size())
        self.players = players
        self.serial = 0
        self.peers = [None] * (players or 2)
        self.changed = 0

    async def session(self, read, send):
        if None not in self.peers:
            return
        if not any(self.peers):
            self.lib.roina_room_open(self.state)
        slot = self.peers.index(None)
        queue = asyncio.Queue(1)
        self.serial = self.serial % 2_000_000_000 + 1
        peer = self.peers[slot] = [deque(maxlen=12 if self.players else 1), queue, self.serial]
        self.changed |= 1 << slot

        async def receive():
            while True:
                data = await asyncio.wait_for(read(), 10)
                if not isinstance(data, bytes) or len(data) != 32:
                    return
                peer[0].append(data)
                await asyncio.sleep(0)

        async def transmit():
            await asyncio.wait_for(send(bytes([3 + slot])), 3)
            while True:
                await asyncio.wait_for(send(await queue.get()), 3)

        tasks = [asyncio.create_task(fn()) for fn in (receive, transmit)]
        try:
            await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
        finally:
            self.peers[slot] = None
            self.changed |= 1 << slot
            for task in tasks:
                task.cancel()
            for result in await asyncio.gather(*tasks, return_exceptions=True):
                if isinstance(result, Exception) and not isinstance(
                        result, (asyncio.TimeoutError, asyncio.IncompleteReadError, ConnectionClosed, OSError)):
                    raise result

    async def websocket(self, ws):
        await self.session(ws.recv, ws.send)

    async def tcp(self, reader, writer):
        async def send(data):
            writer.write(data)
            await writer.drain()

        try:
            await self.session(lambda: reader.readexactly(32), send)
        finally:
            writer.close()

    async def run(self):
        clock = asyncio.get_running_loop().time
        deadline = clock()
        while True:
            deadline += 1 / 60
            await asyncio.sleep(max(0, deadline - clock()))
            if clock() - deadline > 0.1:
                deadline = clock()
            if not any(self.peers):
                continue
            words = 322 if self.players else 8
            inputs = (I32 * (576 if self.players else 16))()
            for seat, peer in enumerate(self.peers):
                if not peer:
                    continue
                if self.players:
                    inputs[seat] = peer[2]
                if peer[0]:
                    start = (64 if self.players else 0) + 8 * seat
                    inputs[start:start + 8] = (I32 * 8).from_buffer_copy(peer[0].popleft())
            output = (I32 * words)()
            if self.lib.roina_room_step(self.state, self.players or self.changed,
                                        inputs, len(inputs), output, words) != 1:
                raise RuntimeError("Blood rejected the room buffers")
            self.changed = 0
            if self.players and output[1] % 3:
                continue
            snapshot = bytes(output)
            for peer in self.peers:
                if peer:
                    queue = peer[1]
                    if queue.full():
                        queue.get_nowait()
                    queue.put_nowait(snapshot)


class Directory:
    """Transport for opaque offers. Blood chooses which sockets may pair."""
    def __init__(self, folder):
        lib = C.CDLL(str(folder / "rendezvous.so"))
        lib.roina_room_registry_size.argtypes = []
        lib.roina_room_registry_size.restype = C.c_uint32
        lib.roina_room_registry_open.argtypes = [C.c_void_p]
        lib.roina_room_registry_open.restype = None
        self.route = lib.roina_room_route
        self.route.argtypes = [C.c_void_p, I32, I32, I32, I32]
        self.route.restype = I32
        self.registry = C.create_string_buffer(lib.roina_room_registry_size())
        lib.roina_room_registry_open(self.registry)
        self.start = time.monotonic()
        self.offers = {}
        self.sockets = {}
        self.serial = 0

    def event(self, operation, peer, code=0):
        return self.route(self.registry, operation, peer, code, int(time.monotonic() - self.start))

    async def handshake(self, ws, peer):
        msg = await receive_json(ws)
        if msg.get("type") == "host":
            offer = description(msg, "offer")
            for _ in range(8):
                code = secrets.randbelow(100_000_000)
                answer = self.event(1, peer, code)
                if answer != -2:
                    break
            if answer != peer:
                raise ValueError
            self.offers[peer] = offer
            await ws.send(json.dumps(dict(type="created", room=f"{code:08d}")))
            # No client messages are accepted on a waiting host socket.
            await ws.recv()
            raise ValueError
        code = msg.get("room")
        if msg.get("type") != "join" or not isinstance(code, str) or not re.fullmatch("[0-9]{8}", code):
            raise ValueError
        owner = self.event(2, peer, int(code))
        if owner <= 0 or owner not in self.offers:
            raise ValueError
        await ws.send(json.dumps(dict(type="offer", code=self.offers[owner])))
        reply = await receive_json(ws)
        data = description(reply, "answer")
        if reply.get("type") != "answer" or self.event(3, peer) != owner:
            raise ValueError
        host = self.sockets.get(owner)
        if host is not None:
            await host.send(json.dumps(dict(type="answer", code=data)))
            await host.close()

    async def session(self, ws):
        if len(self.sockets) >= 128:
            await ws.close(1013)
            return
        self.serial = self.serial % 2147483647 + 1
        while self.serial in self.sockets:
            self.serial = self.serial % 2147483647 + 1
        peer = self.serial
        self.sockets[peer] = ws
        try:
            await asyncio.wait_for(self.handshake(ws, peer), 90)
        except (ValueError, RecursionError, asyncio.TimeoutError):
            try:
                await ws.send(json.dumps(dict(type="error", message="Unknown, invalid or expired room.")))
            except ConnectionClosed:
                pass
        except ConnectionClosed:
            pass
        finally:
            self.offers.pop(peer, None)
            del self.sockets[peer]
            partner = self.sockets.get(self.event(4, peer))
            if partner is not None:
                await partner.close()


async def receive_json(ws):
    raw = await ws.recv()
    if not isinstance(raw, str):
        raise ValueError
    data = json.loads(raw)
    if not isinstance(data, dict):
        raise ValueError
    return data


def description(data, kind):
    code = data.get("code")
    if not isinstance(code, str) or len(code) > 32768 or not re.fullmatch(
            "roina1-" + kind + "-[A-Za-z0-9+/]+={0,2}", code):
        raise ValueError
    return code


async def main(folder, args):
    room = Room(load_room(folder, args.players), args.players)
    directory = None if args.players else Directory(folder)

    async def handle(ws):
        if ws.request.path == "/rooms" and directory:
            await directory.session(ws)
        elif ws.request.path == "/":
            await room.websocket(ws)
        else:
            await ws.close(1008)

    host = str(args.bind)
    origins = args.origin or ["null"]
    async with serve(handle, host, args.ws_port, origins=origins, max_size=33792, max_queue=4,
                     compression=None, close_timeout=1, open_timeout=5) as ws:
        async with await asyncio.start_server(room.tcp, host, args.tcp_port, limit=1024) as tcp:
            print("Squad ready" if args.players else "Duet ready", host, ws.sockets[0].getsockname()[1], tcp.sockets[0].getsockname()[1],
                  flush=True)
            await room.run()


def package(dest, game):
    dest.mkdir(parents=True, exist_ok=False)
    build(dest, game)
    source = Path(__file__).read_text()
    (dest / "server.py").write_text(source.replace("PACKAGED = False", "PACKAGED = True", 1))
    (dest / "requirements.txt").write_text("websockets==16.0\n")
    shutil.copyfile(ROOT / "docs/DUET-SERVER.md", dest / "README.md")
    shutil.copyfile(ROOT / "docs/SQUAD.md", dest / "SQUAD.md")
    shutil.copyfile(ROOT / "engine/voxel/LICENSE-Blood", dest / "LICENSE-Blood.txt")


if __name__ == "__main__":
    cli = argparse.ArgumentParser(description=__doc__)
    cli.add_argument("--bind", type=IPv4Address, default="127.0.0.1")
    cli.add_argument("--ws-port", type=int, default=None)
    cli.add_argument("--tcp-port", type=int, default=None)
    cli.add_argument("--players", type=int, help="host Squad with 4 to 64 seats instead of Duet")
    cli.add_argument("--origin", action="append", help="allowed web origin, defaults to null for file pages")
    if not PACKAGED:
        cli.add_argument("--game", default="duet", help="Duet-compatible game folder")
        cli.add_argument("--package", type=Path, help="build a new standalone Linux server directory and exit")
    args = cli.parse_args()
    if args.players is not None and not 4 <= args.players <= 64:
        cli.error("--players must be in 4..64")
    if args.tcp_port is None:
        args.tcp_port = 8798 if args.players else 8788
    if args.ws_port is None:
        args.ws_port = 8797 if args.players else 8787
    if sys.platform != "linux" or sys.byteorder != "little":
        cli.error("Use a little-endian Linux host for this sample server")
    private_networks = ("127.0.0.0/8", "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "100.64.0.0/10")
    if not any(args.bind in IPv4Network(n) for n in private_networks):
        cli.error("Use a specific private LAN or loopback address")
    try:
        if PACKAGED:
            asyncio.run(main(Path(__file__).resolve().parent, args))
        elif args.package:
            package(args.package.resolve(), args.game)
        else:
            with tempfile.TemporaryDirectory(prefix="roina-room-") as tmp:
                build(Path(tmp), args.game)
                asyncio.run(main(Path(tmp), args))
    except KeyboardInterrupt:
        pass
    except (OSError, ValueError) as exc:
        cli.error(str(exc))
