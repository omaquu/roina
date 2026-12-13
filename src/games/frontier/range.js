import { PI, TAU, sign } from "../midnight/batch.js";
import { peaks } from "../midnight/districts.js";
export function jungle(b, s, r) {
  for (let j = 0; j < 52; j++) {
    let k = (j * TAU) / 52,
      l = 93 + r() * 33,
      x = l * Math.sin(k),
      z = l * Math.cos(k),
      h = 18 + r() * 54;
    b.rock(0x536e76, x, h * 0.26, z, 30, h, 26);
    b.rock(0x457359, x, h * 0.65, z, 21, h * 0.28, 21);
  }
  const fern = (x, z, L) => {
    b.ao(x, z, L * 2.35, L * 2.35);
    for (let n = 0; n < 9; n++) {
      const k = n * 2.4 + r() * 0.4;
      b.leaf(
        [0x719f37, 0x3e782a, 0x467c29, 0x93aa2e][n % 4],
        x,
        0.06,
        z,
        L * (0.23 + r() * 0.16),
        L * (0.8 + 0.4 * r()),
        k,
        0.14 + r() * 0.82,
      );
    }
    if (r() < 0.18)
      for (let k = 0; k < 4; k++)
        b.peak(
          k % 2 ? 0xe96021 : 0xfdb637,
          x + Math.sin(k * 7) * 0.14,
          L * 0.82 + k * 0.08,
          z + Math.cos(k * 7) * 0.13,
          0.14,
          0.51,
          0.14,
          k * 0.34,
          0,
          k % 2 ? 0.41 : -0.43,
        );
  };
  for (let i = 0; i < 4; i++)
    b.at(0, 0, 0, (i * PI) / 2, () => {
      for (let n = -62; n <= 62; n += 3) {
        b.rock(0x4e5e37, n, 0.48, -64, 6, 3 + r() * 5, 5);
        b.rock(0x467537, n, 2.4, -65, 8, 7, 9);
      }
    });
  for (let { x, z, h } of s.walls) {
    let w = 0.75 + r() * 0.45;
    b.cyl(0x60432a, x, h * 0.5, z, w, h, w);
    b.ao(x, z, 7, 7);
    for (let j = 0; j < 5; j++) {
      let k = (TAU * j) / 5;
      b.at(x, 0, z, k, () => {
        b.rock(0x59462b, 0, 0.7, 0.54, 0.42, 2.5, 0.67, 0, -0.52);
        b.cyl(0x384d22, 0.8, h * 0.71, 1, 0.065, h * 0.69, 0.065);
      });
    }
    for (let n = 0; n < 10; n++)
      b.leaf(
        n % 2 ? 0x40752a : 0x639231,
        x,
        h,
        z,
        1.9 + r(),
        5 + r() * 3,
        n * 2.4,
        -0.54 + r() * 0.87,
      );
    b.rock(0x345f2b, x, h + 1, z, 7, 3, 7);
    fern(x + 1, z, 1.35);
    fern(x - 1, z + 0.8, 1.1);
  }
  for (let n = 0; n < 470; n++)
    fern(121 * r() - 60, 121 * r() - 60, 0.35 + r() * 0.74);
  for (let x of [-2.4, 2.6, -4.5, 4.2])
    fern(x, Math.abs(x) > 3 ? 51 : 55.5, 1.85);
  for (let j = 0; j < 3300; j++) {
    let x = r() * 123 - 61,
      z = r() * 123 - 61;
    b.leaf(
      j % 2 ? 0x88a43f : 0x69832c,
      x,
      0.01,
      z,
      0.14 + r() * 0.21,
      0.19 + r() * 0.55,
      r() * TAU,
      0.2 + r(),
    );
  }
  for (let j = 0; j < 450; j++) {
    let x = r() * 122 - 61,
      z = r() * 122 - 61;
    b.rock(0x695f45, x, 0.06, z, 0.55, 0.44, 0.49);
    b.ao(x, z, 1.05, 1);
  }
}
export function town(b, s, r) {
  peaks(b, r, true);
  const shops = [
    "SALOON",
    "BANK",
    "HOTEL",
    "STABLES",
    "POST",
    "TRADING",
    "SHERIFF",
    "THEATRE",
  ];
  for (let [n, o] of s.walls.entries()) {
    const { x, z, h, w, d } = o;
    b.ao(x, z, w * 2, d * 2);
    if (o.kind === "hay") {
      b.box(0xc99049, x, 1, z, 2, 2, 2, 0, 0, 0, "grain");
      for (let k of [-0.7, 0.7]) b.box(0x61422c, x + k, 1, z, 0.16, 2.05, 2.08);
      continue;
    }
    const wood = [0x9a4933, 0x976440, 0x547066, 0xb4824b, 0x9b775e][n % 5],
      trim = 0x5c3628,
      ry = x < 0 ? PI / 2 : -PI / 2;
    b.at(x, 0, z, ry, () => {
      b.box(wood, 0, h * 0.5, 0, 10, h, 12, 0, 0, 0, "grain");
      b.box(trim, 0, h, 0, 10.5, 0.33, 12.4);
      for (let y = 0.4; y < h; y += 0.4)
        b.box(wood, 0, y, 0, 10.08, 0.07, 12.12);
      b.box(trim, 0, h - 0.3, 6, 10.15, 2, 0.34);
      b.box(wood, 0, h + 0.64, 6, 7, 0.6, 0.35);
      b.box(0xd0a466, 0, h + 1, 6, 7.3, 0.16, 0.51);
      for (let k of [-1, 1]) {
        for (let l of [1.6, h - 1.6]) {
          b.box(trim, k * 3, l, 6.11, 2.6, 2, 0.1);
          b.box(0xe4b468, k * 3, l, 6.2, 2.25, 1.67, 0.08);
          b.box(trim, k * 3, l, 6.3, 0.13, 1.7, 0.09);
          b.box(trim, k * 3, l, 6.3, 2.26, 0.11, 0.08);
        }
        for (let j of [1.6, 4.74])
          b.box(trim, k * j, 1.57, 7.8, 0.22, 3.14, 0.22);
      }
      b.box(trim, 0, 1.34, 6.1, 2.2, 2.7, 0.2);
      b.box(0x3f261c, 0, 1.24, 6.24, 1.9, 2.46, 0.17);
      b.box(trim, 0, 3.12, 7, 10.6, 0.24, 2.68, 0, 0.12);
      b.box(0xb78a5a, 0, 0.09, 7, 10, 0.16, 2.35);
    });
    if (Math.abs(x) < 20)
      sign(
        b.root,
        shops[n % 8],
        x - Math.sign(x) * 6.26,
        h - 0.26,
        z,
        7.7,
        1.6,
        "#ffeab1",
        "#522f25",
        ry,
      );
  }
  for (let x of [-1, 1])
    for (let n = -6; n <= 6; n++) {
      b.cyl(0x644329, 8 * x, 3.3, 9 * n, 0.22, 6.6, 0.22);
      b.box(0x583625, 8 * x, 6.2, 9 * n, 1.75, 0.2, 0.17);
      b.box(0x49352c, 8 * x, 6.3, 9 * n, 0.04, 0.055, 9);
    }
  for (let i = 0; i < 4; i++)
    b.at(0, 0, 0, (i * PI) / 2, () => {
      for (let k = -62; k <= 62; k += 4) {
        b.box(0x653c2d, k, 1, -62, 0.3, 2, 0.35);
        b.box(0x8c6040, k, 1.3, -62, 4, 0.28, 0.2);
        if (r() < 0.4) {
          b.cyl(0x557341, k, 2, -65, 0.62, 4, 0.62);
          b.cyl(0x426842, k - 1, 2, -65, 0.43, 1.8, 0.43);
          b.box(0x537242, k - 0.55, 1.22, -65, 1.14, 0.43, 0.42);
        }
      }
    });
  for (let j = 0; j < 730; j++) {
    const x = r() * 123 - 61,
      z = r() * 123 - 61;
    b.ao(x, z, 1.15, 0.84);
    for (let k = 0; k < 4; k++)
      b.leaf(0x98702a, x, 0, z, 0.21, 0.38, k * 1.6, 0.6 + r() * 0.8);
  }
}
// All creature rigs face local -Z. Stride comes from measured displacement, not the clock.
export function saur(b, a, t) {
  const big = a.type === "rex",
    skin = a.flash > 0 ? 0xffffeb : big ? 0x88923f : 0xb3642c,
    scale = big ? 1.58 : 0.78,
    shade = big ? 0x43532b : 0x623029,
    belly = 0xd6b475,
    gait = (a.walk * 3.1) / scale;
  b.ao(a.x, a.z, 2.9 * scale, 5 * scale, -a.yaw);
  b.at(
    a.x,
    0,
    a.z,
    -a.yaw,
    () => {
      const y =
        (a.sleep ? 0.48 : 1.55) +
        0.05 * Math.cos(gait * 2) +
        0.026 * Math.sin(t * 3);
      b.orb(skin, 0, y, 0, 1.24, 1.3, 2.85);
      b.orb(belly, 0, y - 0.29, -0.23, 1.03, 0.86, 2.22);
      for (let j = 0; j < 10; j++) {
        let z = 1 + j * 0.29,
          r = 1 - j * 0.091;
        b.orb(
          j % 3 ? skin : shade,
          Math.sin(t * 2 - j * 0.27) * 0.36 * (1 - r),
          y + 0.14 - j * 0.079,
          z,
          0.87 * r,
          0.88 * r,
          1.35 * r + 0.45,
          0,
          0.21,
        );
      }
      b.orb(skin, 0, y + 0.34, -1.02, 0.92, 1.64, 0.96, 0, -0.68);
      b.at(0, y + 0.99, -1.42, Math.sin(t * 1.25) * 0.21, () => {
        b.orb(skin, 0, 0.02, -0.31, 1, 0.85, 1.42);
        b.orb(skin, 0, -0.06, -0.88, 0.85, 0.58, 0.82);
        b.orb(0x542a22, 0, -0.32, -0.64, 0.84, 0.16, 1.27);
        b.orb(belly, 0, -0.48, -0.62, 0.76, 0.22, 1.21, 0, -0.07);
        for (let j = 0; j < 4; j++)
          b.rock(
            0xf18224,
            0,
            0.36 + j * 0.07,
            -0.41 + j * 0.23,
            0.21,
            0.45,
            0.57,
            0,
            -0.6,
          );
        for (let k of [-1, 1]) {
          b.orb(0xffbf22, k * 0.463, 0.12, -0.49, 0.119, 0.19, 0.19);
          b.orb(0x201e1c, k * 0.516, 0.125, -0.5, 0.04, 0.125, 0.061);
          for (let j = 0; j < 6; j++)
            b.peak(
              0xffe9b9,
              k * 0.345,
              -0.31,
              -0.34 - j * 0.14,
              0.072,
              0.16,
              0.085,
              0,
              PI,
            );
        }
      });
      for (let k of [-1, 1]) {
        const f = k * Math.sin(gait);
        b.at(
          k * 0.405,
          y,
          0,
          0,
          () => {
            b.orb(skin, 0, -0.32, -0.09, 0.61, 1.18, 0.68, 0, 0.41);
            b.orb(shade, 0, -0.96, -0.02, 0.32, 1, 0.34, 0, -0.4);
            b.orb(skin, 0, -1.37, 0.03, 0.29, 0.45, 0.32, 0, 0.55);
            b.orb(shade, 0, -1.43, -0.21, 0.39, 0.2, 0.82);
          },
          1,
          a.sleep ? 1.1 : f * 0.52,
        );
        b.orb(shade, k * 0.48, y - 0.36, -1.13, 0.19, 0.79, 0.26, 0, 0.77);
        for (let j = 0; j < 5; j++)
          b.rock(
            shade,
            k * 0.44,
            y + 0.37,
            -0.66 + j * 0.31,
            0.22,
            0.71,
            0.19,
            0,
            -0.36,
          );
      }
      for (let j = 0; j < 9; j++)
        b.peak(
          shade,
          0,
          y + 0.58 - j * 0.027,
          -0.67 + j * 0.3,
          0.17,
          0.37,
          0.31,
          0,
          -0.41,
        );
    },
    scale,
  );
}
export function horse(b, s) {
  const t = s.travel * 0.95,
    y = 0.055 * Math.sin(t * 2),
    hide = 0x90472a;
  b.at(s.p.x, 0, s.p.z, -s.p.yaw, () => {
    b.orb(hide, 0, 1.03 + y, 0, 0.96, 1.1, 2.33);
    b.orb(hide, 0, 1.48 + y, -0.81, 0.68, 1.56, 0.86, 0, -0.62);
    b.orb(0x39211d, 0, 1.74 + y, -0.58, 0.33, 1.21, 0.39, 0, -0.61);
    b.at(0, 1.98 + y, -1.17, 0.08 * Math.sin(t), () => {
      b.orb(hide, 0, 0, -0.16, 0.52, 0.56, 0.84);
      b.orb(0x613326, 0, -0.22, -0.54, 0.45, 0.54, 0.64, 0, -0.69);
      b.box(0x3c2725, 0, 0, -0.13, 0.55, 0.54, 0.085);
      b.orb(0x35201b, 0, 0.15, 0.12, 0.43, 0.33, 0.41);
      for (let k of [-1, 1]) {
        b.peak(hide, k * 0.19, 0.34, 0, 0.18, 0.43, 0.25, 0, -0.11, k * -0.17);
        b.box(0x422623, k * 0.3, -0.17, 0.33, 0.035, 0.038, 0.99, 0, 0.31);
      }
    });
    for (let k of [-1, 1])
      for (let j of [-1, 1])
        b.cyl(
          hide,
          0.31 * k,
          0.55,
          0.76 * j,
          0.26,
          1.17,
          0.29,
          0,
          Math.sin(t) * k * j * 0.6,
        );
  });
}
