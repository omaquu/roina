import { track as snow } from "../../games/nordic/sim.js";

export const motion = {
  dune: {
    feature: {
      fi: "Hiekkaliuku ja jäljet",
      en: "Sand sliding and tracks",
    },
    how: {
      fi: "Pidä W pohjassa, kunnes näet SHIFT. Liu’u sitten Shift pohjassa 70 m.",
      en: "Hold W until SHIFT appears, then hold Shift to slide 70 m downhill.",
    },
    proves: {
      fi: "Hiekka valuu askelten alta. Alamäki kiihdyttää liukua ja saappaat jättävät kaksi uraa. C: jäljet, L: valo.",
      en: "Sand settles underfoot. Sliding downhill builds speed and cuts twin grooves. C: tracks, L: light, V: parallax.",
    },
    metric: { fi: "Jälki · liuku · huippu", en: "Print · slide · peak" },
    // Same buttons as manual play. Walk slowly in close view, compare the
    // surface under high sun, then return to dawn and bank down the slip face.
    demo: [
      { ticks: 24 },
      { ticks: 60, keys: ["KeyW", "KeyX"] },
      { ticks: 55, keys: ["KeyW", "KeyX", "KeyC"] },
      { ticks: 46, keys: ["KeyL"] },
      { ticks: 27, keys: ["KeyV"] },
      { ticks: 22 },
      { ticks: 23, keys: ["KeyV"] },
      { ticks: 12 },
      { ticks: 24, keys: ["KeyV"] },
      { ticks: 47, keys: ["KeyC", "KeyL", "KeyW"] },
      { ticks: 4, keys: ["KeyW"] },
      { ticks: 40, keys: ["KeyC", "KeyL", "KeyW"] },
      { ticks: 4, keys: ["KeyW"] },
      { ticks: 45, keys: ["KeyC", "KeyW"] },
      { ticks: 107, keys: ["ShiftLeft"] },
      { ticks: 12, keys: ["ShiftLeft", "KeyD"] },
      { ticks: 39, keys: ["ShiftLeft"] },
      { ticks: 12, keys: ["ShiftLeft", "KeyA"] },
      { ticks: 260, keys: ["ShiftLeft"] },
    ],
    track() {
      return (s, _, game) => {
        const t = game?.tracks;
        if (!t?.enabled) return { value: "G · —", progress: 0, passed: false };
        const v = t.reading();
        const run = v.slide;
        const ready = v.footfalls >= 12 && v.retainedMM >= 10 && s.index >= 1;
        const sliding = ready && run.firstSteps >= 12 && t.carving && s.surfing;
        const passed =
          sliding &&
          run.distance >= 70 &&
          run.drop >= 16 &&
          run.gain > 3 &&
          run.peak > 11 &&
          run.carved >= 120 &&
          run.rutMM >= 5 &&
          t.frame.grounded &&
          s.y === t.height(s.x, s.z) &&
          v.depthMM > 0 &&
          v.rimMM > 0 &&
          v.pressedL > 0 &&
          v.downhillL > 0 &&
          v.releasedFlowL > 0 &&
          v.balance === 0;
        return {
          value: !ready
            ? `W · ${Math.min(v.footfalls, 12)}/12 · ${v.retainedMM} mm`
            : !sliding
              ? "SHIFT · 0/70 m"
              : passed
                ? `${v.retainedMM} mm · ${Math.floor(run.distance)} m · ${Math.round(run.peak * 3.6)} km/h`
                : `${Math.floor(run.distance)}/70 m · ${Math.round(t.frame.speed * 3.6)} km/h`,
          progress: passed
            ? 1
            : !ready
              ? Math.min(0.25, v.footfalls / 48)
              : sliding
                ? Math.min(0.98, 0.27 + (0.71 * run.distance) / 70)
                : 0.27,
          passed,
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
