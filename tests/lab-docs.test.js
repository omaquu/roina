import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { trials } from "../src/lab/specs.js";

// Keep the remote instructions bound to the features a player actually sees.
test("the English guide covers every playable test exactly once by URL id and focus", () => {
  const doc = readFileSync("docs/LAB.md", "utf8");
  const table = Array.from(
    doc.matchAll(/^\| (.+?) · `([a-z]+)` \| (.+?) \| (.+?) \| (.+?) \|$/gm),
  );
  assert.deepEqual(table.map((r) => r[2]).sort(), Object.keys(trials).sort());
  for (const [, title, id, feature, how, evidence] of table) {
    assert.equal(feature, trials[id].feature.en, id);
    assert.ok(title.trim() && how.trim() && evidence.trim(), id);
  }
  for (const path of [
    "docs/LAB.md",
    "engine/lab/README.md",
    "engine/pacing/README.md",
  ])
    assert.doesNotMatch(readFileSync(path, "utf8"), /[\u200B-\u200F\uFEFF]/u);
});
