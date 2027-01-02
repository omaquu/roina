// Device-only counterpart of shadow.h. Injected only for shadowmap.
let shadowTarget;
function shadowClose() {
  const target = shadowTarget;
  shadowTarget = null;
  if (!target || !gl || lost) return;
  gl.deleteFramebuffer(target.fbo);
  gl.deleteTexture(target.texture);
  gl.deleteProgram(target.depth);
}
const shadowImports = {
  roina_shadow_open(edge, vs, nv, fs, nf) {
    if (!gl || lost || shadowTarget || edge < 128 || edge > 2048) return 0;
    const depth = gl.createProgram();
    const texture = gl.createTexture();
    const fbo = gl.createFramebuffer();
    shadowTarget = { depth, texture, fbo, edge };
    try {
      if (!depth || !texture || !fbo)
        throw Error("Shadow map allocation failed");
      compile(gl.VERTEX_SHADER, vs, nv, depth);
      compile(gl.FRAGMENT_SHADER, fs, nf, depth);
      gl.linkProgram(depth);
      if (!gl.getProgramParameter(depth, gl.LINK_STATUS))
        throw Error(gl.getProgramInfoLog(depth));
      function uniform(target, name) {
        const location = gl.getUniformLocation(target, name);
        if (!location) throw Error("Missing shadow map uniform " + name);
        return location;
      }
      Object.assign(shadowTarget, {
        depthClip: uniform(depth, "sunClip"),
        model: uniform(depth, "model"),
        sceneClip: uniform(program, "sunClip"),
        options: uniform(program, "shadow"),
        coats: uniform(program, "coats[0]"),
      });
      gl.uniform1i(uniform(program, "sunDepth"), 3);
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, texture);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.DEPTH_COMPONENT24,
        edge,
        edge,
        0,
        gl.DEPTH_COMPONENT,
        gl.UNSIGNED_INT,
        null,
      );
      gl.activeTexture(gl.TEXTURE0);
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,
        gl.DEPTH_ATTACHMENT,
        gl.TEXTURE_2D,
        texture,
        0,
      );
      gl.drawBuffers([gl.NONE]);
      gl.readBuffer(gl.NONE);
      const ready = gl.checkFramebufferStatus(gl.FRAMEBUFFER);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      if (ready !== gl.FRAMEBUFFER_COMPLETE || gl.getError() !== gl.NO_ERROR)
        throw Error("Incomplete shadow map");
      return 1;
    } catch (error) {
      shadowClose();
      message(error.message);
      return 0;
    }
  },
  roina_shadow_pass(params, n, ids, count, models, words) {
    const target = shadowTarget;
    if (
      !gl ||
      lost ||
      !target ||
      n !== 32 ||
      count < 0 ||
      count > 256 ||
      words !== 16 * count ||
      (params | ids | models) & 3 ||
      (params >>> 0) + 128 > memory.buffer.byteLength ||
      (ids >>> 0) + 4 * count > memory.buffer.byteLength ||
      (models >>> 0) + 4 * words > memory.buffer.byteLength
    )
      return 0;
    const list = new Int32Array(memory.buffer, ids >>> 0, count);
    for (const id of list) if (!meshes.get(id)?.count) return 0;
    const data = floats();
    const start = params >>> 2;
    if (stats) timer?.begin(profileFrame);
    if (data[start + 16] !== 2) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, target.fbo);
      gl.viewport(0, 0, target.edge, target.edge);
      gl.clear(gl.DEPTH_BUFFER_BIT);
      gl.useProgram(target.depth);
      gl.uniformMatrix4fv(target.depthClip, false, data, start, 16);
      for (let i = 0; i < count; ++i) {
        gl.uniformMatrix4fv(
          target.model,
          false,
          data,
          (models >>> 2) + 16 * i,
          16,
        );
        drawGeometry(meshes.get(list[i]));
      }
      if (stats) stats[2] += count;
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.useProgram(program);
    }
    gl.uniformMatrix4fv(target.sceneClip, false, data, start, 16);
    gl.uniform4fv(target.options, data, start + 16, 4);
    gl.uniform2fv(target.coats, data, start + 20, 12);
    return 1;
  },
};
