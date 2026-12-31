import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";
import { verifyCourierPin } from "./tools/forge-pin.mjs";
import { readFileSync } from "node:fs";
// The downloadable HTML travels on its own, so keep dependency notices inside it.
const notices = [
  "three",
  "@fontsource/barlow-condensed",
  "@fontsource/ibm-plex-mono",
]
  .map((pkg) =>
    readFileSync(
      new URL(`./node_modules/${pkg}/LICENSE`, import.meta.url),
      "utf8",
    ),
  )
  .concat(
    readFileSync(
      new URL("./engine/voxel/LICENSE-Blood", import.meta.url),
      "utf8",
    ),
  )
  .join("\n\n");
const licensePlugin = {
  name: "roina-notices",
  transformIndexHtml(html) {
    return html.replace(
      "</body>",
      `<script type="text/plain" id="third-party-notices">${notices}</script></body>`,
    );
  },
};
export default defineConfig(({ mode }) => {
  if (mode === "forge" || mode === "atelier") verifyCourierPin();
  return {
    base: "./",
    plugins: [licensePlugin, viteSingleFile()],
    build: {
      target: "es2022",
      assetsInlineLimit: 10000000,
      ...(mode === "atelier"
        ? { rollupOptions: { input: "atelier.html" } }
        : {}),
    },
  };
});
