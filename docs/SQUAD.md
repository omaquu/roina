# Squad · Pulse Patrol

Squad runs one trusted private match with **4 to 64 available seats**. Play starts with the first connection. Fly into the cyan range circle of another ship to tag it. The closest ship is selected every half second. A gold counter records server-confirmed tags. WASD, arrows, the controller and touch steer. C changes the guide. P and R work during offline practice against twelve drones.

## Start a match on Linux x64

Download the `roina-duet-server-linux-x64` artifact from the same [export run](https://github.com/omaquu/roina/actions/workflows/blood.yml) as the clients and extract it. Run the following in that directory.

```sh
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
.venv/bin/python server.py --players 16
```

By default only clients on this machine can join. For a LAN, bind the server to its own private IPv4 address with e.g. `--bind 192.168.1.50`. Only grant access to trusted participants. Reuse the [systemd example](DUET-SERVER.md) with the same extra argument on ExecStart. Stop the service to end the match. Without `--players` the process runs the two-seat Duet protocol on separate default ports.

- Desktop players launch `ROINA_SERVER=192.168.1.50:8798 ./Roina` in the packaged Squad folder. On Windows set `$env:ROINA_SERVER="192.168.1.50:8798"` then run `.\Roina.exe`.
- Open the downloaded squad.html, select Multiplayer and enter `ws://192.168.1.50:8797`. The default origin allowance is for local files. For an HTTPS gallery use a trusted WSS endpoint and start the process with `--origin https://omaquu.github.io`. Pages distributes the client only.
- Private TCP and WS connections are unencrypted. This sample has no user authentication, public matchmaking or attack protection. Do not expose the listeners to the public internet. The room starts empty on restart and drops individual scores on disconnect.

## Build and extend

```sh
./roina new pulse --template squad
./roina test pulse
./roina build pulse both
python3 tools/modules.py call squad '{"x":120,"buttons":8,"ticks":6}'
python3 tools/duet-server.py --package dist-server/local
```

Select `squad` with a `squad.Client` named `Scene.link` and an offline default scene. The optional [fleet module](../native/modules/fleet/) provides reusable Blood models and setup for Duet and Squad. [The sample](../native/samples/squad/) chooses targets, owns its rules and calls the shared [prediction module](../native/modules/squad/session64.blood). The server package includes the reference rules. When changing rules, rebuild the matching [authority](../native/samples/squad/server/authority.blood) and both clients together. The Duet-specific --game switch has no effect on Squad.

## Network contract

One service owns the sockets. Only a complete little-endian record crosses the Blood boundary. Native TCP may split or batch records. WebSocket uses one binary message per record. The greeting is one byte, 3 plus the zero-based player ID. The server assigns a new generation to every connection.

- Clients issue one 32-byte command per fixed 60 Hz simulation tick. The eight signed words are 0x524f4902, sequence, four direction bits, displayed tick, target ID or −1, target generation and two zeros. The service queues at most twelve per seat, discarding the oldest on overload. The server consumes at most one per tick. Missing input means no movement. Sequence numbers and ticks are capped at two billion. Restart long-running sessions before that limit.
- At 20 Hz the server publishes 322 words. The first pair is 0x524f5302 and tick. Each of 64 seats occupies five words for generation (zero when vacant), X and Z in 0..1000, points and last processed sequence. A slow connection keeps only the latest pending snapshot. The payload is about 25.8 kB/s per recipient before transport overhead.
- Clients apply local movement immediately. An accepted snapshot replaces the baseline, then remaining commands replay once. More than 64 outstanding commands forces a correction to the server position. Remote presentation interpolates two samples across up to six ticks and snaps across longer gaps or changed generations.
- The server checks historical positions of **both** ships, seat generations, range and a 30-tick cooldown. Rewind is bounded to twelve ticks (200 ms), including interpolation. A late claim cannot tag a replacement player. This compensates for delay within that window. It does not estimate individual round-trip times.
- Disconnect or leave ROINA_SERVER unset to play locally. Replay and benchmark bypass sockets. Removing the squad module and the sample hooks omits both adapters.

With a fresh 64-seat loopback match on the default ports run `python3 tools/qa-blood-squad.py` and `node tools/qa-blood-squad.mjs`. They exercise the packaged SDL client, two actual browser clients and capacity with synthetic network peers. For the direct two-player protocol see [Duet](NETPLAY.md).
