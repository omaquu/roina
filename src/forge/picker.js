import { presets } from "../../engine/anime/recipe.js";
import "./picker.css";

const labels = {
  fi: {
    actor: "Hahmo",
    original: "Kartoittaja",
    load: "Tuo JSON",
    reset: "Palauta",
    invalid:
      "Tarkista Atelier-tiedosto (JSON, versio 1, enintään 8 kt). Hahmo säilyi ennallaan.",
    hint: "Valitse hahmo tai tuo oma Atelierista. Valinta on voimassa tämän pelin ajan.",
  },
  en: {
    actor: "Character",
    original: "Surveyor",
    load: "Import JSON",
    reset: "Restore",
    invalid:
      "Check your Atelier file (JSON, schema 1, up to 8 KiB). Character unchanged.",
    hint: "Pick a character or import one from Atelier. Your choice lasts for this run.",
  },
};

export function mountPicker(game, slot) {
  const compass = game.hud.querySelector(".duneCompass");
  const lang = compass.closest("[lang]").lang;
  const t = labels[lang];
  const trigger = document.createElement("button");
  trigger.id = "forgeOpen";
  trigger.setAttribute("aria-haspopup", "dialog");
  trigger.innerHTML = `<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="10" cy="6" r="3.5"/><path d="M3 18v-1a7 5 0 0 1 14 0v1Z"/></svg><span>${t.actor}</span><span class="forgeName"></span>`;
  compass.append(trigger);

  const panel = document.createElement("section");
  panel.id = "forgePicker";
  panel.lang = lang;
  panel.setAttribute("aria-label", t.actor);
  panel.innerHTML = `
    <div class="forgeHeading"><b></b><small></small></div>
    <div class="forgePresets">${presets.map((p) => `<button style="--dye:${p.accent}">${p.name}</button>`).join("")}</div>
    <div class="forgeFiles">
      <button id="forgeLoad">${t.load}</button>
      <input id="forgeFile" hidden type="file" accept=".json,application/json">
      <button id="forgeReset">${t.reset}</button>
    </div>
    <output role="status"></output>`;
  document.getElementById("resume").before(panel);
  const buttons = [...panel.querySelectorAll(".forgePresets button")];
  const reset = panel.querySelector("#forgeReset");
  const file = panel.querySelector("input");
  const status = panel.querySelector("output");

  function update(choice = -1) {
    const actor = slot.actor;
    const name = actor?.recipe.name ?? t.original;
    trigger.querySelector(".forgeName").textContent = name;
    trigger.title = t.actor + " · " + name;
    trigger.setAttribute("aria-label", trigger.title);
    panel.querySelector("b").textContent = name;
    panel.querySelector("small").textContent = actor
      ? `${Math.round(actor.recipe.height * 100)} cm · ${actor.loft.backend}`
      : "Dune Pilgrimage";
    buttons.forEach((b, i) =>
      b.setAttribute("aria-pressed", String(i === choice)),
    );
    reset.disabled = !actor;
    status.dataset.error = "false";
    status.textContent = t.hint;
  }
  update();
  game.listen(trigger, "click", () => {
    game.engine.pause(true);
    buttons[0].focus();
  });
  buttons.forEach((b, i) =>
    game.listen(b, "click", () => {
      slot.replace(presets[i]);
      update(i);
    }),
  );
  game.listen(reset, "click", () => {
    slot.restore();
    update();
    document.getElementById("resume").focus();
  });
  game.listen(panel.querySelector("#forgeLoad"), "click", () => file.click());
  game.listen(file, "change", async () => {
    const selected = file.files[0];
    if (!selected) return;
    file.value = "";
    try {
      if (await slot.importFile(selected)) update();
    } catch {
      status.dataset.error = "true";
      status.textContent = t.invalid;
    }
  });
  game.cleanup(() => {
    trigger.remove();
    panel.remove();
  });
}
