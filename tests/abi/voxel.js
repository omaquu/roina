// Numeric reference and WASM test adapter. Never bundled in games.
// One private arena per worker. The output view is borrowed until the next call.
export function makeFaces(module) {
  const api = new WebAssembly.Instance(module).exports;
  api.__wasm_call_ctors?.();
  const size = 14 * 14 * 56;
  const p = api.blood_alloc(size * 2, 16) >>> 0;
  if (!p) throw new Error("Voxel scratch allocation failed");
  return (field) => {
    if (!(field instanceof Uint8Array) || field.length !== size)
      throw new RangeError("Expected a padded 12x54x12 chunk");
    new Uint8Array(api.memory.buffer, p, size).set(field);
    api.roina_faces(p, size, p + size, size);
    return new Uint8Array(api.memory.buffer, p + size, size);
  };
}
