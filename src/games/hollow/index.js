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
import { create, simulate, sectors, perks, rules, ready, near } from "./sim.js";
export default class extends BaseGame {
  setup() {
    this.s = create();
    build(this, "hollow");
  }
  step(dt, i) {
    simulate(this.s, dt, i);
    audio(this);
  }
  draw() {
    sync(this, "hollow");
    const s = this.s;
    const tapes = s.nodes.filter((a) => a.type === "tape"),
      left = s.nodes.filter((a) => a.type !== "cell" && !a.taken),
      a = near(s),
      goal = nearest(s, left) || s.exit,
      close = dist(s.p, s.exit) < 2.5;
    let strip = tapes.map((a) => (a.taken ? a.digit : "_")).join("  ·  ");
    hud(this, {
      title: "THE HOLLOW SIGNAL",
      sectors,
      perks,
      task: `${s.key ? "◆" : "◇"} Brass key　 /　Tapes ${strip}`,
      sub: ready(s)
        ? "Reach the red decoder • E"
        : s.noise > 8
          ? "Noise spike • it can hear you"
          : "Find the tapes and ward key",
      goal,
      caption: goal.type || "Decoder",
      points: [
        ...left.map((a) => [a]),
        ...s.nodes
          .filter((a) => a.type === "cell" && !a.taken)
          .map((a) => [a, "#6beec1"]),
        [s.exit, "#6beec1"],
      ],
      stats: `LIGHT ${s.light ? "ON" : "OFF"}　 ${Math.ceil(s.charge)}%　 DECOYS ${s.decoys}　 NOISE ${bar(s.noise, 24)}`,
      prompt: a
        ? "E　TAKE " + a.type.toUpperCase()
        : close
          ? "E　DECODER"
          : s.whisper > 0.61
            ? "IT IS CLOSE"
            : "",
      hint: "F light · C creep · Q lure ahead · E interact · 1–3 tones",
      extra: `<div style="position:absolute;right:3%;top:12%;color:var(--ink)">PLAY ▶　SP<br>VHS / 97</div>`,
      panel: s.panel
        ? modal(
            `<b>WARD FREQUENCY</b><br>Tape signals　${strip}<br>${rules[s.rule]}<br>${[1, 2, 3].map((n) => btn("tone" + n, n)).join("")}<br>${s.entered} / ${s.code.length}　 E leave`,
          )
        : "",
    });
  }
}
