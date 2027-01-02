# Run a Roina Duet server on Linux

This example hosts one two-player match and a directory for up to 64 simultaneous WebRTC introductions. Choose the dedicated match when you want a separate machine to run the simulation. The same service can also exchange offers and answers for peers. Each peer match runs on its hosting player's browser. Room codes provide temporary invitations. They expire after 90 seconds.

For up to 64 seats use [Squad](SQUAD.md) from the same package and run `python server.py --players 16`. Duet remains a separate two-player game.

## Start the prebuilt package

Use a little-endian x86-64 Linux system compatible with the Ubuntu 24.04 runner and Python 3.10 or later. Download the **roina-duet-server-linux-x64** artifact from the same GitHub Actions run as the clients. Unzip it and enter the directory with server.py and the two shared libraries. On Ubuntu install python3-venv if the venv command is missing.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python server.py
```

Wait for **Duet ready**. Stop with Ctrl+C. The packaged host needs no Blood compiler, SDL, graphics card, display or Node.js. The Python process passes buffers to native Blood libraries for the match and room registry. Keep both libraries with the script.

## Connect

- On the same machine, open two local duet.html files from **roina-html**. In each game open Multiplayer, keep ws://127.0.0.1:8787 and select Play on dedicated server. The first client pilots ship 1 and the second pilots ship 2. A third player must wait for a free seat. Use W on the first and S on the second to reach the first pair of beacons. Stop inside both rings at once.
- For a private LAN, replace 192.168.1.50 below with the server's own private IPv4 address. Use ws://192.168.1.50:8787 in the browser clients. For a Linux client use the second command from the extracted game directory. Windows clients can set ROINA_SERVER to the same IP and port in their environment before launching Roina.exe. The native connection is attempted once per launch.
- To use a room code, the two browsers must reach the same directory. The host chooses Create room and sends the eight digits privately. The guest enters the digits with Join room. The directory uses the /rooms WebSocket path and discards the pairing after the first answer or after 90 seconds. It carries no gameplay traffic. Each browser needs a working direct WebRTC route. The manual option exchanges full descriptions without the directory.

```sh
.venv/bin/python server.py --bind 192.168.1.50
ROINA_SERVER=192.168.1.50:8788 ./Roina
```

## Boundaries

This is a private-network prototype. Bind defaults to loopback. A specific private interface on 10/8, 172.16/12, 192.168/16 or 100.64/10 also works if both players have a route to it. TCP 8788 and WebSocket 8787 have no account checks or transport encryption in this example. Keep them on a trusted network. The default accepted WebSocket Origin is null for local files. Origin filtering cannot authenticate a player. When hosting the HTML on an HTTP server, supply its exact origin with --origin, for example --origin http://192.168.1.50:8000. Repeat for additional origins. A public HTTPS client needs a reachable WSS endpoint and matching origin configuration. This package provides no TLS termination, identity provider, STUN or TURN service. Connection descriptions can reveal local addresses.

The server advances at a target rate of 60 ticks per second. It accepts held direction bits and owns movement and scoring. Silent input expires after twelve ticks. Overloaded clients receive the latest snapshot. When a seat disconnects, a new player can take over that ship. When both leave, the next match starts fresh. This sample has no persistence, prediction, matchmaking queue or host migration.

## Keep the server running with systemd

Copy the extracted files to ~/roina-duet/ and install the virtual environment there. Save this unit as ~/.config/systemd/user/roina-duet.service on a system with a user service manager. Adjust --bind to match the private interface you want to use. The example listens on loopback.

```ini
[Unit]
Description=Roina Duet game server
After=network.target

[Service]
WorkingDirectory=%h/roina-duet
ExecStart=%h/roina-duet/.venv/bin/python %h/roina-duet/server.py --bind 127.0.0.1
Restart=on-failure
RestartSec=5
NoNewPrivileges=yes
PrivateTmp=yes

[Install]
WantedBy=default.target
```

```sh
systemctl --user daemon-reload
systemctl --user enable --now roina-duet.service
systemctl --user status roina-duet.service
```

A user service follows the user manager lifecycle. For unattended startup, use a service account configured to start at boot. To stop the service and disable automatic start, run `systemctl --user disable --now roina-duet.service`.

## Build from a source checkout

Use the repository's pinned Blood 0.0.28 toolchain and a Python environment with websockets==16.0. These commands run from the checkout root. The final command creates a new deployment directory. Choose a new destination for each build.

```sh
./roina build duet both
python3 tools/duet-server.py
python3 tools/duet-server.py --package dist-server/duet
```

A new game created with `./roina new tandem --template duet` can use `python3 tools/duet-server.py --game tandem` while it retains the world.blood duet_tick contract. Rebuild and distribute matching clients and server after changing the game rules.
