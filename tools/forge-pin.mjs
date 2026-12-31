import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

// The host approves one release independently of the removable module.
// Importing this helper in the stock Vite config never opens module files.
const approved = {
  forge: 1,
  id: "roina.courier",
  version: "1.0.0",
  entry: "./index.js",
  schema: 1,
  three: "0.187.0",
  blood: "0.0.28",
  abi: 1,
  wasm: "./anime.wasm",
  sha256: "a3c4cc0bd38ce1d74a4e82fba207e1eee65a6bdb5a017c32d0c6ca1b65f8fbed",
};

export function verifyCourierPin(read = readFileSync) {
  const root = new URL("../", import.meta.url);
  const dir = new URL("engine/anime/", root);
  const pin = JSON.parse(read(new URL("forge.json", dir)));
  assert.deepEqual(pin, approved, "Unapproved courier Forge manifest");

  const project = JSON.parse(read(new URL("package.json", root)));
  const three = JSON.parse(
    read(new URL("node_modules/three/package.json", root)),
  );
  assert.equal(project.dependencies.three, pin.three, "Three dependency pin");
  assert.equal(three.version, pin.three, "Installed Three version");

  const build = JSON.parse(read(new URL("build.json", dir)));
  assert.equal(build.blood, pin.blood, "Blood compiler version");
  assert.equal(build.abi, pin.abi, "Blood loft ABI");
  assert.equal(build.sha256["anime.wasm"], pin.sha256, "Blood build digest");
  const bytes = read(new URL(pin.wasm, dir));
  assert.equal(
    createHash("sha256").update(bytes).digest("hex"),
    pin.sha256,
    "Courier WASM digest",
  );
  return pin;
}
