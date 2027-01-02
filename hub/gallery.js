// The packager embeds the manifest here. The gallery can then run from file:.
const catalog = /*ROINA_CATALOG*/[];
const labels = {
  fi: {
    skip: "Siirry testipeleihin", make: "Tee oma peli", language: "Switch to English",
    launch: "Käynnistä testi", library: "Moottorin testit",
    search: "Hae peliä tai moduulia", group: "Valitse aihe", clear: "Näytä kaikki",
    empty: "Näillä hakuehdoilla ei löytynyt pelejä.", results: "Pelejä haun jälkeen",
    previous: "Edellinen nosto", next: "Seuraava nosto", feature: "Esittelyssä",
    controls: "Ohjaus", compare: "Ohjaus ja vertailut", variants: "Vertailuversiot", modules: "Moduulit",
    common: "P tauottaa ja R aloittaa alusta. Puhelimessa samat painikkeet löytyvät pelin alta.", top: "Takaisin ylös",
    about: "Kaikki testipelit on kirjoitettu Bloodilla. Pelaa kosketusnäytöllä, näppäimistöllä tai peliohjaimella.",
    all: "Kaikki", physics: "Fysiikka", world: "Maailmat", npc: "Hahmot", network: "Verkkopelit",
    graphics: "Grafiikka", audio: "Ääni",
  },
  en: {
    skip: "Skip to games", make: "Build a game", language: "Vaihda suomeksi",
    launch: "Play demo", library: "Engine demos",
    search: "Search games or modules", group: "Choose a topic", clear: "Show all",
    empty: "No games match this search.", results: "Matching games",
    previous: "Previous feature", next: "Next feature", feature: "Featured",
    controls: "Controls", compare: "Controls and comparisons", variants: "Comparisons", modules: "Modules",
    common: "P pauses and R restarts. On touchscreens use the buttons below the game.", top: "Back to top",
    about: "All demos are written in Blood. Play with touch, keyboard or gamepad.",
    all: "All", physics: "Physics", world: "Worlds", npc: "Characters", network: "Multiplayer",
    graphics: "Graphics", audio: "Audio",
  },
};

const $ = (id) => document.getElementById(id);
const query = new URLSearchParams(location.search);
const games = catalog.filter((game) => !game.parent);
const featured = ["valley", "arcana", "sund", "patrol", "probe"]
  .map((id) => games.find((game) => game.id === id)).filter(Boolean);
if (!featured.length && games.length) featured.push(games[0]);
const categories = ["all", "physics", "world", "npc", "network", "graphics", "audio"]
  .filter((id) => id === "all" || games.some((g) => g.category === id));
let lang = query.get("lang") === "en" ? "en" : "fi";
let category = categories.includes(query.get("category")) ? query.get("category") : "all";
let slide = Math.max(0, featured.findIndex((g) => g.id === query.get("show")));
$("search").value = (query.get("q") || "").slice(0, 80);

function remember() {
  const url = new URL(location.href);
  for (const [key, value] of Object.entries({
    lang: lang === "en" && lang, category: category !== "all" && category,
    q: $("search").value, show: slide && featured[slide].id,
  })) {
    if (value) url.searchParams.set(key, value);
    else url.searchParams.delete(key);
  }
  // Some browsers restrict changing file: URLs. Filtering still works.
  try { history.replaceState(null, "", url); } catch {}
}

function displaySlide(index) {
  if (!featured.length) {
    $("feature").hidden = true;
    return;
  }
  slide = (index + featured.length) % featured.length;
  const game = featured[slide];
  $("feature").dataset.id = game.id;
  $("focus-label").textContent = labels[lang].feature;
  $("focus-index").textContent = labels[lang][game.category];
  $("headline").textContent = game.title;
  $("description").textContent = game[lang];
  $("scene").src = "images/" + game.id + ".webp";
  $("launch").href = "games/" + game.id + ".html";
  $("launch").setAttribute("aria-label", labels[lang].launch + " · " + game.title);
  Array.from($("markers").children).forEach((el, i) => el.setAttribute("aria-pressed", i === slide));
}

function switchSlide(index) {
  displaySlide(index);
  remember();
}

function element(type, copy) {
  const el = document.createElement(type);
  el.textContent = copy;
  return el;
}

function card(game, versions, showOptions) {
  const item = $("card").content.firstElementChild.cloneNode(true);
  item.dataset.id = game.id;
  item.dataset.category = game.category;
  item.querySelector(".open").href = "games/" + game.id + ".html";
  item.querySelector("img").src = "images/" + game.id + ".webp";
  item.querySelector("h3").textContent = game.title;
  item.querySelector("p").textContent = game[lang];
  item.querySelector("summary span").textContent = labels[lang][versions.length ? "compare" : "controls"];
  const commands = item.querySelector(".commands");
  const controls = lang === "fi" ? "controlsFi" : "controlsEn";
  commands.append(element("p", game[controls] + (game.category === "network" ? "" : " " + labels[lang].common)));
  commands.append(element("h4", labels[lang].modules), element("p", game.modules.join(", ")));
  if (versions.length) {
    commands.append(element("h4", labels[lang].variants));
    for (const variant of versions) {
      const a = element("a", variant.title + " ↗");
      a.href = "games/" + variant.id + ".html";
      commands.append(a, element("p", variant[lang]));
      if (variant[controls] !== game[controls]) commands.append(element("p", variant[controls]));
      if (variant.modules.join() !== game.modules.join()) {
        commands.append(element("p", labels[lang].modules + " · " + variant.modules.join(", ")));
      }
    }
  }
  item.querySelector("details").open = showOptions;
  return item;
}

function renderGames() {
  const term = $("search").value.trim().toLowerCase();
  const matches = (game) =>
    [game.id, game.title, game.category, labels.fi[game.category], labels.en[game.category], game.fi, game.en, ...game.modules]
      .some((value) => value.toLowerCase().includes(term));
  const results = [];
  for (const game of games) {
    if (category !== "all" && category !== game.category) continue;
    const versions = catalog.filter((other) => other.parent === game.id);
    const versionMatch = term && versions.some(matches);
    if (!matches(game) && !versionMatch) continue;
    results.push(card(game, versions, !!versionMatch));
  }
  $("gallery").replaceChildren(...results);
  $("count").textContent = results.length;
  $("announce").textContent = labels[lang].results + " " + results.length;
  $("empty").hidden = results.length > 0;
  for (const button of $("filters").children) {
    button.setAttribute("aria-pressed", category === button.dataset.category);
  }
}

function localize() {
  const t = labels[lang];
  document.documentElement.lang = lang;
  for (const node of document.querySelectorAll("[data-text]")) {
    node.textContent = t[node.dataset.text];
  }
  $("search").placeholder = t.search;
  $("search").setAttribute("aria-label", t.search);
  $("language").setAttribute("aria-label", t.language);
  $("language").querySelector("span").textContent = lang === "fi" ? "EN" : "FI";
  $("prev").setAttribute("aria-label", t.previous);
  $("next").setAttribute("aria-label", t.next);
  $("filters").setAttribute("aria-label", t.group);
  for (const b of $("filters").children) b.textContent = t[b.dataset.category];
  displaySlide(slide);
  renderGames();
}

for (const [index, game] of featured.entries()) {
  const button = document.createElement("button");
  button.setAttribute("aria-label", game.title);
  button.onclick = () => switchSlide(index);
  $("markers").append(button);
}
for (const id of categories) {
  const button = document.createElement("button");
  button.dataset.category = id;
  button.onclick = () => {
    category = id;
    renderGames();
    remember();
  };
  $("filters").append(button);
}

$("prev").onclick = () => switchSlide(slide - 1);
$("next").onclick = () => switchSlide(slide + 1);
$("language").onclick = () => {
  lang = lang === "fi" ? "en" : "fi";
  localize();
  remember();
};
$("search").oninput = () => {
  renderGames();
  remember();
};
$("clear").onclick = () => {
  $("search").value = "";
  category = "all";
  renderGames();
  remember();
  $("search").focus();
};
document.addEventListener("keydown", (event) => {
  if (event.key === "/" && !event.ctrlKey && !event.metaKey && !event.altKey && event.target !== $("search")) {
    event.preventDefault();
    $("search").focus();
  }
});
localize();
