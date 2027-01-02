# Duet · two-player games in Blood

In Duet each player docks one ship. Both must be inside the matching rings in the same simulation tick to score. In solo mode the second ship mirrors the first. Start by moving up with W. Online, player two moves down with S. Stop inside the rings. C changes the view. P and R work offline. A client cannot pause or restart a shared game.

## Choose a host

| Mode | Who runs the match | How to join |
| --- | --- | --- |
| Offline | One game instance | Start the HTML or native client without a connection. |
| Direct peers | First browser | Exchange the two [manual WebRTC codes](PEER.md). No server needed when a direct route exists. |
| Short invitation | First browser | Both browsers use the same [directory](RENDEZVOUS.md) to exchange descriptions using eight digits. The directory discards a successful introduction. |
| Dedicated match | [Separate Linux process](DUET-SERVER.md) | Browser WebSocket and native TCP clients can share one match. A guest can replace a disconnected player. |

Use the [browser controls](PEER.md) or the [Linux deployment guide](DUET-SERVER.md). Only connect trusted players. The short invitation offers a PeerJS-style workflow with a Roina-specific protocol. There is no PeerJS dependency or PeerServer interoperability.

## Create your own game

Follow the [SDK setup](GAME-SDK.md) and build both players from one source revision.

```sh
./roina new tandem --template duet
./roina test tandem
./roina build tandem both
python3 tools/duet-server.py --game tandem
```

Change the rules in the project's world.blood. Its duet_tick function accepts the state and two four-bit actions. Keep it deterministic, independent of graphics and free of host effects. The [player host](../native/samples/duet/session.blood) and [dedicated host](../native/samples/duet/server/authority.blood) advance that same function. The server compiles the chosen project's world.blood together with the reference authority. Move additional dependencies into that build explicitly. If you change packet fields, update the validators and version tags and rebuild every participant together.

## Engine contract

- Select netplay in game.json. Include `link:netplay.Link = netplay.Link {}` in Scene. This opts into a device hook. The [Blood link](../native/modules/netplay/link.blood) handles sequencing, role changes, validation and input expiry without effects. The [device bridge](../native/modules/netplay/device/network.blood) alone invokes NetDevice. The [desktop](../native/platform/netplay.h) and [browser](../native/platform/netplay.js) adapters move bytes. Socket buffers never alias the scene.
- Poll before updating, present after updating and emit at most one packet per presentation with simulation steps. The latest complete packet replaces queued history. The fixed replay never opens sockets. A role change resets session state. The offline role is 0. Peer host and guest are 1 and 2. Server clients are 3 and 4.
- In the sample, only the authority advances the shared world. Guest clients send their own directions and present accepted snapshots. The device assigns seats, never the received commands. Missing input stops movement after twelve authority ticks. Reset a slot's sequence state when replacing its player. The server starts fresh after all clients leave.

Each message is exactly eight little-endian signed 32-bit words. The dedicated service sends a single binary seat byte first. The peer channel uses ordered, reliable delivery.

| Field | Command | Snapshot |
| --- | --- | --- |
| 0 | 0x524f4901 | 0x524f5301 |
| 1 | Sequence, 1..2147483647 | Simulation tick, same range |
| 2 | W=1, S=2, A=4, D=8 | First ship X |
| 3..5 | Zero | First Y, second X, second Y |
| 6..7 | Zero | Score, goal index |

Positions are integers from 0 to 1000. Scores range from 0 to 999999 and goal indices from 0 to 255. Half-range sequence comparison rejects old and duplicate packets, including across wraparound. Commands cannot write score or location. Directional input can be dropped on a slow connection. There is no rollback or prediction.

## Verify

```sh
python3 tools/modules.py call netplay '{"latest":8,"sequence":7}'
python3 tools/modules.py call rendezvous '{"join_delay":90}'
./roina test duet
./roina build duet both
python3 tools/qa-blood-net-native.py
```

With a fresh, empty local server running, use the following checks on Linux. Use xvfb-run for the packaged native client on a headless host. The WebRTC tests use Chromium and a local test fixture for candidate gathering. Normal games have no configured ICE server.

```sh
xvfb-run -a python3 tools/qa-blood-room.py
node tools/qa-blood-netplay.mjs --server
node tools/qa-blood-netplay.mjs --loopback
node tools/qa-blood-netplay.mjs --rooms --loopback
```
