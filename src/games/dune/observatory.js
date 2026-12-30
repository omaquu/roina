import * as T from "three";
import { sand } from "./sim.js";
import { rand } from "../expedition/math.js";

// One fixed sandstone spur, one carved rim and one movable scale per side.
function batch(root, metal) {
  const xyz = [],
    rgb = [],
    tint = new T.Color();
  function triangle(a, b, c, light) {
    xyz.push(...a, ...b, ...c);
    for (let n = 0; n < 3; n++)
      rgb.push(tint.r * light, tint.g * light, tint.b * light);
  }
  function face(a, b, c, d, light = 1) {
    triangle(a, b, c, light);
    triangle(a, c, d, light);
  }
  function solid(points, z, depth, bevel, color) {
    tint.set(color);
    const cx = points.reduce((s, p) => s + p[0], 0) / 4,
      cy = points.reduce((s, p) => s + p[1], 0) / 4;
    const inset = Math.min(
      0.33,
      bevel /
        Math.max(0.001, ...points.map(([x, y]) => Math.hypot(x - cx, y - cy))),
    );
    const front = points.map(([x, y]) => [
      x + (cx - x) * inset,
      y + (cy - y) * inset,
      z,
    ]);
    const edge = points.map(([x, y]) => [x, y, z - bevel]);
    const back = points.map(([x, y]) => [x, y, z - depth]);
    face(...front);
    face(back[3], back[2], back[1], back[0]);
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4;
      if (bevel > 0) face(front[i], edge[i], edge[j], front[j], 1.22);
      face(edge[i], back[i], back[j], edge[j], 0.84);
    }
  }
  function loft(rings) {
    for (const [k, upper] of rings.entries()) {
      const lower = rings[k - 1];
      tint.set(upper.color);
      if (lower) {
        upper.edge.forEach((p, i) => {
          const j = (i + 1) % upper.edge.length;
          face(
            lower.edge[i],
            lower.edge[j],
            upper.edge[j],
            p,
            i % 3 === 0 ? 0.87 : 1,
          );
        });
      }
      if (!lower || k === rings.length - 1) {
        const edge = lower ? upper.edge : upper.edge.slice().reverse();
        for (let i = 1; i < edge.length - 1; i++)
          triangle(edge[0], edge[i], edge[i + 1], 1);
      }
    }
  }
  function finish(name) {
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(xyz, 3));
    g.setAttribute("color", new T.Float32BufferAttribute(rgb, 3));
    g.computeVertexNormals();
    const m = new T.Mesh(
      g,
      new T.MeshStandardMaterial({
        vertexColors: true,
        metalness: metal ? 0.6 : 0,
        roughness: metal ? 0.34 : 0.88,
      }),
    );
    m.name = name;
    m.castShadow = m.receiveShadow = true;
    root.add(m);
  }
  return { solid, loft, finish };
}
function radial(a, r) {
  return [Math.cos(a) * r, Math.sin(a) * r];
}
function sector(a, b, r, s) {
  return [radial(a, r), radial(a, s), radial(b, s), radial(b, r)];
}
// Heights relative to the centre of the scale. The east slope drops almost
// 14 m below the central crossing; sink the entire splayed toe past that.
// Each row is a shared edge, not another stack of independent blocks.
function foundation(root, sign) {
  const stone = batch(root, false);
  const crown = sign < 0 ? 1.15 : 0;
  // Height, inside and outside edges, front, back, mineral colour.
  const beds = [
    [-31, 12.95, 31.7, 5.4, -8, 0x894834],
    [-24, 13.1, 29.8, 4.65, -7.6, 0xa95d3d],
    [-19, 13.55, 27.1, 3.45, -6.8, 0xb26642],
    [-18.5, 13.35, 27.6, 3.8, -7.1, 0x884433],
    [-17.8, 13.3, 27.4, 3.65, -7, 0xda9359],
    [-17.45, 13.6, 27, 3.35, -6.7, 0xf0af6d],
    [-12.5, 13.85, 25.3, 1.65, -6.2, 0xb96945],
    [-9, 14.15, 24.7, 0.91, -6, 0xa2543a],
    [-5, 16.15, 24, 0.68, -5.8, 0xb06547],
    [0, 16.9, 23.1, 0.49, -5.4, 0x9b543c],
    [4.6, 16.3, 22.4, 0.36, -5, 0xa76043],
    [5.1, 16.1, 22.95, 0.55, -5.25, 0x844736],
    [5.7, 15.95, 22.6, 0.5, -5.17, 0xcb824d],
    [9.5, 14.1, 20.8, 0.29, -4.7, 0xb36947],
    [12.4, 11.6, 18.5, 0.16, -4.25, 0xa3513d],
    [15.8, 9.1, 16.4 + crown, 0.04, -3.85, 0xbd7450],
    [17.45 + crown, 9.3, 14.1, -0.5, -3.5, 0xd89562],
  ];
  stone.loft(
    beds.map(([y, left, right, front, back, color]) => {
      const width = right - left,
        depth = front - back;
      // Oblique bedding and a chipped outer shoulder break the mirror symmetry.
      const point = (u, v) => [
        left + width * u,
        y + (u - 0.5) * (sign * 0.9 - 0.6),
        back + depth * v,
      ];
      const cut = 0.07 * Math.cos(y * 0.56 + sign);
      return {
        color,
        edge: [
          point(0, 0.69),
          point(0.13, 0.94),
          point(0.48, 1),
          point(0.79 + cut, 0.91),
          point(1, 0.66 + cut),
          point(0.97, 0.2),
          point(0.74, 0),
          point(0.24, 0.03),
          point(0.035, 0.19),
        ],
      };
    }),
  );
  stone.finish("Meridian footing");
}

function wing(root, sign) {
  const pier = new T.Group(),
    arm = new T.Group();
  root.add(pier);
  pier.scale.x = sign;
  foundation(pier, sign);
  pier.add(arm);
  arm.name = sign > 0 ? "East dial" : "West dial";
  const rock = batch(pier, false),
    brass = batch(arm, true),
    random = rand(sign + 3442);
  // A single 16.3 m inner radius. Stop the lower arc early at the footing;
  // only the high horn reaches inward over the camera lane.
  for (let j = 0; j < 24; j++) {
    const a = (j - 9) * 0.07,
      b = (j - 8) * 0.07;
    const lip = 1.6 + random() * 0.16;
    rock.solid(
      sector(a, b, 16.81, 19.96 + random() * 0.49),
      lip,
      4.62,
      0.12,
      j % 3 === 0 ? 0xbb7452 : 0x9c5c46,
    );
    rock.solid(sector(a, b, 16.3, 16.88), 1.81, 3.8, 0.063, 0x684338);
    // Keep the ends of the moving rails seated on the stationary stone.
    const start = j === 0 ? a + 0.014 : a,
      end = j === 23 ? b - 0.014 : b;
    brass.solid(sector(start, end, 16.64, 16.9), 1.95, 0.49, 0.032, 0xf3bd71);
    brass.solid(sector(start, end, 18.75, 19), 1.92, 0.47, 0.03, 0xffcb78);
    brass.solid(sector(start, end, 19.22, 19.34), 1.84, 0.46, 0.02, 0xc08643);
    const mid = (a + b) * 0.5;
    brass.solid(
      sector(mid - 0.008, mid + 0.008, 17.1, j % 2 ? 17.45 : 18.2),
      1.95,
      0.45,
      0.04,
      0xffcd6c,
    );
    if (j % 2)
      brass.solid(
        [
          radial(mid, 17.57),
          radial(mid - 0.021, 18.05),
          radial(mid, 18.54),
          radial(mid + 0.021, 18.05),
        ],
        2.03,
        0.56,
        0.06,
        j % 4 === 1 ? 0x35c9ba : 0xe9a95e,
      );
    if (j % 3 === 0)
      rock.solid(
        sector(a + 0.01, b - 0.01, 19.45, 20.78),
        1.98,
        1.1,
        0.09,
        0xb77250,
      );
  }
  rock.finish("Carved scale bed");
  brass.finish("Brass and turquoise");
  return arm;
}
export function makeObservatory() {
  const root = new T.Group(),
    arms = [wing(root, -1), wing(root, 1)];
  root.name = "The divided meridian";
  root.position.z = -58;
  return {
    root,
    follow(s) {
      root.position.y = sand(0, 58, s.level) + 14.4;
      for (let j = 0; j < arms.length; j++) {
        const f = s.time * 0.46 + j * 2.35;
        arms[j].position.y = Math.sin(f) * 0.025;
        arms[j].rotation.z = 0.01 * Math.cos(f);
      }
    },
  };
}
