import { windowSize } from "../../games/tide/sim.js";

// Frontier replaces the contents of the same state object on every switch.
function checkpoint(s) {
  return {
    mode: s.mode,
    time: s.time,
    x: s.p.x,
    z: s.p.z,
    marker:
      s.mode === "dino"
        ? s.actors.find((a) => a.tracked)?.id
        : s.ride || undefined,
  };
}

function resumed(saved, current) {
  return (
    saved?.marker !== undefined &&
    saved.mode === current.mode &&
    saved.marker === current.marker &&
    saved.time === current.time &&
    saved.x === current.x &&
    saved.z === current.z
  );
}

export const timing = {
  apex: {
    feature: { fi: "Pallon hidastuminen", en: "Ball deceleration" },
    how: {
      fi: "Pidä D ja välilyönti pohjassa alusta asti. Anna pallon kulkea 4 m.",
      en: "Hold D and Space from kickoff. Let the shot travel 4 m.",
    },
    proves: {
      fi: "Laukauksesi jälkeen pallo liikkui vapaana vähintään 4 m ja sen vauhti hidastui.",
      en: "After your shot the loose ball moved at least 4 m and slowed before anyone took possession.",
    },
    metric: { fi: "Matka ja nopeus", en: "Distance and speed" },
    demo: [{ ticks: 96, keys: ["KeyD", "Space"] }, { ticks: 64 }],
    track(initial) {
      let owner = initial.ball.owner,
        shot = initial.shot,
        launch;
      return (s) => {
        const b = s.ball;
        const speed = Math.hypot(b.vx, b.vz);
        // A held shot can be blocked within the very first physics step.
        if (b.owner !== -1 || s.warm > 0) launch = null;
        else if (
          owner === s.active &&
          b.last === owner &&
          s.shot > shot &&
          speed > 0
        )
          launch = { x: b.x, z: b.z, speed };
        owner = b.owner;
        shot = s.shot;
        if (!launch) return { value: "0 m", progress: 0, passed: false };
        const distance = Math.hypot(b.x - launch.x, b.z - launch.z);
        const slower = speed < launch.speed;
        return {
          value: `${distance.toFixed(1)} m · ${speed.toFixed(1)} m/s`,
          progress: Math.min(distance / 4, slower ? 1 : 0.9),
          passed: distance >= 4 && slower,
        };
      };
    },
  },
  frontier: {
    feature: { fi: "Maailmojen muisti", en: "World state recall" },
    how: {
      fi: "Pidä W 1 s, tutki jäljet (E), vaihda (V), ratsaille (H), sitten V ja V.",
      en: "Hold W for 1 s, read tracks (E), switch (V), mount (H), then tap V twice.",
    },
    proves: {
      fi: "Jälki säilyi viidakossa ja ratsu lännessä. Kummassakin jatkoit samasta paikasta ja hetkestä.",
      en: "The trail stayed linked and you stayed mounted out west. Each world resumed at its saved position and time.",
    },
    metric: { fi: "Palautetut maailmat", en: "Worlds restored" },
    demo: [
      { ticks: 60, keys: ["KeyW"] },
      { ticks: 36, keys: ["KeyE"] },
      { ticks: 36, keys: ["KeyV"] },
      { ticks: 54, keys: ["KeyH"] },
      { ticks: 1, keys: ["KeyV"] },
      { ticks: 59 },
      { ticks: 1, keys: ["KeyV"] },
    ],
    track(initial) {
      let previous = checkpoint(initial),
        saved,
        restored = 0;
      return (s) => {
        const current = checkpoint(s);
        if (current.mode !== previous.mode) {
          restored = resumed(saved, current) ? restored + 1 : 0;
          saved = previous;
        }
        previous = current;
        return {
          value: `${restored} / 2`,
          progress: restored / 2,
          passed: restored === 2,
        };
      };
    },
  },
  tide: {
    feature: { fi: "Renkaan ajoitus", en: "Ring timing window" },
    how: {
      fi: "Siirry renkaan kaistalle (A/D). Paina välilyöntiä, kun näet NOW.",
      en: "Line up with the ring (A/D). Tap Space when NOW appears.",
    },
    proves: {
      fi: "Peli hyväksyi osuman renkaan aikaikkunassa. Miinus tarkoittaa aikaista painallusta, plus myöhäistä.",
      en: "The game counted a hit inside the ring’s timing window. Negative means early, positive means late.",
    },
    metric: { fi: "Ajoitusvirhe", en: "Timing offset" },
    demo: [
      { ticks: 136 },
      { ticks: 1, keys: ["Space"] },
      { ticks: 33 },
      { ticks: 1, keys: ["Space"] },
    ],
    track(initial) {
      let notes = initial.notes,
        lock = initial.lock,
        target = initial.at;
      return (s) => {
        // A late tap can advance the route in the same step as the feedback.
        const ring = s.route[target];
        const attempted = s.lock > lock && s.lock > 0 && s.feedback > 0;
        const counted = s.notes === notes + 1;
        notes = s.notes;
        lock = s.lock;
        target = s.at;
        if (!attempted || !ring) return;
        const offset = (s.beat - ring.at) / s.speed;
        const passed =
          counted &&
          ring.hit &&
          s.flash === 1 &&
          Math.abs(offset) <= windowSize(s);
        return {
          value: `${Math.round(offset * 1000)} ms`,
          progress: passed ? 1 : 0.25,
          passed,
        };
      };
    },
  },
};
