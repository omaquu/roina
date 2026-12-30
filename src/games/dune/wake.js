import * as T from "three";

// A packet is one very short sweep of a boot, with a cross-section of
// independently launched trajectories. Never stitch consecutive ticks:
// takeoff, turns and changes in foot position cannot stretch old sand.
// Outward speed, lift, density, linear green and blue (red is the key).
const rays = [
  [0.23, 0.03, 0, 0.45, 0.12],
  [0.49, 0.39, 0.48, 0.65, 0.21],
  [0.74, 0.76, 0.64, 0.92, 0.41],
  [0.97, 1, 0.88, 1.33, 0.83],
  [1.15, 0.88, 0.41, 1.08, 0.55],
  [1.29, 0.56, 0, 0.7, 0.28],
];
const vertices = 2 * rays.length;
const indices = 6 * (rays.length - 1);

// Four grain patterns in a single mask, fixed to the sand, not the camera.
// Leave a break just under a torn, bright lip and feather the swept ends.
function powderMap() {
  const n = 96,
    width = n * 4;
  const data = new Uint8Array(width * n * 4).fill(255);
  let seed = 9421;
  for (let i = 0; i < width; i++) {
    const u = (2 * (i % n)) / (n - 1) - 1;
    const offset = i * 0.085;
    for (let j = 0; j < n; j++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const grain = seed / 4294967296;
      const v =
        j / (n - 1) + 0.026 * Math.sin(offset) + 0.014 * Math.cos(2.7 * offset);
      const streak =
        0.66 + 0.21 * Math.sin(v * 94) + 0.13 * Math.sin(v * 247 + u);
      const crest = 1.16 * Math.exp(-135 * (v - 0.66) ** 2);
      const core = streak * Math.exp(-12 * (v - 0.37) ** 2);
      const split = 1 - 0.97 * Math.exp(-235 * (v - 0.54) ** 2);
      const edge = 1 - u * u;
      const alpha =
        edge * edge * split * (core + crest + 0.12) * (0.43 + 1.12 * grain);
      data[4 * (j * width + i) + 3] = 255 * Math.min(1, alpha);
    }
  }
  const map = new T.DataTexture(data, width, n);
  map.magFilter = T.LinearFilter;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

function batch(capacity) {
  const geo = new T.BufferGeometry();
  const attr = (size) =>
    new T.BufferAttribute(
      new Float32Array(capacity * vertices * size),
      size,
    ).setUsage(T.DynamicDrawUsage);
  const position = attr(3),
    color = attr(4),
    normal = attr(3);
  const index = [];
  for (let i = 0; i < capacity; i++) {
    for (let j = 0; j < vertices - 2; j += 2) {
      const v = i * vertices + j;
      index.push(v, v + 1, v + 2, v + 2, v + 1, v + 3);
    }
  }
  geo.setIndex(index);
  geo.setAttribute("position", position);
  geo.setAttribute("color", color);
  geo.setAttribute("normal", normal);
  geo.setAttribute("uv", attr(2));
  const mesh = new T.Mesh(
    geo,
    new T.MeshLambertMaterial({
      map: powderMap(),
      // Warm light scattered back through a curl, even on its unlit face.
      emissive: 0xffc270,
      emissiveIntensity: 0.25,
      vertexColors: true,
      transparent: true,
      side: T.DoubleSide,
      forceSinglePass: true,
      depthWrite: false,
    }),
  );
  mesh.name = "Carve powder";
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  return mesh;
}

export function makeWake(reduced = false) {
  const root = new T.Group();
  const packets = Array.from({ length: reduced ? 48 : 128 }, () => ({}));
  const mesh = batch(packets.length);
  root.add(mesh);
  const geo = mesh.geometry;
  const { position, color, normal, uv } = geo.attributes;
  const interval = reduced ? 1 / 30 : 1 / 60;
  const life = reduced ? 0.68 : 1;
  let count, sequence, wait;
  function clear() {
    sequence = count = wait = 0;
    geo.setDrawRange(0, 0);
    mesh.visible = false;
  }
  function emit(s, frame, height) {
    const fx = Math.sin(s.yaw),
      fz = Math.cos(s.yaw);
    const speed = Math.min(23, frame.speed),
      power = 1 - (1 - Math.min(1, speed / 19)) ** 2;
    const grade = s.grade ?? 0,
      drop = Math.min(1, Math.max(0, -2 * grade));
    const phase = ++sequence * 0.39;
    for (let i = 0; i < 2; i++) {
      const f = frame.feet[i];
      const p = packets[count++];
      p.age = 0;
      p.tile = (sequence + 2 * i) % 4;
      p.landed = 0;
      p.side = f.side;
      p.fx = fx;
      p.fz = fz;
      p.x = f.x - 0.065 * fx;
      p.z = f.z - 0.065 * fz;
      // Snapshot the bank across the groove, not the steep sides of the
      // rut. Without this tangent the uphill half drives into the dune.
      const left = height(p.x - 0.6 * fz, p.z + 0.6 * fx);
      const right = height(p.x + 0.6 * fz, p.z - 0.6 * fx);
      p.bank = (right - left) / 1.2;
      p.y = Math.max(height(p.x, p.z) + 0.03, (left + right) * 0.5 + 0.018);
      // The outside edge takes the load. Snapshot the launch frame so
      // old fans drift on their original heading through a counter-steer.
      const kick = -f.side * Math.max(-1, Math.min(1, s.steer ?? 0));
      const beat = Math.sin(phase + f.side * 2);
      const pulse =
        (reduced ? 0.62 : 1) *
        (1 + 0.07 * beat + 0.035 * Math.sin(3.7 * phase));
      p.speed = s.speed < 0 ? -speed : speed;
      p.grade = grade;
      p.spread =
        (0.6 + power * (2.25 + 0.58 * drop)) * (1 + 0.47 * kick) * pulse;
      p.lift = Math.min(
        4.15,
        (0.65 + power * (2.39 + 0.66 * drop)) * (1 + 0.19 * kick) * pulse,
      );
      p.opacity =
        Math.min(
          1,
          (0.22 + power * 0.61) * (1 + 0.48 * kick) * (1 + 0.13 * beat),
        ) * Math.min(1, speed / 4);
    }
  }
  function write(p, v, height) {
    // Sample both ends of a short exposure. The loss of forward speed
    // relative to the boot stretches each arc back along the swept track.
    const half = Math.min(p.age * 0.28, 1.3 * interval);
    let active = false;
    for (let k = 0; k < 2; k++) {
      const offset = (k ? 1 : -1) * p.side * half;
      const t = p.age + offset,
        drift = t / (1 + 0.82 * t);
      const travel = p.speed * (0.19 * drift - offset);
      const y = p.y + p.grade * travel - 4.905 * t * t;
      const fade =
        Math.min(1, t * 9, Math.max(0, (life - t) * 2.5)) * p.opacity;
      for (let j = 0; j < rays.length; j++) {
        const [out, lift, density, g, b] = rays[j];
        const cross = p.side * out * p.spread * drift;
        const x = p.x + p.fx * travel + p.fz * cross;
        const z = p.z + p.fz * travel - p.fx * cross;
        const bed = height(x, z) + 0.01;
        const bit = 1 << (2 * j + k);
        const h =
          p.landed & bit
            ? 0
            : Math.max(0, y + p.bank * cross + lift * p.lift * t - bed);
        if (!h) p.landed |= bit;
        const n = v + 2 * j + k;
        const alpha = density * fade * Math.min(1, 12 * h);
        if (alpha > 0) active = true;
        position.setXYZ(n, x, bed + h, -z);
        color.setXYZW(n, 1.42, g, b, alpha);
        uv.setXY(n, (p.tile + k) / 4, j / (rays.length - 1));
        // A scattering lobe tilted into the sky and forward light, not
        // hard face normals that flash as a thin sheet folds over itself.
        normal.setXYZ(n, 0.6 * p.fx, 0.8, -0.6 * p.fz);
      }
    }
    return active;
  }
  function advance(dt, s, frame, height) {
    if (!(dt > 0)) return;
    wait -= dt;
    // At the gate the last borrowed stride can still describe a glide.
    if (
      frame?.surfing &&
      frame.grounded &&
      frame.speed > 0.12 &&
      !s.result &&
      (s.echo ?? -1) < 0
    ) {
      if (wait <= 0 && count + 2 <= packets.length) {
        emit(s, frame, height);
        wait = interval;
      }
    } else wait = 0;
    if (!count) return;
    // Compact without reordering adjacent sweeps. Retire a packet as soon
    // as all of its rays touch down; a later trough must not revive it.
    let live = 0;
    for (let i = 0; i < count; i++) {
      const p = packets[i];
      p.age += dt;
      if (p.age >= life || !write(p, live * vertices, height)) continue;
      packets[i] = packets[live];
      packets[live++] = p;
    }
    count = live;
    mesh.visible = count > 0;
    geo.setDrawRange(0, count * indices);
    position.needsUpdate =
      color.needsUpdate =
      normal.needsUpdate =
      uv.needsUpdate =
        true;
  }
  clear();
  return {
    root,
    advance,
    clear,
    get count() {
      return count;
    },
  };
}
