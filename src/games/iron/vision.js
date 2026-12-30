import { stepSightJS } from "../../../engine/sight/kernel.js";

// Stable game coordinates. Enemy targeting still checks the exact continuous
// position rather than a filtered texture or the nearest grid sample.
export const layout = Object.freeze({
  width: 48,
  originX: -47,
  originZ: -33,
  spacing: 2,
});
export const rows = 34;
export const radius = (actor) => (actor.fixed ? 15 : 12);
export const scout = (actor) => actor.side < 0 && actor.hp > 0;
export function sees(actor, p) {
  const dx = p.x - actor.x,
    dz = p.z - actor.z,
    r = radius(actor);
  return dx * dx + dz * dz < r * r;
}

// Keep the authoritative save a normal array. Scratch lives only for this
// playthrough, outside snapshots, so restart cannot retain explored cells.
export function createVision(open) {
  const grid = new Uint8Array(layout.width * rows);
  const source = new Float64Array(1024 * 3);
  let selected = stepSightJS;
  const vision = {
    backend: "JS",
    steps: 0,
    bloodSteps: 0,
    visible: 0,
    explored: 0,
    update,
  };
  if (open) {
    try {
      selected = open();
      vision.backend = "Blood";
    } catch {
      vision.backend = "JS fallback";
    }
  }
  function update(s) {
    let n = 0;
    for (const a of s.units)
      if (scout(a)) {
        if (n === source.length) throw RangeError("Sight capacity exceeded");
        source[n++] = a.x;
        source[n++] = a.z;
        source[n++] = radius(a);
      }
    if (s.history.length !== grid.length) throw RangeError("Wrong sight grid");
    const sensors = source.subarray(0, n);
    grid.set(s.history);
    if (selected === stepSightJS) stepSightJS(grid, sensors, layout);
    else {
      try {
        if (selected(grid, sensors, layout) !== grid.length)
          throw Error("Incomplete visibility update");
        vision.bloodSteps++;
      } catch {
        // A trap has no authority over game state. Retire this instance and
        // recompute the very same step, not the following frame, in JS.
        selected = stepSightJS;
        vision.backend = "JS fallback";
        grid.set(s.history);
        selected(grid, sensors, layout);
      }
    }
    let visible = 0,
      explored = 0;
    for (let i = 0; i < grid.length; i++) {
      s.history[i] = grid[i];
      if (grid[i] === 2) visible++;
      if (grid[i]) explored++;
    }
    vision.visible = visible;
    vision.explored = explored;
    vision.steps++;
  }
  return vision;
}

// Headless simulation and old callers do not need a loader or a WASM engine.
export function revealJS(s) {
  for (let j = 0; j < s.history.length; j++) {
    const x = (j % layout.width) * layout.spacing + layout.originX;
    const z = Math.floor(j / layout.width) * layout.spacing + layout.originZ;
    s.history[j] = s.units.some((a) => scout(a) && sees(a, { x, z }))
      ? 2
      : s.history[j]
        ? 1
        : 0;
  }
}
