// Optional createHost fragment. Blood selects every offset, page and slot.
// One immutable Blob per asset survives scene resets. No pending operation
// holds a view into WASM memory, which can move between any two imports.
let vt, vtPack, geoPack;
const geoBytes = 12288;

function vtReset() {
  const v = vt;
  vt = null;
  if (!v) return;
  for (const job of v.jobs) job?.reader.abort();
  if (!gl || lost) return;
  if (v.fence) gl.deleteSync(v.fence);
  gl.deleteBuffer(v.pack);
  gl.deleteFramebuffer(v.target);
  gl.deleteRenderbuffer(v.color);
  gl.deleteRenderbuffer(v.depth);
  gl.deleteTexture(v.table);
  gl.deleteTexture(v.atlas);
}

function vtClose() {
  vtReset();
  vtPack = geoPack = null;
}

function vtTexture(unit, texture, format, width, height, filter) {
  gl.activeTexture(gl.TEXTURE0 + unit);
  gl.bindTexture(gl.TEXTURE_2D, texture);
  gl.texStorage2D(gl.TEXTURE_2D, 1, format, width, height);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
}

function vtDecode(encoded) {
  try {
    if (Uint8Array.fromBase64)
      return new Blob([Uint8Array.fromBase64(encoded)]);
    const binary = atob(encoded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < bytes.length; i++) bytes[i] = binary.charCodeAt(i);
    return new Blob([bytes]);
  } catch {
    // Surface missing or malformed embedded data as a short read.
    return new Blob([]);
  }
}

const vtImports = {
  roina_vt_open(ptr, n) {
    vtReset();
    if (vertexBank?.pageBase !== undefined) {
      for (const [id, mesh] of meshes) {
        if (mesh.indexed && mesh.offset >= 2 * vertexBank.used)
          meshes.delete(id);
      }
    }
    if (!gl || !program || lost || n !== 6) return 0;
    try {
      const [pages, side, cols, rows, w, h] = new Int32Array(
        memory.buffer,
        ptr >>> 0,
        n,
      );
      const max = gl.getParameter(gl.MAX_TEXTURE_SIZE);
      const fbMax = Math.min(4096, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE));
      if (
        pages < 1 ||
        pages > Math.min(16384, max) ||
        side < 128 ||
        side > 288 ||
        cols < 1 ||
        rows < 1 ||
        cols * rows > 4096 ||
        cols * side > max ||
        rows * side > max ||
        cols * rows * side * side > 67108864 ||
        w < 1 ||
        h < 1 ||
        w > fbMax ||
        h > fbMax ||
        w * h > 4194304
      )
        return 0;
      vtPack ??= vtDecode(vtEncoded);
      if (typeof geoEncoded === "string") geoPack ??= vtDecode(geoEncoded);
      const v = (vt = {
        pages,
        side,
        cols,
        slots: cols * rows,
        w,
        h,
        jobs: Array(geoPack ? 6 : 4).fill(null),
        pack: gl.createBuffer(),
        target: gl.createFramebuffer(),
        color: gl.createRenderbuffer(),
        depth: gl.createRenderbuffer(),
        table: gl.createTexture(),
        atlas: gl.createTexture(),
        feedback: gl.getUniformLocation(program, "uFeedback"),
        dither: gl.isEnabled(gl.DITHER),
        entry: new Uint32Array(1),
        clear: new Float32Array([1, 1, 1, 1]),
      });
      const table = gl.getUniformLocation(program, "uTable");
      const atlas = gl.getUniformLocation(program, "uAtlas");
      if (
        !v.pack ||
        !v.target ||
        !v.color ||
        !v.depth ||
        !v.table ||
        !v.atlas ||
        !table ||
        !atlas ||
        !v.feedback
      )
        throw Error("Missing texture resources");
      // WebGL initializes texture storage to zero (all pages absent).
      vtTexture(0, v.table, gl.R32UI, pages, 1, gl.NEAREST);
      vtTexture(1, v.atlas, gl.RGBA8, side * cols, side * rows, gl.LINEAR);
      gl.activeTexture(gl.TEXTURE0);
      gl.uniform1i(table, 0);
      gl.uniform1i(atlas, 1);
      gl.uniform1i(v.feedback, 0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, v.target);
      for (const [buffer, format, attachment] of [
        [v.color, gl.RGBA8, gl.COLOR_ATTACHMENT0],
        [v.depth, gl.DEPTH_COMPONENT24, gl.DEPTH_ATTACHMENT],
      ]) {
        gl.bindRenderbuffer(gl.RENDERBUFFER, buffer);
        gl.renderbufferStorage(gl.RENDERBUFFER, format, w, h);
        gl.framebufferRenderbuffer(
          gl.FRAMEBUFFER,
          attachment,
          gl.RENDERBUFFER,
          buffer,
        );
      }
      gl.bindRenderbuffer(gl.RENDERBUFFER, null);
      const complete =
        gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, v.pack);
      gl.bufferData(gl.PIXEL_PACK_BUFFER, 4 * w * h, gl.STREAM_READ);
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
      if (!complete || gl.getError() !== gl.NO_ERROR)
        throw Error("Texture setup failed");
      return 1;
    } catch (error) {
      vtReset();
      message(error.message);
      return 0;
    }
  },

  roina_vt_submit(index, ticket, offset, count) {
    if (
      !vt ||
      lost ||
      index < 0 ||
      index >= vt.jobs.length ||
      vt.jobs[index] ||
      ticket <= 0 ||
      offset < 0 ||
      count < 1 ||
      count > 4 * vt.side ** 2 ||
      (index >= 4 && count !== geoBytes)
    )
      return 0;
    try {
      const reader = new FileReader();
      const pack = index < 4 ? vtPack : geoPack;
      reader.readAsArrayBuffer(pack.slice(offset, offset + count));
      vt.jobs[index] = { ticket, reader, count };
      return 1;
    } catch {
      return 0;
    }
  },

  roina_vt_poll(index, ticket, ptr, n) {
    const job = vt?.jobs[index];
    if (lost || !job || job.ticket !== ticket || job.count !== n) return -1;
    if (job.reader.readyState !== FileReader.DONE) return 0;
    vt.jobs[index] = null;
    const bytes = job.reader.result;
    if (bytes?.byteLength !== n || (ptr >>> 0) + n > memory.buffer.byteLength)
      return -1;
    new Uint8Array(memory.buffer, ptr >>> 0, n).set(new Uint8Array(bytes));
    return 1;
  },

  // Each page write replaces the same four ranges in one operation. The
  // sealed static prefix and the other page slots cannot overlap this one.
  roina_index_page(first, offset, ptr, n) {
    const bank = vertexBank;
    const ranges = 4;
    if (
      !gl ||
      lost ||
      !bank ||
      first < 0 ||
      first > 256 - ranges ||
      n * 2 !== geoBytes ||
      offset < 0 ||
      offset % n ||
      n > bank.capacity - bank.used - offset
    )
      return 0;
    const base = first - (offset / n) * ranges;
    if (base < 0 || (bank.pageBase !== undefined && bank.pageBase !== base))
      return 0;
    const index = bank.used + offset;
    const stride = n / ranges;
    for (let i = 0; i < ranges; i++) {
      const mesh = meshes.get(first + i);
      if (mesh && (!mesh.indexed || mesh.offset !== 2 * (index + i * stride)))
        return 0;
    }
    if (!uploadIndices(index, ptr, n)) {
      for (let i = 0; i < ranges; i++) meshes.delete(first + i);
      return 0;
    }
    bank.pageBase = base;
    for (let i = 0; i < ranges; i++)
      indexRange(first + i, index + i * stride, stride);
    return 1;
  },

  roina_vt_patch(id, slot, old, ptr, n) {
    const v = vt;
    if (
      !v ||
      lost ||
      id < 0 ||
      id >= v.pages ||
      old < -1 ||
      old >= v.pages ||
      slot < 0 ||
      slot >= v.slots ||
      n !== 4 * v.side ** 2 ||
      (ptr >>> 0) + n > memory.buffer.byteLength
    )
      return 0;
    const start = stats ? performance.now() : 0;
    function entry(page, value) {
      v.entry[0] = value;
      gl.activeTexture(gl.TEXTURE0);
      gl.texSubImage2D(
        gl.TEXTURE_2D,
        0,
        page,
        0,
        1,
        1,
        gl.RED_INTEGER,
        gl.UNSIGNED_INT,
        v.entry,
      );
    }
    if (old >= 0) entry(old, 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.texSubImage2D(
      gl.TEXTURE_2D,
      0,
      (slot % v.cols) * v.side,
      Math.floor(slot / v.cols) * v.side,
      v.side,
      v.side,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      new Uint8Array(memory.buffer, ptr >>> 0, n),
    );
    if (gl.getError() !== gl.NO_ERROR) return 0;
    entry(id, slot + 1);
    if (gl.getError() !== gl.NO_ERROR) return 0;
    if (stats) {
      stats[0] += n + (old >= 0 ? 8 : 4);
      stats[1] += (performance.now() - start) / 1000;
    }
    return 1;
  },

  // Immediately after the terrain draw. The same model and frame are in
  // effect, the default framebuffer spans the canvas, and depth is enabled.
  roina_vt_capture(ids, count, tag, ptr, n) {
    const v = vt;
    if (
      !v ||
      lost ||
      count > 256 ||
      count < 0 ||
      ids & 3 ||
      (ids >>> 0) + count * 4 > memory.buffer.byteLength ||
      tag <= 0 ||
      n !== 16 ||
      ptr & 3 ||
      (ptr >>> 0) + 64 > memory.buffer.byteLength
    )
      return -1;
    if (v.fence) return 0;
    const list = new Int32Array(memory.buffer, ids >>> 0, count);
    for (const id of list) if (!meshes.get(id)?.count) return -1;
    gl.bindFramebuffer(gl.FRAMEBUFFER, v.target);
    gl.viewport(0, 0, v.w, v.h);
    gl.disable(gl.DITHER);
    gl.clearBufferfv(gl.COLOR, 0, v.clear);
    gl.clear(gl.DEPTH_BUFFER_BIT);
    gl.uniform1i(v.feedback, 1);
    gl.uniformMatrix4fv(model, false, floats(), ptr >>> 2, n);
    drawGroup(list);
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, v.pack);
    gl.readPixels(0, 0, v.w, v.h, gl.RGBA, gl.UNSIGNED_BYTE, 0);
    v.fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    v.tag = tag;
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.uniform1i(v.feedback, 0);
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    if (v.dither) gl.enable(gl.DITHER);
    return v.fence ? 1 : -1;
  },

  roina_vt_feedback(ptr, n) {
    const v = vt;
    if (
      !v ||
      lost ||
      n !== 4 * v.w * v.h ||
      (ptr >>> 0) + n > memory.buffer.byteLength
    )
      return -1;
    if (!v.fence) return 0;
    const state = gl.clientWaitSync(v.fence, 0, 0);
    if (state === gl.TIMEOUT_EXPIRED) return 0;
    gl.deleteSync(v.fence);
    v.fence = null;
    if (state === gl.WAIT_FAILED) return -1;
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, v.pack);
    gl.getBufferSubData(
      gl.PIXEL_PACK_BUFFER,
      0,
      new Uint8Array(memory.buffer, ptr >>> 0, n),
    );
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    return gl.getError() === gl.NO_ERROR ? v.tag : -1;
  },
};
