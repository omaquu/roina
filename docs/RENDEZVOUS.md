# Pair two connections with a room code

[Rendezvous](../native/modules/rendezvous/rooms.blood) is a Blood registry for exchanging a host offer and one guest answer. One instance holds **64 simultaneous rooms**. A room expires **90 seconds after creation**, including the time spent waiting for a guest.

The adapter opens connections, proposes random eight-digit codes, stores the opaque messages and delivers them to the IDs returned by Blood. The registry tracks only connection IDs, room codes and whole seconds. It performs no I/O. Gameplay traffic and the connection between peers have their own lifetime.

## Try a handoff without a network

The [agent probe](../native/api/rendezvous.blood) starts with an empty registry, host 1 and guest 2. It creates a room, attempts to join, submits an answer twice and finally asks the host to leave.

```sh
python3 tools/modules.py call rendezvous '{}'
python3 tools/modules.py call rendezvous '{"join_delay":89,"answer_delay":1}'
python3 tools/modules.py call rendezvous '{"sender":1}'
```

All inputs are integers. The default `code` and `join_code` are both 12345678, each in 0–99999999. The guest arrives after `join_delay` seconds, default 2. The answer follows `answer_delay` seconds later, default 1. Both delays accept 0–3600. The `sender` defaults to 2 and accepts any positive signed 32-bit ID.

| Scenario | created | joined | answered | replay | left |
|---|---:|---:|---:|---:|---:|
| Guest answers in time | 1 | 1 | 1 | −1 | −1 |
| Guest arrives at 89 s, answers at 90 s | 1 | 1 | −1 | −1 | −1 |
| Host tries to answer | 1 | 1 | −1 | −1 | 2 |
| Wrong join code, host leaves before expiry | 1 | −1 | −1 | −1 | 0 |

An accepted answer consumes the room immediately. A second answer or a close on that consumed room finds no active membership.

## Use the registry in Blood

Keep one `rendezvous.create()` result per signaling service. Serialize calls to `rendezvous.route(mut registry,event,id,code,now)` on its owner. Assign each live connection a distinct positive `i32` from the transport. Keep that ID stable until close. Measure elapsed seconds from a monotonic clock. Repeated timestamps are allowed. A negative or decreasing timestamp returns −1. Other calls first clear all expired rooms.

| Event | Input | Successful result |
|---|---|---|
| 1 · HOST | New connection ID and candidate code | Host ID |
| 2 · JOIN | Separate connection ID and room code | Host ID to find the stored offer |
| 3 · ANSWER | Joined guest ID | Host ID to receive the answer |
| 4 · LEAVE | Either connection ID | Counterpart ID or 0 if no guest joined |
| 5 · CLEAN | Only the timestamp matters | Number of rooms expired by this call |

Only HOST and JOIN use the code argument. Display integer codes with leading zeros so code 0 appears as `00000000`. Once a guest joins, that room rejects further joins. ANSWER and LEAVE release the whole room. A newly issued room may later reuse a released code.

−1 indicates invalid input, missing membership, a duplicate active connection or a disallowed operation. Only HOST can return −2 for a collision or −3 for a full registry. Retry a collision with a fresh candidate. A full registry can still admit guests to waiting rooms. The transport must discard its own stored messages on completion, disconnect and timeout. CLEAN returns a count, so retain deadlines for the opaque messages at the adapter boundary.

## Native bridge

Stage `rooms.blood` and [server/bridge.blood](../native/modules/rendezvous/server/bridge.blood) in a Blood 0.0.28 package named `rendezvous`. Declare the three exports in `Ffi.symbols`. Build the package as a shared library and keep a separate caller-owned buffer for each registry.

- `roina_room_registry_size()` returns the required byte count as `u32`. Allocate with at least four-byte alignment.
- `roina_room_registry_open(registry)` initializes the buffer and returns void. Reopening clears all rooms and resets the clock.
- `roina_room_route(registry,event,id,code,now)` takes that buffer pointer and four signed 32-bit values. Its signed 32-bit result follows the table above.

Run `blood check`, `blood lint`, `blood test --engine native --release --guard` and `blood test --engine native --release --guard --seeds 0:128` on the staged package. The tests cover the expiry boundary, cross-room ownership, duplicate answers, disconnection, slot reuse, signed integer limits and the registry reset.
