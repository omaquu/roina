// Exercise two real exported games. The default uses a direct RTCDataChannel.
// With --rooms or --server, run tools/duet-server.py on its default ports first.
import assert from "node:assert/strict";
import { createSocket } from "node:dgram";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

const dedicated = process.argv.includes("--server");
const rooms = process.argv.includes("--rooms");
const loopback = process.argv.includes("--loopback");
assert.ok(!dedicated || !(rooms || loopback), "Select only one transport");
const endpoint = "ws://127.0.0.1:8787";
const url = pathToFileURL("dist-web/duet.html").href + "?qa";
const errors = [],
  sockets = [],
  sent = [],
  received = [];
let closed = 0;

// Some network namespaces expose no interfaces to Chromium. Answer only
// local STUN Binding Requests with the sender's own XOR-MAPPED-ADDRESS.
// The browser still performs all ICE, DTLS and data-channel operations.
async function localBinding() {
  const udp = createSocket("udp4");
  udp.on("message", (packet, sender) => {
    const cookie = 0x2112a442;
    if (
      sender.address !== "127.0.0.1" ||
      packet.length < 20 ||
      packet.readUInt16BE() !== 1 ||
      packet.readUInt32BE(4) !== cookie
    )
      return;
    const out = Buffer.alloc(32);
    out.writeUInt16BE(0x101); // Binding Success Response
    out.writeUInt16BE(12, 2);
    packet.copy(out, 4, 4, 20); // Cookie and transaction ID
    out.writeUInt16BE(0x20, 20);
    out.writeUInt16BE(8, 22);
    out.writeUInt16BE(1, 24); // IPv4
    out.writeUInt16BE(sender.port ^ (cookie >>> 16), 26);
    out.writeUInt32BE(0x7f000001 ^ cookie, 28);
    udp.send(out, sender.port, "127.0.0.1");
  });
  await new Promise((resolve, reject) => {
    udp.once("error", reject);
    udp.bind(0, "127.0.0.1", resolve);
  });
  return udp;
}
const binding = loopback ? await localBinding() : null;
const browser = await chromium.launch({
  args: [
    "--enable-unsafe-swiftshader",
    // The test exchanges its own two local codes, including loopback on CI.
    "--allow-loopback-in-peer-connection",
    "--disable-features=WebRtcHideLocalIpsWithMdns",
  ],
});

async function client(phone) {
  const page = await browser.newPage({
    viewport: phone ? { width: 320, height: 568 } : { width: 720, height: 440 },
    hasTouch: phone,
    isMobile: phone,
  });
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (r.url() !== url && !/^(data:|blob:)/.test(r.url()))
      errors.push(r.url());
  });
  page.on("websocket", (ws) => {
    sockets.push(ws.url());
    ws.on("close", () => closed++);
    if (rooms) {
      // Record only frame types. Do not log addresses or private codes.
      ws.on("framesent", ({ payload }) => sent.push(JSON.parse(payload).type));
      ws.on("framereceived", ({ payload }) =>
        received.push(JSON.parse(payload).type),
      );
    }
  });
  if (binding) {
    await page.addInitScript((port) => {
      const Native = window.RTCPeerConnection;
      window.RTCPeerConnection = class extends Native {
        constructor(options) {
          if (options.iceServers.length !== 0)
            throw Error("Unexpected default ICE service");
          super({
            ...options,
            iceServers: [{ urls: "stun:127.0.0.1:" + port }],
          });
        }
      };
    }, binding.address().port);
  }
  await page.goto(url);
  await page.waitForFunction(
    () => window.roina?.frames >= 2 || document.body.dataset.state === "error",
  );
  assert.equal(
    await page.getAttribute("body", "data-state"),
    "running",
    await page.textContent("#status"),
  );
  assert.equal(await page.evaluate(() => roina.net(8)), 0);
  await page.click("#netplay summary");
  return page;
}

async function role(page, mode) {
  await page.waitForFunction((n) => roina.net(8) === n, mode);
}

async function setup(page) {
  // Synthetic clicks and typing game keys into a field must be inert.
  await page.evaluate(() => document.getElementById("net-connect").click());
  await page.locator("#net-url").fill("");
  await page
    .locator("#net-url")
    .pressSequentially("ws://name:password@localhost");
  assert.equal(
    await page.inputValue("#net-url"),
    "ws://name:password@localhost",
  );
  await page.click("#net-connect");
  assert.match(await page.textContent("#net-info"), /without credentials/);
  await page.fill("#net-url", endpoint + "/lobby?room=12345678");
  await page.click("#net-create");
  assert.match(await page.textContent("#net-info"), /URL parameters/);
  await page.fill("#net-url", endpoint);
  await page.fill("#net-room", "1234ab78");
  await page.click("#net-enter");
  assert.match(await page.textContent("#net-info"), /8-digit/);
  await page.click("#net-join");
  await page.fill("#net-in", "roina1-offer-<img src=x>");
  await page.click("#net-apply");
  assert.match(await page.textContent("#net-info"), /complete Roina offer/);
  await page.click("#net-leave");
  assert.equal(await page.inputValue("#net-in"), "");
  await role(page, 0);
}

async function phoneLayout(page) {
  for (const viewport of [
    { width: 568, height: 320 },
    { width: 320, height: 568 },
  ]) {
    await page.setViewportSize(viewport);
    await page.waitForFunction(() => {
      const box = document.querySelector("#netplay").getBoundingClientRect();
      return (
        box.bottom <=
          document.querySelector("#touch").getBoundingClientRect().top &&
        box.left >= 0 &&
        box.right <= innerWidth
      );
    });
  }
}

async function code(page, type) {
  await page.waitForFunction(
    () =>
      document.querySelector("#net-out").value ||
      document.querySelector("#net-role").textContent === "Offline",
  );
  const value = await page.inputValue("#net-out");
  const prefix = "roina1-" + type + "-";
  assert.ok(value.startsWith(prefix), await page.textContent("#net-info"));
  const sdp = Buffer.from(value.slice(prefix.length), "base64").toString(
    "ascii",
  );
  if (type === "offer") assert.match(sdp, /^a=candidate:/m);
  assert.match(sdp, /^a=ice-ufrag:/m);
  assert.match(sdp, /^a=ice-pwd:/m);
  assert.match(sdp, /^m=application /m);
  return value;
}

async function room(a, b) {
  await a.click("#net-create");
  await a.waitForFunction(
    () =>
      document.querySelector("#net-out").value ||
      document.querySelector("#net-role").textContent === "Offline",
  );
  const number = await a.inputValue("#net-out");
  assert.match(number, /^\d{8}$/, await a.textContent("#net-info"));
  await b.fill("#net-room", number);
  await b.click("#net-enter");
  await Promise.all([role(a, 1), role(b, 2)]);
  assert.equal(await a.inputValue("#net-out"), "");
  assert.equal(await b.inputValue("#net-room"), "");
  assert.deepEqual(sent, ["host", "join", "answer"]);
  assert.deepEqual(received, ["created", "offer", "answer"]);
  return number;
}

async function peer(a, b) {
  await a.click("#net-host");
  const offer = await code(a, "offer");
  await b.click("#net-join");
  await b.fill("#net-in", offer);
  await b.click("#net-apply");
  const answer = await code(b, "answer");
  await a.fill("#net-in", answer);
  await a.click("#net-apply");
  await Promise.all([role(a, 1), role(b, 2)]);
}

async function server(a, b) {
  await a.click("#net-connect");
  await role(a, 3);
  await b.click("#net-connect");
  await role(b, 4);
}

async function motion(a, b) {
  // Both independent players must reach both simulations. No shared JS state.
  const snapshot = (page) =>
    page.evaluate(() => Array.from({ length: 8 }, (_, i) => roina.net(i)));
  await Promise.all([a.keyboard.down("w"), b.keyboard.down("s")]);
  try {
    await Promise.all(
      [a, b].map((p) =>
        p.waitForFunction(() => roina.net(3) < 480 && roina.net(5) > 520),
      ),
    );
  } finally {
    await Promise.all([a.keyboard.up("w"), b.keyboard.up("s")]);
  }
  // Release must travel back too. Wait for the final stationary snapshots.
  const deadline = Date.now() + 10000;
  let previous;
  do {
    const [left, right] = await Promise.all([snapshot(a), snapshot(b)]);
    const scene = left.slice(2);
    if (
      previous &&
      left[1] > previous[1] &&
      scene.every((x, i) => x === right[i + 2] && x === previous[i + 2])
    ) {
      assert.ok(scene[1] < 480 && scene[3] > 520);
      return;
    }
    previous = left;
    await a.waitForFunction((t) => roina.net(1) >= t + 5, left[1]);
  } while (Date.now() < deadline);
  assert.fail("Players did not settle on the same positions after release");
}

try {
  const [a, b] = await Promise.all([client(false), client(true)]);
  await setup(a);
  await phoneLayout(b);
  assert.deepEqual(sockets, []);
  let number;
  if (dedicated) await server(a, b);
  else if (rooms) number = await room(a, b);
  else await peer(a, b);
  await motion(a, b);
  if (rooms)
    assert.equal(closed, 2, "Both signaling sockets closed during direct play");
  await a.click("#netplay summary");
  await a.click("#net-leave");
  await role(a, 0);
  if (dedicated) {
    await b.click("#netplay summary");
    await b.click("#net-leave");
  }
  await role(b, 0);
  if (rooms) {
    // A code cannot be replayed after its first successful join.
    await b.click("#netplay summary");
    await b.fill("#net-room", number);
    await b.click("#net-enter");
    await b.waitForFunction(() =>
      document.querySelector("#net-info").textContent.includes("unavailable"),
    );
    await role(b, 0);
    assert.deepEqual(sent, ["host", "join", "answer", "join"]);
    assert.equal(received.at(-1), "error");
  }
  await a.click("#netplay summary");
  await a.keyboard.press("Escape");
  await a.waitForSelector("#restart");
  assert.equal(await a.locator("#netplay").isVisible(), false);
  await a.click("#restart");
  await a.waitForFunction(() => window.roina?.frames >= 2);
  await role(a, 0);
  assert.deepEqual(
    sockets,
    dedicated
      ? [endpoint + "/", endpoint + "/"]
      : rooms
        ? Array(3).fill(endpoint + "/rooms")
        : [],
  );
  assert.deepEqual(errors, []);
  console.log(
    "Duet",
    dedicated ? "dedicated WS" : rooms ? "room WebRTC" : "manual WebRTC",
    "· two players, movement, release, disconnect, restart passed",
  );
} finally {
  binding?.close();
  await browser.close();
}
