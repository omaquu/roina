// Feed real WebGL2 RGBA8UI requests to the compiled Blood resolver, then
// inspect RGBA8 pixels sampled through its physical slot assignments.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";

const wasm = await readFile("checks/svt.wasm", "base64");
const browser = await chromium.launch({
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({ offline: true });
  const result = await page.evaluate(async (source) => {
    const bytes = Uint8Array.from(atob(source), (x) => x.charCodeAt(0));
    const { instance } = await WebAssembly.instantiate(bytes, {});
    const api = instance.exports;
    api.__wasm_call_ctors?.();
    const ptr = api.blood_alloc(16384, 16);
    if (!ptr) throw Error("WASM allocation failed");
    function fragment(kind) {
      const n = api.roina_svt_shader(kind, ptr, 16384);
      if (n <= 0 || n > 16384) throw Error("Missing SVT shader");
      return new TextDecoder().decode(
        new Uint8Array(api.memory.buffer, ptr, n),
      );
    }
    const gl = document.createElement("canvas").getContext("webgl2");
    if (!gl) throw Error("Missing WebGL2");
    gl.disable(gl.DITHER);
    const vertex = `#version 300 es
      uniform vec2 center;
      uniform vec2 span;
      out vec2 vUV;
      void main() {
        vec2 p = vec2(gl_VertexID == 1 ? 3.0 : -1.0, gl_VertexID == 2 ? 3.0 : -1.0);
        vUV = center + p * span * 0.5;
        gl_Position = vec4(p, 0.0, 1.0);
      }`;
    function compile(kind) {
      const program = gl.createProgram();
      for (const [type, text] of [
        [gl.VERTEX_SHADER, vertex],
        [gl.FRAGMENT_SHADER, fragment(kind)],
      ]) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, text);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS))
          throw Error(gl.getShaderInfoLog(shader));
        gl.attachShader(program, shader);
        gl.deleteShader(shader);
      }
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS))
        throw Error(gl.getProgramInfoLog(program));
      return program;
    }
    const programs = [compile(0), compile(1)];
    function texture(unit, format, width, height, filter) {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texStorage2D(gl.TEXTURE_2D, 1, format, width, height);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    }
    const targets = [gl.RGBA8UI, gl.RGBA8].map((format) => {
      texture(2, format, 1, 1, gl.NEAREST);
      const fbo = gl.createFramebuffer();
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
      gl.framebufferTexture2D(
        gl.FRAMEBUFFER,
        gl.COLOR_ATTACHMENT0,
        gl.TEXTURE_2D,
        gl.getParameter(gl.TEXTURE_BINDING_2D),
        0,
      );
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE)
        throw Error("Incomplete SVT framebuffer");
      return fbo;
    });
    function pixel(kind, u, v, lod, w = 4, h = 2, coarser = false) {
      const program = programs[kind];
      const uniform = (name) => gl.getUniformLocation(program, name);
      gl.bindFramebuffer(gl.FRAMEBUFFER, targets[kind]);
      gl.viewport(0, 0, 1, 1);
      gl.useProgram(program);
      gl.uniform2f(uniform("center"), u, v);
      gl.uniform2f(uniform("span"), 2 / 512, 2 / 256);
      gl.uniform2i(uniform("uPages"), w, h);
      gl.uniform1i(uniform("uTile"), 128);
      gl.uniform1f(uniform("uLod"), lod);
      if (kind) {
        gl.uniform1i(uniform("uTable"), 0);
        gl.uniform1i(uniform("uAtlas"), 1);
        gl.uniform1i(uniform("uBorder"), 2);
      } else {
        gl.uniform1i(uniform("uCoarser"), Number(coarser));
        gl.clearBufferuiv(gl.COLOR, 0, new Uint32Array([255, 255, 255, 255]));
      }
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      const out = new Uint8Array(4);
      gl.readPixels(
        0,
        0,
        1,
        1,
        kind ? gl.RGBA : gl.RGBA_INTEGER,
        gl.UNSIGNED_BYTE,
        out,
      );
      if (gl.getError()) throw Error("SVT framebuffer read failed");
      return [...out];
    }

    const requests = [
      [0.125, 0.25, 0],
      [0.375, 0.25, 0],
      [0.125, 0.25, -1],
      [0.125, 0.25, 2],
    ].map((args) => pixel(0, ...args));
    const raw = requests.flat();
    new Uint8Array(api.memory.buffer, ptr, raw.length).set(raw);
    const size = 132 * 132 * 4;
    const tiles = api.blood_alloc(4 * size, 16);
    if (!tiles) throw Error("No tile memory");
    let warm;
    for (let i = 0; i < 80; i++) {
      const n = api.roina_svt_resolve(
        ptr,
        raw.length,
        ptr + 128,
        11,
        tiles,
        4 * size,
      );
      if (n !== 11) throw Error("Unexpected table length " + n);
      if (i === 15) warm = api.memory.buffer.byteLength;
    }
    if (api.memory.buffer.byteLength !== warm) throw Error("Growing SVT heap");
    const table = new Uint32Array(12);
    table.set(new Uint32Array(api.memory.buffer, ptr + 128, 11));
    texture(0, gl.R32UI, 4, 3, gl.NEAREST);
    texture(1, gl.RGBA8, 264, 264, gl.LINEAR);
    // Gutters sample the neighbouring virtual page even if that page resides
    // in a physically unrelated slot. Use red/green, blue parent, white root.
    for (const id of [0, 1, 8, 10]) {
      const slot = table[id] - 1;
      if (slot < 0 || slot > 3) throw Error("Invalid page slot " + slot);
      const tile = new Uint8Array(api.memory.buffer, tiles + slot * size, size);
      gl.texSubImage2D(
        gl.TEXTURE_2D,
        0,
        132 * (slot % 2),
        132 * Math.floor(slot / 2),
        132,
        132,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        tile,
      );
    }
    api.blood_free(tiles, 4 * size);
    api.blood_free(ptr, 16384);
    const upload = (entries) => {
      gl.activeTexture(gl.TEXTURE0);
      gl.texSubImage2D(
        gl.TEXTURE_2D,
        0,
        0,
        0,
        4,
        3,
        gl.RED_INTEGER,
        gl.UNSIGNED_INT,
        entries,
      );
    };
    upload(table);
    const colors = [
      [0.125, 0.25, 0],
      [0.375, 0.25, 0],
      [0.25, 0.25, 0],
      [0.125, 0.25, 0.5],
      [0.125, 0.75, 0],
      [0.75, 0.25, 0],
      [0.125, 0.25, -1],
    ].map((args) => pixel(1, ...args));
    upload(new Uint32Array(12));
    return {
      requests,
      coarser: pixel(0, 0.125, 0.25, 0.5, 4, 2, true),
      slots: [...table],
      colors,
      absent: pixel(1, 0.125, 0.25, 0),
      odd: pixel(0, 0.95, 0.9, 1, 5, 3),
      root: pixel(0, 0.95, 0.9, 10, 5, 3),
      large: pixel(0, 0.9999, 0.9999, 0, 1024, 1024),
      background: pixel(0, 1, 0.5, 0),
    };
  }, wasm);
  assert.deepEqual(result.requests, [
    [0, 0, 0, 0],
    [1, 0, 0, 0],
    [8, 0, 0, 1],
    [10, 0, 0, 2],
  ]);
  assert.deepEqual(result.slots.filter(Boolean).sort(), [1, 2, 3, 4]);
  assert.deepEqual(result.coarser, [8, 0, 0, 1]);
  assert.deepEqual(result.odd, [20, 0, 0, 1]);
  assert.deepEqual(result.root, [23, 0, 0, 3]);
  assert.deepEqual(result.large, [255, 255, 15, 0]);
  assert.deepEqual(result.background, [255, 255, 255, 255]);
  assert.deepEqual(result.absent, [0, 0, 0, 0]);
  const expected = [
    [255, 0, 0],
    [0, 255, 0],
    [128, 128, 0],
    [128, 0, 128],
    [0, 0, 255],
    [255, 255, 255],
    [0, 0, 255],
  ];
  for (const [i, color] of result.colors.entries()) {
    assert.equal(color[3], 255);
    assert.ok(
      expected[i].every((v, k) => Math.abs(color[k] - v) <= 1),
      JSON.stringify(result),
    );
  }
  console.log(
    "SVT GPU feedback, Blood mapping, gutters, mip blend and fallback passed",
    result,
  );
} finally {
  await browser.close();
}
