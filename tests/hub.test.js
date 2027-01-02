import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";

const read = (path) => readFileSync(path, "utf8");
const catalog = JSON.parse(read("hub/catalog.json"));

test("hub maps every build to its real module list on both platforms", () => {
  // Only the portable job builds the complete gallery.
  // Both Vulkan packages build the same smaller set of examples.
  const workflow = read(".github/workflows/blood.yml");
  const commands = workflow.split("\n  portable:\n")[1];
  const vk = workflow.split("\n  vulkan:\n")[1].split("\n  portable:\n")[0];
  const selected = vk.match(/for game in (.+?); do/)[1].split(" ");
  const shipped = vk.match(/tar -C dist-native -czf roina-vulkan-linux-x64.tar.gz (.+)/)[1];
  assert.ok(selected.every((id) => catalog.some((game) => game.id === id)));
  assert.deepEqual(shipped.split(" "), selected.map((id) => id + "-vulkan"));
  const winVulkan = read("native/windows.ps1")
    .match(/\$games = ('.*')/)[1]
    .replaceAll("'", "")
    .split(", ");
  assert.deepEqual(winVulkan, selected);
  const winJob = workflow.split("\n  vulkan-windows:\n")[1].split("\n  multiplayer:\n")[0];
  assert.match(winJob, /windows.ps1 -Game all -Target vulkan/);
  assert.match(winJob, /qa-blood-vulkan.py --smoke/);
  assert.match(winJob, /name: roina-vulkan-windows-x64/);
  const targets = commands.match(/for game in (.+?); do/)[1].split(" ");
  const linux = commands
    .match(/tar -C dist-native -czf roina-linux-x64.tar.gz (.+)/)[1]
    .split(" ");
  const windows = read("native/windows.ps1")
    .match(/'all'\s+\{ (.+?) \}/)[1]
    .replaceAll("'", "")
    .split(", ");
  const ids = catalog.map((g) => g.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const list of [targets, linux, windows])
    assert.deepEqual([...list].sort(), [...ids].sort());
  const modules = JSON.parse(
    execFileSync(
      process.platform === "win32" ? "python" : "python3",
      [
        "-c",
        'import sys,json; sys.path.insert(0,"tools"); import blood; print(json.dumps({k:blood.source_set(k)[0]["modules"] for k in sys.argv[1:]}))',
        ...ids,
      ],
      { encoding: "utf8" },
    ),
  );
  for (const game of catalog) {
    assert.match(game.id, /^[a-z][a-z0-9_-]*$/);
    for (const key of [
      "title",
      "category",
      "fi",
      "en",
      "controlsFi",
      "controlsEn",
    ]) {
      assert.ok(game[key]?.trim(), game.id + " missing " + key);
    }
    assert.deepEqual(game.modules, modules[game.id], game.id);
    if (game.parent)
      assert.ok(
        catalog.some((c) => c.id === game.parent && !c.parent),
        game.id,
      );
  }
});

test("production gallery has no runtime framework or external scripts", () => {
  const pkg = JSON.parse(read("package.json"));
  assert.deepEqual(pkg.dependencies ?? {}, {});
  assert.ok(
    !JSON.parse(read("package-lock.json")).packages["node_modules/three"],
  );
  const source = read("hub/index.html") + read("hub/gallery.js");
  assert.doesNotMatch(
    source,
    /\bTHREE\.|<script\b[^>]+src=["'](?:https?:)?\/\//i,
  );
  assert.ok(source.includes(pkg.version));
  for (const asset of ["gallery.css", "gallery.js"])
    assert.ok(read("hub/index.html").includes(asset + "?v=" + pkg.version));
});

test("agents can discover every launch target and valid starter by source and module", () => {
  const run = (...args) =>
    JSON.parse(
      execFileSync(
        process.platform === "win32" ? "python" : "python3",
        ["roina", "examples", ...args],
        { encoding: "utf8" },
      ),
    ).examples;
  const list = run();
  assert.deepEqual(
    list.map((g) => g.id),
    catalog.map((g) => g.id),
  );
  for (const g of list) {
    assert.ok([1, 2].includes(g.game_api));
    assert.deepEqual(g.test, ["test", g.id]);
    assert.deepEqual(g.build, ["build", g.id, "both"]);
    assert.ok(read(g.source + "/game.json").length > 0);
    if (g.template) assert.equal(g.template, g.id);
  }
  assert.equal(run("ocean")[0].template, "sund");
  assert.ok(run("hiek").some((g) => g.template === "sand"));
  assert.ok(run("worldsave").some((g) => g.id === "frontier-partition"));
  assert.ok(run("AUDIO").some((g) => g.template === "echo"));
  assert.equal(run("not-a-real-sample").length, 0);
});
