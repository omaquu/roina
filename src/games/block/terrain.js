import * as T from "three";
import { hash } from "../atlas/math.js";
import { column, ceil, palette } from "./sim.js";
export const size = 12;
// Flat padded field; neighbouring columns supply occlusion at streamed chunk edges.
const N = size + 2,
  S = N * N,
  step = [1, S, N],
  dims = [size, ceil, size],
  colors = palette.map((c) => new T.Color(c));
export function mesh(s, cx, cz) {
  const field = new Uint8Array(S * (ceil + 2)),
    mask = new Uint8Array(size * ceil);
  const px = cx * size,
    pz = cz * size;
  for (let x = -1; x <= size; x++)
    for (let z = -1; z <= size; z++) {
      const col = column(s, px + x, pz + z);
      let off = x + 1 + (z + 1) * N + S;
      for (let y = 0; y < ceil; y++, off += S) field[off] = col[y];
    }
  const vertices = [],
    normal = [],
    color = [],
    uv = [],
    indices = [],
    type = [];
  for (let d = 0; d < 3; d++)
    for (const sign of [-1, 1]) {
      const u = (d + 1) % 3,
        v = (d + 2) % 3,
        U = dims[u],
        V = dims[v],
        dir = step[d] * sign;
      const n = [0, 0, 0];
      n[d] = sign;
      for (let layer = 0; layer < dims[d]; layer++) {
        const begin = S + N + 1 + layer * step[d];
        let filled = 0;
        for (let j = 0; j < V; j++)
          for (let i = 0, k = begin + j * step[v]; i < U; i++, k += step[u]) {
            const id = field[k] && !field[k + dir] ? field[k] : 0;
            mask[j * U + i] = id;
            filled += id;
          }
        if (!filled) continue;
        for (let j = 0; j < V; j++)
          for (let i = 0; i < U; i++) {
            const off = j * U + i,
              id = mask[off];
            if (!id) continue;
            let w = 1,
              h = 1;
            while (w + i < U && mask[off + w] === id) w++;
            next: while (j + h < V) {
              for (let a = 0; a < w; a++)
                if (mask[off + h * U + a] !== id) break next;
              h++;
            }
            for (let a = 0; a < h; a++)
              mask.fill(0, off + a * U, off + a * U + w);
            const base = vertices.length / 3,
              pt = [0, 0, 0],
              c = colors[id];
            pt[d] = layer + (sign > 0 ? 1 : 0);
            for (let vtx = 0; vtx < 4; vtx++) {
              const right = vtx === 1 || vtx === 2,
                top = vtx > 1,
                du = step[u] * (right ? 1 : -1),
                dv = step[v] * (top ? 1 : -1);
              pt[u] = i + (right ? w : 0);
              pt[v] = j + (top ? h : 0);
              const k =
                begin +
                dir +
                step[u] * (pt[u] - Number(right)) +
                step[v] * (pt[v] - Number(top));
              const ao =
                1 -
                0.165 *
                  (Number(!!field[k + du]) +
                    Number(!!field[k + dv]) +
                    Number(!!field[k + du + dv]));
              const shade = ao * (0.77 + 0.23 * Math.min(1, pt[1] / 15));
              vertices.push(px + pt[0], pt[1], pz + pt[2]);
              normal.push(...n);
              color.push(c.r * shade, c.g * shade, c.b * shade);
              type.push(id === 1 && d === 1 ? 14 : id);
              uv.push(d === 0 ? pt[2] : pt[0], d === 1 ? pt[2] : pt[1]);
            }
            if (sign > 0)
              indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
            else
              indices.push(base, base + 2, base + 1, base, base + 3, base + 2);
          }
      }
    }
  const g = new T.BufferGeometry();
  for (const [name, data, k] of [
    ["position", vertices, 3],
    ["normal", normal, 3],
    ["color", color, 3],
    ["uv", uv, 2],
    ["tile", type, 1],
  ])
    g.setAttribute(name, new T.Float32BufferAttribute(data, k));
  g.setIndex(indices);
  g.computeBoundingSphere();
  return g;
}
export function surface() {
  const data = new Uint8Array(16 * 16 * 4);
  for (let i = 0; i < 256; i++) {
    const c = Math.floor(hash(i, 33) * 79 + 176);
    data.set([c, c, c, 255], i * 4);
  }
  const tex = new T.DataTexture(data, 16, 16);
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.magFilter = T.NearestFilter;
  tex.minFilter = T.NearestMipMapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  const mat = new T.MeshLambertMaterial({ vertexColors: true, map: tex });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader =
      "attribute float tile; varying float vTile;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvTile=tile;",
      );
    shader.fragmentShader =
      "varying float vTile;\n" +
      shader.fragmentShader.replace(
        "#include <color_fragment>",
        `#include <color_fragment>
    float grain = texture2D(map, vMapUv).r;
    if (vTile<1.5 && fract(vMapUv.y)<grain*.80) diffuseColor.rgb=vec3(.31,.14,.065)*grain;
    if (abs(vTile-4.)<.1 || abs(vTile-12.)<.1) diffuseColor.rgb*=texture2D(map,vMapUv*vec2(1.,.24)).r*1.25;
    if (vTile>6.5 && vTile<8.5) diffuseColor.rgb=grain<.908?vec3(.16,.145,.215)*grain:diffuseColor.rgb*1.8;
    if (abs(vTile-9.)<.1) diffuseColor.rgb*=2.6;`,
      );
  };
  return mat;
}
