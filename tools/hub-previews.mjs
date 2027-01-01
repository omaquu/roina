// Take real frames from the shipped WebAssembly programs. This module runs
// in the build only. A fixed sequence of RAF times freezes a repeatable view.
import { chromium } from "playwright";
import { mkdir } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import sharp from "sharp";

export async function previews(ids, root) {
  await mkdir(root + "/images", { recursive: true });
  const browser = await chromium.launch({
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    for (const id of ids) {
      const file = pathToFileURL(root + "/games/" + id + ".html").href;
      const page = await browser.newPage({
        offline: true,
        viewport: { width: 1280, height: 720 },
      });
      const errors = [];
      page.setDefaultTimeout(90000);
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("request", (r) => {
        if (!r.url().startsWith(file) && !/^(data:|blob:)/.test(r.url()))
          errors.push(r.url());
      });
      await page.addInitScript(() => {
        window.requestAnimationFrame = (fn) => {
          window.advanceFrame = fn;
          return 1;
        };
      });
      await page.goto(file + "?qa");
      await page.waitForFunction(
        () => document.body.dataset.state !== "loading",
        null,
        { polling: 50 },
      );
      const result = await page.evaluate(async () => {
        for (const t of [0, 100, 200, 300, 400, 500]) {
          if (document.body.dataset.state !== "running" || !window.roina) break;
          window.advanceFrame(t);
          await new Promise((resolve) => setTimeout(resolve, 20));
        }
        return [
          document.body.dataset.state,
          window.roina?.frames,
          document.querySelector("#status").textContent,
        ];
      });
      if (result[0] !== "running" || result[1] !== 6 || errors.length)
        throw new Error(
          id + " did not render offline " + JSON.stringify({ result, errors }),
        );
      const png = await page.screenshot();
      await page.close();
      const { channels } = await sharp(png).stats();
      if (channels.slice(0, 3).every((c) => c.stdev < 3))
        throw new Error(id + " is blank");
      await sharp(png)
        .webp({ quality: 87 })
        .toFile(root + "/images/" + id + ".webp");
      console.log("Captured", id);
    }
  } finally {
    await browser.close();
  }
}
