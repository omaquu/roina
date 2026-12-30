import test from "node:test";
import assert from "node:assert/strict";
import { readOptions, changeOptions } from "../engine/lab/options.js";

test("safe default keeps the experimental scheduler off and supports every legal worker setting", () => {
  const defaults = {
    kernel: "blood",
    jobs: "auto",
    refill: false,
    profile: true,
  };
  for (const source of [
    "",
    "jobs=10&kernel=gpu&refill=yes",
    "jobs=-1",
    "jobs=1.5",
    "jobs=00",
    "jobs= 1",
  ])
    assert.deepEqual(readOptions(new URLSearchParams(source)), defaults);
  for (let n = 0; n <= 8; n++)
    assert.equal(readOptions(new URLSearchParams(`jobs=${n}`)).jobs, String(n));
  assert.deepEqual(
    readOptions(new URLSearchParams("jobs=4&refill=1&kernel=js&profile=0")),
    { kernel: "js", jobs: "4", refill: true, profile: false },
  );
});
test("changes are local to the next session and preserve unrelated url controls", () => {
  const original = new URLSearchParams("game=iron&qa&lang=en&jobs=1&jobs=4");
  const config = { kernel: "js", jobs: "0", refill: true, profile: false };
  const next = changeOptions(original, config);
  assert.deepEqual(readOptions(next), { ...config, refill: false });
  assert.equal(next.get("lang"), "en");
  assert.ok(next.has("qa"));
  assert.equal(next.get("game"), "iron");
  assert.deepEqual(original.getAll("jobs"), ["1", "4"]);
  assert.equal(original.get("kernel"), null);
  const reset = changeOptions(next, readOptions(new URLSearchParams()));
  assert.equal(reset.toString(), "game=iron&qa=&lang=en");
  assert.deepEqual(readOptions(next), { ...config, refill: false });
  for (const bad of [
    { kernel: "bad" },
    { jobs: "12" },
    { profile: "1" },
    { refill: 1 },
  ])
    assert.throws(() => changeOptions(next, { ...config, ...bad }));
});
