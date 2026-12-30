import { hero } from "../../games/aether/sim.js";
import { price } from "../../games/arcana/sim.js";

const aether = {
  feature: { fi: "Ryhmäliike ja etäisyys", en: "Group proximity" },
  how: {
    fi: "Pidä heti W+D pohjassa. Etene 6 m keskikaistan sinisten mukana.",
    en: "Hold W+D at the start. Move 6 m with the blue troops in the middle lane.",
  },
  proves: {
    fi: "Matka itään lasketaan vain, kun lähellä liikkuu vähintään kolme keskikaistan liittolaista.",
    en: "Your eastward steps count only while at least three middle-lane allies are moving nearby.",
  },
  metric: { fi: "Saattomatka", en: "Escort distance" },
  demo: [{ ticks: 72 }, { ticks: 100, keys: ["KeyW", "KeyD"] }],
  track(initial) {
    let { x, walk = 0 } = hero(initial);
    let distance = 0;
    return (s) => {
      const h = hero(s);
      // Neither crowd separation nor recall should add free walking distance.
      const east = Math.min(h.x - x, (h.walk ?? 0) - walk);
      x = h.x;
      walk = h.walk ?? 0;
      if (h.hp > 0 && h.moving && east > 0) {
        let nearby = 0;
        for (const u of s.units) {
          if (
            u.id !== s.hero &&
            u.side === h.side &&
            u.lane === 0 &&
            !u.fixed &&
            u.hp > 0 &&
            u.moving &&
            Math.hypot(u.x - h.x, u.z - h.z) <= 6
          )
            nearby++;
        }
        if (nearby >= 3) distance = Math.min(6, distance + east);
      }
      return {
        value: `${(Math.floor(distance * 10) / 10).toFixed(1)} / 6 m`,
        progress: distance / 6,
        passed: distance >= 6,
      };
    };
  },
};

const vael = {
  feature: { fi: "Tehtävän tilakone", en: "Quest state machine" },
  how: {
    fi: "Paina 1. Valitse ”Take the quest”. Avaa kartta (G) ja paina 1.",
    en: "Press 1 for Orrin. Click “Take the quest”, open the map (G) and press 1.",
  },
  proves: {
    fi: "Orrinin tehtävä avaa kartan. Matka Willow Fordiin käynnistää taistelun.",
    en: "Accepting Orrin’s quest unlocks the map. Arriving at Willow Ford starts a battle.",
  },
  metric: { fi: "Matkan vaiheet", en: "Journey steps" },
  demo: [
    { ticks: 160, keys: ["Digit1"] },
    { ticks: 60, action: "accept" },
    { ticks: 48, keys: ["KeyG"] },
    { ticks: 45, keys: ["Digit1"] },
  ],
  track() {
    let step = 0;
    return (s) => {
      if (!s.accepted) {
        step = s.mode === "town" && s.panel === "talk" && s.talk === 0 ? 1 : 0;
      } else if (step === 1 && s.mode === "town" && !s.panel) {
        step = 2;
      } else if (step >= 2 && s.mode === "map" && s.node === 0) {
        step = s.travel?.[0] === 1 ? 4 : 3;
      } else if (
        step === 4 &&
        s.mode === "battle" &&
        s.node === 1 &&
        !s.travel &&
        s.enemies.length > 0
      ) {
        step = 5;
      }
      return { value: `${step} / 5`, progress: step / 5, passed: step === 5 };
    };
  },
};

const arcana = {
  feature: { fi: "Kutsu ja vuoronvaihto", en: "Summon and end turn" },
  how: {
    fi: "Vuorollasi: valitse pöllö (1), pelaa keskelle (D) ja paina välilyöntiä.",
    en: "On your turn, pick the owl (1), play it in the middle (D), then Space.",
  },
  proves: {
    fi: "Olento siirtyy kädestä tyhjään ruutuun. Mana kuluu ja palautuu taistelun jälkeen uudella kierroksella.",
    en: "A creature moves from your hand to an empty slot. You pay its mana cost and get fresh mana after the clash.",
  },
  metric: { fi: "Vuoron vaiheet", en: "Turn steps" },
  demo: [
    { ticks: 90 },
    { ticks: 40, keys: ["Digit1"] },
    { ticks: 60, keys: ["KeyD"] },
    { ticks: 120, keys: ["Space"] },
  ],
  track() {
    let before,
      step = 0;
    return (s) => {
      const p = s.players[0];
      if (s.phase === "play") {
        // Only snapshot the playable hand when it changes, including redraws.
        if (!before || before.mana !== p.mana || before.redraw !== s.redraw) {
          const lane = s.move?.l;
          const card = p.row[lane];
          if (
            before &&
            card &&
            !s.move.enemy &&
            !before.occupied[lane] &&
            before.hand.includes(card.id) &&
            !p.hand.some((c) => c.id === card.id) &&
            before.mana - p.mana === price(s, p, card.type)
          )
            step = 1;
          before = {
            turn: s.turn,
            mana: p.mana,
            redraw: s.redraw,
            hand: p.hand.map((c) => c.id),
            occupied: p.row.map(Boolean),
          };
        }
      } else if (s.phase === "clash") {
        if (step === 1) step = 2;
      } else {
        if (
          step === 2 &&
          s.phase === "rival" &&
          s.turn === before.turn + 1 &&
          p.mana > before.mana
        )
          step = 3;
        else step = 0;
        before = null;
      }
      return { value: `${step} / 3`, progress: step / 3, passed: step === 3 };
    };
  },
};

export const tactics = { aether, vael, arcana };
