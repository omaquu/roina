export const presets = [
  {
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
  },
  {
    name: "Otso",
    schema: 1,
    height: 1.86,
    build: 1.13,
    head: 0.96,
    eye: 0.88,
    cut: 1,
    length: 0.75,
    coat: 0.85,
    skin: "#ac674c",
    iris: "#cc883e",
    hair: "#332338",
    fabric: "#24605d",
    accent: "#f39b76",
  },
  {
    name: "Säde",
    schema: 1,
    height: 1.64,
    build: 0.93,
    head: 0.98,
    eye: 1.05,
    cut: 2,
    length: 1.21,
    coat: 1.14,
    skin: "#ecaa81",
    iris: "#548365",
    hair: "#98432d",
    fabric: "#643452",
    accent: "#9ae0ca",
  },
];

const limits = {
  height: [1.52, 1.92],
  build: [0.86, 1.17],
  head: [0.9, 1.08],
  eye: [0.8, 1.2],
  cut: [0, 2],
  length: [0.65, 1.3],
  coat: [0.72, 1.23],
};
const colors = ["skin", "iris", "hair", "fabric", "accent"];
const fields = ["name", "schema", ...Object.keys(limits), ...colors];

export function recipe(raw) {
  if (
    raw === null ||
    typeof raw !== "object" ||
    Array.isArray(raw) ||
    Object.getPrototypeOf(raw) !== Object.prototype ||
    Reflect.ownKeys(raw).length !== fields.length
  ) {
    throw new TypeError("Expected a complete courier recipe");
  }

  // Copy only known own data properties, without invoking input getters.
  const result = Object.fromEntries(
    fields.map((key) => {
      const descriptor = Object.getOwnPropertyDescriptor(raw, key);
      if (!descriptor?.enumerable || !Object.hasOwn(descriptor, "value")) {
        throw new TypeError(`Expected recipe data field: ${key}`);
      }
      return [key, descriptor.value];
    }),
  );
  if (result.schema !== 1) throw new TypeError("Expected courier schema 1");
  if (typeof result.name !== "string")
    throw new TypeError("Expected a courier name");
  result.name = result.name.trim();
  if (!/^[\p{L}\p{N} -]{1,36}$/u.test(result.name)) {
    throw new TypeError("Invalid courier name");
  }
  if (!Number.isInteger(result.cut))
    throw new TypeError("Expected integer cut");
  for (const [key, [min, max]] of Object.entries(limits)) {
    const value = result[key];
    if (!Number.isFinite(value) || value < min || value > max) {
      throw new RangeError(`Expected ${key} between ${min} and ${max}`);
    }
  }
  for (const key of colors) {
    if (
      typeof result[key] !== "string" ||
      !/^#[0-9a-f]{6}$/i.test(result[key])
    ) {
      throw new TypeError(`Expected #RRGGBB for ${key}`);
    }
  }
  return result;
}
