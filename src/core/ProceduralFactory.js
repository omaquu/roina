import * as T from "three";
export function random(seed = 12) {
  return () =>
    (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
}
const fade = (x) => x * x * x * (x * (x * 6 - 15) + 10);
function grad(x, y, u, v) {
  let a = Math.imul(x, 374761393) ^ Math.imul(y, 668265263);
  a = Math.imul(a ^ (a >>> 13), 1274126177);
  const angle = ((a & 255) * Math.PI) / 128;
  return Math.cos(angle) * u + Math.sin(angle) * v;
}
export function perlin(x, y) {
  const X = Math.floor(x),
    Y = Math.floor(y),
    u = x - X,
    v = y - Y;
  const line = (j) =>
    T.MathUtils.lerp(
      grad(X, Y + j, u, v - j),
      grad(X + 1, Y + j, u - 1, v - j),
      fade(u),
    );
  return T.MathUtils.lerp(line(0), line(1), fade(v));
}
export class ProceduralFactory {
  static stone(size = 128) {
    const r = random(),
      field = new Float32Array(size * size);
    for (let k = 0; k < field.length; k++) {
      const x = k % size,
        y = Math.floor(k / size);
      field[k] =
        0.45 +
        0.35 * perlin(x / 22, y / 22) +
        0.19 * perlin(x / 7, y / 7) +
        r() * 0.18;
    }
    const at = (k) => field[(k + field.length) % field.length];
    const tex = (fn) => {
      let c = document.createElement("canvas");
      c.width = c.height = size;
      let ctx = c.getContext("2d"),
        d = ctx.createImageData(size, size);
      field.forEach((v, i) => d.data.set([...fn(v, i), 255], i * 4));
      ctx.putImageData(d, 0, 0);
      let t = new T.CanvasTexture(c);
      t.wrapS = t.wrapT = T.RepeatWrapping;
      t.anisotropy = 4;
      return t;
    };
    const map = tex((v) => [90 + 142 * v, 96 + 140 * v, 100 + 144 * v]);
    map.colorSpace = T.SRGBColorSpace;
    return {
      map,
      normalMap: tex((v, i) => [
        128 + (at(i - 1) - at(i + 1)) * 190,
        128 + (at(i + size) - at(i - size)) * 190,
        245,
      ]),
      roughnessMap: tex((v) => [0, 135 + 105 * v, 0]),
      bumpMap: tex((v) => [255 * v, 255 * v, 255 * v]),
      bumpScale: 0.04,
    };
  }
  static terrain(
    size,
    n,
    height = (x, z) =>
      6 * perlin(x * 0.05, z * 0.05) + perlin(x * 0.18, z * 0.18),
    material = new T.MeshStandardMaterial({ color: 0x70835b }),
  ) {
    const g = new T.PlaneGeometry(size, size, n, n).rotateX(-Math.PI / 2),
      p = g.attributes.position;
    for (let k = 0; k < p.count; k++) p.setY(k, height(p.getX(k), p.getZ(k)));
    g.computeVertexNormals();
    let m = new T.Mesh(g, material);
    m.receiveShadow = true;
    return m;
  }
  static instances(geometry, material, rows) {
    const mesh = new T.InstancedMesh(geometry, material, rows.length),
      o = new T.Object3D();
    rows.forEach(([x, y, z, sx, sy, sz, rx = 0, ry = 0, rz = 0, c], i) => {
      o.position.set(x, y, z);
      o.scale.set(sx, sy, sz);
      o.rotation.set(rx, ry, rz);
      o.updateMatrix();
      mesh.setMatrixAt(i, o.matrix);
      if (c != null) mesh.setColorAt(i, new T.Color(c));
    });
    return mesh;
  }
  static voxels(blocks) {
    const runs = [];
    let prev;
    for (const b of [...blocks].sort(
      (a, b) => a.y - b.y || a.z - b.z || a.x - b.x,
    )) {
      if (
        prev &&
        prev.y === b.y &&
        prev.z === b.z &&
        prev.x + prev.n === b.x &&
        prev.color === b.color
      )
        prev.n++;
      else {
        prev = { ...b, n: 1 };
        runs.push(prev);
      }
    }
    let g = new T.BoxGeometry(),
      p = g.attributes.position,
      a = [];
    for (let i = 0; i < p.count; i++) {
      let ao = p.getY(i) < 0 ? 0.56 : 1;
      a.push(ao, ao, ao);
    }
    g.setAttribute("color", new T.Float32BufferAttribute(a, 3));
    return this.instances(
      g,
      new T.MeshLambertMaterial({ vertexColors: true }),
      runs.map((b) => [
        b.x + (b.n - 1) / 2,
        b.y,
        b.z,
        b.n,
        1,
        1,
        0,
        0,
        0,
        b.color,
      ]),
    );
  }
  static arch(radius, depth, material, segments = 32) {
    const arch = new T.Group();
    for (let i = 0; i < segments; i++) {
      const angle = (i * Math.PI * 2) / segments;
      const rock = new T.Mesh(
        new T.RingGeometry(
          radius,
          radius + depth,
          5,
          1,
          angle + 0.006,
          (Math.PI * 2) / segments - 0.012,
        ),
        material,
      );
      arch.add(rock);
    }
    return arch;
  }
  static traveler(color = 0xb33629) {
    const hero = new T.Group(),
      fabric = new T.MeshStandardMaterial({ color, flatShading: true }),
      dark = new T.MeshStandardMaterial({ color: 0x191b2a });
    const parts = [];
    function add(parent, g, m, x, y, z) {
      const obj = new T.Mesh(g, m);
      obj.position.set(x, y, z);
      obj.castShadow = true;
      parent.add(obj);
      return obj;
    }
    add(hero, new T.CylinderGeometry(0.2, 0.35, 0.76, 9), fabric, 0, 0.98, 0);
    add(hero, new T.IcosahedronGeometry(0.27, 1), fabric, 0, 1.52, 0);
    add(hero, new T.SphereGeometry(0.18, 8, 6), dark, 0, 1.51, -0.115);
    for (const side of [-1, 1])
      for (let j = 0; j < 2; j++) {
        const joint = new T.Group();
        joint.position.set(side * (j ? 0.24 : 0.12), j ? 1.26 : 0.7, 0);
        hero.add(joint);
        add(
          joint,
          new T.CapsuleGeometry(0.08, 0.46, 3, 6),
          j ? fabric : dark,
          0,
          -0.31,
          0,
        );
        parts.push(joint);
      }
    hero.userData.stride = (phase) =>
      parts.forEach(
        (p, i) =>
          (p.rotation.x =
            Math.sin(phase) * (i === 0 || i === 3 ? 0.62 : -0.62)),
      );
    return hero;
  }
}
