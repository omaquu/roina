"""Compile the native TCP adapter and exercise it against a real Linux loopback peer."""
import ctypes
import os
from pathlib import Path
import select
import socket
import struct
import subprocess
import tempfile
import time
from unittest.mock import patch


# Limit real sends to make backpressure and partial writes reproducible.
# A manual clock avoids waiting out the connection deadline.
HARNESS = r"""
#include <sys/socket.h>
#include <errno.h>
#include <assert.h>

static int allowance = 32;
void limit_send(int n) { allowance = n; }
static ssize_t limited_send(int fd, const void *buf, size_t n, int flags) {
    assert(flags & MSG_NOSIGNAL);
    if (!allowance) { errno = EAGAIN; return -1; }
    return send(fd, buf, n > (size_t)allowance ? (size_t)allowance : n, flags);
}
#define send limited_send
#include "netplay.h"
#undef send

static double clock_sec;
double roina_now(void) { return clock_sec; }
void advance(void) { clock_sec += 6.0; }
void stop(void) { roina_net_close(); }
void interrupt_send(void) { assert(shutdown(net.socket, SHUT_WR) == 0); }
"""


def load(folder):
    library = Path(folder) / "adapter.so"
    include = Path(__file__).resolve().parents[1] / "native/platform"
    subprocess.run(
        [os.environ.get("CC", "cc"), "-std=c11", "-O2", "-Wall", "-Wextra", "-Wconversion", "-Werror",
         "-pedantic", "-shared", "-fPIC", "-I", str(include), "-o", str(library), "-x", "c", "-"],
        text=True, input=HARNESS, check=True,
    )
    client = ctypes.CDLL(str(library))
    for fn in (client.roina_net_poll, client.roina_net_send):
        fn.argtypes = [ctypes.POINTER(ctypes.c_int32), ctypes.c_size_t]
        fn.restype = ctypes.c_int32
    for fn in (client.advance, client.stop, client.interrupt_send, client.limit_send):
        fn.restype = None
    return client


def receive(peer, count):
    data = b""
    while len(data) < count:
        block = peer.recv(count - len(data))
        assert block, "premature EOF"
        data += block
    return data


def check(client, server):
    server.bind(("127.0.0.1", 0))
    server.listen(1)
    server.settimeout(2)
    address = "127.0.0.1:" + str(server.getsockname()[1])
    words = ctypes.c_int32 * 8
    frame = words(-2147483648, -23, 0x12345678, 4, 5, 6, 7, 2147483647)
    packed = struct.pack("<8i", *frame)
    poll, send = client.roina_net_poll, client.roina_net_send

    def wait_for(role, payload=None):
        deadline = time.monotonic() + 2
        while time.monotonic() < deadline:
            out = words()
            current = poll(out, 8)
            if current == role and (payload is None or list(out) == payload):
                return
            time.sleep(.001)
        raise AssertionError((role, payload, current, list(out)))

    def connect():
        client.stop()
        os.environ["ROINA_SERVER"] = address
        assert poll(words(), 8) == 0
        peer, _ = server.accept()
        peer.settimeout(2)
        return peer

    def offline():
        for _ in range(10):
            assert poll(words(), 8) == 0 and not send(frame, 8)
        server.setblocking(False)
        try:
            peer, _ = server.accept()
        except BlockingIOError:
            pass
        else:
            peer.close()
            raise AssertionError("unexpected connection")
        finally:
            server.settimeout(2)

    os.environ.pop("ROINA_SERVER", None)
    offline()
    for bad in ("", "localhost:8788", "127.0.0.1", "127.0.0.1:0", "127.0.0.1:65536",
                "127.0.0.1:+1", address + "x", "999.1.1.1:80"):
        client.stop()
        os.environ["ROINA_SERVER"] = bad
        offline()
    client.stop()
    os.environ["ROINA_SERVER"] = address
    assert poll(None, 8) == 0 and poll(words(), 7) == 0
    assert not send(frame, 8)
    with connect() as peer:
        assert poll(words(), 8) == 0  # handshake still pending
        client.advance()
        offline()
        assert peer.recv(1) == b""
    with connect() as peer:
        peer.sendall(b"\x05")
        # Zero is also the pending state. Drive client polling until the
        # peer actually observes a close, even on a busy CI runner.
        deadline = time.monotonic() + 2
        while not select.select([peer], [], [], .001)[0]:
            assert time.monotonic() < deadline
            assert poll(words(), 8) == 0
        assert peer.recv(1) == b""
        offline()
    with connect() as peer:
        peer.sendall(b"\x03" + packed[:7])
        wait_for(3, [0] * 8)
        assert not send(None, 8) and not send(frame, 7) and not send(frame, 9)
        peer.sendall(packed[7:])
        wait_for(3, list(frame))
        wait_for(3, [0] * 8)
        # One batch containing two complete snapshots and part of a third.
        peer.sendall(bytes([9]) * 32 + packed + packed[:31])
        wait_for(3, list(frame))
        wait_for(3, [0] * 8)
        peer.sendall(packed[31:])
        wait_for(3, list(frame))

        client.limit_send(5)
        borrowed = words(*frame)
        assert send(borrowed, 8)
        borrowed[6] = 123  # a borrowed slice cannot survive the call
        assert receive(peer, 5) == packed[:5]
        client.limit_send(0)
        assert not send(borrowed, 8)
        assert poll(words(), 8) == 3
        client.limit_send(7)
        for _ in range(4):
            assert poll(words(), 8) == 3
        assert receive(peer, 27) == packed[5:]
        client.limit_send(32)
        assert send(frame, 8) and receive(peer, 32) == packed
        peer.sendall(packed[:19])
        peer.shutdown(socket.SHUT_WR)
        wait_for(0, [0] * 8)
        offline()
    with connect() as peer:
        peer.sendall(b"\x04" + packed)
        wait_for(4, list(frame))
        client.interrupt_send()
        assert not send(frame, 8)
        offline()
    client.stop()
    client.stop()


if __name__ == "__main__":
    with tempfile.TemporaryDirectory() as temp, socket.socket() as listener, patch.dict(os.environ):
        check(load(temp), listener)
    print("Native TCP passed: offline, handshake, timeout, split reads/writes, latest snapshot and EOF.")
