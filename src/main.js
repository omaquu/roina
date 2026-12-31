import "./style.css";
import { CoreEngine } from "./core/CoreEngine.js";
const modules = import.meta.glob("./games/*/index.js", {
  eager: true,
  import: "default",
});
const games = new Map(
  Object.entries(modules).map(([path, C]) => [path.split("/")[2], C]),
);
try {
  if (
    import.meta.env.MODE === "forge" &&
    new URLSearchParams(location.search).get("forge") !== "0"
  ) {
    const { default: ForgeDune } = await import("roina:dune");
    games.set("dune", ForgeDune);
  }
  new CoreEngine(games);
} catch (err) {
  const box = document.querySelector("#error");
  box.hidden = false;
  box.textContent = `ROINA could not start: ${err.message}. This build requires WebGL 2.`;
  throw err;
}
