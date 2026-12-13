import { BaseGame } from "../../core/BaseGame.js";
import * as T from "three";
import {
  audio,
  build,
  sync,
  nearest,
  hud,
  modal,
  btn,
  bar,
} from "../midnight/view.js";
import { dist, target } from "../midnight/kernel.js";
import {
  create,
  simulate,
  sectors,
  perks,
  items,
  weight,
  value,
  copies,
  nearby,
  grid,
} from "./sim.js";
export default class extends BaseGame {
  setup() {
    this.s = create();
    build(this, "extraction");
  }
  step(dt, i) {
    simulate(this.s, dt, i);
    audio(this);
  }
  draw() {
    sync(this, "extraction");
    const s = this.s;
    const n = copies(s),
      ready = n >= s.need,
      remaining = s.boxes.filter(
        (a) => !a.seen || a.items.some((i) => i.type === "core"),
      ),
      goal = ready ? s.exit : nearest(s, remaining),
      box = s.boxes[s.open],
      cells = grid(s),
      chosen = s.bag[s.selected];
    let panel =
      s.open === -1
        ? ""
        : modal(`<b style="color:var(--ink)">${box ? "SALVAGE   /   1–3 take" : "FIELD PACK"}　${weight(s)} / ${s.limit} KG</b><br>${
            box
              ? box.items
                  .slice(0, 3)
                  .map((a, j) => {
                    const [name, w, h, kg, v] = items[a.type];
                    return btn(
                      "loot" + (j + 1),
                      `${j + 1} ${name} · ${kg ? kg + "kg / " + v : "use"}`,
                    );
                  })
                  .join("") || "Empty"
              : ""
          }
 <div style="margin:10px auto;display:grid;grid-template-columns:repeat(6,1fr);gap:3px;max-width:320px">${cells
   .map((id) => {
     const it = s.bag.find((a) => a.id === id);
     return `<div style="line-height:2.4;background:${id === chosen?.id ? "#93612c" : id ? "#275052" : "#24303b"}">${it ? items[it.type][0][0] + id : "·"}</div>`;
   })
   .join(
     "",
   )}</div>${chosen ? items[chosen.type][0] + " selected　Q cycle · X discard" : "Pack empty"}<br>${box?.items.length > 3 ? "Z more cargo · " : ""}E or I close　•　Raid stays live`);
    const timer = `${Math.floor(s.clock / 60)}:${String(Math.floor(s.clock % 60)).padStart(2, "0")}`;
    hud(this, {
      title: "ZERO HOUR　 /　" + timer,
      sectors,
      perks,
      task: `Recover relays　 ${n} / ${s.need}`,
      sub: ready
        ? "Stay inside the green ring for 6s"
        : "Search the gold cases · E open",
      goal,
      caption: ready ? "Extraction" : "Case",
      points: [
        ...remaining.map((a) => [a]),
        [s.exit, "#6beec1"],
        ...s.actors.filter((a) => a.memory > 0).map((a) => [a, "#ff7359"]),
      ],
      stats: `${s.bleed ? "🩸 BLEEDING • H　" : ""}MED ${s.kits}　 SHIELD ${Math.ceil(s.armor)}　 ${weight(s)}kg / ${value(s)} ¢　${s.reload > 0 ? "SYNC…" : s.ammo + " / 14"}`,
      prompt: s.hold
        ? "EVAC　" + bar(s.hold, 6)
        : nearby(s) >= 0 && !panel
          ? "E　SEARCH CASE"
          : "",
      hint: "Click / Space pulse · RMB zoom · R sync · E loot · I pack · H medkit",
      panel,
    });
  }
}
