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
  const controls = new Set(bindings.flat());
  // Preserve action taps that start and end between two animation frames.
  const actions = new Set([...bindings[0], ...bindings.slice(5).flat()]);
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
    events?.abort();
    releaseKeys();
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
    window.addEventListener(
      "keydown",
      (e) => {
        if (!controls.has(e.code) || e.metaKey || e.ctrlKey || e.altKey) return;
        e.preventDefault();
        held.add(e.code);
        if (!e.repeat && actions.has(e.code)) pressed.add(e.code);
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
    roina_input(ptr, n) {
      if (n < 10) return;
      const keys = new Int32Array(memory.buffer, ptr, 10);
      if (!gl || lost) {
        keys[2] = 1;
        return;
      }
      resize();
      keys[0] = gl.drawingBufferWidth;
      keys[1] = gl.drawingBufferHeight;
      for (let i = 0; i < bindings.length; i++) {
        const [a, b] = bindings[i];
        keys[2 + i] = Number(
          held.has(a) || held.has(b) || pressed.has(a) || pressed.has(b),
        );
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
    attach(exports) {
      memory = exports.memory;
    },
    dispose() {
      close();
      data = memory = null;
    },
  };
}
