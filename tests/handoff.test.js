import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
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
  for (const doc of [
    "README.md",
    "HANDOFF.md",
    "AGENTS.md",
    "docs/GEN2.md",
    "docs/STREAMING.md",
    "docs/REFILL.md",
    "docs/LAB.md",
    "docs/DUNE.md",
    "docs/ATELIER.md",
    "docs/FORGE.md",
    "engine/sand/README.md",
    "engine/descent/README.md",
    "engine/lab/README.md",
    "engine/pacing/README.md",
    "engine/sight/README.md",
    "tools/stream/README.md",
  ]) {
    const src = readFileSync(doc, "utf8");
    for (const [, link] of src.matchAll(/\]\(([^)#]+)\)/g))
      if (!link.includes("://"))
        assert.ok(
          existsSync(new URL("../" + doc + "/../" + link, import.meta.url)),
          link,
        );
  }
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
test("shipped Blood binary and source match recorded inputs", () => {
  const lock = JSON.parse(readFileSync("engine/voxel/build.json", "utf8"));
  for (const file of ["package.blood", "faces.blood", "faces.wasm"]) {
    const actual = createHash("sha256")
      .update(readFileSync("engine/voxel/" + file))
      .digest("hex");
    assert.equal(actual, lock.sha256[file], file);
  }
});
