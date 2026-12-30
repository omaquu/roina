// Deterministic game inputs shared by native, JS and WASM visibility tests.
// This is an offline fixture, not an update to game state.
export const seeds = [946, 13, 4559];
export const ticks = 720;
export const input = (tick) => ({
  down: (code) => code === "KeyD" && tick < 60,
  tap: (code) =>
    (code === "Mouse2" && [30, 230, 530].includes(tick)) ||
    (code === "Digit3" && tick === 120),
  up: () => false,
  wheel: 0,
});
export function destination(tick, seed) {
  // Different routes leave different histories, even before enemies reach the scouts.
  const offset = seeds.indexOf(seed) * 3;
  return {
    x: tick < 200 ? -19 : tick < 350 ? -37 : 7,
    z: tick < 350 ? 4 - offset : 10 + offset,
  };
}
