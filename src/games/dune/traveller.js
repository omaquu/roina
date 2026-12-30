import * as T from "three";

// Sun surveyor. Pattern pieces are drafted in millimetres. Everything outside
// the pattern cutter (including every joint and sole frame) is in metres.
const { sin, cos, PI, abs, sqrt } = Math;
const tau = 2 * PI;
const { clamp, lerp } = T.MathUtils;
const ink = 0x142137,
  petrol = 0x124256,
  lapis = 0x176379,
  teal = 0x02968e,
  pool = 0x3cd8bd,
  linen = 0xffebc3,
  flax = 0xcca875,
  hide = 0x562e31,
  saddle = 0x995332,
  clay = 0xcc5b35,
  brass = 0xe6a24b,
  gilt = 0xffda83,
  bronze = 0x91512b;

function joint(parent, name, x = 0, y = 0, z = 0) {
  const g = new T.Group();
  g.name = name;
  g.position.set(x, y, z);
  parent?.add(g);
  return g;
}
function mount(parent, name, geometry, material) {
  const mesh = new T.Mesh(geometry, material);
  mesh.name = name;
  mesh.castShadow = mesh.receiveShadow = true;
  parent.add(mesh);
  return mesh;
}

// One indexed batch per rigid part and finish. Elliptical sections run from
// bottom to top: [height, half width, half depth, dye, centre X, centre Z].
function cutter() {
  const xyz = [],
    rgb = [],
    index = [];
  const color = new T.Color();
  function vertex(p, dye, light = 1) {
    xyz.push(p.x * 0.001, p.y * 0.001, p.z * 0.001);
    color.setHex(dye).multiplyScalar(light);
    rgb.push(color.r, color.g, color.b);
  }
  function loft(
    rows,
    n = 16,
    {
      fold = 0,
      bias = 0,
      dip = 0,
      square = 1,
      shape,
      transform,
      open = false,
    } = {},
  ) {
    const start = xyz.length / 3;
    const p = new T.Vector3();
    for (const [j, [y, w, d, dye, x = 0, z = 0]] of rows.entries()) {
      for (let i = 0; i < n; i++) {
        const a = (tau * i) / n,
          u = sin(a),
          v = cos(a);
        const crease =
          fold * (sin(6 * a + 0.012 * y) + 0.44 * sin(9 * a - 0.008 * y));
        p.set(
          x + Math.sign(u) * abs(u) ** square * (w + crease),
          y + bias * u + dip * v,
          z + Math.sign(v) * abs(v) ** square * (d + crease),
        );
        if (shape) shape(p, u, v, j);
        if (transform) p.applyMatrix4(transform);
        vertex(p, dye, 1 + crease * 0.023);
        if (!j) continue;
        const b = start + (j - 1) * n,
          l = b + i,
          r = b + ((i + 1) % n);
        index.push(l, r, l + n, r, r + n, l + n);
      }
    }
    if (open) return;
    // Duplicate the perimeter so end faces don't soften the silhouette.
    for (const top of [false, true]) {
      const first = start + (top ? rows.length - 1 : 0) * n,
        cap = xyz.length / 3;
      const center = new T.Vector3();
      for (let i = 0; i < n; i++) {
        const k = 3 * (first + i);
        center.add(p.fromArray(xyz, k));
        xyz.push(p.x, p.y, p.z);
        rgb.push(rgb[k], rgb[k + 1], rgb[k + 2]);
      }
      vertex(
        center.multiplyScalar(1000 / n),
        rows[top ? rows.length - 1 : 0][3],
      );
      for (let i = 0; i < n; i++) {
        const l = cap + i,
          r = cap + ((i + 1) % n);
        if (top) index.push(cap + n, l, r);
        else index.push(cap + n, r, l);
      }
    }
  }
  function seam(a, b, r, dye, end = r, n = 7) {
    const v = new T.Vector3().subVectors(
      new T.Vector3(...b),
      new T.Vector3(...a),
    );
    const len = v.length();
    const q = new T.Quaternion().setFromUnitVectors(
      new T.Vector3(0, 1, 0),
      v.normalize(),
    );
    loft(
      [
        [0, r, r, dye],
        [len, end, end, dye],
      ],
      n,
      {
        transform: new T.Matrix4()
          .makeRotationFromQuaternion(q)
          .setPosition(...a),
      },
    );
  }
  function sew(parent, name, material) {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
    geometry.setAttribute("color", new T.Float32BufferAttribute(rgb, 3));
    geometry.setIndex(index);
    geometry.computeVertexNormals();
    return mount(parent, name, geometry, material);
  }
  return { loft, seam, sew };
}

function boot(sole, side, { cloth, metal }) {
  const boot = cutter(),
    studs = cutter();
  // The lower welt is flat all the way to the heel. Above it the vamp narrows
  // at the instep and curves towards the big toe on each foot.
  const last = {
    square: 0.73,
    shape(p, u, v) {
      p.x *= 1 - 0.14 * v - 0.12 * (1 - v * v) * Math.max(0, v);
      p.x -= side * 7 * Math.max(0, -v) ** 2;
    },
  };
  boot.loft(
    [
      [0, 56, 138, ink],
      [6, 63, 145, ink],
      [21, 64, 146, hide],
      [25, 65, 146, flax],
      [29, 65, 145, saddle],
      [33, 61, 141, hide],
    ],
    20,
    last,
  );
  boot.loft(
    [
      [29, 61, 140, hide],
      [51, 62, 136, saddle, 0, -1],
      [69, 59, 124, hide, 0, 6],
      [82, 56, 89, hide, 0, 27],
      [113, 52, 68, saddle, 0, 39],
      [143, 47, 56, hide, 0, 41],
    ],
    20,
    last,
  );
  boot.loft(
    [
      [91, 55, 75, hide, 0, 34],
      [97, 58, 77, saddle, 0, 34],
      [115, 57, 72, saddle, 0, 36],
      [118, 54, 69, hide, 0, 36],
    ],
    16,
    { bias: side * 8, dip: 12 },
  );
  for (let j = 0; j < 3; j++)
    boot.seam(
      [-33, 69 + j * 8, -83 + j * 18],
      [33, 69 + j * 8, -83 + j * 18],
      3,
      flax,
    );
  studs.seam([side * 52, 104, 31], [side * 63, 104, 31], 13, brass, 9, 8);
  boot.sew(sole, "Stitched riding boot", cloth);
  studs.sew(sole, "Boot button", metal);
}

function dressLeg(thigh, shin, side, { cloth, metal }) {
  const trousers = cutter(),
    gaiter = cutter(),
    clasp = cutter();
  trousers.loft(
    [
      [-493, 36, 35, ink],
      [-467, 64, 69, ink],
      [-425, 73, 71, petrol],
      [-406, 72, 78, lapis],
      [-395, 69, 76, ink],
      [-381, 93, 89, petrol],
      [-351, 100, 107, lapis, 0, 9],
      [-330, 94, 105, petrol, 0, 8],
      [-315, 103, 112, lapis, 0, 10],
      [-257, 109, 119, petrol, 0, 8],
      [-147, 106, 120, petrol],
      [-18, 101, 110, ink],
      [39, 77, 85, ink],
    ],
    24,
    { fold: 4, bias: side * 8 },
  );
  trousers.loft(
    [
      [-416, 76, 80, hide],
      [-410, 79, 81, brass],
      [-402, 79, 82, clay],
      [-384, 81, 83, hide],
    ],
    16,
    { dip: 7 },
  );
  trousers.sew(thigh, "Gathered breeches", cloth);
  gaiter.loft(
    [
      [-475, 37, 42, ink],
      [-439, 49, 56, hide],
      [-421, 56, 62, saddle],
      [-412, 54, 57, hide],
      [-395, 61, 65, saddle],
      [-382, 50, 54, hide],
      [-333, 49, 54, saddle],
      [-273, 54, 64, hide, 0, 6],
      [-194, 66, 79, hide, 0, 12],
      [-143, 70, 80, saddle, 0, 10],
      [-116, 67, 76, saddle, 0, 6],
      [-93, 64, 68, hide],
      [-74, 69, 70, ink],
      [-47, 73, 74, petrol],
      [-9, 70, 76, ink],
      [27, 57, 60, ink],
      [51, 32, 39, ink],
    ],
    16,
    { fold: 2 },
  );
  for (let j = 0; j < 5; j++) {
    const y = -316 + j * 39,
      w = 56 + j * 3;
    gaiter.loft(
      [
        [y, w - 2, w + 8, flax, 0, 6],
        [y + 5, w + 2, w + 11, linen, 0, 7],
        [y + 39, w + 3, w + 12, flax, 0, 7],
        [y + 45, w, w + 9, hide, 0, 7],
      ],
      16,
      { bias: side * 14, dip: 5 },
    );
  }
  gaiter.loft(
    [
      [-150, 72, 85, hide, 0, 7],
      [-143, 78, 88, saddle, 0, 7],
      [-138, 77, 88, brass, 0, 7],
      [-131, 77, 88, hide, 0, 7],
      [-104, 75, 84, saddle, 0, 5],
      [-99, 70, 83, hide, 0, 5],
    ],
    16,
    { dip: -9 },
  );
  gaiter.seam([side * 27, -362, 52], [side * 38, -118, 82], 7, hide, 10);
  clasp.seam([side * 38, -118, 78], [side * 41, -118, 93], 13, bronze, 11, 8);
  clasp.seam([side * 41, -118, 92], [side * 42, -118, 96], 9, gilt, 6, 8);
  gaiter.sew(shin, "Spiral puttee", cloth);
  clasp.sew(shin, "Gaiter clasp", metal);
}

const femur = 0.46,
  tibia = 0.455;
function makeLeg(root, side, materials) {
  const name = side < 0 ? "Left" : "Right";
  const thigh = joint(root, name + " thigh"),
    shin = joint(root, name + " shin"),
    sole = joint(root, name + " sole");
  dressLeg(thigh, shin, side, materials);
  boot(sole, side, materials);
  const ankle = new T.Vector3(),
    axis = new T.Vector3(),
    pole = new T.Vector3(),
    down = new T.Vector3(0, -1, 0);
  const hip = thigh.position,
    knee = shin.position;
  function target(f, hips) {
    sole.position.set(f.x, f.y, f.z);
    sole.rotation.set(f.pitch, f.yaw, f.roll, "YXZ");
    ankle.set(0, 0.1, 0.04).applyQuaternion(sole.quaternion).add(sole.position);
    hip
      .set(0.104 * side, 0, 0)
      .applyQuaternion(hips.quaternion)
      .add(hips.position);
    // Height ceiling leaves a slight bend even at full extension.
    const reach = femur + tibia - 0.002;
    return (
      ankle.y +
      sqrt(
        Math.max(
          0,
          reach ** 2 - (hip.x - ankle.x) ** 2 - (hip.z - ankle.z) ** 2,
        ),
      )
    );
  }
  function solve(height, edge) {
    hip.y = height;
    axis.subVectors(ankle, hip);
    const length = Math.max(0.006, axis.length());
    axis.normalize();
    pole
      .set(side * 0.16 + 0.29 * edge, 0, -1)
      .projectOnPlane(axis)
      .normalize();
    const along = (length ** 2 + femur ** 2 - tibia ** 2) / (2 * length);
    knee
      .copy(hip)
      .addScaledVector(axis, along)
      .addScaledVector(pole, sqrt(Math.max(0, femur ** 2 - along ** 2)));
    // Preserve contact even if a discontinuous input briefly exceeds reach.
    thigh.quaternion.setFromUnitVectors(
      down,
      axis.subVectors(knee, hip).normalize(),
    );
    shin.quaternion.setFromUnitVectors(
      down,
      axis.subVectors(ankle, knee).normalize(),
    );
    thigh.scale.y = knee.distanceTo(hip) / femur;
    shin.scale.y = knee.distanceTo(ankle) / tibia;
  }
  return { sole, target, solve };
}

// Pitch an entire turned profile onto the map plane (+Z on the back).
function face(x, y, z, side = 1) {
  return new T.Matrix4().makeRotationX((side * PI) / 2).setPosition(x, y, z);
}
function bezel(batch, transform, r, z, width, n = 36) {
  const edge = r + width,
    inner = r - width;
  batch.loft(
    [
      [z - width, r, r, bronze],
      [z - 2, edge, edge, brass],
      [z + 2, edge, edge, gilt],
      [z + width, r, r, gilt],
      [z + 2, inner, inner, brass],
      [z - width, r, r, bronze],
    ],
    n,
    { transform, open: true },
  );
}

function instrument(torso, { cloth, metal }) {
  const socket = joint(torso, "Chart case", 0, 0.247, 0.151);
  const enamel = cutter(),
    frame = cutter(),
    hand = cutter();
  const plane = face(0, 0, 0);
  enamel.loft(
    [
      [-47, 124, 124, hide],
      [-20, 157, 157, saddle],
      [0, 158, 158, hide],
      [10, 145, 145, ink],
      [16, 121, 121, petrol],
      [18, 82, 82, lapis],
      [20, 12, 12, ink],
    ],
    48,
    { transform: plane },
  );
  // The two engraved arcs share a tangent; the small one is eccentric.
  bezel(frame, plane, 145, 10, 10, 48);
  bezel(frame, plane, 111, 18, 4, 48);
  bezel(frame, face(0, 31, 0), 75, 25, 4, 36);
  for (let j = 0; j < 48; j++) {
    const a = (tau * j) / 48,
      x = sin(a),
      y = cos(a),
      major = j % 4 === 0;
    frame.seam(
      [x * 134, y * 134, 15],
      [x * (major ? 115 : 125), y * (major ? 115 : 125), 18],
      major ? 4 : 2,
      major ? gilt : brass,
      major ? 2.8 : 1.6,
      4,
    );
  }
  // Alternating long and short hammered rays over the dark enamel.
  for (let j = 0; j < 8; j++) {
    const transform = new T.Matrix4()
      .makeRotationZ((j * PI) / 4)
      .setPosition(0, 0, 33);
    frame.loft(
      [
        [15, 8, 2, bronze],
        [39, 16, 6, gilt],
        [j % 2 ? 70 : 100, 1, 1, brass],
      ],
      4,
      { transform },
    );
  }
  frame.loft(
    [
      [23, 30, 30, bronze],
      [39, 34, 34, brass],
      [45, 31, 31, gilt],
      [48, 25, 25, bronze],
    ],
    24,
    { transform: plane },
  );
  // Alidade, cut glass pivot and counterweight on the rotating axis.
  hand.loft(
    [
      [-112, 2, 2, brass],
      [-90, 13, 5, brass],
      [-68, 5, 4, bronze],
      [64, 5, 4, gilt],
      [81, 12, 6, linen],
      [126, 1, 1, gilt],
    ],
    6,
  );
  hand.loft(
    [
      [-10, 24, 24, brass],
      [8, 24, 24, gilt],
      [10, 20, 20, petrol],
      [16, 17, 17, pool],
      [19, 10, 10, teal],
    ],
    12,
    { transform: plane },
  );
  enamel.sew(socket, "Indigo enamel", cloth);
  frame.sew(socket, "Solar volvelle", metal);
  const needle = hand.sew(socket, "Alidade", metal);
  needle.position.z = 0.055;
  return needle;
}

function waist(hips, { cloth, metal }) {
  const coat = cutter(),
    gear = cutter();
  // Scalloped short riding coat: deeper on the back quarters, split over
  // the thigh creases so a climbing knee still has clearance.
  coat.loft(
    [
      [-97, 225, 164, ink],
      [-90, 225, 165, teal],
      [-81, 222, 164, brass],
      [-73, 221, 163, petrol],
      [-15, 206, 144, lapis],
      [59, 191, 126, petrol],
      [120, 165, 107, ink],
    ],
    32,
    {
      fold: 5,
      shape(p, u, v, j) {
        p.y +=
          (j < 4 ? 1 : j === 4 ? 0.58 : 0) *
          (57 * Math.pow(abs(v), 8) - 33 * v);
      },
    },
  );
  coat.loft(
    [
      [23, 201, 141, hide],
      [34, 203, 143, clay],
      [64, 195, 139, clay],
      [75, 192, 137, brass],
      [83, 188, 135, hide],
      [112, 176, 132, clay],
      [123, 167, 122, saddle],
    ],
    24,
    { bias: -13, fold: 3 },
  );
  coat.loft(
    [
      [44, 201, 148, hide],
      [49, 205, 152, saddle],
      [54, 205, 152, flax],
      [57, 205, 152, hide],
      [88, 199, 147, hide],
      [93, 198, 146, saddle],
      [97, 191, 141, hide],
    ],
    24,
    { bias: 18 },
  );
  // Left kidney flask and right waxed document wallet with a folded flap.
  coat.loft(
    [
      [-81, 18, 23, hide, -164, 89],
      [-68, 46, 41, saddle, -164, 92],
      [-33, 62, 53, clay, -164, 92],
      [16, 58, 50, saddle, -164, 92],
      [46, 27, 32, hide, -164, 92],
      [74, 17, 25, hide, -164, 92],
    ],
    16,
  );
  gear.loft(
    [
      [47, 27, 33, bronze, -164, 92],
      [61, 29, 33, gilt, -164, 92],
      [67, 24, 28, bronze, -164, 92],
      [83, 24, 28, brass, -164, 92],
    ],
    12,
  );
  coat.loft(
    [
      [-77, 57, 38, hide, 137, 129],
      [-68, 70, 43, saddle, 137, 129],
      [34, 71, 44, saddle, 137, 129],
      [58, 68, 34, hide, 137, 129],
    ],
    16,
    { square: 0.42, bias: 10 },
  );
  coat.loft(
    [
      [-16, 44, 31, hide, 137, 149],
      [4, 72, 48, clay, 137, 133],
      [42, 73, 46, saddle, 137, 133],
      [62, 66, 35, saddle, 137, 127],
    ],
    16,
    { square: 0.54, bias: 10 },
  );
  gear.seam([137, 1, 173], [137, 1, 189], 13, gilt, 10, 8);
  for (const sign of [-1, 1]) {
    gear.seam([sign * 51, 43, 145], [sign * 49, 94, 144], 7, brass, 8, 6);
    gear.seam([sign * 38, 50, -151], [sign * 38, 91, -149], 6, gilt);
    gear.seam(
      [-38, 70 + sign * 20, -151],
      [38, 70 + sign * 20, -151],
      6,
      brass,
    );
  }
  coat.sew(hips, "Split tunic, flask and wallet", cloth);
  gear.sew(hips, "Belt fittings", metal);
}

function jacket(torso, { cloth, metal }) {
  const vest = cutter(),
    clips = cutter();
  vest.loft(
    [
      [-92, 154, 103, ink],
      [-25, 174, 120, petrol],
      [9, 159, 111, lapis],
      [23, 169, 114, petrol],
      [66, 154, 104, ink],
      [122, 159, 103, petrol],
      [233, 184, 128, lapis, 0, -9],
      [315, 202, 140, petrol, 0, -8],
      [383, 227, 128, petrol],
      [427, 228, 108, teal],
      [460, 170, 102, petrol],
      [488, 88, 78, ink],
    ],
    28,
    { fold: 4 },
  );
  // Harness webbing: wrap from the waist, across the shoulder and down the front.
  for (const side of [-1, 1]) {
    const belt = [
      [side * 61, 2, 115],
      [side * 103, 199, 98],
      [side * 142, 377, 102],
      [side * 150, 453, 64],
      [side * 150, 466, -41],
      [side * 132, 355, -124],
      [side * 97, 234, -122],
      [side * 64, 8, -112],
    ];
    for (let j = 1; j < belt.length; j++)
      vest.seam(belt[j - 1], belt[j], 21, saddle, 21, 8);
    clips.seam(
      [side * 119, 308, -151],
      [side * 119, 340, -149],
      13,
      brass,
      15,
      6,
    );
  }
  // A rolled survey chart peeks above the right shoulder.
  const transform = new T.Matrix4()
    .makeRotationZ(-0.22)
    .setPosition(142, 281, 109);
  vest.loft(
    [
      [-196, 32, 32, hide],
      [-173, 38, 38, saddle],
      [127, 37, 37, hide],
      [153, 38, 38, saddle],
      [161, 32, 32, hide],
      [181, 28, 28, flax],
      [209, 27, 27, linen],
      [212, 18, 18, flax],
      [214, 12, 12, hide],
    ],
    16,
    { transform },
  );
  for (const y of [-168, 93, 142])
    clips.loft(
      [
        [y - 6, 38, 38, bronze],
        [y - 4, 41, 41, gilt],
        [y + 7, 41, 41, brass],
        [y + 9, 38, 38, bronze],
      ],
      16,
      { transform },
    );
  // Graduated, biased storm collar backed by ivory undersilk.
  vest.loft(
    [
      [396, 222, 146, petrol],
      [410, 237, 152, teal],
      [423, 237, 153, pool],
      [429, 232, 153, petrol],
      [474, 210, 153, teal],
      [508, 159, 133, lapis],
      [543, 121, 114, ink],
    ],
    32,
    { fold: 4, bias: 22, dip: 29 },
  );
  vest.loft(
    [
      [455, 172, 137, flax],
      [467, 183, 146, linen],
      [488, 183, 142, linen],
      [495, 169, 133, flax],
      [512, 166, 135, linen],
      [531, 146, 128, flax],
      [565, 111, 104, linen],
    ],
    32,
    { bias: -32, dip: 27, fold: 3 },
  );
  vest.loft(
    [
      [483, 161, 139, petrol],
      [494, 177, 142, teal],
      [515, 173, 140, pool],
      [523, 164, 139, teal],
      [546, 162, 136, teal],
      [558, 148, 126, petrol],
    ],
    32,
    { bias: 23, dip: 12, fold: 4 },
  );
  // Gather the flight silk inside a folded knot. Its clasp echoes the
  // instrument rays below; the free panel emerges from the left seam.
  vest.loft(
    [
      [452, 29, 30, petrol, -121, 108],
      [476, 57, 51, lapis, -128, 115],
      [493, 62, 69, teal, -132, 123],
      [514, 61, 72, pool, -129, 124],
      [539, 63, 69, teal, -128, 124],
      [559, 56, 60, lapis, -125, 119],
      [572, 32, 42, petrol, -119, 113],
    ],
    20,
    { fold: 4, bias: 8 },
  );
  clips.loft(
    [
      [472, 4, 4, bronze, -111, 166],
      [499, 16, 10, brass, -109, 185],
      [514, 22, 12, gilt, -108, 190],
      [551, 3, 3, brass, -107, 171],
    ],
    6,
  );
  vest.sew(torso, "Survey jacket, sling and charts", cloth);
  clips.sew(torso, "Harness hardware", metal);
}

function headwrap(head, { cloth, metal }) {
  const scarf = cutter(),
    glass = cutter();
  // The crown leans back, then folds over itself at the left temple.
  scarf.loft(
    [
      [-47, 65, 66, ink],
      [16, 79, 86, petrol, 0, -13],
      [57, 95, 98, hide, 0, -16],
      [122, 108, 119, ink, 0, -2],
      [179, 115, 131, petrol, 0, 9],
      [228, 110, 128, flax, -4, 19],
      [254, 88, 102, linen, -9, 24],
      [273, 59, 76, linen, -18, 36],
      [284, 20, 36, flax, -28, 41],
    ],
    28,
    { fold: 3 },
  );
  scarf.loft(
    [
      [149, 112, 135, flax, 0, 7],
      [169, 130, 148, linen, 0, 10],
      [191, 132, 147, linen, 0, 15],
      [207, 121, 140, flax, 0, 16],
      [213, 129, 142, linen, 0, 18],
      [242, 120, 139, linen, -3, 19],
      [256, 106, 119, flax, -8, 24],
    ],
    32,
    { bias: -25, dip: -9, fold: 4 },
  );
  scarf.loft(
    [
      [159, 122, 140, petrol, 0, 6],
      [171, 137, 156, teal, 0, 8],
      [182, 136, 157, petrol, 0, 10],
      [189, 139, 157, brass, 0, 10],
      [193, 139, 157, gilt, 0, 10],
      [198, 137, 157, petrol, 0, 10],
      [217, 135, 154, teal, 0, 11],
      [227, 127, 148, lapis, 0, 15],
    ],
    32,
    { bias: 22, dip: 5, fold: 2 },
  );
  scarf.loft(
    [
      [7, 88, 103, lapis, 0, -13],
      [31, 104, 121, teal, 0, -16],
      [46, 102, 118, petrol, 0, -18],
      [53, 106, 123, teal, 0, -16],
      [82, 108, 125, lapis, 0, -15],
      [99, 101, 119, petrol, 0, -17],
    ],
    24,
    {
      bias: 9,
      fold: 3,
      shape(p, u, v) {
        p.y += 16 * Math.max(0, -v) ** 8;
      },
    },
  );
  // Sand seal with projecting twin smoked-glass eyecups and bridge.
  scarf.loft(
    [
      [106, 107, 117, hide],
      [112, 115, 132, saddle],
      [137, 119, 136, hide],
      [146, 112, 126, ink],
    ],
    24,
    { dip: -5 },
  );
  for (const side of [-1, 1]) {
    const transform = face(48 * side, 133, -118, -1).multiply(
      new T.Matrix4().makeRotationZ(side * 0.13),
    );
    scarf.loft(
      [
        [-31, 54, 46, ink],
        [3, 54, 44, hide],
        [14, 50, 42, ink],
      ],
      20,
      { transform },
    );
    glass.loft(
      [
        [6, 53, 43, bronze],
        [14, 54, 44, gilt],
        [19, 49, 39, brass],
        [21, 44, 35, bronze],
        [23, 42, 33, ink],
        [27, 38, 29, petrol],
        [31, 24, 17, teal],
        [33, 13, 8, pool],
      ],
      24,
      { transform },
    );
    glass.seam(
      [104 * side, 123, -30],
      [128 * side, 123, -30],
      20,
      bronze,
      17,
      10,
    );
    glass.seam(
      [126 * side, 123, -30],
      [131 * side, 123, -30],
      12,
      gilt,
      10,
      10,
    );
  }
  glass.seam([-13, 140, -143], [13, 140, -143], 6, brass);
  // The scarf knot is offset to leave the high central sightline clear.
  scarf.loft(
    [
      [81, 19, 29, petrol, -81, 91],
      [115, 44, 52, teal, -92, 96],
      [156, 42, 54, pool, -88, 96],
      [174, 24, 34, teal, -81, 91],
    ],
    16,
    { fold: 3, bias: 9 },
  );
  glass.loft(
    [
      [96, 6, 5, bronze, -99, 135],
      [128, 23, 17, gilt, -99, 144],
      [163, 3, 3, brass, -99, 136],
    ],
    6,
  );
  scarf.sew(head, "Cross-wound turban and veil", cloth);
  glass.sew(head, "Smoked quartz goggles and pin", metal);
}

function makeArm(torso, side, { cloth, metal }) {
  const name = side < 0 ? "Left" : "Right";
  const shoulder = joint(torso, name + " shoulder", side * 0.213, 0.402),
    elbow = joint(shoulder, name + " elbow", 0, -0.309),
    wrist = joint(elbow, name + " wrist", 0, -0.272);
  const sleeve = cutter(),
    cuff = cutter(),
    inlay = cutter(),
    glove = cutter();
  // The darker shoulder overcape opens onto the accordion-folded muslin.
  sleeve.loft(
    [
      [-340, 35, 39, hide],
      [-315, 51, 59, flax],
      [-293, 58, 66, linen],
      [-281, 55, 61, flax],
      [-260, 71, 77, linen],
      [-241, 70, 78, linen],
      [-232, 61, 71, flax],
      [-217, 76, 80, linen],
      [-181, 73, 78, linen],
      [-143, 69, 76, flax],
      [-37, 82, 92, linen],
      [29, 68, 71, flax],
      [55, 36, 45, hide],
    ],
    20,
    { fold: 4, bias: side * 6, dip: 5 },
  );
  sleeve.loft(
    [
      [-143, 82, 93, ink],
      [-135, 88, 97, teal],
      [-125, 87, 98, brass],
      [-116, 86, 98, gilt],
      [-110, 86, 97, petrol],
      [-101, 90, 100, teal],
      [-93, 89, 101, petrol],
      [-49, 94, 105, lapis],
      [2, 92, 100, teal],
      [46, 75, 82, teal],
      [67, 51, 59, petrol],
      [75, 26, 34, petrol],
    ],
    20,
    { fold: 3, bias: -side * 18, dip: -15 },
  );
  sleeve.sew(shoulder, "Pleated muslin and shoulder cape", cloth);
  cuff.loft(
    [
      [-299, 31, 34, hide],
      [-267, 38, 43, hide],
      [-246, 43, 46, saddle],
      [-206, 39, 44, hide],
      [-163, 47, 51, saddle],
      [-88, 57, 62, hide],
      [-76, 60, 65, saddle],
      [-54, 51, 62, hide],
      [-46, 54, 61, flax],
      [-23, 58, 61, linen],
      [9, 49, 56, flax],
      [38, 31, 35, hide],
    ],
    16,
    { fold: 2 },
  );
  for (const j of [0, 1, 2]) {
    const y = -245 + j * 76,
      w = 46 + j * 7;
    inlay.loft(
      [
        [y, w - 2, w + 1, bronze],
        [y + 3, w, w + 4, gilt],
        [y + 11, w, w + 4, brass],
        [y + 14, w - 1, w + 3, bronze],
      ],
      12,
      { bias: side * 5, dip: 6 },
    );
  }
  // A small north vane is set into only the right bracer.
  if (side > 0) {
    inlay.loft(
      [
        [-229, 4, 3, bronze, 0, 45],
        [-148, 26, 10, gilt, 0, 56],
        [-92, 5, 4, brass, 0, 61],
      ],
      6,
    );
    inlay.loft(
      [
        [-184, 2, 2, petrol, 0, 62],
        [-149, 13, 5, pool, 0, 65],
        [-119, 2, 2, teal, 0, 65],
      ],
      6,
    );
  }
  cuff.sew(elbow, "Leather bracer", cloth);
  inlay.sew(elbow, "Arm rings", metal);
  glove.loft(
    [
      [-99, 15, 37, hide],
      [-84, 22, 45, saddle],
      [-51, 27, 46, hide],
      [-21, 27, 35, saddle],
      [6, 33, 38, hide],
      [20, 29, 34, hide],
    ],
    12,
    { square: 0.78 },
  );
  for (let j = 0; j < 4; j++) {
    const z = j * 21 - 31,
      h = [-151, -159, -153, -137][j];
    glove.loft(
      [
        [h, 6, 6, hide, -31 * side, z],
        [h + 7, 10, 9, saddle, -26 * side, z],
        [-117, 11, 10, hide, -6 * side, z],
        [-94, 12, 11, saddle, 4 * side, z],
        [-78, 11, 10, hide, 4 * side, z],
      ],
      8,
    );
  }
  glove.loft(
    [
      [-101, 7, 9, hide, -39 * side, -38],
      [-93, 12, 12, saddle, -40 * side, -41],
      [-69, 15, 15, hide, -34 * side, -45],
      [-48, 18, 19, saddle, -19 * side, -33],
      [-29, 11, 17, hide, -13 * side, -19],
    ],
    9,
  );
  glove.sew(wrist, "Curled riding glove", cloth);
  return (run, drive, breath, air, slide, edge, rush) => {
    // Low inside hand trails the cut; the other reaches down the fall line.
    const inside = side * edge;
    const spread = air
      ? 1.44 + 0.055 * side * breath
      : lerp(
          0.215 + 0.02 * breath + 0.085 * run,
          0.97 + 0.37 * rush + 0.055 * breath,
          slide,
        ) -
        0.25 * inside;
    const swing = air
      ? -0.18
      : lerp(
          -0.17 - 0.27 * run + side * drive + 0.027 * breath,
          -0.31 + 0.09 * breath,
          slide,
        ) -
        0.18 * inside;
    shoulder.rotation.set(
      swing,
      air ? -0.17 * side : -0.045 * side - 0.17 * edge,
      side * spread,
      "YXZ",
    );
    elbow.rotation.set(
      air
        ? 0.16
        : lerp(0.32 + 0.72 * run + 0.14 * drive * side, 0.42, slide) -
            0.15 * inside,
      0.09 * side,
      side * (air ? 0.082 : -0.12),
    );
    wrist.rotation.set(
      0.055 * breath,
      side * (air ? 0.47 : 0.19 + 0.51 * slide),
      -side * (air ? 0.19 : 0.09),
    );
  };
}

// Loom draft: two gilded selvedges, a line of nested compass lozenges,
// and a wider sunburst at the fork. The twill is in the material's fixed
// coordinates, not in world space; let the mip chain filter fine threads.
function brocade() {
  const width = 128,
    height = 512,
    rgba = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const u = abs(x - 63.5),
        v = abs(((y + 27) % 92) - 46),
        d = u + v;
      let dye = u > 48 ? petrol : 0x00b8ae;
      if (d < 34) dye = teal;
      if (d < 24) dye = lapis;
      if (d < 15) dye = pool;
      if (d < 6 || abs(d - 30) < 2) dye = linen;
      if (y > 330 && y < 450) {
        const a = Math.atan2(y - 390, x - 63.5),
          r = Math.hypot(u, (y - 390) * 0.88);
        dye = r < 27 ? ink : petrol;
        if (r < 17 || abs(r - 27) < 2 || (r > 31 && r < 41 + 6 * cos(12 * a)))
          dye = gilt;
        if (r < 9) dye = pool;
      }
      if (
        u > 60 ||
        (u > 49 && u < 53) ||
        abs(y - 323) < 4 ||
        abs(y - 457) < 4 ||
        y > 500
      )
        dye = gilt;
      else if (u > 54 && u < 59 && (x + y) % 11 < 6) dye = pool;
      const shade =
        ((x + 2 * y) % 5 < 2 ? 0.92 : 1) +
        0.027 * sin(0.7 * x) +
        0.021 * cos(1.7 * y);
      const k = (y * width + x) * 4;
      for (let c = 0; c < 3; c++)
        rgba[k + c] = Math.min(255, ((dye >> (16 - 8 * c)) & 255) * shade);
      rgba[k + 3] = 255;
    }
  }
  const map = new T.DataTexture(rgba, width, height);
  map.colorSpace = T.SRGBColorSpace;
  map.generateMipmaps = true;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.magFilter = T.LinearFilter;
  map.needsUpdate = true;
  return map;
}

function mantle(torso) {
  const rows = 52,
    cols = 26,
    stride = cols + 1,
    points = (rows + 1) * stride;
  const geometry = new T.BufferGeometry(),
    indices = [],
    uv = [],
    colors = [];
  for (let j = 0; j <= rows; j++) {
    for (let i = 0; i <= cols; i++) {
      const k = j * stride + i,
        u = i / cols,
        v = j / rows;
      uv.push(u, v);
      const shade =
        (0.73 + 0.27 * Math.min(1, 6 * v)) * (0.91 + 0.09 * cos(6 * PI * u));
      colors.push(shade, shade, shade);
      if (i && j)
        indices.push(k - stride - 1, k - 1, k, k - stride - 1, k, k - stride);
    }
  }
  geometry.setIndex(indices);
  geometry.setAttribute("uv", new T.Float32BufferAttribute(uv, 2));
  geometry.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  const p = new T.BufferAttribute(new Float32Array(points * 3), 3).setUsage(
    T.DynamicDrawUsage,
  );
  geometry.setAttribute("position", p);
  geometry.setAttribute(
    "normal",
    new T.BufferAttribute(new Float32Array(points * 3), 3).setUsage(
      T.DynamicDrawUsage,
    ),
  );
  const silk = new T.MeshStandardMaterial({
    map: brocade(),
    vertexColors: true,
    side: T.DoubleSide,
    roughness: 0.71,
  });
  mount(torso, "Storm mantle", geometry, silk);
  const spine = new T.Vector3(),
    along = new T.Vector3(),
    across = new T.Vector3(),
    normal = new T.Vector3();
  const point = new T.Vector3();
  return (time, speed, capacity, air, slide, edge, rush) => {
    const lift = air
      ? 1
      : lerp(Math.min(0.85, abs(speed) * 0.115), 0.24 + 0.76 * rush, slide);
    const length = 1.025 + 0.12 * lift + 0.068 * clamp(capacity - 4, 0, 5);
    // Let the bank spill wind over the high shoulder. Keep the left-hand
    // pennant clear of the brass dial even when the shoulders turn across it.
    const sweep = 0.22 * slide * rush - 0.11 * edge;
    const spill = 0.19 * edge - 0.075 * slide * rush;
    const crest = 0.4 * lift + 0.19 * slide * (1 - rush);
    spine.set(-0.136, 0.518, 0.123);
    for (let j = 0; j <= rows; j++) {
      const t = j / rows,
        release = Math.min(1, t * 4),
        wave = time * 4.8 - 9 * t + slide * rush * sin(7 * time - 6 * t);
      // Integrate the tangent rather than stretching an oscillating height field.
      const yaw =
        1.01 -
        release * (0.29 + 0.42 * lift - sweep) +
        t * 0.3 * sin(2 * time - 4 * t);
      const pitch =
        0.06 +
        release * (1.025 - 0.65 * lift + spill) +
        t * (0.33 * sin(wave) + 0.12 * sin(2.2 * wave)) -
        crest * Math.max(0, 1 - t * 2.7);
      along.set(-sin(yaw) * cos(pitch), -sin(pitch), cos(yaw) * cos(pitch));
      if (j) spine.addScaledVector(along, length / rows);
      across
        .set(cos(yaw), 0, sin(yaw))
        .applyAxisAngle(along, 0.19 + 0.44 * lift + 0.4 * sin(wave * 0.58));
      normal.crossVectors(along, across);
      const width =
        0.089 + release * 0.186 + 0.045 * sin(t * PI) - 0.055 * t * t;
      // Under tension, shorten the tine setback so the fork can't fold
      // back through the preceding row at the crest of a travelling wave.
      const fork = Math.max(0, (t - 0.73) / 0.27) * (1 - 0.35 * slide);
      for (let i = 0; i <= cols; i++) {
        const u = i / cols,
          s = u - 0.5,
          hem = Math.max(0, 1 - ((0.5 - abs(s)) * cols) / 2);
        const fold =
          0.07 * cos(6 * PI * u + 1.4 * t) +
          0.031 * sin(10 * PI * u + wave * 0.39) +
          0.018 * hem;
        const split = fork * (0.13 * (1 - 2 * abs(s)) + 0.066 * u);
        point
          .copy(spine)
          .addScaledVector(across, width * s)
          .addScaledVector(normal, width * fold)
          .addScaledVector(along, -split);
        p.setXYZ(j * stride + i, point.x, point.y, point.z);
      }
    }
    p.needsUpdate = true;
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    if (geometry.boundingBox) geometry.computeBoundingBox();
  };
}

export function makeTraveller() {
  const root = joint(null, "Sun cartographer");
  const materials = {
    cloth: new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.87 }),
    metal: new T.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.32,
      metalness: 0.67,
    }),
  };
  const hips = joint(root, "Pelvis");
  const torso = joint(hips, "Spine", 0, 0.11),
    head = joint(torso, "Head", 0, 0.535, -0.022);
  waist(hips, materials);
  jacket(torso, materials);
  headwrap(head, materials);
  const arms = [-1, 1].map((side) => makeArm(torso, side, materials));
  const wind = mantle(torso);
  const needle = instrument(torso, materials);
  const legs = [-1, 1].map((side) => makeLeg(root, side, materials));
  const soles = legs.map((leg) => leg.sole);
  function pose({
    feet,
    time,
    speed,
    phase,
    grounded,
    surfing,
    capacity,
    steer = 0,
    grade = 0,
    glide = Number(!!surfing && grounded),
  }) {
    const air = !grounded,
      slide = air ? 0 : clamp(glide, 0, 1);
    const run = air ? 0 : Math.min(1, abs(speed) / 7);
    const breath = sin(2.4 * time);
    // Stride phase is held while sliding. Flex on a separate, fixed-clock
    // beat, with the deepest compression under speed and sustained edging.
    const rush = Math.min(1, abs(speed) / 20),
      fall = clamp(-grade / 0.55, -0.5, 1),
      edge = slide * clamp(steer, -1, 1) * (0.63 + 0.37 * rush),
      flex = rush * sin(6.7 * time + 0.8 * breath);
    const x =
      (1 - slide) * (0.01 * breath + 0.022 * run * sin(phase)) + 0.115 * edge;
    const z = 0.024 + slide * (0.046 + 0.044 * fall);
    const rest = air
      ? 0.965
      : lerp(
          0.996 + 0.003 * breath - run * (0.045 + 0.02 * cos(phase * 2)),
          0.87 - 0.11 * rush - 0.047 * fall + 0.018 * flex,
          slide,
        ) -
        0.045 * edge ** 2;
    // Both thigh sockets turn with the belt, never with the locked soles.
    hips.position.set(x, 0, z);
    hips.rotation.y = -0.32 * slide - 0.17 * edge;
    const y = Math.max(
      0.65,
      Math.min(
        rest,
        legs[0].target(feet[0], hips),
        legs[1].target(feet[1], hips),
      ),
    );
    hips.position.y = y;
    legs[0].solve(y, edge);
    legs[1].solve(y, edge);
    const lean = air
      ? -0.43
      : lerp(
          -0.04 - 0.16 * run * Math.sign(speed) + 0.012 * breath,
          -0.19 - 0.16 * rush - 0.19 * fall + 0.028 * flex,
          slide,
        );
    const turn = air
      ? 0.07
      : (1 - slide) * (0.105 * run * cos(phase) + 0.035 * sin(0.9 * time)) -
        0.23 * edge;
    const bank = air
      ? 0.075 * sin(time * 2.7)
      : -0.046 * (1 - slide) * run * sin(phase) - 0.38 * edge;
    torso.rotation.set(lean, turn - hips.rotation.y, bank, "YXZ");
    head.rotation.set(
      -lean * 0.74 + 0.017 * breath,
      -turn * 0.71 + 0.092 * sin(0.8 * time) - 0.33 * edge,
      -0.56 * bank,
    );
    // Derive the lead from actual local foot separation: it also reverses
    // correctly when backpedalling or turning during a planted step.
    const drive = run * clamp((feet[1].z - feet[0].z) * 0.95, -0.69, 0.69);
    for (const arm of arms) arm(run, drive, breath, air, slide, edge, rush);
    wind(time, speed, capacity, air, slide, edge, rush);
    needle.rotation.z = -0.49 + 0.12 * sin(time * 1.35) + bank;
  }
  pose({
    time: 0,
    speed: 0,
    phase: 0,
    grounded: true,
    surfing: false,
    capacity: 4,
    feet: [-1, 1].map((side) => ({
      side,
      x: 0.145 * side,
      y: 0,
      z: 0,
      pitch: 0,
      yaw: 0,
      roll: 0,
      planted: true,
    })),
  });
  return { root, soles, pose };
}
