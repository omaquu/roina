import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { verifyCourierPin } from "../tools/forge-pin.mjs";

// Inject altered inputs without writing into a concurrent build.
function check(changes) {
  return verifyCourierPin((url) => {
    const bytes = readFileSync(url);
    const change = changes[url.pathname.split("/").at(-1)];
    if (!change) return bytes;
    if (url.pathname.endsWith(".wasm")) return change(bytes);
    return JSON.stringify(change(JSON.parse(bytes)));
  });
}

test("Forge accepts the installed courier and the reviewed Blood kernel", () => {
  const pin = verifyCourierPin();
  assert.equal(pin.id, "roina.courier");
  assert.equal(pin.version, "1.0.0");
  assert.equal(pin.schema, 1);
});

test("Forge rejects incompatible host or module versions before bundling", () => {
  for (const patch of [
    { version: "1.0.1" },
    { schema: 2 },
    { abi: 2 },
    { entry: "./other.js" },
    { three: "^0.187.0" },
    { blood: "0.0.29" },
  ]) {
    assert.throws(
      () => check({ "forge.json": (pin) => ({ ...pin, ...patch }) }),
      /Forge manifest/,
    );
  }
  assert.throws(
    () => check({ "package.json": (pkg) => ({ ...pkg, version: "0.188.0" }) }),
    /Three/,
  );
  assert.throws(
    () => check({ "build.json": (build) => ({ ...build, abi: 2 }) }),
    /Blood/,
  );
});

test("Forge refuses changed WASM even if both module manifests agree", () => {
  const changed = Buffer.from("different kernel");
  const sha256 = createHash("sha256").update(changed).digest("hex");
  const swap = { "anime.wasm": () => changed };
  assert.throws(() => check(swap), /WASM/);
  assert.throws(
    () =>
      check({
        ...swap,
        "forge.json": (pin) => ({ ...pin, sha256 }),
        "build.json": (build) => ({
          ...build,
          sha256: { ...build.sha256, "anime.wasm": sha256 },
        }),
      }),
    /Forge manifest/,
  );
});
