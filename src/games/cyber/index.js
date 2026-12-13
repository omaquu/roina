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
import { create, simulate, sectors, perks } from "./sim.js";
export default class extends BaseGame {
  setup() {
    this.s = create();
    build(this, "cyber");
  }
  step(dt, i) {
    simulate(this.s, dt, i);
    audio(this);
  }
  draw() {
    sync(this, "cyber");
    const s = this.s;
    const next = nearest(s, s.actors),
      hit = target(s),
      left = s.actors.length;
    hud(this, {
      title: "CYBER BREACH",
      sectors,
      perks,
      task: `Relay ${s.wave} / 4　•　${left ? left + " sentinels" : "Link exposed"}`,
      sub: left ? "Purge the sentinels" : "Reach the open gate and press E",
      goal: next || s.goal,
      caption: left ? "Signal" : "Gate",
      points: [...s.actors.map((a) => [a, "#ff7359"]), [s.goal]],
      stats: `${s.points} PTS　 Q JAM ${s.emp ? Math.ceil(s.emp) + "s" : "READY"}　 ${s.reload > 0 ? "SYNC…" : s.ammo + " / 18"}`,
      prompt:
        !left && dist(s.p, s.goal) < 3
          ? "E　BREACH"
          : hit
            ? `${hit.type.toUpperCase()}　${bar(hit.hp, hit.max)}　${hit.state}`
            : "",
      hint: "Click / Space pulse · F + fire chain · RMB zoom · R sync · Q jam · E link",
    });
  }
}
