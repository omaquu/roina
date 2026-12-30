import * as T from "three";

// Loft a fluted outcrop. The same cuts run through successive beds; scree
// fills them at the foot and the harder capstone hangs over them a little.
function outcrop(phase) {
  const sides = 28;
  const profile = [
    // height, radius, erosion, bed colour, optional break in smoothing
    [0, 1, 0, 0xcf8462],
    [0.26, 0.96, 0.2, 0xde9061],
    [0.4, 0.78, 0.7, 0xcd7955],
    [0.46, 0.75, 0.75, 0xb96350],
    [0.49, 0.76, 0.8, 0xe59a69],
    [0.54, 0.62, 1, 0xd8875b, true],
    [0.56, 0.59, 1, 0xb86552],
    [0.69, 0.56, 1, 0xca7255, true],
    [0.72, 0.57, 1, 0xdf9065],
    [0.74, 0.55, 1, 0xcf7959],
    [0.88, 0.535, 1, 0xc36a52],
    [0.93, 0.52, 1, 0xb46251],
    [0.965, 0.54, 0.85, 0xdb8559, true],
    [1, 0.49, 0.78, 0xecaa76, true],
  ];
  const columns = Array.from({ length: sides }, (_, i) => {
    const a = ((i + 0.18 * Math.sin(i * 4 + phase)) * 2 * Math.PI) / sides;
    const x = Math.cos(a),
      z = Math.sin(a);
    // Broad planar shoulders rather than a round cone in plan view.
    const r =
      (x ** 6 + z ** 6) ** (-1 / 6) * (0.95 + 0.05 * Math.cos(3 * a + phase));
    const cut = Math.max(0, Math.sin(9 * a + phase + Math.sin(4 * a))) ** 3;
    const dip =
      0.016 * Math.sin(a + phase) + 0.01 * Math.sin(5 * a) - 0.02 * cut;
    return profile.map(([h, radius, erosion, bed]) => {
      const reach =
        r * (radius - 0.108 * erosion * cut + 0.072 * h * Math.sin(phase));
      const level = h + 0.065 * Math.cos(phase) * Math.sin(Math.PI * h);
      const shade =
        0.99 + 0.045 * Math.sin(6 * a + 3 * h) - 0.13 * erosion * cut;
      const color = new T.Color(bed).multiplyScalar(shade);
      return { point: [x * reach, level * (1 + dip), z * reach], color };
    });
  });
  const positions = [],
    colors = [],
    indices = [];
  function vertex({ point, color }) {
    positions.push(...point);
    colors.push(color.r, color.g, color.b);
    return positions.length / 3 - 1;
  }
  const floor = vertex({ point: [0, 0, 0], color: columns[0][0].color });
  const crown = vertex({ point: [0, 1, 0], color: columns[0].at(-1).color });
  for (let i = 0; i < sides; i++) {
    const left = columns[i],
      right = columns[(i + 1) % sides];
    indices.push(floor, vertex(left[0]), vertex(right[0]));
    indices.push(crown, vertex(right.at(-1)), vertex(left.at(-1)));
    let a, b;
    for (let j = 1; j < profile.length; j++) {
      // Keep the joints between neighbouring vertical slabs sharp.
      if (j === 1 || profile[j][4]) {
        a = vertex(left[j - 1]);
        b = vertex(right[j - 1]);
      }
      const c = vertex(left[j]),
        d = vertex(right[j]);
      indices.push(a, c, b, b, c, d);
      a = c;
      b = d;
    }
  }
  const shape = new T.BufferGeometry();
  shape.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  shape.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  shape.setIndex(indices);
  shape.computeVertexNormals();
  return shape;
}

// One bank per draw, with deliberate gaps, overlaps and detached fins.
// Rows: signed x, forward z, footprint radii x/z, height over the descent (m).
function banks() {
  return [
    [
      [-182, -57, 46, 34, 32],
      [-202, 23, 26, 45, 21],
      [-196, 131, 45, 37, 35],
      [-158, 158, 36, 32, 38],
      [-141, 182, 32, 24, 46],
      [-125, 199, 15, 14, 32],
      [-158, 216, 34, 35, 27],
      [-129, 240, 20, 19, 17],
    ],
    [
      [155, -47, 30, 40, 22],
      [198, -31, 39, 47, 51],
      [217, 74, 25, 30, 17],
      [177, 142, 44, 40, 26],
      [148, 170, 38, 31, 43],
      [127, 182, 13, 16, 39],
      [151, 201, 23, 24, 31],
      [130, 221, 22, 18, 26],
    ],
    [
      [-210, 315, 27, 48, 55],
      [-181, 351, 26, 36, 43],
      [-194, 384, 43, 50, 24],
      [-147, 506, 31, 42, 29],
      [-182, 521, 52, 48, 48],
      [-145, 541, 17, 26, 36],
    ],
    [
      [159, 302, 35, 38, 23],
      [203, 316, 37, 48, 39],
      [135, 394, 26, 28, 21],
      [144, 421, 31, 35, 56],
      [164, 453, 36, 43, 61],
      [204, 455, 36, 50, 35],
      [187, 564, 48, 31, 26],
    ],
    [
      [-170, 623, 39, 28, 17],
      [-204, 656, 39, 37, 33],
      [-200, 774, 37, 62, 54],
      [-168, 807, 30, 40, 63],
      [-137, 818, 23, 19, 47],
      [-148, 856, 14, 20, 28],
    ],
    [
      [143, 628, 25, 31, 40],
      [165, 641, 45, 37, 36],
      [192, 670, 44, 25, 22],
      [219, 817, 21, 42, 45],
      [197, 840, 18, 17, 33],
      [151, 894, 40, 46, 18],
    ],
    [
      [-220, 949, 24, 39, 25],
      [-187, 1002, 44, 41, 33],
      [-153, 1029, 31, 41, 48],
      [-127, 1021, 15, 17, 32],
      [-199, 1164, 42, 61, 57],
      [-141, 1186, 24, 26, 23],
    ],
    [
      [169, 971, 48, 43, 27],
      [201, 997, 38, 54, 49],
      [151, 1073, 34, 44, 53],
      [132, 1098, 19, 22, 59],
      [177, 1114, 35, 47, 39],
      [202, 1212, 40, 38, 22],
    ],
    [
      [-134, 1260, 23, 25, 19],
      [-195, 1332, 47, 53, 36],
      [-158, 1340, 27, 24, 40],
      [-178, 1376, 44, 39, 30],
      [-146, 1510, 32, 42, 53],
      [-182, 1533, 34, 56, 41],
      [-124, 1528, 12, 16, 37],
    ],
    [
      [196, 1283, 47, 35, 59],
      [143, 1304, 31, 30, 39],
      [150, 1342, 19, 19, 28],
      [176, 1456, 47, 52, 34],
      [209, 1471, 33, 40, 50],
      [153, 1513, 21, 32, 24],
    ],
    [
      [-208, 1614, 33, 48, 28],
      [-180, 1693, 52, 43, 45],
      [-139, 1717, 23, 21, 21],
      [-143, 1848, 32, 38, 32],
      [-176, 1875, 41, 47, 51],
      [-214, 1894, 25, 23, 38],
    ],
    [
      [222, 1608, 15, 42, 36],
      [171, 1661, 40, 55, 61],
      [145, 1693, 28, 26, 48],
      [202, 1713, 39, 34, 27],
      [193, 1845, 42, 40, 39],
      [133, 1892, 23, 31, 20],
    ],
  ];
}

export function makeMesas() {
  const root = new T.Group();
  const material = new T.MeshStandardMaterial({
    roughness: 0.94,
    vertexColors: true,
  });
  const forms = [outcrop(0), outcrop(2.1), outcrop(4.2)];
  const matrix = new T.Matrix4();
  banks().forEach((bank, index) => {
    const mesh = new T.InstancedMesh(
      forms[index % forms.length],
      material,
      bank.length,
    );
    bank.forEach(([x, z, rx, rz, h], i) => {
      const angle = 0.26 * Math.sin(x + z) + (i % 2) * Math.PI;
      matrix.makeRotationY(angle).scale(new T.Vector3(rx, h + 16, rz));
      matrix.setPosition(x, -0.026 * z - 16, -z);
      mesh.setMatrixAt(i, matrix);
      const tint = 0.5 + 0.5 * Math.sin(0.13 * z + x);
      mesh.setColorAt(
        i,
        new T.Color(0.9 + 0.1 * tint, 0.87 + 0.13 * tint, 1 - 0.15 * tint),
      );
    });
    mesh.matrixAutoUpdate = false;
    mesh.computeBoundingBox();
    mesh.boundingSphere = mesh.boundingBox.getBoundingSphere(new T.Sphere());
    root.add(mesh);
  });
  return root;
}
