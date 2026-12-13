import { PI, TAU } from "./batch.js";
import { saur, horse } from "../frontier/range.js";
import { gate } from "./districts.js";
const coal = 0x23252b,
  red = 0xff412e,
  teal = 0x59fedc;
function drone(b, a, t) {
  let boss = a.type === "warden",
    c = a.stun > 0 ? teal : a.wind > 0 ? 0xffb636 : 0xff1372,
    metal = a.flash > 0 ? 0xffffff : boss ? 0xab4930 : 0x6a7180;
  b.ao(a.x, a.z, 3, 2);
  b.at(
    a.x,
    a.height + Math.sin(3 * t + a.id) * 0.14,
    a.z,
    -a.yaw,
    () => {
      b.rock(metal, 0, 0, 0, 1.12, 0.87, 1.14);
      b.orb(coal, 0, 0, -0.39, 0.7, 0.7, 0.48);
      b.ring(c, 0, 0, -0.61, 0.39);
      b.neon(c, 0, 0, -0.63, 0.18, 0.18, 0.12);
      b.glow(c, 0, 0, -0.68, 1.33, 1.33);
      for (let k of [-1, 1]) {
        b.box(coal, k * 0.66, 0, 0, 0.7, 0.17, 0.22);
        b.cyl(metal, k * 0.91, 0.06, 0, 0.46, 0.58, 0.46);
        b.neon(c, k * 0.91, -0.26, 0, 0.28, 0.1, 0.28);
        b.ring(c, k * 0.91, 0.35, 0, 0.83, 0, PI / 2);
        b.box(coal, k * 0.91, 0.35, 0, 0.9, 0.05, 0.11, t * 23 * k);
        b.box(metal, 0.35 * k, 0.45, 0.12, 0.17, 0.47, 0.3, 0, 0.4, -k * 0.5);
      }
      if (boss) b.ring(c, 0, 0, 0.11, 2.4);
    },
    boss ? 1.67 : 1,
  );
}
function figure(b, a, t) {
  const ghost = a.type === "echo",
    west = a.type === "outlaw",
    skin = ghost ? 0x101915 : 0xaa6745,
    c = a.flash > 0 ? 0xfffada : ghost ? 0x101716 : west ? 0x572f2c : 0x626052,
    g = a.walk * 3.9,
    limb = ghost ? 0x131b1a : 0x38333a;
  b.ao(a.x, a.z, 1.57, 1.16);
  b.at(
    a.x,
    0,
    a.z,
    -a.yaw,
    () => {
      let h = a.sleep ? 0.55 : 1.13 + 0.03 * Math.sin(g * 2);
      b.rock(c, 0, h, 0, 0.69, 0.97, 0.49);
      b.rock(c, 0, h + 0.25, 0, 0.91, 0.42, 0.55);
      b.rock(skin, 0, h + 0.57, -0.04, 0.42, 0.49, 0.42);
      if (west) {
        b.cyl(coal, 0, h + 0.72, 0, 0.83, 0.082, 0.78);
        b.cyl(0x54311e, 0, h + 0.83, 0, 0.48, 0.28, 0.46);
        b.cyl(0xad743c, 0, h + 0.76, 0, 0.5, 0.08, 0.48);
        b.box(0xce3121, 0, h + 0.42, -0.19, 0.47, 0.18, 0.14, 0, 0, 0.12);
      } else if (!ghost) {
        b.orb(coal, 0, h + 0.66, 0, 0.52, 0.45, 0.55);
        b.box(0x4d4643, 0, h, 0.28, 0.69, 0.83, 0.35);
        b.neon(red, 0, h + 0.59, -0.245, 0.36, 0.069, 0.055);
        b.box(0xb7662d, 0, h + 0.12, -0.22, 0.55, 0.42, 0.14);
      }
      for (let k of [-1, 1]) {
        let f = k * Math.sin(g);
        b.box(
          limb,
          k * 0.166,
          h - 0.64,
          0,
          0.23,
          0.92,
          0.26,
          0,
          a.sleep ? 1.3 : f * 0.52,
        );
        b.box(coal, k * 0.16, h - 1.04, -0.05 - 0.39 * f, 0.27, 0.2, 0.4);
        b.box(
          c,
          k * 0.409,
          h - 0.035,
          -0.08,
          0.21,
          ghost ? 1.39 : 0.78,
          0.23,
          0,
          ghost ? 0.1 : 1 - f * 0.29,
          ghost ? k * 0.17 : 0,
        );
        if (ghost) {
          b.neon(0xfaf29f, 0.08 * k, h + 0.59, -0.232, 0.057, 0.032, 0.03);
          for (let n = 0; n < 3; n++)
            b.box(
              coal,
              k * (0.42 + 0.035 * n),
              h - 0.82,
              -0.15,
              0.023,
              0.47,
              0.04,
              0,
              0.07 * n,
            );
        }
      }
    },
    ghost ? 1.34 : 1,
    ghost ? 0.045 * Math.sin(t * 5) : 0,
    ghost ? 0.04 * Math.cos(t * 2) : 0,
  );
}
function chest(b, a) {
  let c = a.items.length ? (a.seen ? teal : 0xffb21a) : 0x6b6660;
  b.ao(a.x, a.z, 3, 2.3);
  b.at(a.x, 0, a.z, 0, () => {
    b.box(0x574033, 0, 0.44, 0, 1.62, 0.84, 1.08);
    b.box(0xa87235, 0, 0.83, 0, 1.67, 0.2, 1.14);
    for (let k of [-1, 1]) {
      b.box(coal, k * 0.55, 0.51, 0, 0.135, 0.93, 1.17);
      b.neon(c, k * 0.55, 0.66, 0.6, 0.15, 0.22, 0.07);
      b.neon(c, 0, 0.74, k * 0.58, 1.57, 0.048, 0.03);
    }
    if (a.items.length) b.glow(c, 0, 0.79, 0.63, 2.35, 0.67);
  });
}
function pickup(b, a, t) {
  let color = a.type === "key" ? 0xffbd36 : a.type === "tape" ? 0xff784d : teal;
  b.ao(a.x, a.z, 1.4, 1.1);
  b.at(a.x, 0.65 + Math.sin(t * 2 + a.x) * 0.07, a.z, t, () => {
    if (a.type === "key") {
      b.ring(color, 0, 0.13, 0, 0.27);
      b.neon(color, 0, -0.19, 0, 0.073, 0.42, 0.07);
      b.neon(color, 0.07, -0.37, 0, 0.2, 0.068, 0.07);
    } else if (a.type === "tape") {
      b.box(coal, 0, 0, 0, 0.7, 0.43, 0.13);
      b.neon(color, 0, 0.116, 0, 0.57, 0.087, 0.15);
      for (let k of [-1, 1]) b.ring(color, k * 0.16, -0.036, 0.075, 0.13);
    } else {
      b.cyl(0x2d5849, 0, 0, 0, 0.33, 0.51, 0.33);
      b.neon(color, 0, 0.21, 0, 0.24, 0.14, 0.26);
    }
    b.glow(color, 0, 0, 0, 1.66, 1.66);
  });
  b.glow(color, a.x, 0.032, a.z, 1.8, 1.8, 0, -PI / 2);
}
function beacon(b, p, c) {
  b.ring(c, p.x, 0.066, p.z, 5.9, 0, PI / 2);
  b.glow(c, p.x, 0.042, p.z, 7, 7, 0, -PI / 2);
  for (let k of [-1, 1]) {
    b.cyl(coal, p.x + k * 2, 1, p.z, 0.24, 2.1, 0.24);
    b.neon(c, p.x + k * 2, 2, p.z, 0.24, 0.7, 0.24);
    b.glow(c, p.x + k * 2, 2, p.z, 1.75, 2);
  }
}
export function animate(b, s, kind) {
  let t = s.time;
  if (kind === "cyber") gate(b, s);
  if (kind === "extraction") {
    for (let a of s.boxes) chest(b, a);
    beacon(b, s.exit, teal);
  }
  if (kind === "hollow") {
    for (let a of s.nodes) if (!a.taken) pickup(b, a, t);
    b.box(0x452922, 0, 1.26, -26.74, 2.04, 2.52, 0.34);
    b.neon(red, 0.73, 1.11, -26.54, 0.21, 0.33, 0.09);
  }
  if (s.camp) {
    for (let a of s.stock) if (!a.taken) pickup(b, a, t);
    if (!s.actors.some((a) => !a.done)) beacon(b, s.camp, teal);
    if (s.ride) horse(b, s);
    for (let a of s.tracks)
      if (!s.actors[a.id].tracked) {
        b.at(a.x, 0, a.z, a.id * 0.71, () => {
          for (let k of [-1, 1])
            for (let n = -1; n <= 1; n++)
              b.rock(
                0x482f18,
                k * 0.14 + n * 0.13,
                0.038,
                k * 0.31,
                0.11,
                0.08,
                0.43,
                -n * 0.52,
              );
          b.ring(0xffcc48, 0, 0.052, 0, 1.47, 0, PI / 2);
          if (s.scan) b.glow(0xfacc46, 0, 0.071, 0, 2.8, 2.8, 0, -PI / 2);
        });
      }
  }
  for (let a of s.actors) {
    if (a.done) continue;
    if (a.type === "raptor" || a.type === "rex") saur(b, a, t);
    else if (kind === "cyber") drone(b, a, t);
    else figure(b, a, t);
    const y = a.type === "rex" ? 4.93 : a.type === "warden" ? 3.76 : 2.63;
    if (a.wind > 0 || a.sleep || a.mark > 0 || a.flash > 0) {
      let c = a.sleep ? teal : a.mark ? 0xffdf46 : red;
      b.ring(c, a.x, y, a.z, 0.54, -s.p.yaw);
      b.glow(c, a.x, y, a.z, 1.6, 1.6, -s.p.yaw);
    }
  }
  for (let a of s.bolts) {
    b.neon(0xff8a30, a.x, a.y, a.z, 0.24, 0.23, 0.66, Math.atan2(a.dx, a.dz));
    b.glow(red, a.x, a.y, a.z, 1.35, 1.35, -s.p.yaw);
  }
  for (let a of s.effects) {
    const x = a.tx - a.x,
      z = a.tz - a.z,
      y = a.ty - a.y;
    b.neon(
      a.color,
      a.x + x * 0.5,
      a.y + y * 0.5,
      a.z + z * 0.5,
      0.027,
      0.027,
      Math.hypot(x, z, y),
      Math.atan2(x, z),
      -Math.atan2(y, Math.hypot(x, z)),
    );
    b.glow(a.color, a.tx, a.ty, a.tz, 1, 1, -s.p.yaw);
  }
}
// Deliberately fanciful field instruments: luminous resonator, survey screen, rotating prism bank.
export function device(b, kind, tint) {
  let west = kind === "dust",
    haunt = kind === "hollow",
    hue = west
      ? 0xa66930
      : haunt
        ? 0x53634f
        : kind === "cyber"
          ? 0x394467
          : 0xb99144;
  b.orb(0x242530, 0.066, -0.071, 0.074, 0.124, 0.16, 0.24, 0, 0.54);
  b.box(0x292a30, 0.016, -0.12, 0.105, 0.15, 0.15, 0.28, 0, 0.46);
  if (haunt) {
    b.cyl(0x46534c, 0, 0, -0.04, 0.158, 0.45, 0.158, 0, PI / 2);
    b.cyl(coal, 0, 0, -0.21, 0.209, 0.154, 0.209, 0, PI / 2);
    b.cyl(0x42594e, 0, 0, 0.17, 0.164, 0.035, 0.164, 0, PI / 2);
    b.ring(tint, 0, 0, 0.194, 0.082);
    for (let n = 0; n < 6; n++)
      b.cyl(0x171e20, 0, 0, -0.156 - n * 0.024, 0.23, 0.012, 0.23, 0, PI / 2);
    return;
  }
  if (west) {
    b.box(hue, 0, 0, 0, 0.126, 0.112, 0.36);
    b.cyl(0x453531, 0, 0, 0, 0.181, 0.17, 0.181, 0, PI / 2);
    b.cyl(hue, 0, 0, 0.1, 0.17, 0.054, 0.17, 0, PI / 2);
    for (let j = 0; j < 6; j++) {
      let k = (j * TAU) / 6;
      b.orb(
        tint,
        Math.cos(k) * 0.058,
        Math.sin(k) * 0.058,
        0.128,
        0.03,
        0.03,
        0.03,
      );
    }
    b.ring(tint, 0, 0, -0.187, 0.126);
    b.box(hue, 0, 0.084, 0.013, 0.024, 0.051, 0.035);
    return;
  }
  b.box(coal, 0, 0, 0, 0.22, 0.229, 0.24);
  b.box(hue, 0, 0.01, 0, 0.207, 0.214, 0.254);
  b.box(0x0e2024, 0, 0.042, 0.131, 0.163, 0.099, 0.016);
  for (let j = -7; j <= 7; j++)
    b.neon(
      tint,
      j * 0.009,
      0.04,
      0.141,
      0.004,
      0.009 +
        0.04 * Math.abs(Math.sin(j * 4.4)) * Math.exp(-Math.abs(j) * 0.25),
      0.003,
    );
  for (let k of [-1, 1]) {
    b.box(coal, k * 0.101, 0, 0, 0.028, 0.233, 0.22);
    b.neon(tint, k * 0.101, 0.037, 0.113, 0.008, 0.075, 0.006);
    b.cyl(coal, k * 0.065, -0.047, 0.138, 0.027, 0.032, 0.027, 0, PI / 2);
  }
  b.box(coal, 0, -0.026, -0.175, 0.157, 0.157, 0.2);
  b.cyl(hue, 0, 0.018, -0.22, 0.182, 0.147, 0.182, 0, PI / 2);
  for (let j = 0; j < 6; j++) {
    let k = (j * TAU) / 6;
    b.neon(
      tint,
      Math.cos(k) * 0.093,
      0.018 + Math.sin(k) * 0.093,
      -0.206,
      0.017,
      0.024,
      0.12,
      0,
      0,
      k,
    );
  }
  b.ring(tint, 0, 0.018, -0.29, 0.194);
  b.cyl(0x282e36, 0.077, 0.156, -0.02, 0.022, 0.135, 0.022);
  b.neon(tint, 0.077, 0.222, -0.02, 0.019, 0.016, 0.019);
  for (let j = 0; j < 4; j++)
    b.orb(0x393e42, 0.099, -0.059 + j * 0.015, 0.105, 0.051, 0.035, 0.086);
}
