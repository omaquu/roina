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
  near,
  remain,
  prints,
  names,
} from "./sim.js";
export default class extends BaseGame {
  setup() {
    this.s = create();
    build(this, this.s.mode);
  }
  step(dt, i) {
    simulate(this.s, dt, i);
    audio(this);
  }
  draw() {
    sync(this, this.s.mode);
    const s = this.s;
    const west = s.mode === "dust",
      active = remain(s),
      trails = prints(s),
      a = near(s),
      marked = active.filter((q) => q.tracked),
      hit = target(s, active),
      goal =
        nearest(
          s,
          active.filter((a) => a.sleep),
        ) ||
        nearest(s, marked) ||
        nearest(s, trails) ||
        s.camp;
    const duel = west
      ? nearest(
          s,
          active.filter((q) => q.wind > 0),
        )
      : null;
    const caption =
      goal === s.camp
        ? "Camp"
        : goal.sleep
          ? "Claim"
          : west
            ? names[goal.id]
            : goal.tracked
              ? goal.type === "rex"
                ? "T-Rex"
                : "Raptor"
              : "Prints";
    hud(this, {
      title: west ? "OUTLAW DUST" : "DINO FRONTIER",
      sectors,
      perks,
      task: `${west ? "Bounties" : "Field tags"}　${s.actors.length - active.length} / ${s.actors.length}`,
      sub: !active.length
        ? "Return to camp • E"
        : west
          ? duel
            ? `${names[duel.id]} • ${duel.wind < 0.75 ? "DRAW NOW • Q + pulse" : "Get ready…"}`
            : "Q slows time • pulse until they yield"
          : marked.length
            ? "Sleep pulse the tracked animal • E tag"
            : "Scan and inspect gold footprints • E",
      goal,
      caption,
      points: [
        ...trails.map((q) => [q]),
        ...marked.map((q) => [q, "#ff7359"]),
        ...[s.camp, ...s.stock.filter((q) => !q.taken)].map((q) => [
          q,
          "#6beec1",
        ]),
      ],
      stats: `${s.slow ? "DEAD EYE" : west ? (s.ride ? "MOUNTED" : "FOCUS") : "TRACKER"}　${bar(s.focus)}　${s.reload > 0 ? "SYNC…" : s.ammo + " / " + (west ? 6 : 9)}`,
      prompt: a
        ? a.sleep
          ? `E　${west ? "CLAIM" : "TAG"} · ${Math.ceil(a.sleep)}s`
          : a.id != null
            ? "E　READ TRACKS"
            : "E　SUPPLIES"
        : !active.length && dist(s.p, s.camp) < 4
          ? "E　TURN IN"
          : hit
            ? hit.tracked
              ? `${west ? names[hit.id] : hit.type} ${bar(hit.hp, hit.max)}`
              : "Untracked"
            : s.scan
              ? "TRAIL SCAN　" + Math.ceil(s.scan)
              : "",
      hint: `Click / Space pulse · RMB zoom · R sync · E interact · ${west ? "H horse · Hold Q Dead Eye" : "Q scan"} · V switch`,
      extra: `<div style="position:absolute;right:2%;top:12%">${btn("mode", west ? "V　Dino Frontier" : "V　Outlaw Dust")}</div>`,
    });
  }
}
