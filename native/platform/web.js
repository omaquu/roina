// Worker entry point. This function runs in a Blob with its own WASM instance.
// Only pure jobs can run here. Any attempt to access a device falls back to
// the normal serial path rather than returning fabricated host values.
function runJobs() {
  let wasm, output, input;
  self.onmessage = ({ data: { module, id, snapshot } }) => {
    try {
      if (module) {
        const imports = Object.create(null);
        for (const entry of WebAssembly.Module.imports(module)) {
          const namespace = (imports[entry.module] ??= Object.create(null));
          namespace[entry.name] = () => {
            throw Error("Unavailable in worker");
          };
        }
        imports.env.roina_now = () => performance.now() / 1000;
        imports.env.roina_job_result = (ptr, n) => {
          if (output || n < 0 || n > 4 * 1024 * 1024)
            throw Error("Invalid job result");
          output = n
            ? new Float32Array(wasm.memory.buffer, ptr >>> 0, n).slice()
            : new Float32Array();
          return 1;
        };
        wasm = new WebAssembly.Instance(module, imports).exports;
        wasm.__wasm_call_ctors?.();
      }
      output = null;
      // Each live batch sends one immutable snapshot per lane. Subsequent
      // messages in that batch contain only an ID. Blood borrows a private copy.
      if (snapshot) input = snapshot;
      let status;
      if (input) {
        const ptr = wasm.blood_alloc(input.byteLength, 16) >>> 0;
        if (!ptr) throw Error("Snapshot allocation failed");
        try {
          new Int32Array(wasm.memory.buffer, ptr, input.length).set(input);
          status = wasm.roina_live_job(id, ptr, input.length);
        } finally {
          wasm.blood_free(ptr, input.byteLength);
        }
      } else status = wasm.roina_job(id);
      if (status !== 1 || !output) throw Error("Job failed");
      self.postMessage(output, [output.buffer]);
    } catch {
      self.postMessage(null);
    }
  };
}

// The timer covers roina_begin through roina_present. Poll one older frame
// at a time. When all four slots are busy, skip timing new draws.
function createTimer(gl) {
  const ext = gl.getExtension("EXT_disjoint_timer_query_webgl2");
  if (!ext) return null;
  const idle = [],
    pending = [];
  let active;
  function end() {
    if (!active) return;
    gl.endQuery(ext.TIME_ELAPSED_EXT);
    pending.push(active);
    active = null;
  }
  function clear() {
    end();
    for (const slot of pending) gl.deleteQuery(slot.query);
    for (const slot of idle) gl.deleteQuery(slot.query);
    pending.length = idle.length = 0;
  }
  return {
    begin(id) {
      if (active || !id || pending.length === 4) return;
      const slot = idle.pop() ?? { query: gl.createQuery() };
      if (!slot.query) return;
      active = slot;
      active.id = id;
      gl.beginQuery(ext.TIME_ELAPSED_EXT, active.query);
    },
    end,
    poll(stats) {
      if (!pending.length) return;
      const slot = pending[0];
      const ready = gl.getQueryParameter(slot.query, gl.QUERY_RESULT_AVAILABLE);
      if (gl.getParameter(ext.GPU_DISJOINT_EXT)) {
        clear();
        return;
      }
      if (!ready) return;
      const ns = gl.getQueryParameter(slot.query, gl.QUERY_RESULT);
      if (Number.isFinite(ns) && ns >= 0) {
        stats[3] = ns * 1e-9;
        stats[4] = slot.id;
      }
      idle.push(pending.shift());
    },
    clear,
  };
}

// WebGL2 implementation of roina.Host. The WASM program owns the scene, shaders,
// controls, simulation and frame loop decisions just as it does on desktop.
export function createHost(canvas, onTrace, freshCanvas) {
  const status = document.getElementById("status");
  const decoder = new TextDecoder();
  let vertexBank = null,
    gpu,
    prepareGPU;
  const meshes = new Map(),
    held = new Set();
  const bindings = [
    ["Escape"],
    ["KeyW", "ArrowUp"],
    ["KeyS", "ArrowDown"],
    ["KeyA", "ArrowLeft"],
    ["KeyD", "ArrowRight"],
    ["KeyP", "Space"],
    ["KeyR"],
    ["KeyC"],
  ];
  const raw = [
    ["Escape"],
    ["ArrowUp"],
    ["ArrowDown"],
    ["ArrowLeft"],
    ["ArrowRight"],
    ["Space"],
    [],
    [],
  ];
  const controls = new Set(bindings.flat());
  const letters = Array.from(
    { length: 26 },
    (_, i) => "Key" + String.fromCharCode(65 + i),
  );
  const padBits = [0, 1, 2, 3, 8, 9, 12, 13, 14, 15];
  for (const code of letters) controls.add(code);
  // Preserve action taps that start and end between two animation frames.
  const pressed = new Set();
  const deck = document.getElementById("touch");
  const pointers = new Map();
  let touchHeld = 0, touchTaps = 0;
  let highDetail = false;
  function clearTouch() {
    for (const button of pointers.values()) button.classList.remove("down");
    pointers.clear();
    touchHeld = touchTaps = 0;
  }
  function releaseKeys() {
    held.clear();
    pressed.clear();
    clearTouch();
  }
  let memory,
    data,
    gl,
    program,
    model,
    frame,
    lights,
    events,
    lost = false;
  const sources = new Set();
  let audioEnabled,
    audio,
    queuedUntil = 0;
  // One batch at a time. Startup workers retire before drawing. Live jobs
  // keep their private WASM instances until cancel, failure or context loss.
  const workers = [];
  let workerURL,
    liveModule,
    batch,
    failed = false;

  function stopWorkers() {
    for (const worker of workers) {
      worker.onmessage = worker.onerror = worker.onmessageerror = null;
      worker.terminate();
    }
    workers.length = 0;
    if (workerURL) URL.revokeObjectURL(workerURL);
    workerURL = null;
  }
  function cancelJobs(error = false) {
    failed = error && batch?.revision != null;
    stopWorkers();
    if (batch) {
      clearTimeout(batch.timeout);
      batch.resolve?.(0);
      batch = null;
    }
  }
  function clearJobs() {
    if (batch?.done) batch = null;
  }

  // At most four private input snapshots, one in-flight job per worker,
  // 16 MiB per result, 64 MiB retained. Settle in job ID order.
  function dispatch(module, count, revision, ptr, words, profile, resolve) {
    const work = (batch = {
      revision,
      resolve,
      parts: new Array(count),
      total: 0,
      ready: false,
      done: false,
      start: profile ? performance.now() : 0,
      dispatch: 0,
    });
    let next = 0,
      completed = 0;
    const fail = () => {
      if (batch === work) cancelJobs(true);
    };
    work.timeout = setTimeout(fail, 15000);
    try {
      // Copy the borrowed input before returning, never the entire WASM heap.
      const snapshot = words
        ? new Int32Array(memory.buffer, ptr >>> 0, words).slice()
        : null;
      if (!workerURL) {
        const source = new Blob([`(${runJobs.toString()})()`], {
          type: "text/javascript",
        });
        workerURL = URL.createObjectURL(source);
      }
      work.width = Math.min(4, count, navigator.hardwareConcurrency || 1);
      for (let i = 0; i < work.width; i++) {
        const fresh = !workers[i];
        const worker = (workers[i] ??= new Worker(workerURL));
        let id = next++;
        worker.onerror = (e) => {
          e.preventDefault();
          fail();
        };
        worker.onmessageerror = fail;
        worker.onmessage = ({ data }) => {
          if (batch !== work || work.done) return;
          if (
            !(data instanceof Float32Array) ||
            data.length > 4 * 1024 * 1024 ||
            work.total + data.length > 16 * 1024 * 1024
          )
            return fail();
          work.parts[id] = data;
          work.total += data.length;
          if (++completed === count) {
            if (!work.total) return fail();
            clearTimeout(work.timeout);
            work.done = true;
            if (profile) work.seconds = (performance.now() - work.start) / 1000;
            // Do not retain the result buffers through idle worker callbacks.
            for (const lane of workers) {
              lane.onmessage = lane.onerror = lane.onmessageerror = null;
            }
            if (resolve) {
              stopWorkers();
              work.ready = true;
              resolve(work.width);
            }
          } else if (next < count) {
            id = next++;
            try {
              worker.postMessage({ id });
            } catch {
              fail();
            }
          }
        };
        worker.postMessage({ module: fresh ? module : null, id, snapshot });
      }
      if (profile) work.dispatch = (performance.now() - work.start) / 1000;
      return 1;
    } catch {
      fail();
      return 0;
    }
  }

  async function prepare(compiled, exports, profile = false) {
    cancelJobs();
    if (prepareGPU) await prepareGPU(exports);
    liveModule = exports.roina_live_job ? compiled : null;
    if (!memory || !exports.roina_job || typeof Worker === "undefined")
      return 0;
    let count;
    try {
      count = exports.roina_job_count?.();
    } catch {
      return 0;
    }
    if (!Number.isInteger(count) || count < 1 || count > 256) return 0;
    return new Promise((resolve) => {
      dispatch(compiled, count, null, 0, 0, profile, resolve);
    });
  }

  let stats,
    timer,
    profileFrame = -1;
  function clearProfile() {
    timer?.clear();
    stats = timer = null;
    profileFrame = -1;
  }

  function unlockAudio(event) {
    if (!event.isTrusted || audioEnabled?.() !== 1) return;
    try {
      audio ??= new AudioContext({ latencyHint: "interactive" });
      if (audio.state === "suspended") audio.resume().catch(() => {});
    } catch {
      // Device access is optional and can be denied by the browser.
    }
  }
  function flush() {
    for (const source of sources) {
      source.onended = null;
      source.stop();
      source.disconnect();
    }
    sources.clear();
    queuedUntil = 0;
  }
  function sound(ptr, n) {
    if (n === 0) {
      flush();
      return 1;
    }
    if (audio?.state !== "running" || n < 0 || n % 2 || n > 24000) return 0;
    const now = audio.currentTime;
    // A small initial lead absorbs a late animation frame without increasing
    // the queue cap. Continue an active stream on its existing timeline.
    const duration = n / 96000;
    const lead =
      !queuedUntil || now - queuedUntil > 0.25
        ? Math.min(0.025, 0.25 - duration)
        : 0;
    const start = Math.max(now + lead, queuedUntil);
    const end = start + duration;
    if (end > now + 0.250001 || sources.size >= 64) return 0;
    try {
      // AudioBuffer owns both planes. No WASM view survives this call.
      const pcm = new Float32Array(memory.buffer, ptr, n);
      const buffer = audio.createBuffer(2, n / 2, 48000);
      for (let channel = 0; channel < 2; channel++) {
        const samples = buffer.getChannelData(channel);
        for (let i = 0; i < samples.length; i++)
          samples[i] = pcm[2 * i + channel];
      }
      const source = audio.createBufferSource();
      source.buffer = buffer;
      source.connect(audio.destination);
      source.onended = () => {
        source.disconnect();
        sources.delete(source);
      };
      source.start(start);
      sources.add(source);
      queuedUntil = end;
      return 1;
    } catch {
      return 0;
    }
  }
  function readPad(keys) {
    keys.fill(0, 10, 14);
    try {
      for (const pad of navigator.getGamepads?.() ?? []) {
        if (!pad?.connected || pad.mapping !== "standard") continue;
        keys[10] = 1;
        for (let i = 0; i < 2; i++) {
          const value = Math.max(-1, Math.min(1, pad.axes[i] || 0));
          keys[11 + i] = Math.round(value * 32767);
        }
        for (const i of padBits) {
          if (pad.buttons[i]?.pressed) keys[13] |= 1 << i;
        }
        break;
      }
    } catch {
      // Permissions Policy can disable Gamepad access.
      keys.fill(0, 10, 14);
    }
  }

  function message(value) {
    if (status && status.textContent !== value) status.textContent = value;
  }
  function text(ptr, n) {
    return decoder.decode(new Uint8Array(memory.buffer, ptr, n));
  }
  function floats() {
    // A growing WASM arena can detach the previous buffer between imports.
    if (data?.buffer !== memory.buffer) data = new Float32Array(memory.buffer);
    return data;
  }
  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    let scale = Math.min(2, window.devicePixelRatio || 1);
    if (deck && !deck.hidden) {
      // Limit fill rate on phones without changing the CSS layout.
      scale = Math.min(scale, highDetail ? 2 : 1,
        Math.sqrt((highDetail ? 2073600 : 921600) / Math.max(1, w * h)));
    }
    const width = Math.max(1, Math.round(w * scale));
    const height = Math.max(1, Math.round(h * scale));
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
  }
  function drawGeometry(mesh) {
    gl.bindVertexArray(mesh.vao);
    if (mesh.indexed)
      gl.drawElements(gl.TRIANGLES, mesh.count, gl.UNSIGNED_SHORT, mesh.offset);
    else gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
  }
  function drawGroup(list) {
    const bank = vertexBank;
    let batch = !!bank?.multi;
    if (batch) {
      for (let i = 0; i < list.length; i++) {
        const mesh = meshes.get(list[i]);
        if (!mesh.indexed) {
          batch = false;
          break;
        }
        bank.sizes[i] = mesh.count;
        bank.offsets[i] = mesh.offset;
      }
    }
    if (batch) {
      gl.bindVertexArray(bank.vao);
      bank.multi.multiDrawElementsWEBGL(
        gl.TRIANGLES,
        bank.sizes,
        0,
        gl.UNSIGNED_SHORT,
        bank.offsets,
        0,
        list.length,
      );
    } else {
      for (const id of list) drawGeometry(meshes.get(id));
    }
    if (stats) stats[2] += batch ? 1 : list.length;
  }
  function bindAttributes() {
    for (let i = 0; i < 3; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, i === 2 ? 4 : 3, gl.FLOAT, false, 40, i * 12);
    }
  }
  function uploadIndices(startIndex, ptr, n) {
    const bank = vertexBank;
    if (
      n <= 0 ||
      n % 3 ||
      n > bank.capacity - startIndex ||
      ptr & 1 ||
      (ptr >>> 0) + n * 2 > memory.buffer.byteLength
    )
      return false;
    const data = new Uint16Array(memory.buffer, ptr >>> 0, n);
    for (const index of data) if (index >= bank.vertices) return false;
    const start = stats ? performance.now() : 0;
    gl.bindVertexArray(bank.vao);
    gl.bufferSubData(gl.ELEMENT_ARRAY_BUFFER, startIndex * 2, data);
    if (gl.getError() !== gl.NO_ERROR) return false;
    if (stats) {
      stats[0] += n * 2;
      stats[1] += (performance.now() - start) / 1000;
    }
    return true;
  }
  function indexRange(id, startIndex, count) {
    meshes.set(id, {
      vao: vertexBank.vao,
      indexed: true,
      offset: startIndex * 2,
      count,
    });
  }
  let plane = null,
    planeW = 0,
    planeH = 0;
  function close() {
    // SHADOW_RELEASE
    if (plane && !lost && gl) gl.deleteTexture(plane);
    plane = null;
    planeW = planeH = 0;
    // VT_RELEASE
    cancelJobs();
    clearProfile();
    liveModule = null;
    events?.abort();
    releaseKeys();
    flush();
    audio?.close().catch(() => {});
    audio = null;
    gpu?.close();
    gpu = null;
    if (!gl) return;
    gl.bindVertexArray(null);
    gl.useProgram(null);
    for (const { vao, vbo, indexed } of meshes.values()) {
      if (indexed) continue;
      gl.deleteVertexArray(vao);
      gl.deleteBuffer(vbo);
    }
    meshes.clear();
    if (vertexBank) {
      gl.deleteVertexArray(vertexBank.vao);
      gl.deleteBuffer(vertexBank.elements);
      gl.deleteBuffer(vertexBank.buffer);
    }
    vertexBank = null;
    gl.deleteBuffer(frame ?? null);
    gl.deleteBuffer(lights ?? null);
    gl.deleteProgram(program ?? null);
    gl = program = frame = lights = model = null;
  }
  function compile(kind, ptr, n, target = program) {
    const source = text(ptr, n).replace(
      "#version 330 core",
      "#version 300 es\nprecision highp float;\nprecision highp int;",
    );
    const shader = gl.createShader(kind);
    if (!shader) throw Error("Shader allocation failed");
    try {
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
        throw Error(gl.getShaderInfoLog(shader));
      gl.attachShader(target, shader);
    } finally {
      gl.deleteShader(shader);
    }
  }
  function listenTouch(options) {
    if (!deck || deck.hidden) return;
    const quality = deck.querySelector("#quality");
    const applyQuality = () => {
      quality.textContent = highDetail ? "HD" : "ECO";
      quality.setAttribute("aria-pressed", String(highDetail));
    };
    applyQuality();
    quality.addEventListener("click", () => {
      highDetail = !highDetail;
      applyQuality();
    }, options);
    // Capture each contact separately. A short tap survives until the
    // next input poll. Two fingers may hold the same action independently.
    const bit = (button) => 1 << Number(button.dataset.action);
    function end(event) {
      const button = pointers.get(event.pointerId);
      if (!button) return;
      pointers.delete(event.pointerId);
      touchHeld = 0;
      for (const heldButton of pointers.values()) touchHeld |= bit(heldButton);
      if (!(touchHeld & bit(button))) {
        button.classList.remove("down");
        if (event.type !== "pointerup") touchTaps &= ~bit(button);
      }
    }
    for (const button of deck.querySelectorAll("[data-action]")) {
      button.addEventListener("pointerdown", (event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        button.setPointerCapture(event.pointerId);
        pointers.set(event.pointerId, button);
        touchHeld |= bit(button);
        touchTaps |= bit(button);
        button.classList.add("down");
        unlockAudio(event);
      }, options);
      for (const type of ["pointerup", "pointercancel", "lostpointercapture"])
        button.addEventListener(type, end, options);
      button.addEventListener("pointerup", unlockAudio, options);
      button.addEventListener("click", (event) => {
        // Keyboard and accessibility activation have no pointer sequence.
        if (event.detail === 0) touchTaps |= bit(button);
      }, options);
    }
    // Escape may close the game before touchend. Suppress the synthetic
    // click on whatever button the exit menu puts under that finger.
    deck.addEventListener("touchstart", (event) => {
      if (event.target.closest("[data-action]")) event.preventDefault();
    }, { ...options, passive: false });
    deck.addEventListener("contextmenu", (e) => e.preventDefault(), options);
    window.matchMedia("(orientation: portrait)").addEventListener("change", clearTouch, options);
    window.addEventListener("pagehide", releaseKeys, options);
    document.addEventListener("visibilitychange", releaseKeys, options);
  }
  function listen() {
    events = new AbortController();
    const options = { signal: events.signal };
    listenTouch(options);
    canvas.addEventListener("click", unlockAudio, options);
    window.addEventListener(
      "keydown",
      (e) => {
        if (!controls.has(e.code) || e.metaKey || e.ctrlKey || e.altKey) return;
        e.preventDefault();
        if (e.repeat) return;
        unlockAudio(e);
        held.add(e.code);
        pressed.add(e.code);
      },
      options,
    );
    window.addEventListener("keyup", (e) => held.delete(e.code), options);
    window.addEventListener("blur", releaseKeys, options);
    canvas.addEventListener(
      "webglcontextlost",
      () => {
        lost = true;
        // VT_RELEASE
        cancelJobs();
        clearProfile();
        message("WebGL context lost. Reload to restart.");
      },
      options,
    );
  }
  // SHADOW_DEVICE
  // VT_DEVICE
  const imports = {
    // SHADOW_IMPORTS
    // VT_IMPORTS
    roina_job_result: () => 0, // Workers alone can publish a result.
    roina_live_submit(revision, count, ptr, n) {
      if (batch) return -1;
      if (
        !liveModule ||
        lost ||
        failed ||
        typeof Worker === "undefined" ||
        revision < 1 ||
        count < 1 ||
        count > 256 ||
        n < 1 ||
        n > 1024 * 1024
      )
        return 0;
      return dispatch(liveModule, count, revision, ptr, n, !!stats, null);
    },
    roina_stream_capacity(_width) {
      if (!liveModule || lost || failed || typeof Worker === "undefined")
        return 0;
      return Math.min(3, navigator.hardwareConcurrency || 1);
    },
    roina_stream_submit(revision, count, ptr, n, _width) {
      // The owner supplies lane capacity on desktop. Here every WASM
      // instance is single-threaded and hardwareConcurrency caps dispatch.
      if (count < 1 || count > 3 || n < 1 || n > 64) return 0;
      return imports.roina_live_submit(revision, count, ptr, n);
    },
    roina_live_poll(revision) {
      if (batch?.revision == null) return 0;
      if (batch.revision !== revision) {
        if (batch.done) clearJobs();
        else cancelJobs();
        return 0;
      }
      if (!batch.done) return -1;
      batch.ready = true;
      return 1;
    },
    roina_live_cancel: () => cancelJobs(),
    roina_job_size: () => (batch?.ready ? batch.total : 0),
    roina_job_read(ptr, n) {
      try {
        if (!batch?.ready || n !== batch.total) return 0;
        const dest = new Float32Array(memory.buffer, ptr >>> 0, n);
        let offset = 0;
        for (const part of batch.parts) {
          dest.set(part, offset);
          offset += part.length;
        }
        if (stats) {
          stats[6] = batch.width;
          stats[7] = batch.total * 4;
          stats[8] = batch.seconds ?? 0;
          stats[9] = batch.parts.length;
          stats[10] = batch.dispatch;
        }
        return 1;
      } catch {
        return 0;
      } finally {
        clearJobs();
      }
    },
    roina_open(_width, _height, vs, nv, fs, nf) {
      if (gl) return 0;
      try {
        gl = canvas.getContext("webgl2", {
          alpha: false,
          depth: true,
          antialias: false,
        });
        if (!gl) throw Error("WebGL 2 unavailable. Open this game in a browser with WebGL 2 and hardware acceleration enabled.");
        lost = false;
        program = gl.createProgram();
        if (!program) throw Error("Program allocation failed");
        compile(gl.VERTEX_SHADER, vs, nv);
        compile(gl.FRAGMENT_SHADER, fs, nf);
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS))
          throw Error(gl.getProgramInfoLog(program));
        gl.useProgram(program);
        const unit = gl.getUniformLocation(program, "roinaPlane");
        if (unit) gl.uniform1i(unit, 2);
        model = gl.getUniformLocation(program, "model");
        const block = gl.getUniformBlockIndex(program, "Frame");
        if (
          !model ||
          block === gl.INVALID_INDEX ||
          gl.getActiveUniformBlockParameter(
            program,
            block,
            gl.UNIFORM_BLOCK_DATA_SIZE,
          ) > 192
        )
          throw Error("Expected model and a Frame block of up to 192 bytes");
        const sceneLights = gl.getUniformBlockIndex(program, "Lighting");
        if (sceneLights !== gl.INVALID_INDEX) {
          if (
            gl.getActiveUniformBlockParameter(
              program,
              sceneLights,
              gl.UNIFORM_BLOCK_DATA_SIZE,
            ) !== 512
          )
            throw Error("Expected a 512-byte Lighting block");
          gl.uniformBlockBinding(program, sceneLights, 1);
          lights = gl.createBuffer();
          gl.bindBuffer(gl.UNIFORM_BUFFER, lights);
          gl.bufferData(gl.UNIFORM_BUFFER, 512, gl.DYNAMIC_DRAW);
          gl.bindBufferBase(gl.UNIFORM_BUFFER, 1, lights);
        }
        gl.uniformBlockBinding(program, block, 0);
        frame = gl.createBuffer();
        gl.bindBuffer(gl.UNIFORM_BUFFER, frame);
        gl.bufferData(gl.UNIFORM_BUFFER, 192, gl.DYNAMIC_DRAW);
        gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, frame);
        gl.enable(gl.DEPTH_TEST);
        gl.depthFunc(gl.LEQUAL);
        if (gl.getError() !== gl.NO_ERROR) throw Error("WebGL setup failed");
        resize();
        listen();
        return 1;
      } catch (error) {
        close();
        message(error.message);
        return 0;
      }
    },
    roina_trace(ptr, n) {
      onTrace?.(text(ptr >>> 0, n));
    },
    roina_profile_begin(id) {
      if (!gl || lost) return;
      if (id <= profileFrame) clearProfile();
      if (profileFrame < 0) timer = createTimer(gl);
      profileFrame = id;
      stats = [0, 0, 0, -1, -1, Number(!!timer), 0, 0, 0, 0, 0];
      timer?.poll(stats);
    },
    roina_profile_end(ptr, n) {
      timer?.end();
      if (stats && n === 11)
        new Float64Array(memory.buffer, ptr >>> 0, n).set(stats);
      stats = null;
    },
    roina_mesh_flags(ptr, n) {
      if (
        lost ||
        n < 0 ||
        n > 256 ||
        (ptr >>> 0) + n > memory.buffer.byteLength
      )
        return;
      const ready = new Uint8Array(memory.buffer, ptr >>> 0, n);
      for (let id = 0; id < n; id++) ready[id] = meshes.get(id)?.count ? 1 : 0;
    },
    roina_mesh_release(id) {
      const mesh = meshes.get(id);
      if (!mesh) return;
      if (gl && !lost && !mesh.indexed) {
        gl.deleteVertexArray(mesh.vao);
        gl.deleteBuffer(mesh.vbo);
      }
      meshes.delete(id);
    },
    roina_pixels(w, h, ptr, n) {
      if (
        !gl ||
        lost ||
        w <= 0 ||
        h <= 0 ||
        w > 4096 ||
        h > 4096 ||
        w * h * 4 !== n ||
        (ptr >>> 0) + n > memory.buffer.byteLength
      )
        return 0;
      const start = stats && performance.now();
      const rgba = new Uint8Array(memory.buffer, ptr >>> 0, n);
      plane ??= gl.createTexture();
      if (!plane) return 0;
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, plane);
      if (planeW !== w || planeH !== h) {
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texImage2D(
          gl.TEXTURE_2D,
          0,
          gl.RGBA8,
          w,
          h,
          0,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          rgba,
        );
      } else {
        gl.texSubImage2D(
          gl.TEXTURE_2D,
          0,
          0,
          0,
          w,
          h,
          gl.RGBA,
          gl.UNSIGNED_BYTE,
          rgba,
        );
      }
      gl.activeTexture(gl.TEXTURE0);
      if (gl.getError() !== gl.NO_ERROR) return 0;
      planeW = w;
      planeH = h;
      if (stats) {
        stats[0] += n;
        stats[1] += (performance.now() - start) / 1000;
      }
      return 1;
    },
    roina_vertex_bank(ptr, n, capacity, vertices = n / 10) {
      if (capacity <= 0 || capacity > 0x3fffffff || capacity % 3) return 0;
      if (
        !gl ||
        lost ||
        vertexBank ||
        n <= 0 ||
        n % 10 ||
        n / 10 > vertices ||
        vertices > 65535 ||
        ptr & 3 ||
        (ptr >>> 0) + n * 4 > memory.buffer.byteLength
      )
        return 0;
      const start = stats ? performance.now() : 0;
      const buffer = gl.createBuffer();
      const vao = gl.createVertexArray();
      const elements = gl.createBuffer();
      if (buffer && vao && elements) {
        gl.bindVertexArray(vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        if (n / 10 < vertices) {
          gl.bufferData(gl.ARRAY_BUFFER, vertices * 40, gl.DYNAMIC_DRAW);
          const data = new Float32Array(memory.buffer, ptr >>> 0, n);
          gl.bufferSubData(gl.ARRAY_BUFFER, 0, data);
        } else {
          gl.bufferData(gl.ARRAY_BUFFER, floats(), gl.STATIC_DRAW, ptr >>> 2, n);
        }
        bindAttributes();
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, elements);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, capacity * 2, gl.STATIC_DRAW);
      }
      if (gl.getError() !== gl.NO_ERROR || !buffer || !vao || !elements) {
        gl.deleteBuffer(elements);
        gl.deleteBuffer(buffer);
        gl.deleteVertexArray(vao);
        return 0;
      }
      vertexBank = {
        buffer,
        elements,
        vao,
        vertices,
        capacity,
        used: 0,
        multi: gl.getExtension("WEBGL_multi_draw"),
        sizes: new Int32Array(256),
        offsets: new Int32Array(256),
      };
      if (stats) {
        stats[0] += n * 4;
        stats[1] += (performance.now() - start) / 1000;
      }
      return 1;
    },
    roina_detail_page(id, slot, ptr, n) {
      const bank = vertexBank;
      if (
        !gl ||
        lost ||
        !bank ||
        bank.capacity !== bank.used + 6144 ||
        id < 0 ||
        id >= 255 ||
        slot < 0 ||
        slot >= 8 ||
        n > 768
      )
        return 0;
      const start = bank.used + slot * 768;
      const old = meshes.get(id);
      if (old && (!old.indexed || old.offset !== start * 2)) return 0;
      if (!uploadIndices(start, ptr, n)) return 0;
      indexRange(id, start, n);
      bank.pageBase = bank.used;
      return 1;
    },
    roina_indexed(id, ptr, n) {
      const bank = vertexBank;
      if (
        !gl ||
        lost ||
        !bank ||
        bank.pageBase !== undefined ||
        id < 0 ||
        id >= 256 ||
        meshes.has(id) ||
        !uploadIndices(bank.used, ptr, n)
      )
        return 0;
      indexRange(id, bank.used, n);
      bank.used += n;
      return 1;
    },
    roina_mesh(id, ptr, n) {
      if (meshes.get(id)?.indexed) return 0;
      if (!gl || lost || id < 0 || id >= 256 || n <= 0 || n % 30) return 0;
      const start = stats ? performance.now() : 0;
      const mesh = meshes.get(id) ?? {
        vao: gl.createVertexArray(),
        vbo: gl.createBuffer(),
      };
      meshes.set(id, mesh);
      gl.bindVertexArray(mesh.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vbo);
      gl.bufferData(gl.ARRAY_BUFFER, floats(), gl.STATIC_DRAW, ptr >>> 2, n);
      bindAttributes();
      mesh.count = gl.getError() === gl.NO_ERROR ? n / 10 : 0;
      if (stats) {
        if (mesh.count) stats[0] += n * 4;
        stats[1] += (performance.now() - start) / 1000;
      }
      return mesh.count ? 1 : 0;
    },
    roina_lights(ptr, n) {
      if (
        !gl ||
        lost ||
        !lights ||
        n !== 128 ||
        ptr & 3 ||
        (ptr >>> 0) + 512 > memory.buffer.byteLength
      )
        return 0;
      const start = stats && performance.now();
      gl.bindBuffer(gl.UNIFORM_BUFFER, lights);
      gl.bufferSubData(gl.UNIFORM_BUFFER, 0, floats(), ptr >>> 2, n);
      gl.bindBuffer(gl.UNIFORM_BUFFER, frame);
      if (stats) {
        stats[0] += 512;
        stats[1] += (performance.now() - start) / 1000;
      }
      return 1;
    },
    roina_begin(ptr, n) {
      if (!gl || lost || n !== 48) return;
      if (stats) timer?.begin(profileFrame);
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.bufferSubData(gl.UNIFORM_BUFFER, 0, floats(), ptr >>> 2, n);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    },
    roina_draw_group(ids, count, ptr, n) {
      if (
        !gl ||
        lost ||
        count < 1 ||
        count > 256 ||
        n !== 16 ||
        ids & 3 ||
        ptr & 3 ||
        (ids >>> 0) + 4 * count > memory.buffer.byteLength ||
        (ptr >>> 0) + 64 > memory.buffer.byteLength
      )
        return 0;
      const list = new Int32Array(memory.buffer, ids >>> 0, count);
      for (const id of list) if (!meshes.get(id)?.count) return 0;
      gl.uniformMatrix4fv(model, false, floats(), ptr >>> 2, n);
      drawGroup(list);
      return 1;
    },
    roina_draw(id, ptr, n) {
      const mesh = meshes.get(id);
      if (!mesh?.count || lost || n !== 16) return;
      gl.uniformMatrix4fv(model, false, floats(), ptr >>> 2, n);
      drawGeometry(mesh);
      if (stats) stats[2]++;
    },
    roina_present() {
      if (stats) timer?.end(); // The browser presents on return.
    },
    roina_close: close,
    roina_now: () => performance.now() / 1000,
    roina_sound: sound,
    roina_input(ptr, n) {
      if (n < 10) return;
      const keys = new Int32Array(memory.buffer, ptr, n >= 16 ? 16 : 10);
      if ((!gl && !gpu) || lost) {
        keys[2] = 1;
        return;
      }
      resize();
      keys[0] = gl?.drawingBufferWidth ?? canvas.width;
      keys[1] = gl?.drawingBufferHeight ?? canvas.height;
      const map = n >= 16 ? raw : bindings;
      for (let i = 0; i < map.length; i++) {
        const [a, b] = map[i];
        keys[2 + i] = Number(
          held.has(a) ||
            held.has(b) ||
            ((n >= 16 || i === 0 || i >= 5) &&
              (pressed.has(a) || pressed.has(b))),
        );
      }
      if (n >= 16) {
        readPad(keys);
        keys[13] |= (touchHeld | touchTaps) << 16;
        touchTaps = 0;
        keys[14] = keys[15] = 0;
        for (let i = 0; i < letters.length; i++) {
          if (held.has(letters[i])) keys[14] |= 1 << i;
          if (pressed.has(letters[i])) keys[15] |= 1 << i;
        }
      }
      pressed.clear();
    },
    roina_title(ptr, n) {
      if (!lost && n < 1024) message(text(ptr, n));
    },
    roina_capture: () => 0, // Only the native CLI can write a PPM.
  };
  // MESH_DEVICE
  return {
    imports,
    prepare,
    clearJobs,
    attach(exports) {
      memory = exports.memory;
      audioEnabled = exports.roina_sound_enabled;
    },
    dispose() {
      close();
      data = memory = audioEnabled = null;
    },
  };
}
