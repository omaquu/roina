# Duet · two browser players

Build with `./roina build duet html` and open `dist-web/duet.html` on each device. You can play offline immediately. Opening the panel or launching the game does not contact a server. Select **Multiplayer** at the top to set up a link. On a small screen, scroll inside the panel. While editing a field, Escape closes the panel and the movement keys type normally.

## Join by room code

1. Start `python3 tools/duet-server.py` with the repository's Blood toolchain available. For two tabs on this computer, use the default **Server address** of `ws://127.0.0.1:8787`. For separate devices, both players enter the same reachable server address.
2. Player one selects **Create room** and shares the eight digits privately. Keep any leading zeros. Each code works once and expires in 90 seconds.
3. Player two enters the code and selects **Join room**. The panel closes when the direct channel opens. Check for **Host · P1** and **Guest · P2**.
4. Steer with WASD, arrows or the touch controls. Move the cyan and amber ships into their matching rings together. Reopen **Multiplayer** and choose **Disconnect** to leave.

The server exchanges WebRTC connection descriptions. It closes the setup sockets after delivering the answer. Player one runs the match and the two browsers exchange gameplay directly. The room code is a temporary invitation. Anyone with the code can try to claim the second slot. Share it through a private channel where you can verify the sender.

## Manual link without a server

1. Under **Manual link**, player one chooses **Host** and waits for **Your offer**. Use **Copy code** or select the entire code manually. Send it privately to player two.
2. Player two chooses **Join**, pastes the offer and selects **Create answer**. Send the resulting answer privately back to player one.
3. Player one pastes the answer and selects **Accept answer**. Keep both games open during setup. Exchange fresh codes for each connection.

Both direct modes use WebRTC without configured ICE servers or a relay. Connection descriptions include local network candidates and may reveal addresses to the peer and, for room codes, the signaling server. Use trusted players and servers. Browser privacy settings, guest Wi-Fi isolation and network address translation can prevent a direct connection. Try a dedicated match if either mode fails.

## Dedicated match

Start the same server and have both players select **Play on dedicated server**. The server runs the simulation and assigns the first two slots. Look for **Server · P1** and **Server · P2**. A dedicated client stays connected when the other client leaves.

The sample server listens on loopback by default and expects the origin of local files. The address `127.0.0.1` always points to the device running the browser. A hosted game needs a server that accepts its origin. Use a secure `wss://` endpoint for HTTPS pages. The demo has no accounts, authentication or automatic reconnection. Keep development rooms private. Do not enter credentials, fragments or URL parameters in the address.

## Browser transport contract

The [device adapter](../native/platform/netplay.js) handles setup and byte transfer. It never requests a microphone or camera. A room appends `/rooms` to the server's path, so a reverse proxy can serve both WebSockets under a prefix. Setup uses JSON text frames. The host submits its offer with `host` and receives `created` with the room number. The second player sends `join`, receives `offer` and sends `answer` for the host. A failed or expired room returns to offline play.

Direct gameplay uses one ordered, reliable WebRTC data channel. A dedicated gameplay WebSocket uses the base address and first requires a one-byte binary message containing 3 or 4. A wrong frame type or size disconnects the session.

Both transports then exchange 32-byte binary messages containing eight little-endian 32-bit words. Blood owns input interpretation, state validation and authority. The adapter retains the latest incoming packet, returns it once to `roina_net_poll` and zeroes the next empty read. The return value reports offline (0), host (1), guest (2) or the server slot (3 or 4). `roina_net_send` reports local acceptance only. It stops queuing new packets at 4096 buffered bytes. Disconnecting or restarting discards pending messages.

## Regression checks

With the HTML built, run the [two-tab test](../tools/qa-blood-netplay.mjs). Both server-based checks require a running local server on the default port.

| Mode | Command |
| --- | --- |
| Manual WebRTC | `node tools/qa-blood-netplay.mjs` |
| Room WebRTC | `node tools/qa-blood-netplay.mjs --rooms` |
| Dedicated match | `node tools/qa-blood-netplay.mjs --server` |

The test exercises desktop and mobile layouts, drives both players and reads their positions from both Blood instances. It then disconnects and restarts offline. Room coverage verifies that signaling ends before the match finishes and that a used code cannot be replayed.

When Chromium cannot enumerate a local network interface, append `--loopback` to either WebRTC command. The test process answers STUN binding requests on localhost and supplies that address to the two browser contexts. Chromium still negotiates and carries the actual data channel. The exported game keeps its empty ICE server list.
