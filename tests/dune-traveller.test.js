import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { makeTraveller } from "../src/games/dune/traveller.js";

const stance = () => ({
  time: 0,
  speed: 0,
  phase: 0,
  grounded: true,
  surfing: false,
  capacity: 4,
  feet: [-1, 1].map((side) => ({
    side,
    x: side * 0.145,
    y: 0,
    z: 0,
    pitch: 0,
    yaw: 0,
    roll: 0,
    planted: true,
  })),
});
const point = (o) => o.getWorldPosition(new T.Vector3());
const near = (a, b, epsilon = 1e-6) =>
  assert.ok(Math.abs(a - b) < epsilon, `${a} vs ${b}`);

test("sole, toe and heel stay on the supplied YXZ contact plane under a moving root", () => {
  const { root, soles, pose } = makeTraveller();
  assert.ok(root.isGroup);
  assert.equal(soles.length, 2);
  const state = stance();
  root.position.set(6, 2, -14);
  root.rotation.y = -0.83;
  for (const foot of state.feet)
    Object.assign(foot, {
      yaw: 0.2 * foot.side,
      pitch: -0.36,
      roll: 0.13,
      y: 0.026 * foot.side,
    });
  pose(state);
  root.updateMatrixWorld(true);
  for (const [i, sole] of soles.entries()) {
    const f = state.feet[i];
    assert.ok(sole.name);
    const at = new T.Matrix4()
      .makeRotationFromEuler(new T.Euler(f.pitch, f.yaw, f.roll, "YXZ"))
      .setPosition(f.x, f.y, f.z)
      .premultiply(root.matrixWorld);
    near(point(sole).distanceTo(new T.Vector3().setFromMatrixPosition(at)), 0);
    const inverse = at.clone().invert();
    const contacts = [];
    sole.traverse((mesh) => {
      if (!mesh.isMesh) return;
      const p = mesh.geometry.attributes.position;
      for (let j = 0; j < p.count; j++) {
        const world = new T.Vector3()
          .fromBufferAttribute(p, j)
          .applyMatrix4(mesh.matrixWorld);
        const local = world.clone().applyMatrix4(inverse);
        assert.ok(local.y >= -1e-6);
        if (local.y < 1e-5) contacts.push({ mesh, j, world, z: local.z });
      }
    });
    const heel = contacts.find((p) => p.z > 0.11),
      toe = contacts.find((p) => p.z < -0.11);
    assert.ok(heel && toe, "actual boot has forefoot and heel support");
    const start = root.position.clone();
    for (let j = 1; j <= 6; j++) {
      const dz = -j * 0.045;
      root.position
        .copy(start)
        .add(new T.Vector3(0, 0, dz).applyQuaternion(root.quaternion));
      f.z = -dz;
      state.phase += 0.18;
      state.speed = 3;
      pose(state);
      root.updateMatrixWorld(true);
      for (const hit of [heel, toe])
        near(
          new T.Vector3()
            .fromBufferAttribute(hit.mesh.geometry.attributes.position, hit.j)
            .applyMatrix4(hit.mesh.matrixWorld)
            .distanceTo(hit.world),
          0,
        );
    }
    f.z = 0;
    root.position.copy(start);
    pose(state);
    root.updateMatrixWorld(true);
  }
});
test("knee bends forward and both bone ends meet on uneven ground", () => {
  const { root, pose, soles } = makeTraveller();
  const state = stance();
  const hips = root.getObjectByName("Pelvis");
  assert.ok(hips);
  pose(state);
  const rest = hips.position.y;
  for (let tick = 0; tick < 120; tick++) {
    const t = (tick * Math.PI) / 60;
    state.phase = t;
    state.speed = 6;
    for (const f of state.feet) {
      f.z = f.side * 0.4 * Math.sin(t);
      f.y = -f.z * 0.23;
      f.pitch = 0.23;
      f.roll = 0.08 * f.side;
    }
    pose(state);
    root.updateMatrixWorld(true);
    for (const [i, name] of ["Left", "Right"].entries()) {
      const thigh = root.getObjectByName(name + " thigh"),
        shin = root.getObjectByName(name + " shin");
      const hip = point(thigh),
        knee = point(shin),
        ankle = soles[i].localToWorld(new T.Vector3(0, 0.1, 0.04));
      near(hip.distanceTo(knee), 0.46);
      near(knee.distanceTo(ankle), 0.455);
      near(thigh.localToWorld(new T.Vector3(0, -0.46, 0)).distanceTo(knee), 0);
      near(shin.localToWorld(new T.Vector3(0, -0.455, 0)).distanceTo(ankle), 0);
      const axis = ankle.clone().sub(hip).normalize();
      const bend = knee.clone().sub(hip).projectOnPlane(axis);
      assert.ok(bend.z < -0.01);
    }
    if (tick === 30) assert.ok(hips.position.y < rest - 0.09);
  }
});
test("adult proportions, visible raised brass volvelle and breathing headwrap", () => {
  const { root, pose } = makeTraveller();
  const state = stance();
  pose(state);
  const bounds = new T.Box3().setFromObject(root, true);
  near(bounds.min.y, 0);
  assert.ok(
    bounds.max.y > 1.83 && bounds.max.y < 1.98,
    `crown ${bounds.max.y}`,
  );
  const dial = root.getObjectByName("Solar volvelle");
  assert.ok(dial.isMesh && dial.material.metalness > 0.5);
  const box = new T.Box3().setFromObject(dial, true);
  assert.ok(
    box.max.z > 0.2 &&
      box.max.x - box.min.x > 0.27 &&
      box.max.y - box.min.y > 0.27,
  );
  const ray = new T.Raycaster(
    new T.Vector3(0, box.getCenter(new T.Vector3()).y, 2),
    new T.Vector3(0, 0, -1),
  );
  assert.ok(ray.intersectObject(dial).length > 0);
  const needle = root.getObjectByName("Alidade");
  const axis = new T.Vector3(0, 0, 1).transformDirection(needle.matrixWorld);
  const origin = point(needle);
  const seat = new T.Raycaster(origin, axis.clone().negate()).intersectObject(
    dial,
  )[0];
  needle.geometry.computeBoundingBox();
  assert.ok(
    seat && seat.distance <= -needle.geometry.boundingBox.min.z,
    "seated brass pivot",
  );
  const head = root.getObjectByName("Head");
  const start = point(head);
  state.time = 0.6;
  pose(state);
  assert.ok(point(head).distanceTo(start) > 0.002);
});
test("contralateral arm drive, tucked surf stance and wide gliding span", () => {
  const { root, pose } = makeTraveller(),
    s = stance();
  const left = root.getObjectByName("Left wrist"),
    right = root.getObjectByName("Right wrist");
  assert.ok(left && right);
  const span = () => point(left).distanceTo(point(right));
  const height = () => point(root.getObjectByName("Pelvis")).y;
  const idle = height();
  assert.ok(span() < 0.87);
  s.speed = 7;
  for (const a of [-1, 1]) {
    s.phase = (a * Math.PI) / 2;
    s.feet[0].z = -a * 0.3;
    s.feet[1].z = a * 0.3;
    pose(s);
    assert.ok((point(left).z - point(right).z) * a > 0.25);
  }
  s.surfing = true;
  pose(s);
  assert.ok(span() > 1.1 && height() < idle - 0.12);
  s.grounded = false;
  pose(s);
  assert.ok(span() > 1.45);
});
// Left boot leads, right boot trails. Both edge across the fall line.
function descent(grade = -0.5) {
  const s = { ...stance(), speed: 19, surfing: true, grade };
  for (const foot of s.feet) {
    foot.x = 0.18 * foot.side;
    foot.z = 0.2 * foot.side;
    foot.y = -grade * foot.z;
    foot.yaw = -0.28;
    foot.pitch = Math.atan(grade * Math.cos(foot.yaw));
    foot.roll = Math.atan(grade * Math.sin(foot.yaw) * Math.cos(foot.pitch));
    foot.planted = false;
  }
  return s;
}
test("carves bank inside either turn, twisting from seated hips without moving the boot frames", () => {
  const { root, pose, soles } = makeTraveller();
  const hips = root.getObjectByName("Pelvis"),
    head = root.getObjectByName("Head");
  const s = descent();
  root.position.set(6, 3, -18);
  root.rotation.y = -1.2;
  const local = (o) => root.worldToLocal(point(o));
  pose(s);
  const straight = local(head),
    facing = hips.rotation.y;
  for (const steer of [1, -1]) {
    pose({ ...s, steer });
    near(root.rotation.y, -1.2);
    assert.ok((local(head).x - straight.x) * steer > 0.24, "inside lean");
    assert.ok(hips.position.x * steer > 0.07, "weight transfer");
    assert.ok((facing - hips.rotation.y) * steer > 0.1, "hip turn");
    for (const [i, name] of ["Left", "Right"].entries()) {
      const f = s.feet[i],
        sole = soles[i];
      near(sole.position.distanceTo(new T.Vector3(f.x, f.y, f.z)), 0);
      near(
        sole.quaternion.angleTo(
          new T.Quaternion().setFromEuler(
            new T.Euler(f.pitch, f.yaw, f.roll, "YXZ"),
          ),
        ),
        0,
      );
      const hip = point(root.getObjectByName(name + " thigh")),
        knee = point(root.getObjectByName(name + " shin")),
        ankle = sole.localToWorld(new T.Vector3(0, 0.1, 0.04));
      near(
        hip.distanceTo(hips.localToWorld(new T.Vector3(f.side * 0.104, 0, 0))),
        0,
      );
      near(hip.distanceTo(knee), 0.46);
      near(knee.distanceTo(ankle), 0.455);
      const bend = knee.sub(hip).projectOnPlane(ankle.sub(hip).normalize());
      assert.ok(
        bend.applyQuaternion(root.quaternion.clone().invert()).z < -0.1,
        "loaded knee points forward",
      );
    }
  }
});
test("speed, falling grade and pressure deepen the tuck independently of the held stride phase", () => {
  const { root, pose } = makeTraveller();
  const s = descent(0);
  const hips = root.getObjectByName("Pelvis"),
    spine = root.getObjectByName("Spine");
  pose({ ...s, speed: 5 });
  const slow = hips.position.y,
    upright = spine.rotation.x;
  pose(s);
  assert.ok(hips.position.y < slow - 0.06 && spine.rotation.x < upright - 0.08);
  const fast = hips.position.y,
    flat = spine.rotation.x;
  pose({ ...s, grade: -0.55 });
  assert.ok(hips.position.y < fast - 0.03 && spine.rotation.x < flat - 0.12);
  const steep = hips.position.y;
  pose({ ...s, grade: -0.55, steer: 1 });
  assert.ok(hips.position.y < steep - 0.035);
  const loaded = hips.position.y;
  pose({ ...s, grade: -0.55, steer: 1, time: 0.3 });
  assert.ok(Math.abs(hips.position.y - loaded) > 0.008, "flex over the sand");
});
test("glide crossfades the body and balancing arms, even on release after surfing ends", () => {
  const { root, pose } = makeTraveller();
  const s = { ...descent(), steer: 1 };
  const joints = ["Head", "Left wrist", "Right wrist", "Right shin"].map(
    (name) => root.getObjectByName(name),
  );
  const silk = root.getObjectByName("Storm mantle"),
    hem = silk.geometry.attributes.position;
  const frame = (state) => {
    pose(state);
    return [
      ...joints.map(point),
      silk.localToWorld(
        new T.Vector3().fromBufferAttribute(hem, hem.count - 1),
      ),
    ];
  };
  const walk = frame({ ...s, surfing: false }),
    carve = frame(s);
  let last = walk;
  for (let j = 0; j <= 32; j++) {
    const next = frame({ ...s, surfing: j < 16, glide: j / 32 });
    next.forEach((v, i) => {
      assert.ok(v.distanceTo(last[i]) < 0.065, joints[i]?.name ?? silk.name);
      if (j === 0 || j === 32) near(v.distanceTo((j ? carve : walk)[i]), 0);
    });
    last = next;
  }
  const left = frame({ ...s, steer: -1 });
  assert.ok(carve[1].y - carve[2].y > 0.36 && left[2].y - left[1].y > 0.36);
  for (const [a, b] of [
    [carve[1], left[2]],
    [carve[2], left[1]],
  ]) {
    near(a.x, -b.x, 0.04);
    near(a.y, b.y, 0.04);
    near(a.z, b.z, 0.04);
  }
});
test("mantle embroidery follows the cloth; wind lifts the hem without hiding the dial or legs", () => {
  const { root, pose } = makeTraveller(),
    s = stance();
  const mesh = root.getObjectByName("Storm mantle");
  assert.ok(mesh?.isMesh);
  const { position, uv } = mesh.geometry.attributes;
  const tex = mesh.material.map;
  assert.ok(tex.isDataTexture && tex.generateMipmaps);
  const pattern = new Set(new Uint32Array(tex.image.data.buffer));
  assert.ok(pattern.size > 64);
  const restUV = uv.array.slice(),
    sample = () => {
      pose(s);
      root.updateMatrixWorld(true);
      const bounds = new T.Box3().setFromObject(mesh, true);
      // Cached bounds may have been populated by an inspector in a prior pose.
      assert.ok(new T.Box3().setFromObject(mesh).containsBox(bounds));
      for (let i = 0; i < position.count; i++) {
        const p = new T.Vector3().fromBufferAttribute(position, i);
        assert.ok(
          p.x < -0.14 || p.y > 0.423,
          `inside dial silhouette: ${p.toArray()}`,
        );
      }
      return bounds;
    };
  const rest = sample();
  s.time = 1;
  const sway = sample();
  assert.ok(rest.min.x < -0.45 && rest.min.y > 0.6);
  assert.ok(rest.min.distanceTo(sway.min) > 0.025);
  s.speed = 14;
  s.grounded = false;
  const glide = sample();
  assert.ok(glide.max.z > rest.max.z + 0.25 && glide.min.y > rest.min.y + 0.3);
  s.capacity = 9;
  assert.ok(sample().max.z > glide.max.z + 0.15);
  assert.deepEqual(restUV, uv.array);
});
test("free silk clears the driving left arm through a full run", () => {
  const { root, pose } = makeTraveller(),
    s = stance();
  s.speed = 7;
  const mesh = root.getObjectByName("Storm mantle"),
    { position, uv } = mesh.geometry.attributes;
  const v = new T.Vector3(),
    w = new T.Vector3();
  for (let tick = 0; tick < 120; tick++) {
    s.time = tick * 0.083;
    s.phase = tick * 0.17;
    s.feet[0].z = -0.4 * Math.sin(s.phase);
    s.feet[1].z = -s.feet[0].z;
    pose(s);
    root.updateMatrixWorld(true);
    const shoulder = point(root.getObjectByName("Left shoulder")),
      elbow = point(root.getObjectByName("Left elbow"));
    const arm = new T.Line3(shoulder, elbow);
    for (let i = 0; i < position.count; i++) {
      if (uv.getY(i) < 0.13) continue;
      v.fromBufferAttribute(position, i).applyMatrix4(mesh.matrixWorld);
      assert.ok(arm.closestPointToPoint(v, true, w).distanceTo(v) > 0.092);
    }
  }
});
function checkFaces(mesh) {
  const { position, normal } = mesh.geometry.attributes,
    idx = mesh.geometry.index.array;
  const a = new T.Vector3(),
    b = new T.Vector3(),
    c = new T.Vector3(),
    n = new T.Vector3();
  for (let k = 0; k < idx.length; k += 3) {
    a.fromBufferAttribute(position, idx[k]);
    b.fromBufferAttribute(position, idx[k + 1]);
    c.fromBufferAttribute(position, idx[k + 2]);
    const face = b.sub(a).cross(c.sub(a));
    assert.ok(face.lengthSq() > 1e-20, mesh.name);
    a.fromBufferAttribute(normal, idx[k])
      .add(n.fromBufferAttribute(normal, idx[k + 1]))
      .add(n.fromBufferAttribute(normal, idx[k + 2]));
    assert.ok(face.dot(a) > 0, `inverted fold: ${mesh.name}`);
  }
}
test("the forked silk streams with speed and stays continuous under hard alternating carves", () => {
  const { root, pose } = makeTraveller(),
    s = descent();
  const silk = root.getObjectByName("Storm mantle"),
    { position, uv } = silk.geometry.attributes;
  const tip = () =>
    new T.Vector3().fromBufferAttribute(position, position.count - 1);
  pose({ ...s, speed: 4 });
  const slow = tip();
  pose(s);
  assert.ok(
    tip().z > slow.z + 0.15 && tip().y > slow.y + 0.16,
    "wind fills the sail",
  );
  const v = new T.Vector3(),
    w = new T.Vector3();
  for (let tick = 0; tick < 120; tick++) {
    const time = tick * 0.082,
      steer = tick % 2 ? 1 : -1;
    const speed = tick < 60 ? 19 : 1;
    pose({ ...s, time, steer, speed });
    root.updateMatrixWorld(true);
    checkFaces(silk);
    const arm = new T.Line3(
      point(root.getObjectByName("Left shoulder")),
      point(root.getObjectByName("Left elbow")),
    );
    const head = point(root.getObjectByName("Head"));
    for (let i = 0; i < position.count; i++) {
      if (uv.getY(i) < 0.13) continue;
      v.fromBufferAttribute(position, i);
      assert.ok(v.x < -0.14 || v.y > 0.423, "dial exposed");
      v.applyMatrix4(silk.matrixWorld);
      assert.ok(arm.closestPointToPoint(v, true, w).distanceTo(v) > 0.1);
      if (uv.getY(i) > 0.95)
        assert.ok(
          v.x < head.x - 0.15 && v.z > head.z + 0.45,
          "distinct hem silhouette",
        );
    }
  }
});
test("finite, non-degenerate indexed batches within budget and repeatable after flight", () => {
  const { root, pose } = makeTraveller(),
    s = stance();
  const snapshot = makeTraveller().root;
  pose({ ...descent(), steer: -1 });
  pose({ ...s, grounded: false, time: 9, capacity: 8, speed: 14 });
  pose(s);
  root.updateMatrixWorld(true);
  snapshot.updateMatrixWorld(true);
  let draws = 0,
    triangles = 0;
  root.traverse((o) => {
    assert.ok(o.matrixWorld.elements.every(Number.isFinite));
    if (!o.isMesh) return;
    const peer = snapshot
      .getObjectsByProperty("name", o.name)
      .find((p) => p.parent.name === o.parent.name);
    assert.deepEqual(o.matrixWorld.elements, peer.matrixWorld.elements);
    const g = o.geometry,
      idx = g.index.array;
    assert.ok(
      o.castShadow && o.receiveShadow && o.material.isMeshStandardMaterial,
    );
    assert.notEqual(o.material, peer.material);
    for (const [name, attr] of Object.entries(g.attributes)) {
      assert.deepEqual(attr.array, peer.geometry.attributes[name].array);
      assert.ok(attr.array.every(Number.isFinite));
    }
    assert.deepEqual(idx, peer.geometry.index.array);
    checkFaces(o);
    draws += Math.max(1, g.groups.length);
    triangles += idx.length / 3;
  });
  assert.ok(
    draws <= 50 && triangles <= 32000,
    `${draws} draws / ${triangles} triangles`,
  );
});
test("storm mantle starts inside the jacket knot at rest and in flight", () => {
  const { root, pose } = makeTraveller(),
    s = stance();
  const mesh = root.getObjectByName("Storm mantle"),
    jacket = root.getObjectByName("Survey jacket, sling and charts");
  const { uv, position } = mesh.geometry.attributes;
  for (const grounded of [true, false]) {
    pose({ ...s, grounded, time: 0.65, speed: grounded ? 0 : 14 });
    root.updateMatrixWorld(true);
    const back = new T.Vector3(0, 0, 1).transformDirection(mesh.matrixWorld);
    for (let i = 0; i < uv.count && uv.getY(i) === 0; i++) {
      const anchor = new T.Vector3()
        .fromBufferAttribute(position, i)
        .applyMatrix4(mesh.matrixWorld);
      const ray = new T.Raycaster(
        anchor.addScaledVector(back, 0.25),
        back.clone().negate(),
      );
      assert.ok(
        ray.intersectObject(jacket)[0]?.distance < 0.25,
        "free edge at pin",
      );
    }
  }
});
