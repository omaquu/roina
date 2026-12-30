import { BufferAttribute, BufferGeometry } from "three";

const MAX_ROWS = 128;
const MAX_SEGMENTS = 128;

function pack(rows, segments) {
  if (
    !Array.isArray(rows) ||
    rows.length < 2 ||
    rows.length > MAX_ROWS ||
    !Number.isInteger(segments) ||
    segments < 8 ||
    segments > MAX_SEGMENTS
  )
    throw new RangeError("Invalid loft dimensions");
  const data = new Float64Array(rows.length * 5);
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i];
    if (!Array.isArray(row) || row.length < 3 || row.length > 5)
      throw new TypeError(`Invalid loft row ${i}`);
    const [y, rx, rz, cx = 0, cz = 0] = row;
    const values = [y, rx, rz, cx, cz];
    if (
      !values.every(Number.isFinite) ||
      (i && y <= data[i * 5 - 5]) ||
      Math.abs(y) > 10 ||
      Math.abs(cx) > 10 ||
      Math.abs(cz) > 10 ||
      rx <= 0 ||
      rx > 3 ||
      rz <= 0 ||
      rz > 3
    )
      throw new RangeError(`Invalid loft values at row ${i}`);
    data.set(values, i * 5);
  }
  return data;
}

function ring(segments) {
  const circle = new Float64Array(2 * (segments + 1));
  for (let j = 0; j < segments; j++) {
    const a = ((2 * j) / segments - 1) * Math.PI;
    circle[2 * j] = j === 0 ? 0 : Math.sin(a);
    circle[2 * j + 1] =
      j === segments / 4 || j === (3 * segments) / 4 ? 0 : Math.cos(a);
  }
  circle.copyWithin(2 * segments, 0, 2);
  return circle;
}

function positionsJS(rows, circle, out) {
  let p = 0;
  for (let i = 0; i < rows.length; i += 5) {
    for (let j = 0; j < circle.length; j += 2) {
      out[p++] = rows[i + 3] + rows[i + 1] * circle[j];
      out[p++] = rows[i];
      out[p++] = rows[i + 4] + rows[i + 2] * circle[j + 1];
    }
  }
}

function openBlood(module) {
  const api = new WebAssembly.Instance(module).exports;
  const { memory, roina_loft } = api;
  if (
    !(memory instanceof WebAssembly.Memory) ||
    typeof roina_loft !== "function" ||
    roina_loft.length !== 6
  )
    throw new TypeError("Expected roina_loft ABI");
  api.__wasm_call_ctors?.();

  // Private arena: byte pointers aligned to 16, lengths in f64 elements.
  const page = 65536;
  const circleOffset = MAX_ROWS * 5 * 8;
  const posOffset = circleOffset + (MAX_SEGMENTS + 1) * 2 * 8;
  const bytes = posOffset + MAX_ROWS * (MAX_SEGMENTS + 1) * 3 * 8;
  const base = memory.grow(Math.ceil(bytes / page)) * page;
  const circlePtr = base + circleOffset;
  const posPtr = base + posOffset;
  return (rows, circle, out) => {
    new Float64Array(memory.buffer, base, rows.length).set(rows);
    new Float64Array(memory.buffer, circlePtr, circle.length).set(circle);
    new Float64Array(memory.buffer, posPtr, out.length).fill(NaN);
    const count = roina_loft(
      base,
      rows.length,
      circlePtr,
      circle.length,
      posPtr,
      out.length,
    );
    if (count !== out.length / 3) throw new Error("Incomplete loft result");
    // Reacquire memory after WASM and never let a geometry alias scratch.
    const result = new Float64Array(memory.buffer, posPtr, out.length);
    for (let i = 0; i < out.length; i++) {
      if (!Number.isFinite(result[i]) || Math.abs(result[i]) > 13)
        throw new Error("Invalid loft position");
      out[i] = result[i];
    }
  };
}

function surface(rows, circle, positions) {
  const stride = circle.length / 2;
  const count = positions.length / 3;
  const uv = new Float32Array(2 * count);
  const normals = new Float32Array(positions.length);
  const indices = new Uint16Array((rows.length / 5 - 1) * (stride - 1) * 6);
  const height = rows[rows.length - 5] - rows[0];
  let k = 0;
  for (let i = 0, start = 0; i < rows.length; i += 5, start += stride) {
    const prev = i === 0 ? start : start - stride;
    const next = i + 5 === rows.length ? start : start + stride;
    const dy =
      rows[Math.min(i + 5, rows.length - 5)] - rows[Math.max(i - 5, 0)];
    for (let j = 0; j < stride; j++) {
      const v = start + j;
      uv[2 * v] = j / (stride - 1);
      uv[2 * v + 1] = (rows[i] - rows[0]) / height;

      // Cross the analytic ring tangent with the span through adjacent rings.
      // Both UV endpoints use the same tangent and span, even on a taper.
      const a = (prev + j) * 3,
        b = (next + j) * 3;
      const x = rows[i + 2] * circle[2 * j];
      const z = rows[i + 1] * circle[2 * j + 1];
      const y =
        -x * (positions[b] - positions[a]) -
        z * (positions[b + 2] - positions[a + 2]);
      const length = Math.hypot(x * dy, y, z * dy);
      if (length < 2 ** -1022) {
        // A collapsed float32 surface still needs a finite outward direction.
        normals[v * 3] = circle[2 * j];
        normals[v * 3 + 2] = circle[2 * j + 1];
      } else {
        normals[v * 3] = (x * dy) / length;
        normals[v * 3 + 1] = y / length;
        normals[v * 3 + 2] = (z * dy) / length;
      }
      if (next !== start && j < stride - 1) {
        indices[k++] = v;
        indices[k++] = v + 1;
        indices[k++] = v + stride;
        indices[k++] = v + 1;
        indices[k++] = v + stride + 1;
        indices[k++] = v + stride;
      }
    }
  }
  const g = new BufferGeometry();
  g.setIndex(new BufferAttribute(indices, 1));
  g.setAttribute("position", new BufferAttribute(positions, 3));
  g.setAttribute("normal", new BufferAttribute(normals, 3));
  g.setAttribute("uv", new BufferAttribute(uv, 2));
  return g;
}

export function createLoft(open = null) {
  let blood = null;
  function loft(rows, segments = 40) {
    const data = pack(rows, segments);
    const circle = ring(segments);
    const positions = new Float32Array(rows.length * (segments + 1) * 3);
    if (blood) {
      try {
        blood(data, circle, positions);
        loft.bloodCalls++;
      } catch {
        blood = null;
        loft.backend = "JS fallback";
      }
    }
    if (!blood) positionsJS(data, circle, positions);
    const geometry = surface(data, circle, positions);
    loft.calls++;
    return geometry;
  }
  loft.backend = "JS";
  loft.calls = 0;
  loft.bloodCalls = 0;
  if (open !== null) {
    try {
      blood = openBlood(open());
      loft.backend = "Blood";
    } catch {
      loft.backend = "JS fallback";
    }
  }
  return loft;
}
