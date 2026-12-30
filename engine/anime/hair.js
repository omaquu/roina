import * as THREE from "three";

const { sin, cos, PI, abs } = Math;
const V = THREE.Vector3;
const mix = THREE.MathUtils.lerp;
const smooth = THREE.MathUtils.smoothstep;

// Guides are drawn in millimetres: x, y, z, half breadth, ridge height.
// A moving batch shares its pivot with its ink and reflected-light shapes.
export function makeHair({ loft, recipe, paint }) {
  const { cut, length: L } = recipe;
  const root = new THREE.Group();
  root.name = ["Crosswind bob", "Trailing mantle", "Kite tails"][cut];
  const dye = new THREE.Color(recipe.hair);
  const shade = (k) => dye.clone().multiplyScalar(k);
  const ink = shade(0.17).lerp(new THREE.Color("#110d21"), 0.39);
  const reflection = dye.clone().lerp(new THREE.Color("#a1bdeb"), 0.24);
  const gleam = reflection.clone().lerp(new THREE.Color("#fff5d8"), 0.27);
  const base = paint(0xffffff);
  base.vertexColors = true;
  const marks = new THREE.MeshBasicMaterial({
    vertexColors: true,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  });
  const motion = [];
  const batches = [];
  const buffer = () => ({ p: [], i: [], c: [] });
  function batch(name, pivot = [0, 0, 0], sway) {
    const group = new THREE.Group();
    group.name = name;
    group.position.set(...pivot).multiplyScalar(0.001);
    root.add(group);
    if (sway) motion.push({ group, ...sway });
    const b = {
      group,
      solid: buffer(),
      lines: buffer(),
      origin: new V(...pivot),
    };
    batches.push(b);
    return b;
  }
  function vertex(buf, p, c) {
    buf.p.push(p.x * 0.001, p.y * 0.001, p.z * 0.001);
    buf.c.push(c.r, c.g, c.b);
  }
  // Raised hairline over the forehead; turn the bottom edge back into the skull.
  const shell = loft(
    Array.from({ length: 18 }, (_, i) => [i * 0.01, 0.1, 0.1]),
    64,
  );
  const pos = shell.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const row = Math.floor(i / 65),
      a = ((i % 65) / 64 - 0.5) * 2 * PI;
    const rim = mix(1.31, 2.52, smooth(abs(a), 0.73, 1.93));
    const theta = rim * (1 - Math.max(0, row - 1) / 16);
    const r = sin(theta) * (row === 0 ? 0.73 : 1);
    pos.setXYZ(
      i,
      0.119 * r * sin(a),
      0.024 + 0.139 * cos(theta) + (row === 0 ? 0.005 : 0),
      -0.009 + 0.135 * r * cos(a),
    );
  }
  shell.computeVertexNormals();
  // Give every copy of the pole the same normal, including the seam twin
  // whose only incident triangle is collapsed at the top of the loft.
  for (let i = pos.count - 65; i < pos.count; i++)
    shell.attributes.normal.setXYZ(i, 0, 1, 0);
  shell.computeBoundingSphere();
  shell.computeBoundingBox();
  const lining = paint(shade(0.73).getHex());
  lining.side = THREE.DoubleSide;
  const crown = new THREE.Mesh(shell, lining);
  crown.name = "Crown lining";
  root.add(crown);

  // Transport a broad, flattened oval down the guide. The same indexed facets
  // carry the angular two-tone reflection and tapered brush lines, even in motion.
  const N = 12;
  function lock(b, points, angle = 0, tone = 1, band = -1, stroke = 1) {
    const path = new THREE.CatmullRomCurve3(
      points.map(([x, y, z]) => new V(x, y, z)),
      false,
      "catmullrom",
      0.48,
    );
    const count = (points.length - 1) * 5;
    const rows = [];
    const color = shade(tone);
    let across = new V(cos(angle), 0, -sin(angle));
    const first = b.solid.p.length / 3;
    for (let i = 0; i <= count; i++) {
      const u = i / count;
      const center = path.getPoint(u).sub(b.origin);
      const down = path.getTangent(u);
      across.addScaledVector(down, -across.dot(down)).normalize();
      const normal = new V().crossVectors(down, across);
      const k = Math.min(points.length - 2, Math.floor(i / 5));
      const radius = (d) =>
        Math.max(0.12, mix(points[k][d], points[k + 1][d], i / 5 - k));
      const w = radius(3),
        h = radius(4),
        row = [];
      for (let j = 0; j < N; j++) {
        const a = ((j - 3) * 2 * PI) / N;
        const p = center
          .clone()
          .addScaledVector(across, w * sin(a))
          .addScaledVector(normal, h * cos(a));
        row.push(p);
        vertex(b.solid, p, color);
        if (i) {
          const q = first + i * N + j,
            next = first + i * N + ((j + 1) % N);
          b.solid.i.push(q - N, q, next - N, next - N, q, next);
        }
      }
      // Lift only the paint guides a fraction of a millimetre. This keeps a
      // tapered stroke above both diagonals where the underlying quad twists.
      for (const p of row) {
        const radial = p.clone().sub(center);
        p.addScaledVector(radial, Math.min(0.06, 0.38 / radial.length()));
      }
      rows.push(row);
    }
    for (const end of [0, count]) {
      const q = first + N * end;
      for (let j = 1; j < N - 1; j++) {
        if (end) b.solid.i.push(q, q + j + 1, q + j);
        else b.solid.i.push(q, q + j, q + j + 1);
      }
    }
    function ribbon(pairs, tint) {
      let q = b.lines.p.length / 3;
      for (const [a, bp] of pairs) {
        vertex(b.lines, a, tint);
        vertex(b.lines, bp, tint);
      }
      for (let j = 1; j < pairs.length; j++, q += 2)
        b.lines.i.push(q, q + 1, q + 2, q + 2, q + 1, q + 3);
    }
    if (stroke) {
      const side = stroke > 0 ? 5 : 1;
      const start = Math.floor(count * 0.32);
      ribbon(
        rows.slice(start).map((row, i) => {
          const a = row[side],
            tip = row[side - Math.sign(stroke)];
          const size =
            Math.min(0.48, 1.6 / Math.max(0.1, tip.distanceTo(a))) *
            Math.max(0.015, sin((PI * i) / (count - start)));
          return [a, a.clone().lerp(tip, size)];
        }),
        ink,
      );
    }
    if (band > 0) {
      const i = Math.round(count * band);
      const at = (j, t) =>
        rows[i][j].clone().lerp(rows[i + Math.sign(t)][j], abs(t));
      const widths = [0.02, 0.58, 0.21, 0.76, 0.04];
      if (stroke < 0) widths.reverse();
      ribbon(
        widths.map((w, j) => [at(j + 1, -w * 0.68), at(j + 1, w)]),
        reflection,
      );
      if (tone >= 1)
        ribbon(
          [
            [at(2, -0.55), at(2, -0.52)],
            [at(3, -0.88), at(3, -0.35)],
            [at(4, -0.79), at(4, -0.77)],
          ],
          gleam,
        );
    }
  }

  const fringe = batch("Part and forelocks");
  const part = [-32, 3, -17][cut];
  // Split fans, never a full horizontal fringe. Only the narrow central wisp
  // extends below the brows; wider petals finish above the eye aperture.
  for (const s of [-1, 1]) {
    const near = part * s > 0;
    const fan = near ? 1 : 0.86;
    lock(
      fringe,
      [
        [part, 154, 12, 8, 4],
        [s * 46, 143, 52, 32, 14],
        [s * 84, 103, 71, 31, 16],
        [s * 100, 49, 65, 21, 11],
        [s * 87, 5, 85, 0, 0],
      ],
      s * 0.71,
      0.92,
      0.6,
      s,
    );
    lock(
      fringe,
      [
        [part, 158, 13, 9, 5],
        [part * 0.62 + s * 33, 148, 62, 28, 14],
        [s * 62, 105, 98, 31, 15],
        [s * 77, 61, 103, 19, 10],
        [s * (near ? 58 : 71), near ? 23 : 34, 109, 0, 0],
      ],
      s * 0.42,
      1.06,
      0.65,
      -s,
    );
    lock(
      fringe,
      [
        [part, 158, 21, 8, 5],
        [part * 0.85 + s * 14, 139, 82, 24 * fan, 14],
        [part * 0.62 + s * 33, 99, 118, 28 * fan, 14],
        [s * 40, 58, 125, 17, 9],
        [s * (near ? 24 : 51), [25, 32, 29][cut] + (near ? 7 : -3), 124, 0, 0],
      ],
      s * 0.2,
      1.12,
      0.6,
      s,
    );
  }
  lock(
    fringe,
    [
      [part, 150, 55, 7, 5],
      [part * 0.87, 116, 111, 17, 10],
      [part * 0.43, 78, 134, 18, 8],
      [4, 41, 134, 10, 5],
      [cut === 1 ? -6 : 9, 10, 122, 0, 0],
    ],
    0,
    1.01,
    0.5,
    -1,
  );
  // One lifted, returning wave breaks the crown silhouette.
  const wind = cut === 1 ? -1 : 1;
  lock(
    fringe,
    [
      [part, 147, -11, 6, 3],
      [part + wind * 24, 166, 19, 13, 8],
      [part + wind * 65, 166, 38, 10, 6],
      [part + wind * 91, 144, 54, 0, 0],
    ],
    wind * 1.35,
    1.04,
    -1,
    -1,
  );

  for (const s of [-1, 1]) {
    const cheek = batch("Temple " + s, [98 * s, 65, 56], {
      phase: s,
      roll: 0.026,
      pitch: 0.017,
    });
    const end = -(cut === 0 ? 102 : cut === 1 ? 109 : 80) * L;
    lock(
      cheek,
      [
        [s * 46, 131, 41, 15, 9],
        [s * 96, 92, 58, 26, 16],
        [s * 116, 28, 47, 24, 16],
        [s * 113, -44, 50, 23, 12],
        [s * (cut === 0 ? 142 : 108), end, cut === 0 ? 1 : 44, 0, 0],
      ],
      s * 1.08,
      0.87,
      0.34,
      s,
    );
    lock(
      cheek,
      [
        [s * 79, 96, 60, 8, 6],
        [s * 99, 57, 79, 17, 11],
        [s * 99, 3, 80, 15, 9],
        [s * 96, end * 0.56, 76, 10, 6],
        [s * 83, end * 0.82, 78, 0, 0],
      ],
      s * 0.72,
      1.09,
      0.21,
      -s,
    );
    lock(
      cheek,
      [
        [s * 110, 46, 22, 10, 6],
        [s * 123, -9, 29, 17, 10],
        [s * 124, end * 0.62, 17, 13, 8],
        [s * [155, 134, 129][cut], end * 0.83, -21, 0, 0],
      ],
      s * 1.22,
      0.96,
      -1,
      s,
    );
  }

  // Broad overlapping wedges sweep out from the part to the nape. On the
  // long cut they flatten into a continuous mantle behind the jacket collar.
  const back = batch("Occipital sweep");
  for (let j = -5; j <= 5; j++) {
    const a = PI - j * 0.326;
    const x = sin(a),
      z = cos(a),
      edge = abs(j) / 5;
    const y = -[104, 98, 83][cut] - (j % 2 === 0 ? 18 : 0);
    const tips = [
      [part * 0.58, 154, -9, 10, 6],
      [x * 72, 134, z * 78 - 10, 23, 12],
      [x * 111, 78, z * 122 - 12, 31, 14],
      [x * 119, 4, z * 133 - 12, 33, 16],
    ];
    if (cut === 1) {
      const tx = j * 26;
      tips.push(
        [x * 116, -77, -148 + 50 * edge ** 3, 31, 17],
        [tx, -151, -181 + 3 * edge, 30, 17],
        [tx + 14, -230 * L - 40, -186, 29, 16],
        [tx + 7, -338 * L - 13, -194 + 11 * sin(j), 20, 12],
        [
          tx - 25 + 17 * cos(j * 2),
          -(460 + 38 * cos(j * 2.7) - 60 * edge) * L,
          -208 + 17 * cos(j),
          0,
          0,
        ],
      );
    } else {
      const fall = cut === 0 ? 0.36 + 0.6 * L : 0.89;
      tips.push(
        [x * 109, -49 * fall, z * 110 - 29, 29, 15],
        [x * 112 + 7, y * fall * 0.74, z * 104 - 38, 21, 11],
        [
          x * (114 + edge * 17) + 29,
          (y - 6 * sin(j * 4)) * fall,
          z * 106 - 61,
          0,
          0,
        ],
      );
    }
    const carrier =
      cut === 1
        ? batch("Mantle " + j, [x * 110, 40, z * 124 - 12], {
            phase: j * 0.26,
            roll: 0.038,
            pitch: 0.048,
          })
        : back;
    lock(
      carrier,
      tips,
      a,
      0.86 + 0.13 * cos(j * 2.3),
      j % 3 === 0 ? -1 : 10 / ((tips.length - 1) * 5),
      j > 0 ? 1 : -1,
    );
  }
  if (cut === 0) {
    const flick = batch("Windward layers", [0, 37, -12], {
      phase: 1.6,
      roll: 0.052,
      pitch: 0.024,
    });
    for (const s of [-1, 1]) {
      lock(
        flick,
        [
          [81 * s, 93, -36, 9, 6],
          [117 * s, 54, -38, 29, 13],
          [128 * s, -11, -40, 26, 12],
          [141 * s + 9, -58 * L, -62, 15, 8],
          [158 * s + 24, -66 * L, -91, 0, 0],
        ],
        s * 1.9,
        1.05,
        0.24,
        s,
      );
      lock(
        flick,
        [
          [103 * s, 12, -27, 9, 4],
          [123 * s, -47 * L, -21, 23, 12],
          [121 * s + 11, -86 * L, -37, 18, 11],
          [124 * s + 34, -108 * L, -75, 0, 0],
        ],
        s * 1.7,
        0.98,
        -1,
        s,
      );
    }
  }
  if (cut === 2)
    for (const s of [-1, 1]) {
      const anchor = [107 * s, 102, -52];
      const tail = batch("Kite " + s, anchor, {
        phase: s * 1.8,
        roll: 0.095,
        pitch: 0.13,
      });
      const cuff = new THREE.Mesh(
        loft(
          [
            [-0.016, 0.031, 0.031],
            [-0.012, 0.036, 0.036],
            [0.012, 0.036, 0.036],
            [0.016, 0.031, 0.031],
          ],
          24,
        ),
        paint(recipe.accent),
      );
      cuff.name = "Lacquer clasp";
      cuff.position.copy(tail.group.position);
      cuff.quaternion.setFromUnitVectors(
        new V(0, 1, 0),
        new V(s, 0.64, -0.42).normalize(),
      );
      root.add(cuff);
      for (const dy of [-0.011, 0.011]) {
        const trim = new THREE.Mesh(
          new THREE.TorusGeometry(0.036, 0.0024, 6, 24),
          paint("#ffe2a3"),
        );
        trim.rotation.x = PI / 2;
        trim.position.y = dy;
        cuff.add(trim);
      }
      for (let j = -2; j <= 2; j++) {
        const q = j * 12;
        const d = (370 - 26 * abs(j) + 24 * sin(j * 3.8)) * L;
        lock(
          tail,
          [
            [s * 86, 88, -43, 18, 15],
            [...anchor, 26, 23],
            [s * (151 + q * 0.5), 133 + q * 0.7, -82 + q, 31, 21],
            [s * (184 + q), 96, -108 + q, 34, 21],
            [s * (186 + q), -12, -134 + q, 31, 18],
            [s * (165 + q * 1.4), -d * 0.46, -183 + q * 0.45, 24, 14],
            [s * (173 + q * 1.5), -d * 0.81, -198 + q * 0.48, 17, 11],
            [s * (221 + q * 1.7), -d, -229 + q * 0.5, 0, 0],
          ],
          // The guide doubles back over the tie before falling. Start with
          // the opposite breadth so the reflection ends up facing forward.
          -s * 2.43,
          0.91 + 0.07 * j,
          0.43,
          s,
        );
      }
    }
  for (const { group, solid, lines } of batches)
    for (const buf of [solid, lines]) {
      if (!buf.i.length) continue;
      const g = new THREE.BufferGeometry();
      g.setAttribute("position", new THREE.Float32BufferAttribute(buf.p, 3));
      g.setAttribute("color", new THREE.Float32BufferAttribute(buf.c, 3));
      g.setIndex(buf.i);
      g.computeVertexNormals();
      const mesh = new THREE.Mesh(g, buf === solid ? base : marks);
      mesh.name = group.name + (buf === solid ? " locks" : " brushwork");
      group.add(mesh);
    }
  function pose(t = 0, pace = 0) {
    for (const { group, phase, roll, pitch } of motion) {
      group.rotation.z =
        roll * (0.27 * sin(2 * t + phase) + pace * 0.74 * sin(6.6 * t + phase));
      group.rotation.x =
        pitch *
        (0.13 * cos(2.4 * t + phase) +
          pace * (0.84 + 0.4 * cos(8 * t + phase)));
    }
  }
  return { root, pose };
}
