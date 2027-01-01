// Bundle only the allowlisted Blood exports. Other SDK projects in this
// checkout are private by default and must never leak into a Pages build.
import { execFileSync } from "node:child_process";
import { copyFile, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { previews } from "./hub-previews.mjs";

const fromExports = process.argv[2] === "--from-exports";
if (process.argv.length !== (fromExports ? 3 : 2))
  throw Error("Run npm run build or npm run build:exports");
const read = (file) => readFile(file, "utf8");
const { version } = JSON.parse(await read("package.json"));
const catalog = JSON.parse(await read("hub/catalog.json"));
const ids = catalog.map((g) => g.id);
if (
  !ids.length ||
  new Set(ids).size !== ids.length ||
  ids.some((id) => !/^[a-z][a-z0-9_-]*$/.test(id))
)
  throw Error("Invalid or duplicate client ID in hub/catalog.json");
const script = await read("hub/gallery.js");
const marker = "/*ROINA_CATALOG*/[]";
if (script.split(marker).length !== 2)
  throw Error("Expected one catalog marker");
const output = "dist";
await rm(output, { recursive: true, force: true });
await mkdir(output + "/games", { recursive: true });
const files = [];
for (const id of ids) {
  if (!fromExports) {
    execFileSync(
      process.platform === "win32" ? "python" : "python3",
      ["tools/blood.py", "build", id, "html"],
      { stdio: "inherit" },
    );
  }
  const game = await readFile("dist-web/" + id + ".html");
  if (
    !game.includes("wasm.roina_step(") ||
    !game.includes("WebAssembly.compile(") ||
    !game.includes("Blood license") ||
    game.includes("{{WASM}}")
  )
    throw Error("Expected a complete Blood export for " + id);
  const path = "games/" + id + ".html";
  await writeFile(output + "/" + path, game);
  files.push({
    id,
    path,
    sha256: createHash("sha256").update(game).digest("hex"),
  });
}
await previews(ids, output);
await writeFile(
  output + "/gallery.js",
  script.replace(marker, () => JSON.stringify(catalog)),
);
await copyFile("hub/gallery.css", output + "/gallery.css");
await writeFile(
  output + "/manifest.json",
  JSON.stringify({ version, files }, null, 2) + "\n",
);
await writeFile(output + "/.nojekyll", "");
await copyFile("hub/index.html", output + "/index.html");
console.log(
  "Roina",
  version,
  "·",
  ids.length,
  "Blood exports ready in",
  output,
);
