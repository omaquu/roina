// Probe the built Sund Passage release offline. Capture the host's actual
// WebGL2 adaptation, frame upload and WASM instance only inside this page.
import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

const browser = await chromium.launch({
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    offline: true,
    viewport: { width: 480, height: 320 },
  });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url());
  });
  await page.addInitScript(() => {
    const capture = (window.probe = {});
    WebAssembly.Instance = new Proxy(WebAssembly.Instance, {
      construct(target, args) {
        const instance = Reflect.construct(target, args);
        capture.wasm = instance.exports;
        WebAssembly.Instance = target;
        return instance;
      },
    });
    const proto = WebGL2RenderingContext.prototype;
    const { shaderSource, bufferSubData } = proto;
    proto.shaderSource = function (shader, source) {
      const type = this.getShaderParameter(shader, this.SHADER_TYPE);
      capture[type === this.VERTEX_SHADER ? "vertex" : "fragment"] = source;
      return shaderSource.call(this, shader, source);
    };
    proto.bufferSubData = function (target, offset, data, start, count) {
      if (target === this.UNIFORM_BUFFER && offset === 0 && count === 48) {
        capture.frame = data.slice(start, start + count);
        proto.bufferSubData = bufferSubData;
        proto.shaderSource = shaderSource;
      }
      return bufferSubData.apply(this, arguments);
    };
  });
  await page.goto(pathToFileURL("dist-web/sund.html").href);
  await page.waitForFunction(
    () => window.probe.frame || document.body.dataset.state === "error",
  );
  const result = await page.evaluate(() => {
    const { vertex, fragment, frame, wasm } = window.probe;
    if (!frame) throw Error(document.querySelector("#status").textContent);
    if (!wasm.roina_water)
      throw Error("Rebuild Sund Passage with the roina_water export");
    const gl = new OffscreenCanvas(1, 1).getContext("webgl2");
    if (!gl) throw Error("WebGL2 unavailable");
    const program = gl.createProgram();
    for (const [type, source] of [
      [gl.VERTEX_SHADER, vertex],
      [gl.FRAGMENT_SHADER, fragment],
    ]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
        throw Error(gl.getShaderInfoLog(shader));
      gl.attachShader(program, shader);
      gl.deleteShader(shader);
    }
    gl.transformFeedbackVaryings(
      program,
      ["world", "axis"],
      gl.INTERLEAVED_ATTRIBS,
    );
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS))
      throw Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    gl.uniformBlockBinding(
      program,
      gl.getUniformBlockIndex(program, "Frame"),
      0,
    );
    const uniforms = gl.createBuffer();
    gl.bindBuffer(gl.UNIFORM_BUFFER, uniforms);
    gl.bufferData(gl.UNIFORM_BUFFER, frame, gl.DYNAMIC_DRAW);
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, uniforms);

    const points = [];
    for (const x of [-47, -12.25, -1, 0, 3.75, 19, 49.5])
      for (const z of [-152, -93.25, -22, -0.5, 0, 7.75, 17])
        points.push(x, 0, z);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(points), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 0, 0);
    gl.vertexAttrib3f(1, 0, 1, 0);
    gl.vertexAttrib4f(2, 0, 0, 0, 1);
    const feedback = gl.createBuffer();
    const out = new Float32Array(points.length * 2);
    gl.bindBuffer(gl.TRANSFORM_FEEDBACK_BUFFER, feedback);
    gl.bufferData(gl.TRANSFORM_FEEDBACK_BUFFER, out.byteLength, gl.STREAM_READ);
    gl.bindBufferBase(gl.TRANSFORM_FEEDBACK_BUFFER, 0, feedback);
    gl.enable(gl.RASTERIZER_DISCARD);
    const ptr = wasm.blood_alloc(32, 8) >>> 0;
    if (!ptr) throw Error("Wave output allocation failed");
    let samples = 0,
      heightError = 0,
      normalError = 0,
      controlError = 0;
    try {
      // Shift the grid as the camera travels. The CPU samples world metres.
      for (const [dx, dz] of [
        [0, 0],
        [4, -10],
      ]) {
        const model = new Float32Array(16);
        model[0] = model[5] = model[10] = model[15] = 1;
        model[12] = dx;
        model[14] = dz;
        gl.uniformMatrix4fv(
          gl.getUniformLocation(program, "model"),
          false,
          model,
        );
        for (const time of [0, 0.125, 1.375, 4.5625, 11.25, 28.125, null]) {
          const values = frame.slice();
          values[19] = time ?? 0;
          // Negative control: a wrong amplitude must break the comparison.
          if (time === null) values[26] += 0.125;
          gl.bufferSubData(gl.UNIFORM_BUFFER, 0, values);
          gl.beginTransformFeedback(gl.POINTS);
          gl.drawArrays(gl.POINTS, 0, points.length / 3);
          gl.endTransformFeedback();
          gl.getBufferSubData(gl.TRANSFORM_FEEDBACK_BUFFER, 0, out);
          if (gl.getError() !== gl.NO_ERROR)
            throw Error("Water transform feedback failed");
          for (let i = 0; i < points.length; i += 3) {
            const x = points[i] + dx,
              z = points[i + 2] + dz;
            if (out[i * 2] !== x || out[i * 2 + 2] !== z)
              throw Error("Incorrect world transform");
            if (wasm.roina_water(x, z, values[19], ptr, 4) !== 4)
              throw Error("Blood water sample failed");
            const [y, nx, ny, nz] = new Float64Array(
              wasm.memory.buffer,
              ptr,
              4,
            );
            const error = Math.abs(y - out[i * 2 + 1]);
            if (time === null) {
              controlError = Math.max(controlError, error);
              continue;
            }
            heightError = Math.max(heightError, error);
            normalError = Math.max(
              normalError,
              Math.hypot(
                nx - out[i * 2 + 3],
                ny - out[i * 2 + 4],
                nz - out[i * 2 + 5],
              ),
            );
            samples++;
          }
        }
      }
    } finally {
      wasm.blood_free(ptr, 32);
    }
    return { samples, heightError, normalError, controlError };
  });
  console.log("Sund Passage · WebGL2 transform feedback vs Blood WASM", result);
  assert.deepEqual(errors, []);
  assert.equal(result.samples, 588);
  // Float32 trig differs from the f64 sampler. Allow 0.2 mm vertically
  // and a 1e-4 Euclidean difference between the two unit normals.
  assert.ok(result.heightError < 0.0002, "height error in metres");
  assert.ok(result.normalError < 0.0001, "Euclidean unit normal error");
  assert.ok(result.controlError > 0.1, "negative control must fail parity");
} finally {
  await browser.close();
}
