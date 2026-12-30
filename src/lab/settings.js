import { readOptions, changeOptions } from "../../engine/lab/options.js";

const el = (id) => document.getElementById(id);
const standard = readOptions(new URLSearchParams());
const copy = {
  fi: {
    engineLabel: "Testiasetukset",
    scope:
      "Asetukset koskevat seuraavia kokeita tässä välilehdessä. Sivun lataaminen uudelleen palauttaa alkuperäiset asetukset.",
    kernelCaption: "Laskenta",
    workerCaption: "Maaston työsäikeet",
    workerAuto: "Automaattinen (1–4)",
    workerOff: "0 · Pääsäie (JS)",
    refillCaption: "Uusi työ heti vastauksen jälkeen (kokeilu)",
    profileCaption: "Mittaa ruutuvälit",
    scopeHint:
      "Laskentatapa vaikuttaa Ironin näkyvyyskarttaan, BlockCraftin etäpalojen pintoihin ja kaikkien testien ruutuvälien analyysiin. Säieasetukset koskevat vain BlockCraftia. Piirto on aina WebGL 2.",
    defaults: "Oletukset",
    applySettings: "Ota käyttöön",
  },
  en: {
    engineLabel: "Test settings",
    scope:
      "Applies to subsequent tests in this tab. Reload the page to restore the initial settings.",
    kernelCaption: "Compute path",
    workerCaption: "Terrain workers",
    workerAuto: "Automatic (1–4)",
    workerOff: "0 · Main thread (JS)",
    refillCaption: "Refill on reply (experimental)",
    profileCaption: "Measure frame intervals",
    scopeHint:
      "Compute affects Iron’s visibility grid, distant BlockCraft face masks and frame analysis in all tests. Worker options only affect BlockCraft. Rendering stays on WebGL 2.",
    defaults: "Defaults",
    applySettings: "Apply settings",
  },
};

// Keep edits in the dialog until Apply. Neither a URL rewrite nor a process-wide
// flag can change a running game or the settings in a completed result.
export class Settings {
  constructor(engine, lang) {
    this.engine = engine;
    const dialog = el("settings"),
      jobs = el("workers");
    for (let n = 1; n <= 8; n++) jobs.add(new Option(String(n), String(n)));
    this.labels(lang);
    el("tune").hidden = false;
    engine.on(el("tune"), "click", () => {
      this.populate(readOptions(engine.options));
      dialog.showModal();
      dialog.scrollTop = 0;
    });
    engine.on(jobs, "change", () => this.sync());
    engine.on(el("defaults"), "click", () => this.populate(standard));
    engine.on(el("closeSettings"), "click", () => dialog.close());
    engine.on(dialog, "close", () => engine.input.reset());
    engine.on(el("applySettings"), "click", () => {
      engine.options = changeOptions(engine.options, {
        kernel: el("kernelChoice").value,
        jobs: jobs.value,
        refill: el("refill").checked,
        profile: el("profile").checked,
      });
      this.indicate();
      dialog.close();
    });
  }
  labels(lang) {
    const strings = copy[lang];
    for (const [id, label] of Object.entries(strings))
      el(id).textContent = label;
    el("tune").title = strings.engineLabel;
    el("tune").setAttribute("aria-label", strings.engineLabel);
    el("tune").setAttribute("aria-haspopup", "dialog");
    el("closeSettings").setAttribute(
      "aria-label",
      lang === "fi" ? "Sulje" : "Close",
    );
    this.indicate();
  }
  indicate() {
    const conf = readOptions(this.engine.options);
    el("tune").classList.toggle(
      "changed",
      Object.keys(standard).some((k) => conf[k] !== standard[k]),
    );
  }
  populate(conf) {
    el("kernelChoice").value = conf.kernel;
    el("workers").value = conf.jobs;
    el("profile").checked = conf.profile;
    el("refill").checked = conf.refill;
    this.sync();
  }
  sync() {
    const off = el("workers").value === "0";
    el("refill").disabled = off;
    if (off) el("refill").checked = false;
  }
}
