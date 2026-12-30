import test from "node:test";
import assert from "node:assert/strict";
import { makeSand, stepSandJS } from "../engine/sand/kernel.js";

function patch(width = 3, height = width) {
  const n = width * height;
  return [
    new Int32Array(n),
    new Int32Array(n),
    new Int32Array(n),
    Int32Array.of(9, 8, 7),
    width,
    25,
    0,
  ];
}

const sum = (values) => values.reduce((a, b) => a + b, 0);

function rejectsUnchanged(step, args, expected) {
  const before = args.slice(0, 4).map((view) => Array.from(view));
  assert.throws(() => step(...args), expected);
  assert.deepEqual(
    args.slice(0, 4).map((view) => Array.from(view)),
    before,
  );
}

function invalidPatches(step) {
  for (const [w, h] of [
    [2, 6],
    [66, 3],
    [6, 2],
    [3, 66],
  ])
    rejectsUnchanged(step, patch(w, h));
  for (const [index, values] of [
    [4, [0, -3, 3.5, "3", NaN, Infinity]],
    [5, [0, 101, -1, 1.5, "25", NaN, Infinity]],
    [6, [-1, 2, true, "0", 0.25, NaN]],
  ]) {
    for (const value of values) {
      const args = patch();
      args[index] = value;
      rejectsUnchanged(step, args);
    }
  }
  for (let i = 0; i < 4; i++) {
    const n = i === 3 ? 3 : 9;
    for (const bad of [
      Array(n).fill(0),
      new Uint32Array(n),
      new Float32Array(n),
      new Int32Array(n - 1),
      new Int32Array(n + 1),
    ]) {
      const args = patch();
      args[i] = bad;
      rejectsUnchanged(step, args);
    }
    const detached = patch();
    detached[i].buffer.transfer();
    assert.throws(() => step(...detached));
    for (let j = i + 1; j < 4; j++) {
      const args = patch();
      const shared = new Int32Array(20);
      args[i] = shared.subarray(1, 10);
      args[j] = shared.subarray(9, j === 3 ? 12 : 18);
      rejectsUnchanged(step, args, /overlap/);
    }
  }
  const ragged = patch();
  ragged[0] = new Int32Array(10);
  ragged[1] = new Int32Array(10);
  ragged[2] = new Int32Array(10);
  rejectsUnchanged(step, ragged);
  for (const [i, limit] of [
    [0, 1000000],
    [1, 120],
    [2, 120],
  ]) {
    for (const sign of [-1, 1]) {
      const args = patch();
      args[2].set([30, -30]);
      args[i][8] = sign * (limit + 1);
      rejectsUnchanged(step, args);
    }
  }
}

test("JS validates every slice and value before any writes", () =>
  invalidPatches(stepSandJS));

test("phase reverses the in-place sweep, horizontal before vertical, no row wrap", () => {
  for (const phase of [0, 1]) {
    const args = patch(4, 3);
    const [, delta, , report] = args;
    delta[0] = 30;
    delta[11] = 30;
    args[6] = phase;
    assert.equal(stepSandJS(...args), 12);
    const forward = [27, 2, 0, 0, 1, 0, 0, 2, 0, 0, 1, 27];
    assert.deepEqual([...delta], phase ? forward.reverse() : forward);
    assert.deepEqual([...report], [0, 6, 0]);
    delta.fill(0);
    delta[3] = 120;
    stepSandJS(...args);
    assert.deepEqual([...delta], [0, 0, 3, 114, 0, 0, 0, 3, 0, 0, 0, 0]);
  }
});

test("an undisturbed steep bed rests; a sub-talus mound moves only down a slope", () => {
  for (const drop of [0, 20, 100]) {
    const args = patch(7, 3);
    const [bed, delta, , report] = args;
    for (let i = 0; i < bed.length; i++) bed[i] = -drop * (i % 7);
    stepSandJS(...args);
    assert.deepEqual([...report], [0, 0, 0]);
    assert.ok(delta.every((v) => v === 0));
    delta[8] = 20;
    let downhill = 0;
    for (let tick = 0; tick < 60; tick++) {
      args[6] = tick % 2;
      stepSandJS(...args);
      assert.equal(report[1], report[2]);
      downhill += report[2];
    }
    assert.equal(sum(delta), 20);
    assert.equal(
      downhill,
      delta.reduce((m, d, i) => m + d * ((i % 7) - 1), 0),
    );
    assert.equal(downhill > 0, drop > 0);
  }
});

test("a 40 mm grid retains a boot depression and raised rim after two seconds", (t) => {
  for (const drop of [0, 12]) {
    const args = patch(33);
    const [bed, delta, brush, report] = args;
    for (let i = 0; i < bed.length; i++) {
      const x = (i % 33) - 16,
        z = Math.floor(i / 33) - 16;
      const radius = Math.hypot(x / 2.25, z / 4.5);
      bed[i] = -drop * x;
      brush[i] =
        radius < 1 ? Math.round(56 - 24 * radius ** 2) : radius < 1.6 ? -36 : 0;
    }
    stepSandJS(...args);
    assert.ok(report[0] > 0);
    brush.fill(0);
    let downhill = 0;
    for (let tick = 1; tick <= 120; tick++) {
      args[6] = tick % 2;
      stepSandJS(...args);
      assert.equal(sum(delta), 0);
      downhill += report[2];
    }
    const depth = -delta[16 * 33 + 16],
      rim = Math.max(...delta);
    t.diagnostic(
      `drop ${drop} mm/cell: depth ${depth} mm, rim ${rim} mm, post-contact downhill ${downhill} mm summed`,
    );
    assert.ok(depth >= 25 && rim >= 8);
    assert.equal(downhill > 0, drop > 0);
    assert.deepEqual([...report], [0, 0, 0]);
  }
});

test("compression apportions the limiting volume in index order, even at boundaries", () => {
  const args = patch();
  const [, delta, brush, report] = args;
  args[5] = 100;
  brush.set([3, -2, 2, 0, -1, 0, 0, 0, 2]);
  assert.equal(stepSandJS(...args), 9);
  assert.deepEqual([...delta], [-1, 2, -1, 0, 1, 0, 0, 0, -1]);
  assert.deepEqual([...report], [3, 0, 0]);
  brush.set([3, -4, 2, 0, -2, 0, 0, 0, 2]);
  stepSandJS(...args);
  assert.deepEqual([...delta], [-3, 4, -2, 0, 3, 0, 0, 0, -2]);
  assert.deepEqual([...report], [4, 0, 0]);
  stepSandJS(...args);
  assert.deepEqual([...report], [0, 0, 0]);
  assert.equal(sum(delta), 0);
});

test("a saturated rim limits the cut, and a one-sided brush transfers nothing", () => {
  const args = patch();
  const [, delta, brush, report] = args;
  args[5] = 100;
  delta.fill(60);
  delta[8] = 119;
  brush[0] = 120;
  brush[8] = -120;
  stepSandJS(...args);
  assert.deepEqual([...report], [1, 0, 0]);
  assert.equal(delta[0], 59);
  assert.equal(delta[8], 120);
  brush[8] = 0;
  stepSandJS(...args);
  assert.deepEqual([...report], [0, 0, 0]);
  assert.equal(delta[0], 59);
});

test("maximum patch uses wide products without losing millimetres", () => {
  const args = patch(65);
  const [, delta, brush, report] = args;
  brush.fill(49, 0, 2112).fill(-48, 2112);
  args[5] = 100;
  assert.equal(stepSandJS(...args), brush.length);
  const volume = 2113n * 48n;
  assert.deepEqual([...report], [Number(volume), 0, 0]);
  for (let i = 0n; i < 2112n; i++)
    assert.equal(
      delta[i],
      Number((i * volume) / 2112n - ((i + 1n) * volume) / 2112n),
    );
  assert.ok(delta.subarray(2112).every((v) => v === 48));
  assert.equal(sum(delta), 0);
});

// Only the instance boundary is synthetic. Growth detaches real WASM buffers.
function stub(t, dispatch) {
  const api = {
    memory: new WebAssembly.Memory({ initial: 1 }),
    __wasm_call_ctors: t.mock.fn(),
    blood_alloc: t.mock.fn(() => 32),
    roina_sand(p, n, q, d, r, b, s, k, width, talus, phase) {
      const view = (ptr, len) => new Int32Array(api.memory.buffer, ptr, len);
      return dispatch(
        view(p, n),
        view(q, d),
        view(r, b),
        view(s, k),
        width,
        talus,
        phase,
      );
    },
  };
  t.mock.method(WebAssembly, "Instance", function () {
    return { exports: api };
  });
  return api;
}

test("host rejects invalid inputs and aliases before dispatch", (t) => {
  const dispatch = t.mock.fn();
  const api = stub(t, dispatch);
  const step = makeSand({});
  invalidPatches(step);
  for (let i = 0; i < 4; i++) {
    const args = patch();
    args[i] = new Int32Array(api.memory.buffer, 32, args[i].length);
    rejectsUnchanged(step, args);
  }
  assert.equal(dispatch.mock.callCount(), 0);
});

test("host reserves one bounded aligned arena and commits only the active views across growth", (t) => {
  let calls = 0;
  const api = stub(t, (...args) => {
    const [bed, delta, brush, report, width, talus, phase] = args;
    const [bytes, alignment] = api.blood_alloc.mock.calls[0].arguments;
    assert.equal(alignment, 16);
    assert.ok(bytes <= 3 * 65 * 65 * 4 + 64);
    const slices = [bed, delta, brush, report].sort(
      (a, b) => a.byteOffset - b.byteOffset,
    );
    let end = 32;
    for (const slice of slices) {
      assert.equal(slice.byteOffset % 16, 0);
      assert.ok(slice.byteOffset >= end);
      end = slice.byteOffset + slice.byteLength;
    }
    assert.ok(end <= 32 + bytes);
    assert.deepEqual([width, talus, phase], calls ? [65, 1, 1] : [3, 25, 0]);
    assert.equal(bed[0], 1000000);
    assert.equal(bed.at(-1), -1000000);
    assert.equal(delta[0], 120);
    assert.equal(delta.at(-1), -120);
    assert.equal(brush[0], 120);
    assert.equal(brush.at(-1), -120);
    const n = stepSandJS(...args);
    if (!calls++) api.memory.grow(1);
    return n;
  });
  const step = makeSand({});
  for (const [w, h, talus, phase] of [
    [3, 5, 25, 0],
    [65, 65, 1, 1],
  ]) {
    const n = w * h;
    const storage = new Int32Array(n * 3 + 5);
    storage[0] = storage[storage.length - 1] = 999;
    const args = [
      storage.subarray(1, n + 1),
      storage.subarray(n + 1, 2 * n + 1),
      storage.subarray(2 * n + 1, 3 * n + 1),
      storage.subarray(3 * n + 1, -1),
      w,
      talus,
      phase,
    ];
    for (const [i, value] of [
      [0, 1000000],
      [1, 120],
      [2, 120],
    ]) {
      args[i][0] = value;
      args[i][n - 1] = -value;
    }
    args[1][1] = -60; // The high corner will shed material into this depression.
    const expected = structuredClone(args);
    stepSandJS(...expected);
    assert.ok(expected[3][2] > 0);
    assert.equal(step(...args), n);
    assert.deepEqual(args, expected);
    assert.equal(storage[0], 999);
    assert.equal(storage.at(-1), 999);
  }
  assert.equal(calls, 2);
  assert.equal(api.__wasm_call_ctors.mock.callCount(), 1);
  assert.equal(api.blood_alloc.mock.callCount(), 1);
});

test("host rejects incomplete exports and bad allocations", (t) => {
  const api = stub(t);
  for (const name of ["roina_sand", "blood_alloc", "memory"]) {
    const keep = api[name];
    delete api[name];
    assert.throws(() => makeSand({}));
    api[name] = keep;
  }
  for (const ptr of [0, 4, 36, 32.5, 65520, -16, 2 ** 32 + 32, NaN, Infinity]) {
    api.blood_alloc = () => ptr;
    assert.throws(() => makeSand({}), /allocation/);
  }
  api.blood_alloc = () => 32;
  api.roina_sand = () => 9;
  assert.throws(() => makeSand({}), /roina_sand/);
});

test("no partial write escapes on a trap, short result, or corrupt candidate", (t) => {
  let corrupt;
  const api = stub(t, (bed, delta, brush, report) => {
    delta.set([-12, 12]);
    report.set([12, 0, 0]);
    return corrupt(bed, delta, brush, report) ?? 9;
  });
  const args = patch();
  args[2].set([12, -12]);
  for (const damage of [
    () => 0,
    () => 8,
    () => 10,
    () => NaN,
    () => 9.5,
    () => "9",
    (bed) => {
      bed[0]++;
    },
    (bed, delta, brush) => {
      brush[8]++;
    },
    (bed, delta) => {
      delta[8]++;
    },
    (bed, delta) => delta.set([-121, 121]),
    (bed, delta) => {
      delta.fill(0);
    },
    (bed, delta) => delta.set([-13, 13]),
    ...[
      [-1, 0, 0],
      [11, 0, 0],
      [13, 0, 0],
      [12, -1, 0],
      [12, 37, 0],
      [12, 1, 2],
      [12, 1, -1],
      [12, 1, 1],
    ].map((values) => (bed, delta, brush, report) => report.set(values)),
  ]) {
    corrupt = damage;
    rejectsUnchanged(makeSand({}), args, /result/);
  }
  corrupt = () => {
    api.memory.grow(1);
    throw new WebAssembly.RuntimeError("trap");
  };
  rejectsUnchanged(makeSand({}), args, WebAssembly.RuntimeError);
});

test("a previous report cannot hide an incomplete write on the next step", (t) => {
  let calls = 0;
  stub(t, (bed, delta, brush, report) => {
    if (!calls++) report.fill(0);
    else report.set([0, 0]);
    return bed.length;
  });
  const step = makeSand({});
  const args = patch();
  step(...args);
  args[3].fill(42);
  rejectsUnchanged(step, args, /result/);
});
