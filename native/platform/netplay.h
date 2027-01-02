// Optional main-thread TCP transport. The server assigns a seat in one byte.
// Blood sends eight little-endian i32 words and declares its snapshot size.
// Include before SDL or Windows headers so Winsock 2 is selected first.
#ifndef ROINA_NETPLAY_H
#define ROINA_NETPLAY_H

#include <stdint.h>
#include <stdlib.h>
#include <string.h>

#ifdef _WIN32
#ifndef WIN32_LEAN_AND_MEAN
#define WIN32_LEAN_AND_MEAN
#endif
#ifndef _WIN32_WINNT
#define _WIN32_WINNT 0x0601 // InetPtonA on Windows 7 or newer
#endif
#include <winsock2.h>
#include <windows.h>
#include <ws2tcpip.h>
typedef SOCKET NetSocket;
typedef int NetLength;
#else
#include <arpa/inet.h>
#include <errno.h>
#include <netinet/tcp.h>
#include <poll.h>
#include <sys/socket.h>
#include <unistd.h>
typedef int NetSocket;
typedef size_t NetLength;
#endif

double roina_now(void);

enum { NET_NEW, NET_OFFLINE, NET_CONNECTING, NET_GREETING, NET_READY };
enum { NET_WORDS = 8, NET_BYTES = 4 * NET_WORDS };
#ifdef ROINA_SQUAD
enum { RX_WORDS = 322, LAST_ROLE = 66 };
#else
enum { RX_WORDS = NET_WORDS, LAST_ROLE = 4 };
#endif
enum { RX_BYTES = 4 * RX_WORDS };
static struct {
    int phase, role, received, pending;
    NetSocket socket;
    double deadline;
    uint8_t input[RX_BYTES * 64], output[NET_BYTES];
} net;

static int net_waiting(void) {
#ifdef _WIN32
    int e = WSAGetLastError();
    return e == WSAEWOULDBLOCK || e == WSAEINTR || e == WSAEINPROGRESS;
#else
    return errno == EAGAIN || errno == EWOULDBLOCK || errno == EINTR || errno == EINPROGRESS;
#endif
}

// Failure is sticky. A rejected or disconnected peer cannot cause an
// automatic reconnect loop, or silently change its seat mid-session.
static int net_stop(void) {
    if (net.phase >= NET_CONNECTING) {
#ifdef _WIN32
        closesocket(net.socket);
        WSACleanup();
#else
        close(net.socket);
#endif
    }
    net.phase = NET_OFFLINE;
    return 0;
}

static void roina_net_close(void) {
    net_stop();
    memset(&net, 0, sizeof net);
}

// Require an explicit numeric address and decimal port. Never resolve a
// hostname, perform discovery or create a socket for an offline launch.
static void net_start(void) {
    net.phase = NET_OFFLINE;
#ifdef _WIN32
    char endpoint[22]; // 15 IPv4 characters, colon, five port digits, NUL
    DWORD length = GetEnvironmentVariableA("ROINA_SERVER", endpoint, sizeof endpoint);
    if (!length || length >= sizeof endpoint) return;
#else
    const char *endpoint = getenv("ROINA_SERVER");
    if (!endpoint || !*endpoint) return;
#endif
    const char *sep = strchr(endpoint, ':');
    if (!sep || sep == endpoint || sep - endpoint > 15 || !sep[1]) return;
    char ip[16] = {0};
    memcpy(ip, endpoint, (size_t)(sep - endpoint));
    unsigned port = 0;
    for (const char *p = sep + 1; *p; ++p) {
        if (*p < '0' || *p > '9' || p - sep > 5) return;
        port = 10 * port + (unsigned)(*p - '0');
    }
    if (!port || port > 65535) return;
    struct sockaddr_in addr = {0};
    addr.sin_family = AF_INET;
    if (inet_pton(AF_INET, ip, &addr.sin_addr) != 1) return;
#ifdef _WIN32
    WSADATA data;
    if (WSAStartup(MAKEWORD(2, 2), &data) != 0) return;
    net.socket = socket(AF_INET, SOCK_STREAM, IPPROTO_TCP);
    if (net.socket == INVALID_SOCKET) { WSACleanup(); return; }
    net.phase = NET_CONNECTING;
    u_long nonblocking = 1;
    if (ioctlsocket(net.socket, FIONBIO, &nonblocking) != 0) { net_stop(); return; }
#else
    net.socket = socket(AF_INET, SOCK_STREAM | SOCK_NONBLOCK | SOCK_CLOEXEC, IPPROTO_TCP);
    if (net.socket < 0) return;
    net.phase = NET_CONNECTING;
#endif
    addr.sin_port = htons((uint16_t)port);
    int one = 1;
    int buffer = 4096;
    setsockopt(net.socket, IPPROTO_TCP, TCP_NODELAY, (const char *)&one, sizeof one);
    setsockopt(net.socket, SOL_SOCKET, SO_SNDBUF, (const char *)&buffer, sizeof buffer);
    net.deadline = roina_now() + 5.0;
    if (connect(net.socket, (struct sockaddr *)&addr, sizeof addr) == 0) net.phase = NET_GREETING;
    else if (!net_waiting()) net_stop();
}

static int net_connected(void) {
    int error = 0;
#ifdef _WIN32
    fd_set writing, failed;
    FD_ZERO(&writing);
    FD_SET(net.socket, &writing);
    failed = writing;
    struct timeval zero = {0, 0};
    int ready = select(0, NULL, &writing, &failed, &zero);
    int size = sizeof error;
#else
    struct pollfd fd = {net.socket, POLLOUT, 0};
    int ready = poll(&fd, 1, 0);
    socklen_t size = sizeof error;
#endif
    if (!ready || (ready < 0 && net_waiting())) return 0;
    if (ready < 0 || getsockopt(net.socket, SOL_SOCKET, SO_ERROR, (char *)&error, &size) || error)
        return net_stop();
    net.phase = NET_GREETING;
    return 1;
}

// At most one partially submitted application write. Never replace a partial
// frame or retain a pointer into Blood memory. Poll also drains the tail.
static int net_flush(void) {
    if (!net.pending) return 1;
#ifdef _WIN32
    const int flags = 0;
#else
    const int flags = MSG_NOSIGNAL;
#endif
    const char *tail = (const char *)net.output + NET_BYTES - net.pending;
    int n = (int)send(net.socket, tail, (NetLength)net.pending, flags);
    if (n < 0 && net_waiting()) return 0;
    if (n <= 0) return net_stop();
    net.pending -= n;
    return net.pending == 0;
}

int32_t roina_net_send(const int32_t *source, size_t n) {
    if (!source || n != NET_WORDS || net.phase != NET_READY || !net_flush()) return 0;
    for (int i = 0; i < NET_WORDS; ++i) {
        uint32_t word = (uint32_t)source[i];
        for (int j = 0; j < 4; ++j) net.output[4*i+j] = (uint8_t)(word >> (8*j));
    }
    net.pending = NET_BYTES;
    net_flush();
    return net.phase == NET_READY;
}

int32_t roina_net_poll(int32_t *target, size_t n) {
    if (!target || n != RX_WORDS) return 0;
    if (net.phase == NET_NEW) net_start();
    if (net.phase == NET_OFFLINE) return 0;
    if (net.phase != NET_READY && roina_now() >= net.deadline) return net_stop();
    if (net.phase == NET_CONNECTING && !net_connected()) return 0;
    if (net.phase == NET_GREETING) {
        uint8_t role = 0;
        int got = (int)recv(net.socket, (char *)&role, 1, 0);
        if (got < 0 && net_waiting()) return 0;
        if (got != 1 || (role < 3 || role > LAST_ROLE)) return net_stop();
        net.role = role;
        net.phase = NET_READY;
    }
    net_flush();
    if (net.phase != NET_READY) return 0;

    // One bounded receive per poll. Publish only the latest complete
    // snapshot in this batch and retain a partial frame for the next one.
    int space = (int)sizeof net.input - net.received;
    int got = (int)recv(net.socket, (char *)net.input + net.received, (NetLength)space, 0);
    if (got < 0 && net_waiting()) return net.role;
    if (got <= 0) return net_stop();
    net.received += got;
    int complete = net.received - net.received % RX_BYTES;
    if (complete) {
        const uint8_t *frame = net.input + complete - RX_BYTES;
        for (int i = 0; i < RX_WORDS; ++i) {
            uint32_t word = 0;
            for (int j = 0; j < 4; ++j) word |= (uint32_t)frame[4*i+j] << (8*j);
            memcpy(target + i, &word, sizeof word);
        }
        net.received -= complete;
        memmove(net.input, net.input + complete, (size_t)net.received);
    }
    return net.role;
}
#endif
