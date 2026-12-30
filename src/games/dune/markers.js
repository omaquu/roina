import { kit, group, dust } from "../expedition/view.js";
import { target, sand } from "./sim.js";
import { rand, clamp } from "../expedition/math.js";

// Keep the game landmarks separate from the travelling sand sheet. Height
// samples for these distant objects come from the stationary dune, not footprints.
export function routeMarkers(scene, reduced) {
  const { add, batch, flush, glow } = kit(scene),
    r = rand(481);
  const gate = group(scene),
    beacon = group(scene),
    kite = group(scene);
  for (const side of [-1, 1]) {
    const post = group(gate, 8 * side, 4);
    post.rotation.z = -side * 0.066;
    for (let n = 0; n < 10; n++) {
      const h = 4.1 * (n - 4);
      batch(
        "box",
        n % 2 === 1 ? 0x753b30 : 0x82423b,
        0,
        h,
        0,
        3.8 - 0.09 * n,
        4,
        4.4,
      );
      batch("box", 0xd99849, 0, h + 1.94, 0, 3.9 - 0.09 * n, 0.15, 4.6);
      batch("box", 0x2d7776, 0, h, 2.24, 1.14, 1.14, 0.12, 0, 0, Math.PI / 4);
    }
    flush(post, true);
    add(post, "box", 0xffe28d, -1.23 * side, 2, 2.25, 0.13, 31, 0.1, true);
    add(post, "spire", 0xcc914b, 0, 24, 0, 2.2, 4.6, 2.2);
  }
  add(gate, "ring", 0xf3b754, 0, 8, 0, 6.1, 6.1, 5);
  add(gate, "ring", 0xffef99, 0, 8, 0.27, 5.54, 5.54, 2, true);
  // The target matches the brass scale on both the observatory and backpack.
  add(beacon, "gem", 0xffebad, 0, 0, 0, 0.29, 0.88, 0.29, true);
  glow(beacon, 0xffac40, 0, 0, 0, 3.6, 0.6);
  for (const n of [-1, 1])
    add(beacon, "ring", 0xfdd876, 0, 0, 0, 0.86, 1.23, 0.7, true).rotation.set(
      0.21,
      n * 0.62,
      n * 0.51,
    );
  for (const n of [-1, 1])
    add(beacon, "gem", 0xffdf8f, 0, n * 1.32, 0, 0.079, 0.26, 0.079, true);
  for (const side of [-1, 1]) {
    const fin = group(kite);
    add(fin, "gem", 0x44cfc5, 0.28 * side, 0, 0, 0.37, 0.056, 0.195, true);
    add(
      fin,
      "gem",
      0xffedb2,
      0.23 * side,
      0.025,
      0.02,
      0.155,
      0.05,
      0.106,
      true,
    );
    add(fin, "gem", 0x366b65, 0.075 * side, -0.04, 0.25, 0.041, 0.045, 0.36);
  }
  glow(kite, 0x55ffee, 0, 0, 0, 1.72, 0.38);
  const pulse = add(scene, "ring", 0xffe185, 0, 0, 0, 1, 1, 1, true);
  pulse.rotation.x = Math.PI / 2;
  const air = dust(scene, reduced ? 115 : 430, 0xffecb6, 83, 18, 0.035);
  const storms = Array.from({ length: 20 }, (_, j) => {
    const piece = group(scene);
    for (let u = 0; u < 54; u++) {
      const h = r() * 12;
      batch(
        "rock",
        j % 2 ? 0x5b2645 : 0x812d45,
        Math.sin(u) * (3 + h * 0.4),
        h,
        Math.cos(u) * (3 + h * 0.4),
        1.37,
        0.36,
        0.53,
        u * 0.1,
        u,
      );
    }
    flush(piece);
    return piece;
  });
  return (s) => {
    const { x, y, z, level: k, time: t, yaw } = s,
      g = target(s);
    gate.position.set(0, sand(0, s.gate.z, k), -s.gate.z);
    beacon.position.set(
      g.x,
      sand(g.x, g.z, k) + 3 + g.alt + 0.26 * Math.sin(t * 2),
      -g.z,
    );
    beacon.rotation.y = t * 0.66;
    beacon.scale.setScalar(clamp(Math.hypot(g.x - x, g.z - z) / 27, 0.75, 3.8));
    kite.position.set(
      s.guide.x + 1.6 * Math.cos(yaw) + 0.8 * Math.sin(t * 1.6),
      sand(s.guide.x, s.guide.z, k) + 2.4 + 0.49 * Math.cos(t * 4),
      -s.guide.z + 1.6 * Math.sin(yaw),
    );
    kite.rotation.set(0.16 * Math.sin(t * 6), -yaw, Math.sin(t * 3) * 0.32);
    for (let j = 0; j < 2; j++)
      kite.children[j].rotation.z =
        (j ? 1 : -1) * (0.22 + 0.53 * Math.sin(t * 8));
    pulse.visible = s.pulse > 1.45;
    pulse.position.set(x, y + 1, -z);
    pulse.scale.setScalar(Math.max(0.02, (2.4 - s.pulse) * 12));
    air.position.set(x + 4 * Math.sin(t), y - 6, -z);
    storms.forEach((v, j) => {
      const a = s.storms[j];
      v.visible = !!a;
      if (a) {
        v.position.set(a.x, sand(a.x, a.z, k) - 1, -a.z);
        v.rotation.y = t * 2;
      }
    });
  };
}
