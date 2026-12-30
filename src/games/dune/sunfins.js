import * as T from "three";
import { sand } from "./sim.js";

// Closed horizontal sections in simulation coordinates. Share vertices within
// a facet, but split the seams so the chisel cuts stay sharp at grazing light.
function batch(name, roughness, metalness) {
  const xyz = [],
    rgb = [],
    indices = [];
  function vertex([x, y, z, color]) {
    xyz.push(x, y, -z);
    rgb.push(color.r, color.g, color.b);
    return xyz.length / 3 - 1;
  }
  function loft(rings) {
    const count = rings[0].length;
    for (let k = 1; k < rings.length; k++) {
      const lower = rings[k - 1],
        upper = rings[k];
      for (let i = 0; i < count; i++) {
        const j = (i + 1) % count;
        const a = vertex(lower[i]),
          b = vertex(lower[j]),
          c = vertex(upper[j]),
          d = vertex(upper[i]);
        indices.push(a, b, d, b, c, d);
      }
    }
    for (const ring of [rings[0], rings.at(-1)]) {
      const edge = ring.map(vertex);
      if (ring === rings[0]) edge.reverse();
      const center = [0, 0, 0, ring[0][3]];
      for (const p of ring)
        for (let j = 0; j < 3; j++) center[j] += p[j] / count;
      const c = vertex(center);
      for (let i = 0; i < count; i++)
        indices.push(c, edge[i], edge[(i + 1) % count]);
    }
  }
  function mesh() {
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
    geo.setAttribute("color", new T.Float32BufferAttribute(rgb, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    geo.computeBoundingBox();
    geo.computeBoundingSphere();
    const m = new T.Mesh(
      geo,
      new T.MeshStandardMaterial({ roughness, metalness, vertexColors: true }),
    );
    m.name = name;
    m.castShadow = m.receiveShadow = true;
    return m;
  }
  return { loft, mesh };
}

// Bedding planes curl up into a beak. The same gullies climb through the
// softer beds, then shallow where a hard, pale shelf protects the shoulder.
function fin(stone, brass, x, z, height, width, depth, lean) {
  const base = sand(x, z, 0),
    phase = x + z;
  const columns = Array.from({ length: 24 }, (_, i) => {
    const a = (2 * Math.PI * i) / 24;
    const u = Math.cos(a),
      v = Math.sin(a);
    const cut = Math.max(0, Math.sin(7 * a + phase)) ** 3;
    const r =
      (u ** 4 + v ** 4) ** -0.25 * (0.96 + 0.04 * Math.sin(3 * a + phase));
    return { u: u * r, v: v * r, cut, ripple: 0.014 * Math.cos(a * 4 + phase) };
  });
  // Fractional height, breadth, through-thickness, mineral tint.
  const beds = [
    [0, 1.05, 1.08, 0x844233],
    [0.12, 0.93, 0.9, 0xc97948],
    [0.23, 0.76, 0.74, 0xab5537],
    [0.28, 0.72, 0.71, 0x91452e],
    [0.295, 0.78, 0.79, 0xdb8d55],
    [0.31, 0.77, 0.78, 0xf2af6c],
    [0.54, 0.69, 0.69, 0xc16b44],
    [0.59, 0.62, 0.6, 0x9b5039],
    [0.61, 0.65, 0.63, 0xe29a60],
    [0.78, 0.7, 0.63, 0xce7d4a],
    [0.87, 0.67, 0.54, 0xa85439],
    [0.9, 0.7, 0.58, 0xdf9556],
    [0.96, 0.61, 0.5, 0xe5a46b],
    [1, 0.45, 0.34, 0xffce88],
  ];
  const section = ([t, w, d, hex]) =>
    columns.map(({ u, v, cut, ripple }) => {
      const erosion = 1 - cut * (0.05 + 0.16 * Math.sin(t * Math.PI));
      const px = x + width * (u * w * erosion - v * d * 0.23) + lean * t * t;
      const pz = z + depth * v * d * erosion + 0.65 * t;
      const slope = 0.11 * u * Math.sign(lean) + ripple - 0.016 * cut;
      const y =
        t === 0 ? sand(px, pz, 0) - 0.85 : base + height * t * (0.91 + slope);
      const color = new T.Color(hex).multiplyScalar(
        0.94 - 0.22 * cut + 3 * ripple,
      );
      return [px, y, pz, color];
    });
  stone.loft(beds.map(section));
  // Hammered collars bed into the natural undercut rather than floating
  // as a level hoop. Their edges follow each flute and the bedding angle.
  if (brass)
    brass.loft(
      [
        [0.573, 0.6, 0.56, 0x68422b],
        [0.58, 0.71, 0.69, 0xaf692f],
        [0.603, 0.71, 0.69, 0xffc361],
        [0.612, 0.6, 0.56, 0xffe6a3],
      ].map(section),
    );
}

// A split noon sight sits on a scalloped drum. The long and short blades
// leave a fine sun slit between them; the worn third station has lost one.
function sight(stone, brass, x, z, h, r, blades) {
  const y = sand(x, z, 0);
  function ring([level, radius, hex, groove = 0]) {
    return Array.from({ length: 48 }, (_, i) => {
      const a = (i * Math.PI) / 24;
      const notch = i % 3 === 0 ? groove : 0;
      const reach = r * (radius - notch);
      const px = x + reach * Math.cos(a),
        pz = z + reach * Math.sin(a);
      const py = level === 0 ? sand(px, pz, 0) - 0.75 : y + level * h;
      const tint = new T.Color(hex).multiplyScalar(
        0.94 + 0.06 * Math.sin(i * 2 + z) - notch * 2,
      );
      return [px, py, pz, tint];
    });
  }
  stone.loft(
    [
      [0, 1.1, 0x7d4237],
      [0.49, 0.94, 0xbc6c47, 0.075],
      [0.8, 0.89, 0xdb8d55, 0.105],
      [0.84, 0.88, 0x824233],
      [0.9, 0.98, 0x9a543b],
      [0.985, 0.98, 0xe29b63],
      [1, 0.9, 0xffce84],
    ].map(ring),
  );
  brass.loft(
    [
      [0.82, 0.91, 0x593528],
      [0.84, 0.99, 0xe8a04a],
      [0.87, 0.99, 0xffdd8a],
      [0.89, 0.94, 0x456f61],
    ].map(ring),
  );
  brass.loft(
    [
      [0.98, 0.62, 0x895327],
      [1.04, 0.62, 0xe2a14d],
      [1.07, 0.52, 0xffde81],
    ].map(ring),
  );
  for (const height of blades) {
    const side = Math.sign(height);
    function blade([t, width, depth, hex]) {
      const cx = x + r * (side * (0.092 + width) + 0.26 * t);
      return Array.from({ length: 8 }, (_, i) => {
        const a = ((i + 0.5) * Math.PI) / 4;
        return [
          cx + width * r * Math.cos(a),
          y + h * 1.06 + r * Math.abs(height) * t,
          z + depth * r * Math.sin(a),
          new T.Color(hex),
        ];
      });
    }
    brass.loft(
      [
        [0, 0.21, 0.24, 0x754133],
        [0.2, 0.19, 0.22, 0x327973],
        [0.26, 0.19, 0.22, 0xffdc83],
        [0.72, 0.155, 0.17, 0xbe7938],
        [1, 0.018, 0.065, 0xffdf8f],
      ].map(blade),
    );
  }
}

export function makeSunfins() {
  const root = new T.Group();
  root.name = "Sunfins";
  const stone = batch("Wind-cut ochre", 0.91, 0),
    brass = batch("Noon sights", 0.37, 0.65);
  // Leave the divided meridian alone at z=58. Two separated east blades
  // farther down the valley rake the turn with shadow, not a physical gate.
  fin(stone, null, -15.4, 32.4, 9.3, 2.4, 2.1, 1.6);
  sight(stone, brass, -13.6, 36.8, 3.8, 1.52, [-2.2, 1.45]);
  fin(stone, brass, 19.8, 43, 15, 2.0, 2.4, 1.25);
  sight(stone, brass, -17.2, 48.5, 4.1, 1.7, [-1.2, 2.6]);
  fin(stone, brass, 25.8, 78, 33, 1.85, 2.6, -1.2);
  fin(stone, null, 29.3, 76.4, 18, 1.35, 1.85, -0.75);
  sight(stone, brass, 24.6, 72.7, 5.25, 1.74, [-1.45]);
  fin(stone, null, -20.4, 85, 11.4, 3.2, 2.2, -1.1);
  fin(stone, brass, 30, 99.5, 19, 2.05, 2.9, -1.24);
  sight(stone, brass, 31.5, 94.7, 3.6, 1.5, [-2.9, 1.9]);
  root.add(stone.mesh(), brass.mesh());
  return root;
}
