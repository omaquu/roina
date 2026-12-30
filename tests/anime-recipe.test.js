import assert from "node:assert/strict";
import test from "node:test";
import { presets, recipe } from "../engine/anime/recipe.js";

const aila = {
  name: "Aila",
  schema: 1,
  height: 1.72,
  build: 1,
  head: 1,
  eye: 1,
  cut: 0,
  length: 1,
  coat: 1,
  skin: "#f3b893",
  iris: "#25a9b5",
  hair: "#223055",
  fabric: "#24406b",
  accent: "#f2a742",
};

test("courier presets round-trip as independent schema 1 objects", () => {
  assert.ok(Array.isArray(presets));
  assert.deepEqual(presets[0], aila);
  assert.deepEqual(
    presets.map((p) => p.cut),
    [0, 1, 2],
  );
  for (const key of ["name", "height", "build", "hair", "fabric", "accent"]) {
    assert.equal(new Set(presets.map((p) => p[key])).size, 3, key);
  }
  for (const preset of presets) {
    const copy = recipe(preset);
    assert.notEqual(copy, preset);
    assert.notEqual(copy, recipe(preset));
    assert.deepEqual(copy, preset);
    assert.deepEqual(recipe(JSON.parse(JSON.stringify(copy))), copy);
    assert.deepEqual(Reflect.ownKeys(copy).sort(), Object.keys(aila).sort());
    assert.equal(Object.getPrototypeOf(copy), Object.prototype);
  }
});

test("only complete plain recipes with exactly the schema keys are accepted", () => {
  for (const raw of [
    null,
    undefined,
    "Aila",
    [],
    Object.assign([], aila),
    Object.assign(Object.create(null), aila),
    Object.create(aila),
    Object.assign(Object.create({ extra: true }), aila),
    { ...aila, ["__proto__"]: {} },
    { ...aila, constructor: Object },
    { ...aila, [Symbol("hidden")]: true },
    Object.defineProperty({ ...aila }, "hidden", { value: true }),
  ])
    assert.throws(() => recipe(raw));
  for (const key of Object.keys(aila)) {
    const partial = { ...aila };
    delete partial[key];
    assert.throws(() => recipe(partial), key);
    assert.throws(() => recipe({ ...partial, replacement: aila[key] }), key);
  }
  assert.deepEqual(recipe(Object.freeze({ ...aila })), aila);
});

test("recipe never evaluates incoming accessors", () => {
  let calls = 0;
  for (const field of Object.keys(aila)) {
    const raw = {
      ...aila,
      get [field]() {
        calls++;
        return aila[field];
      },
    };
    assert.throws(() => recipe(raw));
    assert.throws(() =>
      recipe({
        ...aila,
        set [field](value) {
          calls++;
        },
      }),
    );
  }
  assert.equal(calls, 0);
});

test("schema, cuts and proportions enforce inclusive numeric limits without coercion", () => {
  const limits = {
    schema: [1, 1],
    height: [1.52, 1.92],
    build: [0.86, 1.17],
    head: [0.9, 1.08],
    eye: [0.8, 1.2],
    cut: [0, 2],
    length: [0.65, 1.3],
    coat: [0.72, 1.23],
  };
  for (const [key, [min, max]] of Object.entries(limits)) {
    for (const value of [min, max]) {
      assert.equal(recipe({ ...aila, [key]: value })[key], value);
    }
    for (const value of [
      min - 0.001,
      max + 0.001,
      NaN,
      Infinity,
      -Infinity,
      String(min),
      true,
      null,
      [min],
    ]) {
      assert.throws(() => recipe({ ...aila, [key]: value }), key);
    }
  }
  assert.throws(() => recipe({ ...aila, cut: 1.5 }));
});

test("trim names, counting Unicode code points and allowing only letters, numbers, spaces and hyphens", () => {
  for (const name of ["風", "Säde-夜 ２", "𐐀".repeat(36)]) {
    const raw = Object.freeze({ ...aila, name: `  ${name}  ` });
    assert.equal(recipe(raw).name, name);
  }
  for (const name of [
    "",
    "  ",
    "<b>Aila</b>",
    "A_B",
    "A\nB",
    "A\tB",
    "A😀",
    "𐐀".repeat(37),
    null,
    2,
    ["Aila"],
  ]) {
    assert.throws(() => recipe({ ...aila, name }));
  }
});

test("each palette field requires a six-digit hex string with a leading hash", () => {
  for (const key of ["skin", "iris", "hair", "fabric", "accent"]) {
    assert.equal(recipe({ ...aila, [key]: "#A0b9Fa" })[key], "#A0b9Fa");
    for (const value of [
      "#abc",
      "123456",
      "#12345678",
      "#12345z",
      "#123456\n",
      0xabcdef,
      ["#abcdef"],
    ]) {
      assert.throws(() => recipe({ ...aila, [key]: value }), key);
    }
  }
});
