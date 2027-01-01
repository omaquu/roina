// Numeric reference and WASM test adapter. Never bundled in games.
const MAX_CELLS = 65536;
const MAX_VALUES = 3 * 1024;

// Even two squared differences between opposite extremes must fit in f64.
function inRange(value) {
  return Number.isFinite(value) && Math.abs(value) <= 2 ** 510;
}

function validate(grid, sensors, width, originX, originZ, spacing) {
  if (
    !(grid instanceof Uint8Array) ||
    !ArrayBuffer.isView(grid) ||
    !grid.length ||
    grid.length > MAX_CELLS ||
    !Number.isInteger(width) ||
    width <= 0 ||
    grid.length % width !== 0
  )
    throw new RangeError(
      "Expected a nonempty rectangular sight grid of at most 65536 bytes",
    );
  if (
    !(sensors instanceof Float64Array) ||
    !ArrayBuffer.isView(sensors) ||
    sensors.length > MAX_VALUES ||
    sensors.length % 3 !== 0
  )
    throw new RangeError("Expected at most 1024 Float64 sight triples");
  // Detached and out-of-bounds views also report zero length.
  if (!sensors.length) sensors.at(0);
  if (
    sensors.length &&
    grid.buffer === sensors.buffer &&
    grid.byteOffset < sensors.byteOffset + sensors.byteLength &&
    sensors.byteOffset < grid.byteOffset + grid.byteLength
  )
    throw new RangeError("Sight grid and sensors overlap");
  if (
    !inRange(originX) ||
    !inRange(originZ) ||
    !inRange(spacing) ||
    spacing <= 0 ||
    !inRange(originX + (width - 1) * spacing) ||
    !inRange(originZ + (grid.length / width - 1) * spacing)
  )
    throw new RangeError("Invalid sight layout");
  for (let k = 0; k < sensors.length; k++)
    if (!inRange(sensors[k])) throw new RangeError("Invalid sight sensor");
}

export function stepSightJS(grid, sensors, layout) {
  const { width, originX, originZ, spacing } = layout;
  validate(grid, sensors, width, originX, originZ, spacing);
  for (let i = 0; i < grid.length; i++) {
    const x = originX + (i % width) * spacing;
    const z = originZ + Math.floor(i / width) * spacing;
    let state = grid[i] ? 1 : 0;
    for (let k = 0; k < sensors.length; k += 3) {
      const radius = sensors[k + 2];
      const dx = x - sensors[k];
      const dz = z - sensors[k + 1];
      if (radius > 0 && dx * dx + dz * dz < radius * radius) {
        state = 2;
        break;
      }
    }
    grid[i] = state;
  }
  return grid.length;
}

// One fixed arena for this instance. Never expose a borrowed memory view.
export function makeSight(module) {
  const api = new WebAssembly.Instance(module).exports;
  if (typeof api.roina_sight !== "function")
    throw new TypeError("Missing roina_sight export");
  api.__wasm_call_ctors?.();
  const sensorBytes = MAX_VALUES * Float64Array.BYTES_PER_ELEMENT;
  const address = api.blood_alloc(sensorBytes + MAX_CELLS, 16);
  const p = address >>> 0;
  const q = p + sensorBytes;
  if (
    (address !== p && address !== (p | 0)) ||
    !p ||
    p % 16 ||
    q + MAX_CELLS > api.memory.buffer.byteLength
  )
    throw new Error("Sight scratch allocation failed");
  return function step(grid, sensors, layout) {
    const { width, originX, originZ, spacing } = layout;
    validate(grid, sensors, width, originX, originZ, spacing);
    new Float64Array(api.memory.buffer, p, sensors.length).set(sensors);
    new Uint8Array(api.memory.buffer, q, grid.length).set(grid);
    const count = api.roina_sight(
      p,
      sensors.length,
      q,
      grid.length,
      width,
      originX,
      originZ,
      spacing,
    );
    // The call can grow memory or leave a partial update. Commit only after validation.
    if (count !== grid.length) throw new Error("Incomplete sight result");
    const result = new Uint8Array(api.memory.buffer, q, count);
    // Validate cheap state transitions while we already scan the output.
    // A previously unseen cell cannot become a memory without ever being seen.
    for (let i = 0; i < count; i++) {
      const state = result[i];
      if (
        state > 2 ||
        (state === 0 && grid[i]) ||
        (state === 1 && !grid[i]) ||
        (state === 2 && !sensors.length)
      )
        throw new Error("Invalid sight result");
    }
    grid.set(result);
    return count;
  };
}
