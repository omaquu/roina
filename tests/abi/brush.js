// Match the 40 mm grid in engine/sand/sand.blood.
export const PITCH = 0.04;

// A world-aligned pressure stencil: positive target depth, negative capacity
// for a surrounding ridge. Directions here are in simulation coordinates.
export const RADIUS = 16,
  WIDTH = RADIUS * 2 + 1;
function smooth(a, b, t) {
  const f = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return f * f * (3 - 2 * f);
}
const radius = (x, z) => Math.sqrt(x * x + z * z);
export function stamp(brush, ox, oz, x, z, yaw, kind) {
  const offsetX = x - (ox + RADIUS) * PITCH,
    offsetZ = z - (oz + RADIUS) * PITCH;
  const left = Math.cos(yaw),
    forward = Math.sin(yaw);
  const surf = kind === "surf",
    land = kind === "land";
  const depth = surf ? 40 : land ? 88 : 63;
  const scale = land ? 1.08 : 1;
  brush.fill(0);
  const end = surf ? 14 : 10;
  for (let j = RADIUS - end; j <= RADIUS + end; j++)
    for (let i = RADIUS - end; i <= RADIUS + end; i++) {
      const dx = (i - RADIUS) * PITCH - offsetX,
        dz = (j - RADIUS) * PITCH - offsetZ;
      const r = (dx * left - dz * forward) / scale,
        f = (dx * forward + dz * left) / scale;
      // In surf mode the bank extends past the heel to overlap the next carve.
      const d = surf
        ? radius(r / 0.127, Math.max(0, Math.abs(f) - 0.165) / 0.119)
        : Math.min(
            radius(r / 0.096, (f - 0.079) / 0.116),
            radius(r / 0.079, (f + 0.108) / 0.076),
            radius(r / 0.073, (f + 0.019) / 0.108),
          );
      const sink = surf
        ? 1
        : 0.55 + 0.45 * smooth(0.012, 0.065, Math.abs(f + 0.035));
      // A low rounded rim receives every excavated grain before gravity acts.
      let value;
      if (d < 1) value = depth * sink * (1 - smooth(0.57, 1.065, d));
      else {
        // A sliding runner displaces sand sideways. Depositing a collar
        // across the heel would fill the previous part of the continuous rut.
        const bank = surf ? smooth(0.114, 0.154, Math.abs(r)) : 1;
        value =
          -(surf ? 120 : 95) *
          bank *
          smooth(1, 1.28, d) *
          (1 - smooth(1.38, 1.88, d));
      }
      brush[i + WIDTH * j] = Math.floor(value + 0.5);
    }
}
