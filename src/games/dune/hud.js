import { lands, target } from "./sim.js";
import { angle, dist, wrap } from "../expedition/math.js";
import "./dune.css";

const copy = {
  fi: {
    controls: ["Kamera", "Valo", "Pinta", "Jäljet"],
    views: ["Seuraa", "Jäljet", "Hahmo", "Maisema"],
    suns: ["Aamu", "Päivä", "Ilta", "Oma"],
    types: ["Parallaksi", "Normaalit", "Sileä"],
    tracks: ["Pois", "Päällä"],
    tip: [
      "Vaihda kuvakulmaa",
      "Vaihda auringon suuntaa ja varjoja",
      "Vertaa parallaksia, pelkkiä pintanormaaleja ja sileää hiekkaa",
      "Vaihda pehmeän ja kovan maan välillä. Aiemmat jäljet säilyvät.",
    ],
    travel: ["Kulje", "Käänny", "Liuku", "Lennä", "Suuntaa", "Pulssi"],
    glyph: "merkkiä",
    lift: "Nouse",
    gate: "Saavu portille",
    echo: "Portin sävelet",
    order: "Toista järjestys näppäimillä 1–4",
    depth: "Painauma",
    rim: "Reuna",
    settle: "Valuu",
    rest: "Asettunut",
    wait: "Ehjä pinta",
    hard: "Kova maa",
    flow: "Alamäkeen",
    help: "Syvin painauma ja korkein reuna. Viereisiin, alempana oleviin soluihin kulkenut hiekka lasketaan joka siirrolla.",
  },
  en: {
    controls: ["Camera", "Light", "Surface", "Tracks"],
    views: ["Follow", "Tracks", "Explorer", "Vista"],
    suns: ["Dawn", "Noon", "Dusk", "Custom"],
    types: ["Parallax", "Normals", "Smooth"],
    tracks: ["Off", "On"],
    tip: [
      "Cycle camera",
      "Change the sun and cast shadows",
      "Compare parallax with normals only and smooth sand",
      "Switch between soft and firm ground. Tracks are kept.",
    ],
    travel: ["Travel", "Turn", "Surf", "Fly", "Face glyph", "Pulse"],
    glyph: "glyphs",
    lift: "Rise",
    gate: "Reach the gate",
    echo: "The gate song",
    order: "Play in order with keys 1–4",
    depth: "Depth",
    rim: "Rim",
    settle: "Settling",
    rest: "At rest",
    wait: "Undisturbed",
    hard: "Firm ground",
    flow: "Downhill",
    help: "Peak depression and peak rim. Downhill counts sand every time it crosses a cell edge to a lower bed.",
  },
};
const entries = [
  ["C", "view"],
  ["L", "light"],
  ["V", "detail"],
  ["G", "physical"],
];
const put = (node, value) => {
  if (node.textContent !== value) node.textContent = value;
};

// Mount once. Even when the charge or volume changes each tick, the focused
// button, pointer target and accessibility tree must stay in place.
export function fieldGuide(g) {
  const lang =
    g.engine.lab?.view.lang ??
    (g.engine.options.get("lang") === "fi" ? "fi" : "en");
  const t = copy[lang];
  const controls = ["W/S", "A/D", "Shift", "Space", "Q", "E"];
  g.ui(`<div class="duneHud" lang="${lang}">
  <div class="duneCompass"><div class="duneNeedle" aria-hidden="true"><i></i></div><div><b></b><small></small><div class="duneCharge"><i></i></div></div></div>
  <div id="sandTools" role="group" aria-label="${lang === "fi" ? "Hiekan ja valon vertailu" : "Compare surface and lighting"}">${entries.map(([key, tag], n) => `<button data-action="sand-${tag}" title="${t.tip[n]} (${key})"><kbd>${key}</kbd><span>${t.controls[n]}<b></b></span></button>`).join("")}</div>
  <div class="duneGoal"></div>
  <div class="duneControls">${controls.map((key, n) => `<span><kbd>${key}</kbd>${t.travel[n]}</span>`).join("")}</div>
  <div id="sandStats" title="${t.help}"><b></b><div><span>${t.depth}<strong></strong></span><span>${t.rim}<strong></strong></span><span>${t.flow}<strong></strong></span></div></div>
  <div class="duneEcho" hidden><span>${t.echo}</span><b></b>${t.order}<div>${[1, 2, 3, 4].map((n) => `<button data-action="tone${n - 1}">${n}</button>`).join("")}</div></div>
 </div>`);
  const node = (s) => g.hud.querySelector(s);
  // Input consumes the pointer edge before the browser focuses a button.
  // Return focus after a real click so the next gameplay key is not swallowed.
  g.listen(g.hud, "click", (e) => {
    if (e.detail && e.target.closest("button[data-action]"))
      g.engine.canvas.focus({ preventScroll: true });
  });
  const tools = [...g.hud.querySelectorAll("#sandTools button b")];
  const [depth, rim, flow] = g.hud.querySelectorAll("#sandStats strong");
  const status = node("#sandStats b"),
    title = node(".duneCompass b"),
    stats = node(".duneCompass small"),
    needle = node(".duneNeedle i"),
    charge = node(".duneCharge i"),
    goal = node(".duneGoal"),
    echo = node(".duneEcho");
  let next = 0,
    level = -1,
    previousEcho = "";
  return () => {
    const { s, tracks, lens, lightingRig, controls } = g;
    const labels = [
      t.views[lens.index],
      t.suns[g.engine.override ? 3 : lightingRig.index],
      t.types[controls.detail],
      t.tracks[+tracks.enabled],
    ];
    for (let n = 0; n < 4; n++) put(tools[n], labels[n]);
    const a = tracks.surface;
    const state = !tracks.enabled
      ? t.hard
      : !a.marks
        ? t.wait
        : a.active
          ? t.settle
          : t.rest;
    put(status, `${tracks.enabled ? a.backend : "—"} · ${state}`);
    echo.hidden = s.echo < 0;
    if (s.echo >= 0) {
      const code = `${s.level}/${s.echo}`;
      if (code !== previousEcho) {
        node(".duneEcho b").innerHTML = s.song
          .map(
            (n, j) =>
              `<span class="${j < s.echo ? "done" : ""}">${n + 1}</span>`,
          )
          .join("  ·  ");
        previousEcho = code;
      }
    }
    if (s.time < next && level === s.level) return;
    next = s.time + 0.062;
    level = s.level;
    const q = target(s),
      meters = Math.round(dist(s, q));
    const suffix =
      q === s.gate ? ` · ${t.gate}` : q.alt ? ` · ${t.lift} ${q.alt} m` : "";
    needle.style.transform = `rotate(${wrap(angle(s, q) - s.yaw)}rad)`;
    put(title, `${level + 1}/${lands.length}  ${lands[level]}`);
    put(
      stats,
      `${"◆".repeat(s.hp)}   ${s.index}/${s.glyphs.length} ${t.glyph}   ·   ${meters} m`,
    );
    charge.style.transform = `scaleX(${Math.max(0, Math.min(1, s.charge / s.capacity))})`;
    put(
      goal,
      s.notice > 0
        ? s.msg
        : `${Math.abs(s.speed).toFixed(1)} m/s   ·   ${lang === "fi" ? "Huivi" : "Scarf"} ${s.charge.toFixed(1)} s${suffix}`,
    );
    put(depth, tracks.enabled ? `${a.depthMM} mm` : "—");
    put(rim, tracks.enabled ? `${a.rimMM} mm` : "—");
    const liters = tracks.reading().downhillL;
    put(
      flow,
      tracks.enabled
        ? `${liters < 100 ? liters.toFixed(1) : liters.toFixed(0)} L`
        : "—",
    );
  };
}
