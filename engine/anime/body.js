import * as THREE from "three";

// Drafting dimensions in mm; all scene nodes and the loft contract use metres.
export function makeBody({ loft, recipe, paint }) {
  const { build = 1, coat = 1, fabric, accent, skin } = recipe;
  const ink = "#201d33",
    leather = "#542f37",
    saddle = "#974c38",
    brass = "#ffca70",
    chalk = "#fff2cd",
    pants = "#41425e";
  const shade =
    "#" + new THREE.Color(fabric).multiplyScalar(0.48).getHexString();
  const root = new THREE.Group();
  root.name = "Wind courier";
  const materials = new Map();
  function add(parent, name, geometry, color, sheet = false) {
    const key = color + ":" + sheet;
    if (!materials.has(key)) {
      const m = paint(color);
      if (sheet) m.side = THREE.DoubleSide;
      materials.set(key, m);
    }
    const mesh = new THREE.Mesh(geometry, materials.get(key));
    mesh.name = name;
    parent.add(mesh);
    return mesh;
  }
  function at(parent, name, x = 0, y = 0, z = 0) {
    const g = new THREE.Group();
    g.name = name;
    g.position.set(x / 1000, y / 1000, z / 1000);
    parent.add(g);
    return g;
  }
  function cut(parent, name, color, rows, n = 28) {
    return add(
      parent,
      name,
      loft(
        rows.map((row) => row.map((v) => v / 1000)),
        n,
      ),
      color,
    );
  }
  function stud(parent, name, color, x, y, z, w, h, d) {
    const mesh = add(parent, name, new THREE.SphereGeometry(1, 12, 8), color);
    mesh.position.set(x / 1000, y / 1000, z / 1000);
    mesh.scale.set(w / 1000, h / 1000, d / 1000);
    return mesh;
  }
  // Sew a two-sided piece from a pattern. Decals use the same section radii as the shell.
  function panel(parent, name, color, n, m, point) {
    const pos = [],
      uv = [],
      idx = [];
    for (let i = 0; i <= m; i++)
      for (let j = 0; j <= n; j++) {
        const u = j / n,
          v = i / m,
          k = i * (n + 1) + j;
        for (const a of point(u, v)) pos.push(a / 1000);
        uv.push(u, v);
        if (i < m && j < n)
          idx.push(k, k + 1, k + n + 1, k + 1, k + n + 2, k + n + 1);
      }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    return add(parent, name, geo, color, true);
  }
  const frame = at(root, "Tailoring");
  frame.scale.set(build, 1, Math.sqrt(build));
  const chest = at(frame, "Flight jacket");
  const jacket = [
    [923, 140, 96],
    [931, 161, 111],
    [969, 144, 99],
    [1006, 132, 90],
    [1024, 143, 99],
    [1044, 149, 102, 0, 2],
    [1058, 143, 97, 0, 1],
    [1106, 147, 99, 0, 4],
    [1166, 164, 108, 0, 11],
    [1219, 175, 114, 0, 13],
    [1250, 178, 111, 0, 10],
    [1296, 184, 99, 0, 3],
    [1329, 188, 87],
    [1349, 166, 76],
    [1366, 109, 66],
    [1377, 63, 51],
  ];
  cut(chest, "Storm shell", fabric, jacket, 64);
  function surface(x, y, lift = 2, side = 1) {
    let i = 1;
    while (i < jacket.length - 1 && jacket[i][0] < y) i++;
    const a = jacket[i - 1],
      b = jacket[i],
      f = (y - a[0]) / (b[0] - a[0]);
    const lerp = (k) => (a[k] || 0) * (1 - f) + (b[k] || 0) * f;
    return [
      x,
      y,
      lerp(4) +
        side *
          (lift + lerp(2) * Math.sqrt(Math.max(0, 1 - (x / lerp(1)) ** 2))),
    ];
  }
  function tape(name, color, points, lift = 2, side = 1) {
    panel(chest, name, color, 5, points.length - 1, (u, v) => {
      const [x, y, width] = points[Math.round(v * (points.length - 1))];
      return surface(x + width * (u - 0.5), y, lift, side);
    });
  }
  const zip = jacket
    .slice(3, -1)
    .map(([y]) => [Math.max(0, (y - 1190) * 0.24), y, 16]);
  tape("Offset storm flap", ink, zip);
  tape(
    "Brass zip",
    brass,
    zip.map(([x, y]) => [x, y, 3.8]),
    3.3,
  );
  tape(
    "Zip pull",
    brass,
    [
      [17, 1304, 11],
      [24, 1318, 11],
      [33, 1332, 6],
    ],
    7,
  );
  tape(
    "Pull slot",
    leather,
    [
      [18, 1307, 4],
      [22, 1315, 4],
    ],
    8,
  );
  cut(
    chest,
    "Raised collar",
    shade,
    [
      [1336, 83, 74],
      [1367, 81, 73],
      [1399, 86, 75],
      [1403, 84, 72],
      [1407, 37, 37],
    ],
    40,
  );
  cut(
    chest,
    "Collar binding",
    accent,
    [
      [1393, 86, 76],
      [1401, 88, 77],
      [1406, 85, 74],
      [1408, 37, 37],
    ],
    40,
  );
  cut(
    chest,
    "Throat seam",
    ink,
    [
      [1370, 82, 74],
      [1374, 84, 76],
      [1377, 83, 74],
    ],
    40,
  );
  cut(
    root,
    "Neck",
    skin,
    [
      [1362, 57, 51],
      [1404, 48, 46],
      [1445, 46, 45, 0, -3],
      [1476, 48, 47],
      [1500, 49, 47],
    ],
    36,
  );
  stud(chest, "Collar clasp", brass, 28, 1386, 70, 7, 7, 4);
  for (const s of [-1, 1]) {
    // Swept yoke and short diagonal pocket openings.
    for (const side of [-1, 1]) {
      panel(chest, "Air mail yoke", accent, 22, 4, (u, v) =>
        surface(s * (44 + 115 * u), 1284 + 37 * u + 16 * v, 2.7, side),
      );
      panel(chest, "Yoke piping", chalk, 22, 1, (u, v) =>
        surface(s * (43 + 116 * u), 1276 + 37 * u + 4 * v, 2.6, side),
      );
    }
    const welt = [
      [s * 58, 1056, 13],
      [s * 78, 1080, 14],
      [s * 99, 1106, 14],
      [s * 118, 1130, 11],
    ];
    tape("Slant pocket", shade, welt, 3.6);
    tape(
      "Pocket cord",
      accent,
      welt.map(([x, y]) => [x + s * 4, y, 3]),
      5,
    );
    tape(
      "Princess seam",
      shade,
      jacket.slice(4, 12).map(([y, r]) => [s * r * 0.77, y, 4]),
      2.6,
    );
  }
  // A winged compass, enamel over a leather patch, curved around the breast.
  const badge = (x, y, z) => surface(76 + x, 1233 + y, z);
  for (const s of [-1, 1])
    for (let i = 0; i < 3; i++) {
      panel(chest, "Swift feather", i === 0 ? chalk : brass, 7, 1, (u, v) =>
        badge(
          s * (8 + (39 - 8 * i) * u),
          8 - i * 8 + 9 * u + v * (6 - 4 * u),
          4,
        ),
      );
    }
  for (const [size, color, z] of [
    [22, ink, 5],
    [19, brass, 6],
    [14, shade, 7],
    [8, accent, 8],
  ]) {
    panel(chest, "Compass badge", color, 6, 6, (u, v) =>
      badge((u - v) * size, (u + v - 1) * size * 1.16, z),
    );
  }
  cut(
    chest,
    "Dispatch belt",
    leather,
    [
      [961, 143, 98],
      [967, 152, 106],
      [1009, 144, 101],
      [1014, 137, 97],
    ],
    48,
  );
  cut(
    chest,
    "Belt binding",
    saddle,
    [
      [968, 153, 107],
      [974, 152, 106],
    ],
    48,
  );
  function block(parent, name, color, x, y, z, w, h, d) {
    const mesh = add(
      parent,
      name,
      new THREE.BoxGeometry(w / 1000, h / 1000, d / 1000),
      color,
    );
    mesh.position.set(x / 1000, y / 1000, z / 1000);
    return mesh;
  }
  block(chest, "Buckle", brass, 0, 989, 104, 68, 43, 11);
  block(chest, "Buckle inset", leather, 0, 989, 110, 51, 28, 5);
  block(chest, "Tongue", brass, 16, 989, 114, 34, 6, 4);
  const pouch = at(chest, "Letter case", -116, 965, 70);
  pouch.rotation.y = -0.63;
  block(pouch, "Oiled hide", leather, 0, -8, 0, 77, 82, 37);
  block(pouch, "Envelope flap", saddle, 0, 11, 18, 79, 38, 10);
  stud(pouch, "Press stud", brass, 0, 1, 24, 6, 6, 3);

  const seat = at(frame, "Pelvis", 0, 885);
  cut(
    seat,
    "Riding breeches",
    pants,
    [
      [-67, 38, 33],
      [-51, 100, 66],
      [-18, 145, 98, 0, -4],
      [17, 155, 105, 0, -5],
      [53, 149, 99],
      [105, 123, 86],
    ],
    40,
  );
  const limbs = [];
  for (const s of [-1, 1]) {
    const side = s < 0 ? "R" : "L";
    const upper = at(chest, "Shoulder " + side, 184 * s, 1296);
    const fore = at(upper, "Elbow " + side, 0, -288);
    const glove = at(fore, "Wrist " + side, 0, -244);
    cut(upper, "Blouson sleeve", fabric, [
      [-322, 14, 18],
      [-307, 41, 43],
      [-287, 51, 54],
      [-267, 59, 61],
      [-251, 53, 56],
      [-235, 58, 61],
      [-142, 59, 63],
      [-69, 69, 72],
      [-20, 72, 76],
      [12, 68, 72],
      [39, 53, 59],
      [57, 33, 40],
      [63, 10, 12],
      [64, 0.3, 0.3],
    ]);
    cut(upper, "Signal stripe", accent, [
      [-131, 62, 66],
      [-103, 67, 71],
    ]);
    cut(upper, "Ivory braid", chalk, [
      [-148, 61, 65],
      [-141, 62, 66],
    ]);
    cut(fore, "Gathered sleeve", fabric, [
      [-216, 33, 34],
      [-203, 49, 50],
      [-183, 54, 55],
      [-164, 48, 50],
      [-153, 52, 54],
      [-78, 57, 59],
      [-31, 54, 57],
      [-7, 51, 55],
      [19, 40, 44],
      [31, 14, 17],
    ]);
    cut(fore, "Gauntlet", leather, [
      [-262, 29, 30],
      [-252, 36, 39],
      [-213, 45, 46],
      [-199, 52, 53],
      [-193, 47, 48],
    ]);
    cut(fore, "Cuff braid", accent, [
      [-228, 44, 46],
      [-217, 46, 48],
    ]);
    cut(
      glove,
      "Palm",
      leather,
      [
        [-103, 13, 28],
        [-88, 24, 42],
        [-60, 25, 43],
        [-28, 23, 36],
        [7, 27, 30],
      ],
      20,
    );
    cut(
      glove,
      "Thumb",
      saddle,
      [
        [-103, 0.3, 0.3, -s * 28, 41],
        [-102, 4, 5, -s * 28, 41],
        [-94, 11, 11, -s * 29, 42],
        [-73, 14, 14, -s * 23, 43],
        [-49, 15, 16, -s * 14, 32],
        [-28, 8, 10, -s * 9, 21],
      ],
      12,
    );
    for (let j = 0; j < 4; j++) {
      const z = 29 - 19 * j,
        end = [-157, -162, -154, -139][j],
        curl = 23 + 4 * j;
      cut(
        glove,
        "Glove finger " + j,
        leather,
        [
          [end, 0.3, 0.3, -s * curl, z],
          [end + 5, 9, 8, -s * (curl - 2), z],
          [end + 22, 11, 10, -s * 9, z],
          [-99, 12, 10, s * 3, z],
          [-81, 12, 10, s * 3, z * 0.9],
        ],
        12,
      );
    }
    const hip = at(seat, "Hip " + side, 79 * s, 0);
    const knee = at(hip, "Knee " + side, 0, -400);
    const foot = at(knee, "Ankle " + side, 0, -400);
    const thigh = [
      [-439, 24, 29],
      [-425, 45, 48, 0, 3],
      [-403, 52, 58, 0, 5],
      [-365, 54, 61],
      [-342, 59, 64],
      [-322, 58, 63],
      [-205, 72, 80],
      [-108, 78, 91],
      [-40, 80, 93],
      [6, 77, 92],
      [42, 62, 69],
      [55, 38, 43],
    ];
    cut(hip, "Jodhpur", pants, thigh);
    panel(hip, "Trouser piping", accent, 3, 6, (u, v) => {
      const [y, rx, rz] = thigh[3 + Math.round(v * 6)],
        a = (u - 0.5) * 0.17;
      return [s * (rx + 1.6) * Math.cos(a), y, rz * Math.sin(a)];
    });
    cut(knee, "Knee panel", pants, [
      [-178, 47, 51],
      [-145, 56, 60, 0, -6],
      [-87, 52, 57, 0, -4],
      [-61, 49, 53],
      [-44, 54, 56],
      [-27, 51, 54],
      [2, 51, 54],
      [28, 41, 43],
      [46, 12, 15],
    ]);
    cut(knee, "High boot", leather, [
      [-427, 38, 42],
      [-397, 44, 49],
      [-353, 43, 50],
      [-331, 47, 55],
      [-317, 43, 51],
      [-250, 51, 60, 0, -7],
      [-181, 61, 68, 0, -8],
      [-142, 61, 67, 0, -5],
      [-130, 54, 60, 0, -5],
    ]);
    cut(knee, "Turned boot top", saddle, [
      [-177, 62, 69, 0, -8],
      [-138, 66, 72, 0, -5],
      [-128, 64, 69, 0, -5],
      [-125, 51, 57, 0, -5],
    ]);
    cut(knee, "Boot strap", ink, [
      [-316, 46, 55],
      [-291, 49, 58, 0, -2],
    ]);
    block(knee, "Strap clasp", brass, 45 * s, -304, 8, 9, 20, 23);
    cut(
      foot,
      "Toe and instep",
      leather,
      [
        [-64, 55, 121, 0, 56],
        [-50, 57, 123, 0, 56],
        [-30, 55, 113, 0, 51],
        [-19, 53, 96, 0, 36],
        [5, 46, 66, 0, 10],
        [28, 43, 49],
        [42, 34, 41],
      ],
      36,
    );
    cut(
      foot,
      "Welt",
      saddle,
      [
        [-68, 58, 124, 0, 56],
        [-59, 58, 124, 0, 56],
      ],
      36,
    );
    cut(
      foot,
      "Sole",
      ink,
      [
        [-85, 1, 1, 0, 56],
        [-84.8, 53, 119, 0, 56],
        [-80, 58, 124, 0, 56],
        [-67, 59, 125, 0, 56],
        [-65, 54, 119, 0, 56],
      ],
      36,
    );

    // Shared pattern coordinates keep the flying hem and its two bands joined.
    const tail = at(frame, "Swallowtail " + side, 0, 969, -95);
    const hem = (u, v) => {
      const a = u * 1.29,
        fold = Math.sin(u * 11 + v * 2) * v * 13;
      const x = (153 + 100 * v + fold) * Math.sin(a) + v * 27;
      const drop = coat * v * (431 - 153 * u + 44 * Math.sin(Math.PI * u));
      return [
        s * x,
        -drop,
        95 -
          (110 + v * 77) * Math.cos(a) -
          v * 96 -
          fold -
          13 * Math.sin(Math.PI * v),
      ];
    };
    for (const [start, end, color, n] of [
      [0, 0.89, fabric, 14],
      [0.89, 0.905, chalk, 1],
      [0.905, 0.93, fabric, 1],
      [0.93, 0.986, accent, 2],
      [0.986, 1, shade, 1],
    ]) {
      panel(tail, "Bound coat tail", color, 20, n, (u, v) =>
        hem(u, start + v * (end - start)),
      );
    }
    limbs.push({ s, upper, fore, glove, hip, knee, foot, tail });
  }

  // Absolute phase: scrubbing or rebuilding a recipe never integrates old velocities.
  function pose(t = 0, pace = 0, phase = t * (4 + 7 * pace), bank = 0) {
    const stride = Math.sin(phase) * pace;
    const breath = Math.sin(2.2 * t) * (1 - pace);
    chest.rotation.y = 0.108 * stride + 0.012 * breath;
    chest.scale.z = 1 + 0.009 * breath;
    // The tailoring group stretches X. Fit the local sole plane before that
    // stretch, lowering the pelvis so the downhill leg can still reach.
    const slope = bank === 0 ? 0 : Math.tan(bank) * build;
    const tilt = Math.atan(slope);
    const ankleHeight = 0.085 / Math.cos(tilt);
    const offset = limbs[0].hip.position.x * slope;
    seat.position.y =
      0.885 - 0.045 * stride * stride - 0.008 * pace - Math.abs(offset);
    for (const { s, upper, fore, glove, hip, knee, foot, tail } of limbs) {
      const swing = s * stride,
        lift = Math.max(0, s * Math.cos(phase)) * pace;
      const backswing = (swing + Math.hypot(swing, 0.25 * pace)) * 0.5;
      upper.rotation.set(
        0.095 + 0.29 * pace + 0.67 * swing + 0.024 * breath,
        0,
        s * (0.156 + 0.043 * pace + 0.16 * backswing),
      );
      fore.rotation.set(
        -0.19 - 0.72 * pace + 0.15 * swing,
        0,
        -s * (0.12 + 0.05 * pace),
      );
      glove.rotation.set(
        0.035 - 0.105 * swing,
        -s * 0.13,
        -s * (0.06 + 0.035 * pace),
      );
      // Two equal links, ankle target in the sagittal plane. The stance sole follows the bank.
      const forward = 0.248 * swing - 0.069 * lift;
      const down =
        seat.position.y -
        ankleHeight -
        hip.position.x * slope -
        0.169 * lift * lift;
      const bend = Math.acos(Math.min(1, Math.hypot(down, forward) / 0.8));
      hip.rotation.x = -Math.atan2(forward, down) - bend;
      knee.rotation.x = 2 * bend;
      foot.rotation.z = tilt;
      foot.rotation.x = -hip.rotation.x - knee.rotation.x + 0.46 * lift * lift;
      // The trailing arm draws its side of the mantle behind the hip.
      tail.scale.x = 1 - 0.32 * Math.tanh(backswing * 2.9 + pace * 0.26);
      tail.rotation.x =
        0.021 + 0.41 * pace + 0.18 * backswing + 0.019 * Math.sin(t * 2.7 + s);
      tail.rotation.z =
        s * (0.025 + 0.055 * pace + 0.018 * Math.sin(phase - 0.5 * s));
    }
  }
  pose();
  return { root, pose };
}
