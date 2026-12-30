import test from "node:test";
import assert from "node:assert/strict";
import { BufferGeometry, Vector3 } from "three";
import { createLoft } from "../engine/anime/loft.js";

const rows = [
  [-1, 2, 1],
  [0, 1, 0.5, 0.25, -0.5],
  [2, 0.5, 0.25, 0.25],
];
const point = (attribute, i) => new Vector3().fromBufferAttribute(attribute, i);

test("loft keeps measured open rings with a smooth split UV seam at the back", () => {
  const loft = createLoft();
  const g = loft(rows);
  assert.ok(g instanceof BufferGeometry);
  const { position, normal, uv } = g.attributes;
  assert.equal(position.count, 3 * 41);
  assert.equal(g.index.count, 2 * 40 * 6);
  assert.deepEqual(point(position, 0).toArray(), [0, -1, -1]);
  assert.deepEqual(point(position, 41 + 20).toArray(), [0.25, 0, 0]);
  assert.deepEqual(point(position, 82 + 30).toArray(), [0.75, 2, 0]);
  for (let i = 0; i < position.count; i += 41) {
    assert.deepEqual(point(position, i), point(position, i + 40));
    assert.deepEqual(point(normal, i), point(normal, i + 40));
    assert.equal(uv.getX(i), 0);
    assert.equal(uv.getX(i + 20), 0.5);
    assert.equal(uv.getX(i + 40), 1);
    assert.equal(uv.getY(i), Math.fround((position.getY(i) + 1) / 3));
  }
  assert.equal(loft.backend, "JS");
  assert.equal(loft.calls, 1);
  assert.equal(loft.bloodCalls, 0);
});

test("loft triangles and unit normals face outwards on a tapered ellipse", () => {
  const g = createLoft()(
    [
      [0, 2, 1],
      [1, 1, 0.5],
    ],
    11,
  );
  const { position, normal } = g.attributes;
  for (let i = 0; i < position.count; i++) {
    const n = point(normal, i);
    assert.ok(Math.abs(n.length() - 1) < 1e-6);
    assert.ok(n.y > 0);
    assert.ok(n.dot(point(position, i).setY(0)) > 0);
  }
  for (let i = 0; i < g.index.count; i += 3) {
    const [a, b, c] = Array.from(g.index.array.subarray(i, i + 3), (v) =>
      point(position, v),
    );
    const face = b.sub(a).cross(c.sub(a));
    assert.ok(face.dot(a.setY(0)) > 0);
  }
});

test("loft rejects invalid inputs before counting a call and accepts inclusive limits", () => {
  const loft = createLoft();
  for (const segments of [7, 129, 8.5, NaN, "40"])
    assert.throws(() => loft(rows, segments));
  for (const bad of [
    null,
    [],
    [rows[0]],
    Array(129).fill(rows[0]),
    rows.toReversed(),
    [rows[0], rows[0]],
  ])
    assert.throws(() => loft(bad));
  for (const row of [
    [0, 1],
    [0, 1, 1, 0, 0, 0],
    [NaN, 1, 1],
    [11, 1, 1],
    [0, 0, 1],
    [0, 1, -1],
    [0, 3.1, 1],
    [0, 1, 3.1],
    [0, 1, 1, Infinity],
    [0, 1, 1, -11],
    [0, 1, 1, 0, 11],
    [0, 1, 1, "1"],
    [0, NaN, 1],
  ])
    assert.throws(() => loft([rows[0], row]));
  assert.equal(loft.calls, 0);
  const maximal = Array.from({ length: 128 }, (_, i) => [
    (20 * i) / 127 - 10,
    3,
    3,
    10,
    -10,
  ]);
  assert.equal(loft(maximal, 128).attributes.position.count, 128 * 129);
});

test("valid tiny rings keep unit normals when the cross product underflows", () => {
  const tiny = 1e-200;
  const g = createLoft()(
    [
      [0, tiny, tiny],
      [tiny, tiny, tiny],
    ],
    8,
  );
  const { normal } = g.attributes;
  for (let i = 0; i < normal.count; i++)
    assert.ok(Math.abs(point(normal, i).length() - 1) < 1e-6);
});

test("failed open retires the backend and returns independent JS geometries", () => {
  let attempts = 0;
  const loft = createLoft(() => {
    attempts++;
    throw new Error("unavailable");
  });
  const expected = createLoft()(rows, 8);
  const first = loft(rows, 8);
  const second = loft(rows, 8);
  assert.equal(attempts, 1);
  assert.equal(loft.backend, "JS fallback");
  assert.equal(loft.calls, 2);
  assert.equal(loft.bloodCalls, 0);
  for (const name of ["position", "normal", "uv"]) {
    assert.deepEqual(
      first.attributes[name].array,
      expected.attributes[name].array,
    );
    assert.notEqual(
      first.attributes[name].array.buffer,
      second.attributes[name].array.buffer,
    );
  }
  assert.deepEqual(first.index.array, expected.index.array);
});
