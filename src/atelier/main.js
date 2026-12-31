import "./style.css";
import { bakeFace } from "./bake.js";
import * as T from "three";
import { GLTFExporter } from "three/addons/exporters/GLTFExporter.js";
import { embeddedModule } from "../../engine/blood/embedded.js";
import bytes from "../../engine/anime/anime.wasm?url&inline";
import { createCourier } from "../../engine/anime/index.js";
import { presets, recipe } from "../../engine/anime/recipe.js";
const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const open = params.get("kernel") === "js" ? null : embeddedModule(bytes);
const canvas = $("model");
const renderer = new T.WebGLRenderer({
  canvas,
  antialias: true,
  alpha: true,
  preserveDrawingBuffer: true,
});
renderer.setClearColor(0, 0);
const scene = new T.Scene(),
  camera = new T.PerspectiveCamera(29, 1, 0.025, 50),
  pivot = new T.Group();
const sun = new T.DirectionalLight(0xffeed9, 2.38);
sun.position.set(3.2, 5, 4);
scene.add(sun, new T.HemisphereLight(0xfffaff, 0xc0c6eb, 1.27), pivot);
let actor,
  selected = 0,
  mode = "full",
  pitch = 0,
  zoom = 1,
  spin = false,
  yaw = -0.16,
  pace = 0,
  age = 0,
  last = 0,
  drag = null,
  queued = false,
  paused = matchMedia("(prefers-reduced-motion: reduce)").matches;
const fields = ["height", "build", "head", "eye", "length", "coat"],
  colors = ["skin", "iris", "hair", "fabric", "accent"];
const labels = ["Pituus", "Hartiat", "Pää", "Silmät", "Suortuvat", "Helma"];
const limits = [
  [1.52, 1.92],
  [0.86, 1.17],
  [0.9, 1.08],
  [0.8, 1.2],
  [0.65, 1.3],
  [0.72, 1.23],
];
const idKey = (id) => `edit-${id}`;
function tell(text, error = false) {
  $("message").textContent = text;
  $("message").dataset.error = error;
}
function press(el, on) {
  el.setAttribute("aria-pressed", String(!!on));
}
function group(id, labels, choose) {
  return labels.map((name, i) => {
    const b = document.createElement("button");
    b.textContent = name;
    b.onclick = () => choose(i);
    $(id).append(b);
    return b;
  });
}
function select(id, n) {
  [...$(id).children].forEach((el, i) => press(el, i === n));
}
function apply(raw) {
  const value = recipe(raw);
  const next = createCourier(value, open);
  next.pose(age, pace);
  actor?.dispose();
  actor = next;
  pivot.add(actor.root);
  $("moniker").textContent = value.name;
  $("counts").textContent =
    `${Math.round(actor.triangles).toLocaleString("fi-FI")} kolmiota`;
  $("badge").textContent =
    `${actor.loft.backend} · ${actor.loft.bloodCalls}/${actor.loft.calls} loft`;
  $("badge").dataset.backend = actor.loft.backend;
  $("name").value = value.name;
  for (const key of [...fields, ...colors]) $(idKey(key)).value = value[key];
  for (const field of fields) {
    $("v-" + field).textContent =
      field === "height"
        ? Math.round(value.height * 100) + " cm"
        : Math.round(value[field] * 100) + " %";
  }
  select("cuts", value.cut);
  select("presets", selected);
  canvas.dataset.ready = "true";
}
function choose(i) {
  queued = false;
  selected = i;
  apply(presets[i]);
  tell("Vedä kiertääksesi · Rullaa lähentääksesi");
}
function refresh() {
  if (!queued) return;
  queued = false;
  const edit = { ...actor.recipe };
  for (const key of fields) edit[key] = +$(idKey(key)).value;
  for (const key of colors) edit[key] = $(idKey(key)).value;
  try {
    apply(edit);
  } catch (e) {
    tell(e.message, true);
  }
}
group(
  "presets",
  presets.map((p) => p.name),
  choose,
);
group("cuts", ["Polkka", "Pitkät", "Saparo"], (cut) => {
  refresh();
  apply({ ...actor.recipe, cut });
});
group("poses", ["Lepo", "Kävely", "Juoksu", "Pysäytä"], (i) => {
  paused = i === 3;
  if (!paused) pace = [0, 0.47, 1][i];
  select("poses", i);
});
select("poses", paused ? 3 : 0);
function queue() {
  if (!queued) {
    queued = true;
    requestAnimationFrame(refresh);
  }
}
fields.forEach((key, i) => {
  const label = document.createElement("label");
  label.className = "range";
  label.innerHTML = `<span>${labels[i]}</span><input type="range" id="${idKey(key)}" min="${limits[i][0]}" max="${limits[i][1]}" step="0.01"><span id="v-${key}"></span>`;
  $(i < 4 ? "shape" : "garments").append(label);
  $(idKey(key)).oninput = queue;
});
colors.forEach((key, i) => {
  const label = document.createElement("label");
  label.textContent = ["Iho", "Iiris", "Hius", "Kangas", "Tehoste"][i];
  const inp = document.createElement("input");
  inp.type = "color";
  inp.id = idKey(key);
  inp.oninput = queue;
  label.append(inp);
  $("colors").append(label);
});
$("name").onchange = () => {
  const name = $("name").value;
  try {
    refresh();
    apply({ ...actor.recipe, name });
    tell("Nimi tallennettu hahmoon.");
  } catch {
    $("name").value = actor.recipe.name;
    tell("Anna nimi: kirjaimia, numeroita, välilyönti tai yhdysmerkki.", true);
  }
};
$("reset").onclick = () => choose(selected < 0 ? 0 : selected);
function resize() {
  const w = canvas.clientWidth,
    h = canvas.clientHeight;
  if (!w || !h) return;
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe($("stage"));
resize();
function view(id) {
  mode = id;
  spin = false;
  press($("turn"), false);
  zoom = 1;
  pitch = 0;
  yaw = { full: 0, bust: 0, back: Math.PI, side: Math.PI / 2 }[id];
  for (const k of ["full", "bust", "back", "side"]) press($(k), id === k);
}
for (const k of ["full", "bust", "back", "side"]) $(k).onclick = () => view(k);
$("turn").onclick = () => {
  spin = !spin;
  press($("turn"), spin);
};
canvas.onpointerdown = (e) => {
  drag = { x: e.clientX, y: e.clientY };
  canvas.setPointerCapture(e.pointerId);
  spin = false;
  press($("turn"), false);
};
canvas.onpointermove = (e) => {
  if (!drag) return;
  yaw += (e.clientX - drag.x) * 0.011;
  pitch = T.MathUtils.clamp(pitch + (e.clientY - drag.y) * 0.005, -0.55, 0.55);
  drag.x = e.clientX;
  drag.y = e.clientY;
};
canvas.onlostpointercapture = canvas.onpointerup = () => (drag = null);
canvas.addEventListener(
  "wheel",
  (e) => {
    e.preventDefault();
    zoom = T.MathUtils.clamp(zoom * Math.exp(e.deltaY * 0.001), 0.5, 2.15);
  },
  { passive: false },
);
function draw() {
  const h = actor.recipe.height / 1.72;
  // A fixed full-body distance makes height changes visible. Bust tracks the eyes.
  const close = mode === "bust";
  const d =
    (close ? 1.32 : 4.45) *
    zoom *
    Math.max(1, (close ? 0.98 : 0.56) / camera.aspect);
  const at = close ? 1.51 * h : 0.82;
  camera.position.set(0, at + d * Math.sin(pitch), d * Math.cos(pitch));
  camera.lookAt(0, at, 0);
  pivot.rotation.y = yaw;
  actor.pose(age, pace);
  renderer.render(scene, camera);
}
function frame(ms) {
  const dt = Math.min(0.05, Math.max(0, (ms - last) / 1000));
  last = ms;
  if (!paused) age += dt;
  if (spin) yaw += dt * 0.66;
  draw();
}
function save(blob, ext, stem = actor.recipe.name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${stem}.${ext}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
$("save").onclick = () => {
  refresh();
  save(
    new Blob([JSON.stringify(actor.recipe, null, 2)], {
      type: "application/json",
    }),
    "roina.json",
  );
  tell("Muokattava hahmoresepti tallennettu.");
};
$("open").onclick = () => $("file").click();
$("file").onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    if (file.size > 8192) throw Error("limit");
    const valid = recipe(JSON.parse(await file.text()));
    queued = false;
    apply(valid);
    selected = -1;
    select("presets", -1);
    tell("Hahmo ladattu.");
  } catch {
    tell("Ei kelvollinen Roina-resepti. Aiempi hahmo säilytettiin.", true);
  } finally {
    e.target.value = "";
  }
};
$("png").onclick = () => {
  refresh();
  draw();
  const name = actor.recipe.name;
  canvas.toBlob((blob) => {
    if (blob) save(blob, "png", name);
  }, "image/png");
};
// GLB intentionally represents the selected pose, not the live JS animator.
$("glb").onclick = async () => {
  const button = $("glb");
  button.disabled = true;
  const temps = [];
  try {
    refresh();
    draw();
    const copy = actor.root.clone(true);
    copy.userData.recipe = { ...actor.recipe };
    const head = copy.getObjectByName("Jaw · cheeks · bridge");
    const texture = bakeFace(renderer, head, actor.portrait);
    temps.push(texture);
    // The inflated back-face ink shell would become a black mask in viewers
    // that do not support Three.js BackSide. Preserve the actual painted head.
    copy.getObjectByName("Portrait contour")?.removeFromParent();
    copy.traverse((obj) => {
      if (!obj.isMesh) return;
      const adapt = (m) => {
        const mat = new T.MeshStandardMaterial({
          color: obj === head ? 0xffffff : (m.color ?? 0xffffff),
          map: obj === head ? texture : (m.map ?? null),
          roughness: 0.85,
          opacity: m.opacity,
          transparent: m.transparent,
          side: m.side,
          alphaTest: m.alphaTest,
          vertexColors: m.vertexColors,
        });
        temps.push(mat);
        return mat;
      };
      obj.material = Array.isArray(obj.material)
        ? obj.material.map(adapt)
        : adapt(obj.material);
    });
    const buf = await new GLTFExporter().parseAsync(copy, {
      binary: true,
      onlyVisible: true,
    });
    save(new Blob([buf], { type: "model/gltf-binary" }), "glb", copy.name);
    tell("GLB: staattinen asento, ei animaatiota.");
  } catch (e) {
    console.error(e);
    tell("GLB-vienti epäonnistui. Tallenna JSON-resepti.", true);
  } finally {
    button.disabled = false;
    temps.forEach((m) => m.dispose());
  }
};
try {
  view("full");
  choose(0);
  draw();
  renderer.setAnimationLoop(frame);
} catch (e) {
  tell("Hahmon avaus epäonnistui: " + e.message, true);
  throw e;
}
if (params.has("qa"))
  window.atelier = {
    get actor() {
      return actor;
    },
    get age() {
      return age;
    },
    get camera() {
      return camera;
    },
    apply,
    draw,
    renderer,
  };
