import { sand } from "../../games/dune/sim.js";
import { track as snow } from "../../games/nordic/sim.js";

export const motion = {
  dune: {
    feature: { fi: "Maaston korkeuskenttä", en: "Terrain height field" },
    how: {
      fi: "Pidä W pohjassa ja nouse 2,5 m dyynin rinnettä lentämättä.",
      en: "Hold W to climb 2.5 m up the dune without flying.",
    },
    proves: {
      fi: "Jalat pysyvät hiekan pinnalla joka askeleella, vaikka rinne loivenee.",
      en: "Your feet stay on the sand at every step as the slope levels out.",
    },
    metric: { fi: "Nousu maata pitkin", en: "Grounded climb" },
    demo: [{ ticks: 150, keys: ["KeyW"] }],
    track(initial) {
      let low = initial.y,
        level = initial.level;
      return (s) => {
        // The sim snaps y exactly to the sampled surface on contact.
        const floor = sand(s.x, s.z, s.level);
        if (s.level !== level || s.y !== floor || s.vy !== 0) low = null;
        else low = Math.min(low ?? floor, floor);
        level = s.level;
        const rise = low === null ? 0 : floor - low;
        return {
          value: `${(Math.floor(rise * 100) / 100).toFixed(2)} / 2.5 m`,
          progress: Math.min(1, rise / 2.5),
          passed: rise >= 2.5,
        };
      };
    },
  },
  skybound: {
    feature: { fi: "Kaksoishyppy", en: "Double jump" },
    how: {
      fi: "Paina välilyöntiä maassa ja uudestaan ilmassa. Laskeudu tasolle.",
      en: "Tap Space on the ground, tap again in midair, then land on a platform.",
    },
    proves: {
      fi: "Toinen painallus kuluttaa ainoan ilmahypyn. Kun jalat osuvat tasolle, saat ilmahypyn takaisin.",
      en: "The second press spends your one midair jump. Landing on a platform gives it back.",
    },
    metric: { fi: "Hypyn vaiheet", en: "Jump stages" },
    demo: [
      { ticks: 14, keys: ["Space"] },
      { ticks: 12 },
      { ticks: 15, keys: ["Space"] },
      { ticks: 79 },
    ],
    track(initial) {
      let stage = 0,
        grounded = initial.on >= 0,
        air = initial.air;
      return (s, input) => {
        const contact = s.on >= 0 && s.vy === 0;
        const jump = input.tap("Space") && s.on < 0 && s.vy > 0;
        if (input.tap("KeyR")) stage = 0;
        // The previous tick proved contact with the air jump still spent.
        // Recovery can immediately launch a buffered ground jump, too.
        else if (
          stage === 2 &&
          grounded &&
          air === 0 &&
          s.air === 1 &&
          (contact || s.vy > 0)
        )
          stage = 3;
        else if (grounded && jump && s.air === 1) stage = 1;
        else if (stage === 1 && jump && air === 1 && s.air === 0) stage = 2;
        else if ((contact && stage === 1) || (stage === 2 && s.air !== 0))
          stage = 0;
        grounded = contact;
        air = s.air;
        return {
          value: `${stage} / 3`,
          progress: stage / 3,
          passed: stage === 3,
        };
      };
    },
  },
  nordic: {
    feature: { fi: "Ponnistus ja lentokaari", en: "Takeoff and flight arc" },
    how: {
      fi: "Paina välilyöntiä alussa ja SPACE NOW -kehotteesta. Odota alastuloa.",
      en: "Tap Space to start, then again at SPACE NOW. Wait for touchdown.",
    },
    proves: {
      fi: "Ponnistus nostaa sinut nokkaa ylemmäs. Hypyn pituus kirjataan, kun sukset osuvat lumeen.",
      en: "Takeoff lifts you above the lip. The jump distance is recorded when your skis touch the snow.",
    },
    metric: { fi: "Etäisyys nokasta", en: "Distance from lip" },
    demo: [
      { ticks: 5, keys: ["Space"] },
      { ticks: 503 },
      { ticks: 6, keys: ["Space"] },
      { ticks: 350 },
    ],
    track(initial) {
      let startX = initial.x,
        rose = false,
        descended = false;
      return (s) => {
        // Even a missed takeoff produces a score. Require the arc on this attempt.
        if (s.mode === "ready") {
          startX = s.x;
          rose = descended = false;
        }
        if (s.mode === "fly" && s.clearance > 0) {
          if (s.jump >= 0 && s.vy > 0 && s.y > 0) rose = true;
          if (rose && s.vy < 0 && s.y < 0) descended = true;
        }
        const scored = s.mode === "score";
        const passed =
          scored &&
          descended &&
          s.y === snow(s.x, s.k) &&
          s.distance === Math.round(s.x * 2) / 2;
        let progress = 0;
        if (s.mode === "run") progress = 0.3 * (1 - s.x / startX);
        if (s.mode === "fly" && rose)
          progress = 0.4 + 0.5 * Math.min(1, s.x / s.k);
        return {
          value: `${(scored ? s.distance : s.x).toFixed(1)} m`,
          progress: passed ? 1 : progress,
          passed,
        };
      };
    },
  },
};
