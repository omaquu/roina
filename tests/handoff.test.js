import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";

test("remote handoff has a concrete next task, evidence and a fallback", () => {
  assert.ok(existsSync("HANDOFF.md"), "Missing HANDOFF.md");
  const handoff = readFileSync("HANDOFF.md", "utf8");
  for (const field of [
    "Next task",
    "Acceptance",
    "Verified",
    "Limitations",
    "Rollback",
    "History",
  ])
    assert.ok(handoff.includes("## " + field), field);
  assert.match(handoff, /## Next task: R-\d+ /);
});

test("relative links in the SDK and agent guides resolve from the checkout", () => {
  const broken = [];
  const docs = readdirSync("docs")
    .filter((name) => name.endsWith(".md"))
    .map((name) => "docs/" + name);
  for (const doc of ["README.md", "AGENTS.md", "HANDOFF.md", ...docs]) {
    const source = readFileSync(doc, "utf8");
    const base = new URL("../" + doc, import.meta.url);
    for (const [, path] of source.matchAll(/\]\(([^)#?\s]+)/g)) {
      const url = new URL(path, base);
      if (url.protocol === "file:" && !existsSync(url))
        broken.push(doc + " → " + path);
    }
  }
  assert.deepEqual(broken, []);
});
test("engine changes include a handoff update in this push or PR", (t) => {
  const base = process.env.ROINA_BASE;
  if (!base) {
    t.diagnostic(
      "Set ROINA_BASE to compare with a base commit; automatic in branch CI.",
    );
    return;
  }
  assert.match(base, /^[0-9a-f]{40}$/);
  const files = execFileSync("git", ["diff", "--name-only", base, "HEAD"], {
    encoding: "utf8",
  }).split(/\r?\n/);
  if (files.some((f) => f && !f.endsWith(".md")))
    assert.ok(
      files.includes("HANDOFF.md"),
      "Update HANDOFF.md with this work and the next task",
    );
});

for (const [module, stem, entries] of [
  ["anime", "anime", { loft: 6 }],
  ["descent", "descent", { descent: 4 }],
  ["pacing", "pacing", { pacing: 4 }],
  ["sand", "sand", { sand: 11, sole: 7 }],
  ["sight", "sight", { sight: 8 }],
  ["voxel", "faces", { faces: 4 }],
]) {
  test(
    module + " source, WASM and exports match the portable Blood ABI",
    () => {
      const root = "engine/" + module + "/";
      const lock = JSON.parse(readFileSync(root + "build.json", "utf8"));
      assert.equal(lock.abi, 1);
      assert.equal(lock.blood, "0.0.28");
      for (const file of ["package.blood", stem + ".blood", stem + ".wasm"]) {
        const data = readFileSync(root + file);
        assert.equal(
          createHash("sha256").update(data).digest("hex"),
          lock.sha256[file],
          root + file,
        );
      }
      const wasm = new WebAssembly.Module(readFileSync(root + stem + ".wasm"));
      assert.deepEqual(WebAssembly.Module.imports(wasm), []);
      const api = new WebAssembly.Instance(wasm).exports;
      for (const [name, arity] of Object.entries(entries)) {
        const entry = api["roina_" + name];
        assert.equal(typeof entry, "function", name);
        assert.equal(entry.length, arity, name);
      }
    },
  );
}
