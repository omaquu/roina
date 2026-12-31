// Worker entry point. This function runs in a Blob with its own WASM instance.
// Only pure jobs can run here. Any attempt to access a device falls back to
// the normal serial path rather than returning fabricated host values.
function runJobs() {
  let wasm, output;
  self.onmessage = ({ data: { module, id } }) => {
    try {
      if (module) {
        const imports = Object.create(null);
        for (const entry of WebAssembly.Module.imports(module)) {
          const namespace = (imports[entry.module] ??= Object.create(null));
          namespace[entry.name] = () => {
            throw Error("Unavailable in worker");
          };
        }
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
      if (wasm.roina_job(id) !== 1 || !output) throw Error("Job failed");
      self.postMessage(output, [output.buffer]);
    } catch {
      self.postMessage(null);
    }
  };
}

// WebGL2 implementation of roina.Host. The WASM program owns the scene, shaders,
// controls, simulation and frame loop decisions just as it does on desktop.
export function createHost(canvas) {
  const status = document.getElementById("status");
  const decoder = new TextDecoder();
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
  function releaseKeys() {
    held.clear();
    pressed.clear();
  }
  let memory,
    data,
    gl,
    program,
    model,
    frame,
    events,
    lost = false;
  const sources = new Set();
  let audioEnabled,
    audio,
    queuedUntil = 0;
  let cancelJobs,
    parts,
    jobSize = 0;

  function clearJobs() {
    cancelJobs?.();
    parts = null;
    jobSize = 0;
  }
  async function prepare(compiled, exports) {
    clearJobs();
    if (!memory || !exports.roina_job || typeof Worker === "undefined")
      return 0;
    let count;
    try {
      count = exports.roina_job_count?.();
    } catch {
      return 0;
    }
    if (!Number.isInteger(count) || count < 1 || count > 256) return 0;

    // One outstanding job per worker, 16 MiB per result, 64 MiB retained.
    // Workers receive the compiled module once. The result order is by ID.
    return new Promise((resolve) => {
      const workers = [],
        ordered = new Array(count);
      let url,
        next = 0,
        completed = 0,
        total = 0;
      const cancel = () => finish(false);
      const timer = setTimeout(cancel, 15000);
      cancelJobs = cancel;
      function finish(success) {
        if (cancelJobs !== cancel) return;
        cancelJobs = null;
        clearTimeout(timer);
        for (const worker of workers) worker.terminate();
        if (url) URL.revokeObjectURL(url);
        if (success && total) {
          parts = ordered;
          jobSize = total;
          resolve(workers.length);
        } else resolve(0);
      }
      try {
        const source = new Blob([`(${runJobs.toString()})()`], {
          type: "text/javascript",
        });
        url = URL.createObjectURL(source);
        const width = Math.min(4, count, navigator.hardwareConcurrency || 1);
        for (let i = 0; i < width; i++) {
          const worker = new Worker(url);
          workers.push(worker);
          worker.onerror = (e) => {
            e.preventDefault();
            cancel();
          };
          worker.onmessageerror = cancel;
          let id = next++;
          worker.onmessage = ({ data }) => {
            if (cancelJobs !== cancel) return;
            if (
              !(data instanceof Float32Array) ||
              total + data.length > 16 * 1024 * 1024
            )
              return cancel();
            ordered[id] = data;
            total += data.length;
            if (++completed === count) return finish(true);
            if (next < count) {
              id = next++;
              try {
                worker.postMessage({ id });
              } catch {
                cancel();
              }
            }
          };
          worker.postMessage({ module: compiled, id });
        }
      } catch {
        cancel();
      }
    });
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
    const scale = Math.min(2, window.devicePixelRatio || 1);
    const width = Math.max(1, Math.round(canvas.clientWidth * scale));
    const height = Math.max(1, Math.round(canvas.clientHeight * scale));
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
  }
  function close() {
    clearJobs();
    events?.abort();
    releaseKeys();
    flush();
    audio?.close().catch(() => {});
    audio = null;
    if (!gl) return;
    gl.bindVertexArray(null);
    gl.useProgram(null);
    for (const { vao, vbo } of meshes.values()) {
      gl.deleteVertexArray(vao);
      gl.deleteBuffer(vbo);
    }
    meshes.clear();
    gl.deleteBuffer(frame ?? null);
    gl.deleteProgram(program ?? null);
    gl = program = frame = model = null;
  }
  function compile(kind, ptr, n) {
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
      gl.attachShader(program, shader);
    } finally {
      gl.deleteShader(shader);
    }
  }
  function listen() {
    events = new AbortController();
    const options = { signal: events.signal };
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
        message("WebGL context lost. Reload to restart.");
      },
      options,
    );
  }
  const imports = {
    roina_job_result: () => 0, // Workers alone can publish a result.
    roina_job_size: () => jobSize,
    roina_job_read(ptr, n) {
      try {
        if (!parts || n !== jobSize) return 0;
        const dest = new Float32Array(memory.buffer, ptr >>> 0, n);
        let offset = 0;
        for (const part of parts) {
          dest.set(part, offset);
          offset += part.length;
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
        if (!gl) throw Error("WebGL 2 unavailable");
        lost = false;
        program = gl.createProgram();
        if (!program) throw Error("Program allocation failed");
        compile(gl.VERTEX_SHADER, vs, nv);
        compile(gl.FRAGMENT_SHADER, fs, nf);
        gl.linkProgram(program);
        if (!gl.getProgramParameter(program, gl.LINK_STATUS))
          throw Error(gl.getProgramInfoLog(program));
        gl.useProgram(program);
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
    roina_mesh(id, ptr, n) {
      if (!gl || lost || id < 0 || id >= 256 || n <= 0 || n % 30) return 0;
      const mesh = meshes.get(id) ?? {
        vao: gl.createVertexArray(),
        vbo: gl.createBuffer(),
      };
      meshes.set(id, mesh);
      gl.bindVertexArray(mesh.vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, mesh.vbo);
      gl.bufferData(gl.ARRAY_BUFFER, floats(), gl.STATIC_DRAW, ptr >>> 2, n);
      for (let i = 0; i < 3; i++) {
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i, i === 2 ? 4 : 3, gl.FLOAT, false, 40, i * 12);
      }
      mesh.count = gl.getError() === gl.NO_ERROR ? n / 10 : 0;
      return mesh.count ? 1 : 0;
    },
    roina_begin(ptr, n) {
      if (!gl || lost || n !== 48) return;
      gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
      gl.bufferSubData(gl.UNIFORM_BUFFER, 0, floats(), ptr >>> 2, n);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    },
    roina_draw(id, ptr, n) {
      const mesh = meshes.get(id);
      if (!mesh?.count || lost || n !== 16) return;
      gl.uniformMatrix4fv(model, false, floats(), ptr >>> 2, n);
      gl.bindVertexArray(mesh.vao);
      gl.drawArrays(gl.TRIANGLES, 0, mesh.count);
    },
    roina_present() {}, // The browser presents the default framebuffer on return.
    roina_close: close,
    roina_now: () => performance.now() / 1000,
    roina_sound: sound,
    roina_input(ptr, n) {
      if (n < 10) return;
      const keys = new Int32Array(memory.buffer, ptr, n >= 16 ? 16 : 10);
      if (!gl || lost) {
        keys[2] = 1;
        return;
      }
      resize();
      keys[0] = gl.drawingBufferWidth;
      keys[1] = gl.drawingBufferHeight;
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
