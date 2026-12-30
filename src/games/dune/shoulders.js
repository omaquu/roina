// First valley only. Add these metres to the undisturbed sand, in sim (x,z).
// Sweep six longitudinal sections across the wind. Reverse their order on
// the eastern bank so its high points look through gaps in the western one.
function across(x) {
  return (x < 0 ? -x - 35 : 154 - x) * (8 / 119);
}

// Cardinal quadratic B-spline. At most three weights overlap and sum to
// at most one; the missing outer sections are flat, with zero edge slope.
function weight(t) {
  const r = Math.abs(t);
  if (!(r < 1.5)) return 0;
  if (r <= 0.5) return 0.75 - r * r;
  return 0.5 * (1.5 - r) * (1.5 - r);
}

// Unequal runs either side of a rounded crest. Disjoint within a section;
// staggering the toes as well as the summits bends the intervening saddles.
function drift(z, start, crest, end, metres) {
  if (!(z > start && z < end)) return 0;
  const t =
    z < crest ? (z - start) / (crest - start) : (end - z) / (end - crest);
  return metres * t * t * (3 - 2 * t);
}

const a = (z) =>
  drift(z, -55, 9, 54, 6) +
  drift(z, 54, 91, 112, 8) +
  drift(z, 112, 157, 185, 10.8) +
  drift(z, 185, 209, 230, 7.8);
const b = (z) =>
  drift(z, -55, -3, 39, 8) +
  drift(z, 39, 79, 111, 11) +
  drift(z, 111, 148, 178, 11.6) +
  drift(z, 178, 202, 230, 9.4);
const c = (z) =>
  drift(z, -55, 16, 51, 10) +
  drift(z, 51, 94, 129, 8.5) +
  drift(z, 129, 155, 181, 8.5) +
  drift(z, 181, 204, 230, 4.5);
const d = (z) =>
  drift(z, -55, 28, 57, 8) +
  drift(z, 57, 118, 150, 11.3) +
  drift(z, 150, 182, 230, 9);
const e = (z) =>
  drift(z, -55, 18, 61, 5) +
  drift(z, 61, 126, 158, 11.5) +
  drift(z, 158, 194, 230, 6);
const f = (z) =>
  drift(z, -55, 5, 40, 4) +
  drift(z, 40, 64, 87, -2.5) +
  drift(z, 87, 136, 158, 7.5) +
  drift(z, 158, 177, 230, 4);

// Cache six doubles per column/row. No shared scratch buffers: scalar and
// packed sampling can be interleaved freely, also on partial sheet updates.
export function shoulderX(out, i, x) {
  const u = across(x);
  out[i] = weight(u - 1.5);
  out[i + 1] = weight(u - 2.5);
  out[i + 2] = weight(u - 3.5);
  out[i + 3] = weight(u - 4.5);
  out[i + 4] = weight(u - 5.5);
  out[i + 5] = weight(u - 6.5);
}

export function shoulderZ(out, j, z) {
  out[j] = a(z);
  out[j + 1] = b(z);
  out[j + 2] = c(z);
  out[j + 3] = d(z);
  out[j + 4] = e(z);
  out[j + 5] = f(z);
}

export function shoulderDot(a, i, b, j) {
  return (
    a[i] * b[j] +
    a[i + 1] * b[j + 1] +
    a[i + 2] * b[j + 2] +
    a[i + 3] * b[j + 3] +
    a[i + 4] * b[j + 4] +
    a[i + 5] * b[j + 5]
  );
}

export function shoulderHeight(x, z) {
  const r = Math.abs(x);
  if (!(r > 35 && r < 154 && z > -55 && z < 230)) return 0;
  const u = across(x);
  return (
    weight(u - 1.5) * a(z) +
    weight(u - 2.5) * b(z) +
    weight(u - 3.5) * c(z) +
    weight(u - 4.5) * d(z) +
    weight(u - 5.5) * e(z) +
    weight(u - 6.5) * f(z)
  );
}
