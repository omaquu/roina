import { Color } from "three";
import { column, ceil, palette } from "./sim.js";
export const size = 12;
// Flat padded field; neighbouring columns supply occlusion at streamed chunk edges.
const N = size + 2,
  S = N * N,
  step = [1, S, N],
  dims = [size, ceil, size],
  colors = palette.map((c) => new Color(c));
// Include the one-column halo, not the world's edit history.
export function chunkEdits(s, cx, cz) {
  const edits = {};
  for (let x = cx * size - 1; x <= (cx + 1) * size; x++)
    for (let z = cz * size - 1; z <= (cz + 1) * size; z++) {
      const k = x + "," + z;
      if (s.edits[k]) edits[k] = s.edits[k];
    }
  return edits;
}
export function meshPacket(s, cx, cz, faces) {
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
  const visible = faces?.(field);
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
        bit = 1 << (d * 2 + Number(sign > 0)),
        dir = step[d] * sign;
      const n = [0, 0, 0];
      n[d] = sign;
      for (let layer = 0; layer < dims[d]; layer++) {
        const begin = S + N + 1 + layer * step[d];
        let filled = 0;
        for (let j = 0; j < V; j++)
          for (let i = 0, k = begin + j * step[v]; i < U; i++, k += step[u]) {
            const open = visible ? visible[k] & bit : !field[k + dir];
            const id = open ? field[k] : 0;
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
  return {
    position: new Float32Array(vertices),
    normal: new Float32Array(normal),
    color: new Float32Array(color),
    uv: new Float32Array(uv),
    tile: new Float32Array(type),
    indices:
      vertices.length / 3 > 65535
        ? new Uint32Array(indices)
        : new Uint16Array(indices),
  };
}
