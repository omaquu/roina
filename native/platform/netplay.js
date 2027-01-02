// Device only. Blood owns packet contents, authority and simulation.
// The packager includes this file only for a project that selects netplay.
const netDevice = (() => {
  const panel = document.createElement("details");
  panel.id = "netplay";
  panel.hidden = true;
  // All markup is constant. Peer descriptions and addresses stay in form values.
  panel.innerHTML = `
    <style>
      #netplay { position:absolute; top:max(6px,env(safe-area-inset-top)); left:50%; transform:translateX(-50%);
        width:max-content; max-width:calc(100% - 16px); margin:0; color:#e7f2ff; background:#101723f5; border:1px solid #495769;
        border-radius:16px; font:14px/1.35 system-ui,sans-serif; white-space:normal; box-sizing:border-box }
      #netplay summary { display:flex; gap:9px; align-items:center; justify-content:center;
        min-height:36px; padding:0 12px; font-weight:700; font-size:12px; list-style:none }
      #netplay summary::-webkit-details-marker { display:none }
      #netplay summary::after { content:"+" }
      #netplay[open] summary::after { content:"−" }
      body[data-touch] #netplay summary { min-height:44px }
      #netplay[open] { width:370px; box-shadow:0 10px 24px #0005 }
      #netplay section { display:grid; overflow:auto; gap:12px; padding:4px 14px 14px; box-sizing:border-box;
        overscroll-behavior:contain; max-height:calc(var(--net-height,60dvh) - 60px) }
      #netplay div, #netplay label { display:grid; gap:7px; min-width:0 }
      #netplay .net-row { display:flex }
      #netplay button, #netplay textarea, #netplay input { box-sizing:border-box; border-radius:9px;
        min-height:44px; padding:8px; border:1px solid #526179; color:inherit; background:#233147; font:inherit }
      #netplay button { flex:1; cursor:pointer; font-weight:650 }
      #netplay button:hover { border-color:#83e9d8 }
      #netplay #net-create, #netplay #net-apply { color:#102031; background:#83e9d8 }
      #netplay textarea, #netplay input { background:#09121f; width:100%; min-width:0; font-size:16px; resize:none }
      #netplay #net-room { flex:1 }
      #netplay #net-info:empty { display:none }
      #netplay #net-out[rows="1"] { text-align:center; font-size:24px; font-weight:700; letter-spacing:4px; font-variant-numeric:tabular-nums }
      #netplay #net-role { color:#ffc767; pointer-events:none }
      @media (max-width:380px) {
        #netplay:not([open]) summary { font-size:11px; gap:4px; padding:0 6px }
      }
      #netplay small { color:#c0cedf; font-size:12px }
    </style>
    <summary>Multiplayer <span id="net-role" role="status">Offline</span></summary>
    <section>
      <span id="net-info" role="status"></span>
      <div id="net-start">
        <small>Use a trusted server and share codes privately. Direct links may reveal network addresses.</small>
        <label>Server address
          <input id="net-url" type="url" autocomplete="off" spellcheck="false" autocapitalize="off"
            maxlength="2048" value="ws://127.0.0.1:8787">
        </label>
        <button id="net-create">Create room</button>
        <div class="net-row">
          <input id="net-room" aria-label="Room code" placeholder="8-digit code" inputmode="numeric"
            autocomplete="off" spellcheck="false" maxlength="8">
          <button id="net-enter">Join room</button>
        </div>
        <button id="net-connect">Play on dedicated server</button>
        <small>Manual link · Exchange codes without a server</small>
        <div class="net-row"><button id="net-host">Host</button><button id="net-join">Join</button></div>
      </div>
      <div id="net-outbox" hidden>
        <label><span id="net-label"></span><textarea id="net-out" rows="2" readonly spellcheck="false"></textarea></label>
        <button id="net-copy">Copy code</button>
      </div>
      <div id="net-inbox" hidden>
        <label><span id="net-prompt"></span>
          <textarea id="net-in" rows="2" spellcheck="false" autocomplete="off" autocapitalize="off" maxlength="32768"></textarea>
        </label>
        <button id="net-apply"></button>
      </div>
      <button id="net-leave" hidden>Cancel</button>
    </section>`;
  document.body.append(panel);
  const el = (name) => panel.querySelector("#net-" + name);
  const info = el("info"),
    incoming = el("in"),
    outgoing = el("out");
  const size = new ResizeObserver(() => {
    panel.style.setProperty("--net-height", screen.clientHeight + "px");
  });
  const rxWords = squadMode ? 322 : 8;
  if (squadMode) {
    for (const child of el("start").children) {
      if (!child.contains(el("url")) && child !== el("connect")) child.style.display = "none";
    }
    el("connect").textContent = "Join Squad server";
    el("url").value = "ws://127.0.0.1:8797";
  }
  let active, lastPolled;
  function reset(message = "") {
    const s = active;
    active = null;
    clearTimeout(s?.timer);
    s?.signal?.close();
    s?.link?.close();
    s?.rtc?.close();
    incoming.value = outgoing.value = el("room").value = "";
    el("start").hidden = false;
    el("outbox").hidden = el("inbox").hidden = el("leave").hidden = true;
    el("role").textContent = "Offline";
    info.textContent = message;
    panel.querySelector("section").scrollTop = 0;
  }

  function begin() {
    panel.querySelector("section").scrollTop = 0;
    active = { role: 0, pending: null };
    el("start").hidden = true;
    el("leave").hidden = false;
    el("leave").textContent = "Cancel";
    el("role").textContent = "Setup";
    el("copy").textContent = "Copy code";
    return active;
  }

  function watch(s, ms, message) {
    clearTimeout(s.timer);
    if (s.expires) ms = Math.min(ms, s.expires - performance.now());
    s.timer = setTimeout(() => {
      if (s === active) reset(message);
    }, ms);
  }

  function ready(s, role) {
    if (s !== active) return;
    clearTimeout(s.timer);
    s.role = role;
    s.signal?.close();
    el("role").textContent = role >= 3 ? "Server · P" + (role - 2) : role === 1 ? "Host · P1" : "Guest · P2";
    info.textContent = "Connected. Disconnect to return to offline play.";
    incoming.value = outgoing.value = el("room").value = "";
    el("inbox").hidden = el("outbox").hidden = true;
    el("leave").textContent = "Disconnect";
    panel.open = false;
    screen.focus();
  }

  function attach(s, link, peerRole = 0) {
    s.link = link;
    link.binaryType = "arraybuffer";
    link.onclose = link.onerror = () => {
      if (s === active) reset("Connection closed. Check the address or exchange new codes.");
    };
    if (peerRole) {
      // The receiving channel can already be open when datachannel fires.
      if (link.readyState === "open") ready(s, peerRole);
      else link.onopen = () => ready(s, peerRole);
    }
    link.onmessage = ({ data }) => {
      if (s !== active) return;
      if (data instanceof ArrayBuffer) {
        if (!peerRole && !s.role && data.byteLength === 1) {
          const role = new Uint8Array(data)[0];
          if (role >= 3 && role <= (squadMode ? 66 : 4)) return ready(s, role);
        }
        if (s.role && data.byteLength === rxWords * 4) {
          s.pending = data;
          return;
        }
      }
      reset("Unexpected network frame. Disconnected.");
    };
  }

  function address() {
    const endpoint = el("url").value.trim();
    let url;
    try {
      url = new URL(endpoint);
    } catch {}
    if (
      !url ||
      !/^wss?:\/\/[^/]/i.test(endpoint) ||
      /[\s\\?#]/.test(endpoint) ||
      !["ws:", "wss:"].includes(url.protocol) ||
      url.username ||
      url.password
    ) {
      info.textContent =
        "Enter a ws:// or wss:// server address without credentials or URL parameters.";
      return;
    }
    return url;
  }

  function server() {
    const url = address();
    if (!url) return;
    const s = begin();
    info.textContent = "Waiting for a server slot…";
    watch(s, 15000, "No server slot received. Check the address.");
    try {
      attach(s, new WebSocket(url.href));
    } catch {
      reset("Cannot open this server. Check the URL and browser permissions.");
    }
  }

  // Only short-code setup uses this socket. The RTC channel remains
  // independent when the server closes both sockets after forwarding the answer.
  function signal(s, first) {
    const unavailable = "Room unavailable or expired. Check the server and create a fresh room.";
    s.expect = first.type === "host" ? "created" : "offer";
    s.expires = performance.now() + 90000;
    info.textContent = "Contacting room server…";
    watch(s, 15000, unavailable);
    try {
      s.signal = new WebSocket(s.rooms);
    } catch {
      return reset("Cannot open this server. Check the URL and browser permissions.");
    }
    const socket = s.signal;
    socket.onclose = socket.onerror = () => {
      if (s === active && !s.role && s.expect !== "done") reset(unavailable);
    };
    socket.onopen = () => {
      if (s === active) socket.send(JSON.stringify(first));
    };
    socket.onmessage = async ({ data }) => {
      if (s !== active || s.role) return;
      try {
        if (typeof data !== "string" || data.length > 33000) return reset(unavailable);
        const msg = JSON.parse(data);
        if (msg.type !== s.expect) return reset(unavailable);
        if (s.expect === "created" && typeof msg.room === "string" && /^\d{8}$/.test(msg.room)) {
          s.expect = "answer";
          outgoing.rows = 1;
          outgoing.value = msg.room;
          el("label").textContent = "Your room code";
          el("outbox").hidden = false;
          info.textContent = "Share this code privately. It works once and expires in 90 seconds.";
          watch(s, 90000, unavailable);
        } else if (s.expect === "offer" || s.expect === "answer") {
          s.expect = s.expect === "offer" ? "reply" : "done";
          if (typeof msg.code !== "string") return reset(unavailable);
          await apply(s, msg.code);
        } else reset(unavailable);
      } catch {
        if (s === active) reset(unavailable);
      }
    };
  }

  const label = "roina-v1";
  function peer(s, host) {
    const rtc = (s.rtc = new RTCPeerConnection({ iceServers: [] }));
    rtc.onconnectionstatechange = () => {
      if (s === active && ["failed", "closed", "disconnected"].includes(rtc.connectionState))
        reset("Peer disconnected. Exchange new codes to reconnect.");
    };
    if (host) attach(s, rtc.createDataChannel(label, { ordered: true }), 1);
    rtc.ondatachannel = ({ channel }) => {
      if (
        s !== active ||
        s.link ||
        channel.label !== label ||
        !channel.ordered ||
        channel.maxRetransmits != null ||
        channel.maxPacketLifeTime != null
      ) {
        channel.close();
        return;
      }
      attach(s, channel, 2);
    };
  }

  function ask(host) {
    el("prompt").textContent = host ? "Paste the guest's answer" : "Paste the host's offer";
    el("apply").textContent = host ? "Accept answer" : "Create answer";
    el("inbox").hidden = false;
  }

  // Exchange one complete description per side, either manually or via the room.
  async function publish(s, host) {
    const rtc = s.rtc;
    const complete = () => {
      if (s !== active || rtc.iceGatheringState !== "complete" || !rtc.localDescription) return;
      rtc.onicegatheringstatechange = null;
      const { type, sdp } = rtc.localDescription;
      const code = "roina1-" + type + "-" + btoa(sdp);
      // Chromium can prune every guest candidate if its outbound ICE check
      // already established a peer-reflexive pair. Forward its complete answer.
      const paired = !host && ["connected", "completed"].includes(rtc.iceConnectionState);
      if ((!paired && !/^a=candidate:/m.test(sdp)) || code.length > 32768)
        return reset("No usable direct link. Try the dedicated server.");
      if (s.rooms) {
        if (host) return signal(s, { type: "host", code });
        if (s.signal.readyState !== WebSocket.OPEN)
          return reset("Room closed. Create a fresh room.");
        s.signal.send(JSON.stringify({ type: "answer", code }));
        s.expect = "done";
        info.textContent = "Connecting to host…";
        watch(s, 20000, "Direct connection failed. Try the dedicated server.");
        return;
      }
      outgoing.rows = 2;
      outgoing.value = code;
      el("label").textContent = host ? "Your offer" : "Your answer";
      el("outbox").hidden = false;
      if (host) ask(true);
      info.textContent = host
        ? "Send this offer privately to the second player."
        : "Send this answer back to the host.";
      watch(s, 180000, "Code exchange timed out. Create a fresh offer.");
    };
    info.textContent = "Gathering local addresses…";
    watch(s, 15000, "Cannot gather addresses. Try a dedicated server.");
    rtc.onicegatheringstatechange = complete;
    await rtc.setLocalDescription(host ? await rtc.createOffer() : await rtc.createAnswer());
    if (rtc.onicegatheringstatechange) complete();
  }

  async function apply(s, code = incoming.value.trim()) {
    const type = s.rtc ? "answer" : "offer";
    const prefix = "roina1-" + type + "-";
    let sdp;
    try {
      if (code.length <= 32768 && code.startsWith(prefix)) sdp = atob(code.slice(prefix.length));
    } catch {}
    if (
      !sdp ||
      !sdp.startsWith("v=0\r\n") ||
      sdp.match(/^m=/gm)?.length !== 1 ||
      !/^m=application \d+ UDP\/DTLS\/SCTP webrtc-datachannel\r?$/m.test(sdp) ||
      !/^a=ice-ufrag:/m.test(sdp) ||
      !/^a=ice-pwd:/m.test(sdp) ||
      (type === "offer" && !/^a=candidate:/m.test(sdp))
    ) {
      if (s.rooms) return reset("Invalid room data. Create a fresh room.");
      info.textContent = "Paste a complete Roina " + type + " code.";
      return;
    }
    incoming.value = "";
    el("inbox").hidden = el("outbox").hidden = true;
    outgoing.value = "";
    info.textContent = "Connecting…";
    watch(s, 20000, "Direct connection failed. Try the dedicated server.");
    if (!s.rtc) peer(s, false);
    await s.rtc.setRemoteDescription({ type, sdp });
    if (s === active && type === "offer") await publish(s, false);
  }

  panel.addEventListener("keydown", (e) => {
    e.stopPropagation();
    if (e.key === "Escape") {
      e.preventDefault();
      panel.open = false;
      screen.focus();
    }
  });
  panel.addEventListener("toggle", () => {
    if (!panel.open && panel.contains(document.activeElement)) screen.focus();
  });
  panel.addEventListener("click", async (event) => {
    if (!event.isTrusted || panel.hidden || !panel.open) return;
    const id = event.target.id;
    if (id === "net-leave") return reset();
    if (id === "net-connect" && !active) return server();
    if (squadMode) return;
    if (id === "net-copy" && outgoing.value) {
      const current = active;
      outgoing.focus();
      outgoing.select();
      try {
        await navigator.clipboard.writeText(outgoing.value);
        if (current === active) el("copy").textContent = "Copied";
      } catch {
        if (current === active) el("copy").textContent = "Selected · copy manually";
      }
      return;
    }
    if (active && id !== "net-apply") return;
    if (!active && !["net-host", "net-join", "net-create", "net-enter"].includes(id)) return;
    const room = el("room").value.trim();
    const rooms = id === "net-create" || id === "net-enter";
    if (id === "net-enter" && !/^\d{8}$/.test(room)) {
      info.textContent = "Enter the 8-digit room code.";
      return;
    }
    const url = rooms && address();
    if (rooms && !url) return;
    const s = active || begin();
    try {
      if (rooms) {
        url.pathname = url.pathname.replace(/\/+$/, "") + "/rooms";
        s.rooms = url.href;
        el("room").value = "";
        if (id === "net-enter") return signal(s, { type: "join", room });
      }
      if (id === "net-host" || id === "net-create") {
        peer(s, true);
        await publish(s, true);
      } else if (id === "net-join") {
        info.textContent = "Ask the host for their private code.";
        ask(false);
      } else if (id === "net-apply") await apply(s);
    } catch {
      if (s === active)
        reset("Cannot open this link. Check WebRTC support and exchange fresh codes.");
    }
  });

  function words(ptr, n, expected = 8) {
    ptr >>>= 0;
    const buffer = wasm?.memory.buffer;
    if (n !== expected || !buffer || ptr & 3 || ptr + 4 * n > buffer.byteLength) return null;
    return new Int32Array(buffer, ptr, n);
  }

  return {
    start() {
      if (replay) return;
      reset();
      panel.hidden = false;
      size.observe(screen);
    },
    close() {
      size.disconnect();
      panel.hidden = true;
      panel.open = false;
      reset();
    },
    imports: {
      roina_net_poll(ptr, n) {
        const dst = words(ptr, n, rxWords);
        if (!dst) return 0;
        // Preserve the fresh snapshot but let Blood reset the old session
        // when a replacement connection reused its seat between frames.
        const switched = lastPolled && lastPolled !== active;
        lastPolled = active;
        if (switched) return 0;
        if (active?.pending) {
          dst.set(new Int32Array(active.pending));
          active.pending = null;
        } else dst.fill(0);
        return active?.role || 0;
      },
      roina_net_send(ptr, n) {
        if (!active?.role) return 0;
        const src = words(ptr, n);
        const link = active.link;
        if (
          !src ||
          link.bufferedAmount >= 4096 ||
          link.readyState !== (active.rtc ? "open" : WebSocket.OPEN)
        )
          return 0;
        try {
          link.send(src.slice());
          return 1;
        } catch {
          reset("Delivery failed. Disconnected.");
          return 0;
        }
      },
    },
  };
})();
