import * as T from "three";

// Active slots form a dense prefix. Expiry swaps in the last live particle;
// exceptional bursts recycle slots in rotation rather than growing the buffers.
class Pool {
  constructor(capacity) {
    this.slots = Array.from({ length: capacity }, () => ({
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      age: 0,
      life: 0,
      radius: 0,
      angle: 0,
      heading: 0,
      color: null,
      fx: 0,
      fz: 0,
      opacity: 0,
      clearance: 0,
      shear: 0,
      offsetX: 0,
      offsetZ: 0,
    }));
    this.clear();
  }
  clear() {
    this.count = this.cursor = 0;
  }
  acquire() {
    if (this.count < this.slots.length) return this.slots[this.count++];
    const p = this.slots[this.cursor];
    this.cursor = (this.cursor + 1) % this.slots.length;
    return p;
  }
  advance(dt, height, move) {
    for (let i = this.count - 1; i >= 0; i--) {
      const p = this.slots[i];
      p.age += dt;
      if (p.age < p.life) {
        if (p.age === dt) launch(p, height);
        if (move(p, dt, height)) continue;
      }
      this.slots[i] = this.slots[--this.count];
      this.slots[this.count] = p;
    }
  }
}

function place(p, x, y, z, fx, fz, across, heel, surf) {
  const dx = fz * across - fx * heel,
    dz = -fx * across - fz * heel;
  p.x = x + dx;
  p.y = y;
  p.z = z + dz;
  p.offsetX = surf ? dx : 0;
  p.offsetZ = surf ? dz : 0;
}

// Surf events supply the centre of the stance. Resolve the two edges on
// first advance, when the live height sampler is available. The horizontal
// velocity carries the slope's tangent only at launch, never in midair.
function launch(p, height) {
  if (!p.offsetX && !p.offsetZ) return;
  const origin = height(p.x - p.offsetX, p.z - p.offsetZ);
  p.y += height(p.x, p.z) - origin;
  const forward = height(p.x + p.vx * 0.25, p.z + p.vz * 0.25);
  const back = height(p.x - p.vx * 0.25, p.z - p.vz * 0.25);
  p.vy += 2 * (forward - back);
}

function moveGrain(p, dt, height) {
  p.x += p.vx * dt;
  p.z += p.vz * dt;
  p.vy -= 9.81 * dt;
  p.y += p.vy * dt;
  const bed = height(p.x, p.z);
  if (p.y > bed + p.radius) {
    p.angle += 12 * dt;
    return true;
  }
  p.y = bed + p.radius;

  // Project the incoming velocity onto the sand. On subsequent ticks this
  // leaves just the downhill component of gravity, even on a changing bed.
  const span = 0.04;
  const dx = (height(p.x + span, p.z) - bed) / span;
  const dz = (height(p.x, p.z + span) - bed) / span;
  const impulse = Math.max(
    0,
    (dx * p.vx + dz * p.vz - p.vy) / (1 + dx * dx + dz * dz),
  );
  const bounce = impulse > 1 ? 0.22 * impulse : 0;
  const tx = p.vx - dx * impulse,
    tz = p.vz - dz * impulse;
  // Loose grains bed in quickly on flats. Let them roll on the dune face.
  const grip = Math.max(0, 1 - Math.hypot(dx, dz) / 0.12);
  const drag = Math.max(
    0,
    Math.exp(-5 * dt) * (impulse > 0.4 ? 0.52 : 1) -
      (2.6 * grip * dt) / Math.max(0.001, Math.hypot(tx, tz)),
  );
  p.vx = tx * drag - dx * bounce;
  p.vz = tz * drag - dz * bounce;
  p.vy = (p.vy + impulse) * drag + bounce;
  p.angle += Math.min(24, Math.hypot(p.vx, p.vz) / p.radius) * dt;
  return true;
}

function grainBatch(root, capacity) {
  const mesh = new T.InstancedMesh(
    new T.IcosahedronGeometry(1),
    new T.MeshLambertMaterial({ emissive: 0x866139, emissiveIntensity: 0.42 }),
    capacity,
  );
  mesh.name = "Sand grains";
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.instanceColor = new T.InstancedBufferAttribute(
    new Float32Array(3 * capacity),
    3,
  ).setUsage(T.DynamicDrawUsage);
  root.add(mesh);
  const pose = new T.Object3D();
  return (pool, start = 0) => {
    mesh.count = pool.count;
    mesh.visible = mesh.count > 0;
    if (!mesh.visible) {
      mesh.instanceMatrix.array.fill(0);
      mesh.instanceColor.array.fill(0);
    }
    for (let i = start; i < mesh.count; i++) {
      const p = pool.slots[i];
      const r = p.radius * Math.min(1, (p.life - p.age) * 5);
      pose.position.set(p.x, p.y, -p.z);
      pose.rotation.set(p.angle, p.heading, p.angle * 0.6);
      pose.scale.set(1.18 * r, r, 0.8 * r);
      pose.updateMatrix();
      mesh.setMatrixAt(i, pose.matrix);
      mesh.setColorAt(i, p.color);
    }
    mesh.instanceMatrix.needsUpdate = mesh.instanceColor.needsUpdate = true;
  };
}

// Two feathered, curling strands. The shared mask needs no canvas or loader.
function dustMap() {
  const n = 64;
  const pixels = new Uint8Array(n * n * 4).fill(255);
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const x = (2 * i) / (n - 1) - 1,
        y = (2 * j) / (n - 1) - 1;
      const bend = y - 0.19 * Math.sin(4 * x) + 0.09 * Math.sin(8 * x + y);
      const veil = Math.exp(-5 * bend * bend);
      const curl = Math.exp(-46 * (bend - 0.31) ** 2);
      const alpha = (1 - x * x) * (1 - y * y) * (0.88 * veil + 0.45 * curl);
      pixels[4 * (j * n + i) + 3] = 255 * Math.min(1, alpha);
    }
  const map = new T.DataTexture(pixels, n, n);
  map.magFilter = T.LinearFilter;
  map.minFilter = T.LinearMipmapLinearFilter;
  map.generateMipmaps = true;
  map.needsUpdate = true;
  return map;
}

function moveWisp(p, dt, height) {
  const drag = Math.exp(-2.6 * dt);
  p.vx = 0.42 + (p.vx - 0.42) * drag;
  p.vz *= drag;
  // Fine sand entrains air, then sifts out rather than riding the floor.
  p.vy = (p.vy + 2.1) * drag - 2.1;
  p.x += p.vx * dt;
  p.z += p.vz * dt;
  p.y += p.vy * dt;
  p.clearance = p.y - height(p.x, p.z);
  return p.clearance > 0;
}

// One indexed batch of low, pitched veils. The upward scattering normals
// keep the tint tied to the scene lights rather than to the camera angle.
function wispBatch(root, capacity) {
  const geo = new T.BufferGeometry();
  const position = new T.BufferAttribute(
    new Float32Array(12 * capacity),
    3,
  ).setUsage(T.DynamicDrawUsage);
  const color = new T.BufferAttribute(
    new Float32Array(16 * capacity),
    4,
  ).setUsage(T.DynamicDrawUsage);
  const normal = new T.BufferAttribute(new Float32Array(12 * capacity), 3);
  const uv = new T.BufferAttribute(new Float32Array(8 * capacity), 2);
  const indices = [];
  for (let i = 0; i < capacity * 4; i += 4) {
    indices.push(i, i + 1, i + 2, i + 2, i + 1, i + 3);
    for (let j = 0; j < 4; j++) {
      uv.setXY(i + j, j % 2, j >> 1);
      normal.setXYZ(i + j, 0, 1, 0);
    }
  }
  geo.setIndex(indices);
  geo.setAttribute("position", position);
  geo.setAttribute("normal", normal);
  geo.setAttribute("uv", uv);
  geo.setAttribute("color", color);
  const mesh = new T.Mesh(
    geo,
    new T.MeshLambertMaterial({
      map: dustMap(),
      color: 0xffedc4,
      emissive: 0xffce88,
      emissiveIntensity: 0.2,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      forceSinglePass: true,
    }),
  );
  mesh.name = "Heel dust";
  mesh.frustumCulled = false;
  mesh.receiveShadow = true;
  root.add(mesh);
  return (pool) => {
    geo.setDrawRange(0, 6 * pool.count);
    mesh.visible = pool.count > 0;
    if (!mesh.visible) {
      position.array.fill(0);
      color.array.fill(0);
    }
    for (let i = 0; i < pool.count; i++) {
      const p = pool.slots[i];
      const t = p.age / p.life;
      const width = p.radius * (0.34 + 1.15 * t);
      const alpha =
        p.opacity * Math.min(1, t * 5, p.clearance / 0.09) * (1 - t) ** 1.5;
      for (let j = 0; j < 4; j++) {
        const h = (j < 2 ? -1 : 1) * width * 0.42;
        const lateral = (j % 2 ? width : -width) + h * p.shear;
        const x = p.x + p.fz * lateral + p.fx * h * 0.7;
        const z = p.z - p.fx * lateral + p.fz * h * 0.7;
        position.setXYZ(i * 4 + j, x, p.y + h, -z);
        color.setXYZW(i * 4 + j, 1, 1, 1, alpha);
      }
    }
    position.needsUpdate = color.needsUpdate = true;
  };
}

const seed = 0x7ae46c19;
const palette = [0xffedbe, 0xfac984, 0xffdf9a, 0xfff4d7].map(
  (hex) => new T.Color(hex),
);

// Coordinates stay in simulation space until the two render batches are filled.
export function makeSpray(reduced = false) {
  const root = new T.Group();
  const grains = new Pool(reduced ? 64 : 256);
  const drawGrains = grainBatch(root, grains.slots.length);
  const wisps = new Pool(reduced ? 24 : 64);
  const drawWisps = wispBatch(root, wisps.slots.length);
  let state;
  function random() {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4294967296;
  }
  function clear() {
    state = seed;
    wisps.clear();
    drawWisps(wisps);
    grains.clear();
    drawGrains(grains);
  }
  function emit(x, y, z, yaw, speed, kind) {
    const land = kind === "land",
      surf = kind === "surf";
    if (!land && !surf && kind !== "step") return;
    const heading = speed < 0 ? yaw + Math.PI : yaw;
    const fx = Math.sin(heading),
      fz = Math.cos(heading);
    const power = Math.min(1, Math.abs(speed) / (surf ? 14 : 7));
    const n = land ? 22 : surf ? 7 : 12;
    const burst = reduced ? Math.ceil(n / 4) : n;
    // Only the appended suffix needs packing unless a burst recycles live slots.
    const start = grains.count + burst > grains.slots.length ? 0 : grains.count;
    for (let i = 0; i < burst; i++) {
      const p = grains.acquire();
      const side = random() * 2 - 1;
      const back = land
        ? random() * 2 - 0.8
        : surf
          ? random() - 0.65 * power
          : (0.5 + random()) * (0.5 + power * 0.7);
      const lateral = side * (land ? 1.8 : surf ? 1 + power * 1.45 : 0.95);
      const heel = land ? 0 : 0.04 + random() * 0.06;
      p.radius = 0.002 + 0.004 * random() ** 1.5;
      const across = surf ? Math.sign(side) * 0.14 + side * 0.05 : side * 0.06;
      place(p, x, y + p.radius, z, fx, fz, across, heel, surf);
      p.vx = fz * lateral - fx * back;
      p.vz = -fx * lateral - fz * back;
      p.vy =
        0.38 +
        (surf ? 0.46 * power : 0) +
        random() * (land ? 1.8 : surf ? 1.78 : 1.05) * (0.7 + 0.3 * power);
      p.age = 0;
      p.life = 0.76 + 0.36 * random();
      p.angle = random() * Math.PI;
      p.heading = heading;
      p.color = palette[Math.floor(random() * palette.length)];
    }
    const firstSide = random() < 0.5 ? -1 : 1;
    const layers = reduced ? 1 : land ? 5 : surf ? 2 : 3;
    for (let i = 0; i < layers; i++) {
      const p = wisps.acquire();
      const side = i % 2 ? firstSide : -firstSide;
      const heel = land ? 0 : 0.09;
      const lateral =
        side * (0.25 + (surf ? power : 0) + random() * (land ? 1.2 : 0.75));
      const back = land
        ? random() * 1.8 - 0.85
        : surf
          ? random() - 0.6
          : (0.55 + power) * (random() + 0.5);
      p.clearance = 0.045;
      place(
        p,
        x,
        y + p.clearance,
        z,
        fx,
        fz,
        side * (surf ? 0.16 : 0.04),
        heel,
        surf,
      );
      p.vx = fz * lateral - fx * back;
      p.vz = -fx * lateral - fz * back;
      p.vy = 1.08 + (surf ? 0.64 * power : 0) + random() * (land ? 1.15 : 0.6);
      p.age = 0;
      p.life = 0.52 + 0.28 * random();
      p.radius = (0.32 + 0.14 * random()) * (land ? 1.4 : surf ? 1.22 : 1);
      p.opacity = land ? 0.39 : 0.22 + 0.13 * power;
      p.shear = lateral;
      const angle = heading + side * random() * 0.72;
      p.fx = Math.sin(angle);
      p.fz = Math.cos(angle);
    }
    drawWisps(wisps);
    drawGrains(grains, start);
  }
  function advance(dt, height) {
    if (dt <= 0) return;
    if (grains.count) {
      grains.advance(dt, height, moveGrain);
      drawGrains(grains);
    }
    if (wisps.count) {
      wisps.advance(dt, height, moveWisp);
      drawWisps(wisps);
    }
  }
  clear();
  return {
    root,
    emit,
    advance,
    clear,
    get count() {
      return grains.count + wisps.count;
    },
  };
}
