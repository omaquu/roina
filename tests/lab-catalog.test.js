import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, existsSync } from "node:fs";
import { Tape } from "../engine/lab/session.js";
import { trials } from "../src/lab/specs.js";
test("all 20 real game adapters have distinct measured examples and instructions in both languages", () => {
  const ids = readdirSync("src/games")
    .filter((id) => existsSync(`src/games/${id}/index.js`))
    .sort();
  assert.equal(ids.length, 20);
  assert.deepEqual(Object.keys(trials).sort(), ids);
  for (const lang of ["fi", "en"]) {
    const features = new Set();
    for (const id of ids) {
      const spec = trials[id];
      assert.equal(typeof spec.track, "function");
      features.add(spec.feature[lang]);
      for (const [key, max] of Object.entries({
        feature: 26,
        how: 74,
        proves: 115,
        metric: 24,
      })) {
        const text = spec[key][lang];
        assert.ok(text?.trim() && text.length <= max, `${id} ${key}: ${text}`);
      }
      assert.ok(new Tape(spec.demo).length <= 900);
      assert.ok(spec.demo.some((p) => p.action || p.keys?.length));
    }
    assert.equal(features.size, ids.length);
  }
});
