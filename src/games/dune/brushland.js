import * as T from "three";
import { rand } from "../expedition/math.js";
import { sand } from "./sim.js";

function sculpt(build) {
  const positions = [],
    colors = [],
    indices = [];
  const tint = new T.Color();
  function point(x, y, z, color) {
    const i = positions.length / 3;
    positions.push(x, y, z);
    tint.setHex(color).toArray(colors, i * 3);
    return i;
  }
  build(point, indices);
  const g = new T.BufferGeometry();
  g.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  g.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

// Local metres. A dark sheath, a turning ribbon, then a pale split in the skyline.
function tussock(tall) {
  const r = rand(tall ? 821 : 4133);
  return sculpt((point, indices) => {
    const blades = tall ? 25 : 13;
    for (let i = 0; i < blades + (tall ? 4 : 0); i++) {
      const ear = i >= blades;
      const a = i * 2.4 + r() * 0.65;
      const u = Math.cos(a),
        v = Math.sin(a);
      const reach = ear ? 0.055 * r() : 0.055 + 0.215 * r();
      const height = ear
        ? 0.49 + 0.105 * r()
        : 0.31 + 0.22 * r() - 0.57 * reach;
      const width = ear ? 0.005 : 0.009 + 0.009 * r();
      const twist = r() * 1.25 - 0.625;
      const bend = 0.065 + 0.105 * r();
      const straw = r() < 0.32 ? 0xb66532 : 0xdb963c;
      // Each edge pair is shared by adjacent sections. The outer leaves bow
      // earlier; the much thinner seed stalks stay upright until the last joint.
      function section(t, w, color) {
        const d = 0.033 + reach * t * (0.3 + 0.7 * t);
        const x = u * d - bend * t * t,
          y = height * t - 0.06 * (1 - t) - (ear ? 0 : reach * 0.42 * t ** 4),
          z = v * d + 0.05 * t * t;
        const turn = a + twist * t;
        const dx = w * Math.sin(turn),
          dz = w * Math.cos(turn);
        const j = point(x - dx, y, z + dz, color);
        if (w > 0) point(x + dx, y, z - dz, color);
        if (t > 0) {
          indices.push(j - 2, j - 1, j);
          if (w > 0) indices.push(j, j - 1, j + 1);
        }
        return j;
      }
      section(0, width * 0.75, 0x542a22);
      section(0.4, width, straw);
      section(0.71, width * 0.65, ear ? 0xcb8338 : 0xe9b657);
      if (!ear) {
        section(0.88, width * 0.36, 0xeec067);
        section(1, 0, 0xf8d78e);
        continue;
      }
      section(0.8, 0.004, 0x9a4820);
      const hull = section(0.86, 0.018, 0xd58432);
      const neck = section(0.94, 0.011, 0xffcf73);
      section(1, 0, 0xffe6a3);
      // Fine, unequal awns flank the seed, catching light edge-on too.
      function awn(side) {
        const turn = a + twist + side * 0.36;
        return point(
          u * (0.033 + reach) - bend - side * 0.04 * Math.sin(turn),
          height + side * 0.018,
          v * (0.033 + reach) + 0.05 + side * 0.04 * Math.cos(turn),
          0xffdd97,
        );
      }
      indices.push(hull, neck, awn(1), neck + 1, hull + 1, awn(-1));
    }
  });
}

// Fleshy folded leaves; the centre curls upright inside flatter outer leaves.
function rosette() {
  return sculpt((point, indices) => {
    for (let i = 0; i < 11; i++) {
      const a = i * 2.4,
        u = Math.cos(a),
        v = Math.sin(a);
      const reach = 0.22 - 0.017 * i,
        rise = 0.08 + 0.015 * i;
      const edge = 0.042 - 0.0016 * i;
      const base = point(0, -0.035, 0, 0x263336);
      const left = point(
        reach * u * 0.55 - edge * v,
        rise * 0.52,
        reach * v * 0.55 + edge * u,
        0x427774,
      );
      const right = point(
        reach * u * 0.55 + edge * v,
        rise * 0.52,
        reach * v * 0.55 - edge * u,
        0x34716c,
      );
      const ridge = point(
        reach * u * 0.46,
        rise * 0.69,
        reach * v * 0.46,
        0x649589,
      );
      const tip = point(
        reach * u,
        rise,
        reach * v,
        i % 3 ? 0x9db18d : 0xc38b51,
      );
      indices.push(base, left, ridge, base, ridge, right);
      indices.push(left, tip, ridge, ridge, tip, right);
    }
  });
}

function stone(chip) {
  // Two chipped outlines in centimetres; a second, inset lip catches grazing light.
  const outline = chip
    ? [
        [6, 0],
        [1, 4],
        [-5, 1],
        [-3, -3],
      ]
    : [
        [18, 2],
        [8, 9],
        [-8, 8],
        [-15, 2],
        [-9, -7],
        [10, -6],
      ];
  return sculpt((point, indices) => {
    const rim = outline.map(([x, z]) =>
      point(x * 0.01, -0.025, z * 0.01, chip ? 0x29212a : 0x743627),
    );
    const lip = outline.map(([x, z]) =>
      point(
        x * 0.007,
        (chip ? 0.024 : 0.049) + x * 0.001,
        z * 0.007,
        chip ? 0x503b3c : 0xc36a3e,
      ),
    );
    const crown = point(
      0.013,
      chip ? 0.041 : 0.076,
      -0.007,
      chip ? 0x735147 : 0xe6a16c,
    );
    for (let i = 0; i < rim.length; i++) {
      const j = (i + 1) % rim.length;
      indices.push(rim[i], lip[i], rim[j], rim[j], lip[i], lip[j]);
      indices.push(lip[i], crown, lip[j]);
    }
  });
}

// Mirror only the horizontal path of sim.realm; a separate stream for the
// island centres keeps them fixed when the plant geometry changes.
function islands(level, plant) {
  const r = rand(19315 + level * 593);
  for (const [x, z, size] of [
    [3.26, 1.42, 1],
    [-3.73, 2.7, 0.76],
    [-5.66, 6.17, 0.92],
    [4.83, 7.61, 0.68],
    [3.17, 11.3, 0.84],
    [-3.38, 14.12, 0.73],
  ])
    plant(x, z, size);
  const route = rand(7027 + level * 313);
  route(); // first glyph is always at (0,17), only its note consumes a draw
  let x = 0,
    z = 17;
  const count = 10 + (level % 4);
  for (let j = 1; j <= count; j++) {
    const gate = j === count;
    const nx = gate ? 0 : Math.round((route() - 0.5) * (125 + level * 12));
    const nz = gate ? z + 86 : j * (101 + 3 * level) + 15;
    route();
    route(); // altitude and note
    const dx = nx - x,
      dz = nz - z,
      length = Math.hypot(dx, dz);
    for (
      let along = 12 + r() * 24;
      along < length - 9;
      along += 22 + 31 * r()
    ) {
      const mid = x + (along * dx) / length;
      let side = (r() < 0.5 ? -1 : 1) * (4.5 + 6 * r());
      if (Math.abs(mid + (side * dz) / length) < 4) side = -side;
      plant(
        mid + (side * dz) / length,
        z + (along * dz - side * dx) / length,
        0.57 + 0.43 * r(),
      );
    }
    x = nx;
    z = nz;
  }
  // The unmarked expanse beyond the gate is much barer than the pilgrimage.
  for (let at = z + 34; at < 1796; at += 42 + r() * 53)
    plant((r() < 0.5 ? -1 : 1) * (4 + 12 * r()), at, 0.6 + 0.26 * r());
}

export function makeBrushland() {
  const root = new T.Group();
  root.name = "Dune brushland";
  function batch(name, geometry, capacity, roughness) {
    const mesh = new T.InstancedMesh(
      geometry,
      new T.MeshStandardMaterial({
        vertexColors: true,
        side: T.DoubleSide,
        roughness,
      }),
      capacity,
    );
    mesh.name = name;
    mesh.count = 0;
    mesh.castShadow = mesh.receiveShadow = true;
    root.add(mesh);
    return mesh;
  }
  // Even full pools fit the colour-pass budget. Refill in place on realm change.
  const grass = batch("Wind oats", tussock(true), 80, 0.85);
  const wisps = batch("Dry curls", tussock(false), 145, 0.91);
  const aloe = batch("Salt aloe", rosette(), 22, 0.68);
  const flakes = batch("Sandstone", stone(false), 64, 0.43);
  const chips = batch("Ironstone", stone(true), 340, 0.55);
  flakes.material.flatShading = chips.material.flatShading = true;
  function place(level) {
    const r = rand(11077 + level * 809);
    const pose = new T.Object3D();
    const up = new T.Vector3(0, 1, 0),
      normal = new T.Vector3();
    const tilt = new T.Quaternion(),
      tint = new T.Color();
    for (const mesh of root.children) mesh.count = 0;
    function put(mesh, x, z, size, yaw) {
      // Leave space for the outermost blade as well as the root.
      if (Math.abs(x) < 2.78 || mesh.count === mesh.instanceMatrix.count)
        return;
      pose.position.set(x, sand(x, z, level), -z);
      pose.rotation.set(0, yaw, 0);
      // Stones lie flush while grasses grow upright. Sim +Z is Three -Z.
      if (mesh !== grass && mesh !== wisps) {
        normal
          .set(
            sand(x - 0.05, z, level) - sand(x + 0.05, z, level),
            0.1,
            sand(x, z + 0.05, level) - sand(x, z - 0.05, level),
          )
          .normalize();
        pose.quaternion.premultiply(tilt.setFromUnitVectors(up, normal));
      }
      pose.scale.set(size * (0.8 + 0.28 * r()), size, size);
      pose.updateMatrix();
      mesh.setMatrixAt(mesh.count, pose.matrix);
      mesh.setColorAt(
        mesh.count++,
        tint.setRGB(0.73 + 0.27 * r(), 0.67 + 0.33 * r(), 0.61 + 0.39 * r()),
      );
    }
    islands(level, (x, z, size) => {
      const axis = 6.28 * r(),
        u = Math.cos(axis),
        v = Math.sin(axis);
      put(grass, x, z, size, r() - 0.5);
      if (size > 0.86)
        put(grass, x + u * 0.32, z + v * 0.32, size * 0.83, r() - 0.5);
      const curls = (z < 16 ? 5 : 1) + Math.floor(size * 3 * r());
      for (let j = 0; j < curls; j++) {
        const d = (r() - 0.44) * 1.57,
          offset = 0.58 * (r() - 0.5) + 0.28 * d * d;
        put(
          wisps,
          x + d * u - v * offset,
          z + d * v + u * offset,
          size * (0.4 + 0.34 * r()),
          r() * 1.9 - 0.95,
        );
      }
      if (z < 2 || r() < 0.14)
        put(aloe, x - 0.43 * v, z + 0.43 * u, size, 6.28 * r());
      // Small fragments fan out from a harder windward outcrop.
      const sx = x + 0.44 * v,
        sz = z - 0.44 * u;
      if (size > 0.68) put(flakes, sx, sz, size, axis + 0.4 * r());
      const n = 2 + Math.floor(6 * r());
      for (let j = 0; j < n; j++) {
        const distance = 0.18 + 1.23 * r() ** 2,
          angle = axis + (r() - 0.5) * 2.65;
        put(
          chips,
          sx + distance * Math.cos(angle),
          sz + distance * Math.sin(angle),
          0.47 + 0.61 * r(),
          6.28 * r(),
        );
      }
    });
    for (const mesh of root.children) {
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.computeBoundingSphere();
    }
  }
  return { root, place };
}
