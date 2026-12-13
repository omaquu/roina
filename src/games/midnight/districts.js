import * as T from "three";
import { sign, PI, TAU } from "./batch.js";
const blue = 0x44eaff,
  pink = 0xff1ba6,
  dark = 0x1e2b3a;
export function plaza(b, s, r) {
  const R = s.r;
  for (let j = 0; j < 90; j++) {
    const k = (TAU * j) / 90,
      l = 54 + r() * 46,
      x = Math.sin(k) * l,
      z = Math.cos(k) * l,
      h = 22 + r() * 67,
      w = 6 + r() * 10;
    b.box(0x263346, x, h / 2, z, w, h, w);
    b.box(dark, x, h, z, w * 0.73, 4, w * 0.7);
    b.cyl(0x29354a, x, h + 3, z, 0.18, 12, 0.18);
    b.neon(pink, x, h + 9, z, 0.36, 0.5, 0.36);
    b.at(x, 0, z, Math.atan2(-x, -z), () => {
      let light = r() > 0.23 ? blue : pink;
      b.neon(light, w * 0.46, h * 0.56, w * 0.51, 0.17, h * 0.83, 0.13);
      for (let y = 9; y < h; y += 2.2) {
        if (r() < 0.4) continue;
        for (let i = -1; i <= 1; i++)
          if (r() > 0.14)
            b.neon(
              r() < 0.1 ? light : 0x487596,
              i * w * 0.29,
              y,
              w * 0.506,
              w * 0.22,
              r() > 0.7 ? 0.58 : 0.19,
              0.08,
            );
      }
    });
  }
  for (let n = 0; n < 4; n++)
    b.at(0, 0, 0, (PI * n) / 2, () => {
      for (let j = -3; j <= 3; j++) {
        const x = j * 10,
          h = 8 + r() * 5;
        b.box(0x485267, x, h / 2, -R - 2, 10, h, 4, 0, 0, 0, "grain");
        b.box(dark, x - 4.8, 5, -R, 0.45, 10, 0.55);
        b.neon(blue, x, 5.7, -R + 0.1, 5, 0.16, 0.15);
        b.glow(blue, x, 5.7, -R + 0.23, 8, 2);
        b.box(dark, x, 6.6, -R + 0.55, 10, 0.35, 1.35);
        for (let m = -4; m <= 4; m += 2)
          b.box(0x6a788a, x + m, 7.3, -R + 1, 0.07, 1.2, 0.06);
        b.box(0x6a788a, x, 7.8, -R + 1, 10, 0.07, 0.06);
      }
    });
  for (let j of [-2.4, 2.4])
    for (let n = -30; n < 33; n += 4) {
      b.box(0xdac483, j, 0.012, n, 0.13, 0.015, 2.7);
      b.box(dark, j * 1.12, 0.01, n, 0.1, 0.016, 4);
    }
  for (let i = 0; i < 100; i++) {
    let x = r() * 60 - 30,
      z = r() * 60 - 30;
    b.glow(
      r() > 0.3 ? 0x10768a : 0x993068,
      x,
      0.032,
      z,
      1 + r() * 4,
      7 + r() * 8,
      0,
      -PI / 2,
    );
  }
  for (let [i, o] of s.walls.entries()) {
    const { x, z, w, d, h } = o,
      high = o.kind === "stack";
    b.ao(x, z, w * 1.8, d * 1.85);
    b.at(x, 0, z, 0, () => {
      b.box(
        high ? 0x485461 : i % 3 ? 0xb95720 : 0x3f5064,
        0,
        h * 0.5,
        0,
        w,
        h,
        d,
        0,
        0,
        0,
        "grain",
      );
      for (let side of [-1, 1]) {
        for (let q of [-1, 1])
          b.box(
            dark,
            side * (w * 0.5 - 0.19),
            h / 2,
            q * d * 0.5,
            0.27,
            h + 0.08,
            0.18,
          );
        for (let y of [0.15, h - 0.15]) {
          b.box(dark, 0, y, side * d * 0.5, w, 0.23, 0.17);
          b.box(dark, side * w * 0.5, y, 0, 0.1, 0.26, d);
        }
        if (high) {
          b.neon(blue, 0, h - 0.68, side * (d / 2 + 0.02), w * 0.63, 0.12, 0.1);
          b.glow(blue, 0, h - 0.68, side * (d / 2 + 0.1), w, 1.3);
        } else {
          for (let k = -2; k <= 2; k++)
            b.box(
              0x302831,
              k * 0.49,
              0.57,
              side * (d / 2 + 0.02),
              0.22,
              0.6,
              0.05,
              0,
              0,
              -0.52,
            );
          b.neon(0xffa236, 0.8, 1.53, side * (d / 2 + 0.07), 0.7, 0.1, 0.08);
        }
      }
    });
    if (high && i % 2 === 0)
      sign(
        b.root,
        "B–" + (i + 10),
        x,
        2.8,
        z + d / 2 + 0.02,
        3.8,
        1.45,
        "#bfd3db",
        "#354151",
      );
  }
  for (let z of [-19, 1, 18]) {
    b.box(dark, 0, 11, z, 66, 0.66, 1.8);
    b.neon(blue, 0, 10.6, z, 10, 0.09, 0.16);
    for (let n = -12; n <= 12; n++)
      b.box(
        0x455b67,
        n * 2.7,
        11.8,
        z,
        0.13,
        1.5,
        0.14,
        0,
        0,
        n % 2 ? 0.75 : -0.75,
      );
    b.box(dark, 0, 12.5, z, 66, 0.24, 1.6);
  }
  sign(b.root, "NIGHT / 08", 0, 4, -32.95, 9, 2.3, "#40ffff", "#142334");
}
export function gate(b, s) {
  let a = s.goal,
    c = s.actors.length ? pink : 0x58ffbc,
    t = s.time;
  b.at(a.x, 0, a.z, s.wave === 2 ? -PI / 2 : s.wave === 3 ? PI / 2 : 0, () => {
    for (let j = 0; j < 24; j++) {
      const k = (j * TAU) / 24;
      b.box(
        j % 2 ? 0x58265c : dark,
        4 * Math.cos(k),
        4.2 + 4 * Math.sin(k),
        0,
        0.46,
        1,
        0.95,
        0,
        0,
        k,
      );
    }
    for (let w of [6.8, 7.3, 8.35]) b.ring(c, 0, 4.2, 0, w);
    for (let j = -9; j <= 9; j++) {
      let x = j * 0.34,
        h = Math.sqrt(11 - x * x);
      b.neon(c, x, 4.2 + Math.sin(j * 4 + t * 2) * h * 0.4, 0, 0.035, h, 0.04);
    }
    b.glow(c, 0, 4.2, 0, 13, 13);
    b.glow(c, 0, 0.044, 0, 8, 18, 0, -PI / 2);
    for (let i = 0; i < 25; i++)
      b.glow(
        c,
        Math.sin(i * 17) * 2,
        0.05,
        Math.cos(i * 25) * 7,
        0.9,
        1.2,
        0,
        -PI / 2,
      );
  });
}
export function peaks(b, r, dust = false) {
  for (let j = 0; j < 54; j++) {
    let a = (TAU * j) / 54,
      l = 105 + r() * 32,
      x = Math.sin(a) * l,
      z = Math.cos(a) * l,
      h = 22 + r() * 37;
    if (dust) {
      b.rock(0xaa543e, x, 2, z, 55, h * 0.94, 42);
      b.cyl(0xbb634c, x, h * 0.41, z, 22, h * 0.49, 18);
      b.cyl(0x8e4333, x, h * 0.64, z, 23, 2, 19);
    } else {
      b.peak(0x627590, x, h * 0.35, z, 54, h, 46, a);
      b.peak(0xe4f0fc, x, h * 0.69, z, 17, h * 0.34, 16, a);
    }
  }
}
export function yard(b, s, r) {
  peaks(b, r);
  for (let j = 0; j < 410; j++) {
    let a = TAU * r(),
      l =
        64 / Math.max(Math.abs(Math.cos(a)), Math.abs(Math.sin(a))) + r() * 17,
      x = Math.sin(a) * l,
      z = Math.cos(a) * l,
      h = 5 + r() * 14;
    b.cyl(0x463738, x, h * 0.29, z, 0.45, h * 0.6, 0.45);
    for (let k = 0; k < 4; k++) {
      let w = h * (0.41 - k * 0.063);
      b.peak(0x2d4949, x, h * (0.29 + k * 0.16), z, w, h * 0.48, w);
      b.peak(
        0xdbeaf0,
        x,
        h * (0.33 + k * 0.16),
        z,
        w * 0.86,
        h * 0.43,
        w * 0.86,
      );
    }
  }
  for (let n = 0; n < 4; n++)
    b.at(0, 0, 0, (n * PI) / 2, () => {
      b.box(0x586371, 0, 0.54, -62, 126, 1.08, 0.42);
      for (let x = -60; x <= 60; x += 4)
        b.box(0x263741, x, 1.2, -62, 0.16, 2.4, 0.16);
    });
  for (let o of s.walls) {
    let { x, z, w, d, h } = o;
    b.ao(x, z, w * 1.7, d * 1.7);
    if (o.kind === "tank") continue;
    let c = [0xb44731, 0xb56138, 0x446281, 0x526962][Math.floor(r() * 4)];
    b.at(x, 0, z, w < d ? PI / 2 : 0, () => {
      b.box(c, 0, h / 2, 0, 10, h, 4, 0, 0, 0, "grain");
      b.box(0xe4edf7, 0, h, 0, 10.18, 0.19, 4.13);
      for (let a of [-1, 1]) {
        for (let j = -4.9; j < 5; j += 0.55)
          b.box(c, j, h / 2, a * 2, 0.128, h, 0.14);
        for (let j of [-1.6, -0.3, 0.3, 1.6])
          b.box(0x97a0a0, a * 5, h / 2, j, 0.11, h, 0.08);
        for (let k of [0.1, h - 0.14])
          b.box(0x513f38, 0, k, a * 2, 10.15, 0.22, 0.21);
      }
    });
    if (r() < 0.23)
      sign(
        b.root,
        "Z – " + Math.floor(100 + r() * 850),
        x,
        2,
        z + d / 2 + 0.12,
        3,
        1,
        "#eee8df",
        "#4c4344",
      );
  }
  for (let j of [-1, 1])
    b.at(0, 0, j < 0 ? 21 : -21, j < 0 ? 0 : PI, () => {
      for (let x of [-7, -21]) {
        b.cyl(0xbfc4c9, x, 10, 0, 9, 20, 9);
        for (let k = 1; k <= 20; k += 3)
          b.cyl(0x71777a, x, k, 0, 9.24, 0.17, 9.24);
        for (let m = -2; m <= 2; m++)
          b.box(0x767777, x + m * 0.26, 10, 4.57, 0.075, 22, 0.09);
      }
      const c = 0xd67e1f;
      for (let x of [17, 20])
        for (let z of [-1, 1]) b.box(c, x, 10, z, 0.42, 20, 0.42);
      for (let k = 1; k < 19; k += 2)
        b.box(c, 18.5, k, 1, 0.27, 3.5, 0.26, 0, 0, k % 4 === 1 ? 0.94 : -0.94);
      for (let y of [17, 19]) b.box(c, 9, y, 0, 38, 0.3, 1.9);
      for (let k = -9; k <= 27; k += 2)
        b.box(c, k, 18, 0.9, 0.24, 2.75, 0.24, 0, 0, k % 4 === 1 ? 0.8 : -0.8);
      b.box(0x4e5e62, 16, 16, 0, 3.5, 2.6, 2.7);
      b.cyl(dark, -3, 13, 0, 0.09, 8, 0.09);
      b.box(c, -3, 9, 0, 1.1, 0.86, 0.98);
    });
  for (let j = 0; j < 280; j++) {
    let x = r() * 120 - 60,
      z = r() * 120 - 60;
    b.rock(0xd4e3ec, x, -0.16, z, 1 + r() * 4, 0.53, 1.3);
    b.ao(x, z, 3, 2);
  }
}
export function ward(b, s, r) {
  const dark = 0x233434,
    green = 0x334f46;
  b.box(0x4a514b, 0, 3.93, 0, 57, 0.29, 57);
  for (let k = 0; k < 4; k++)
    b.at(0, 0, 0, (k * PI) / 2, () => b.box(green, 0, 2, -28.18, 57, 4, 0.4));
  for (let o of s.walls) {
    let { x, z, w, d } = o;
    b.at(x, 0, z, w < d ? PI / 2 : 0, () => {
      b.box(0x99a38c, 0, 1.9, 0, 5.46, 3.8, 0.46, 0, 0, 0, "grain");
      b.box(green, 0, 0.75, 0, 5.47, 1.5, 0.48);
      b.box(dark, 0, 1.5, 0, 5.45, 0.09, 0.56);
      b.box(dark, 0, 0.1, 0, 5.46, 0.2, 0.6);
      for (let j = -2.5; j <= 2.5; j += 0.5)
        b.box(0x203c33, j, 0.75, 0, 0.016, 1.5, 0.49);
      for (let k of [0.5, 1]) b.box(0x243b35, 0, k, 0, 5.45, 0.015, 0.49);
      if (r() < 0.4) {
        b.box(dark, 0, 1.38, 0, 1.9, 2.76, 0.59);
        b.box(0x504d40, 0, 1.32, 0, 1.7, 2.65, 0.61);
        b.box(0x1c2423, 0, 1.9, 0, 1.15, 0.64, 0.65);
        b.cyl(0x938668, 0.6, 1, 0, 0.09, 0.83, 0.09, 0, PI / 2);
      }
      for (let j = 0; j < 8; j++)
        b.box(
          0x556052,
          r() * 4 - 2,
          3.4,
          0,
          0.04 + r() * 0.12,
          r() * 0.72,
          0.465,
        );
    });
  }
  for (let x = -25; x <= 25; x += 5) {
    for (let n = 0; n < 3; n++)
      b.cyl(0x45473c, x - 1.6 + n * 0.32, 3.43, 0, 0.22, 56, 0.22, 0, PI / 2);
    for (let z = -25; z <= 25; z += 5) {
      b.box(dark, x, 3.64, z, 0.72, 0.24, 1.8);
      if (r() > 0.57 || x === 0) {
        for (let j of [-1, 1])
          b.neon(0x90bba4, x + j * 0.16, 3.49, z, 0.13, 0.08, 1.64);
        b.glow(0x557c67, x, 0.03, z, 3.5, 5, 0, -PI / 2);
      }
      b.box(0x222a26, x, 3.71, z - 2.5, 5, 0.21, 0.23);
    }
  }
  for (let z of [16, 1, -14, -26]) {
    sign(b.root, "EXIT", 0, 2.94, z, 1.5, 0.57, "#ffb198", "#ad1716");
    b.glow(0xff3320, 0, 2.94, z + 0.02, 3, 1.7);
    b.glow(0x9e221d, 0, 0.05, z, 2, 5, 0, -PI / 2);
  }
  for (let x of [-1.7, 1.75]) {
    let z = x > 0 ? 16 : 21;
    b.ao(x, z, 1.4, 2.3);
    b.box(0x573f39, x, 0.54, z, 0.74, 0.15, 0.73);
    b.box(0x573f39, x, 1, z - 0.34, 0.74, 0.91, 0.17);
    for (let j of [-1, 1])
      for (let k of [-1, 1])
        b.cyl(0x52514e, x + j * 0.33, 0.34, z + k * 0.28, 0.08, 0.68, 0.08);
  }
  for (let j = 0; j < 320; j++)
    b.box(
      0x697568,
      r() * 54 - 27,
      0.013,
      r() * 54 - 27,
      0.21,
      0.006,
      0.32,
      r() * 6,
    );
  sign(
    b.root,
    "WARD  0" + s.stage,
    -2.16,
    1.87,
    20,
    1.93,
    0.52,
    "#172a21",
    "#8d9f89",
    PI / 2,
  );
}
