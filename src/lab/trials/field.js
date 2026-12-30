import { biome } from "../../games/wilds/sim.js";
import { ores, tile } from "../../games/deep/sim.js";

export const field = {
  wilds: {
    feature: { fi: "Siirtyminen uintiin", en: "Swim transition" },
    how: {
      fi: "Pidä W pohjassa. Kävele suoraan järveen ja ui 5 metriä.",
      en: "Hold W to walk straight into the lake and swim 5 metres.",
    },
    proves: {
      fi: "Järven rannassa kävely vaihtuu uinniksi. Vain uimalla kuljettu matka lasketaan.",
      en: "Walking turns to swimming as the lake gets deeper. Only distance swum counts.",
    },
    metric: { fi: "Uitu matka", en: "Distance swum" },
    demo: [{ ticks: 300, keys: ["KeyW"] }],
    track(initial) {
      let meadow = biome(initial.x, initial.z) === "Gold meadow";
      let swimming = false,
        metres = 0,
        x = initial.x,
        z = initial.z;
      return (s) => {
        if (!meadow) meadow = biome(s.x, s.z) === "Gold meadow";
        const inLake = meadow && s.swim && biome(s.x, s.z) === "Lake";
        if (swimming && inLake) metres += Math.hypot(s.x - x, s.z - z);
        swimming = inLake;
        x = s.x;
        z = s.z;
        return {
          value: `${(Math.floor(metres * 10) / 10).toFixed(1)} / 5 m`,
          progress: metres / 5,
          passed: metres >= 5,
        };
      };
    },
  },
  deep: {
    feature: { fi: "Louhinta ja saalis", en: "Mining and loot" },
    how: {
      fi: "Pidä S ja F pohjassa. Louhi kolme lohkaretta jalkojesi alta.",
      en: "Hold S and F to mine three blocks beneath your feet.",
    },
    proves: {
      fi: "Lohkare katoaa maasta ja saat reppuun juuri siitä irronneen kiven tai malmin.",
      en: "Each block disappears from the ground and its stone or ore goes into your bag.",
    },
    metric: { fi: "Kerätyt lohkareet", en: "Blocks collected" },
    demo: [{ ticks: 30 }, { ticks: 150, keys: ["KeyS", "KeyF"] }],
    track(initial) {
      const bag = { ...initial.bag };
      let mined = initial.mined,
        collected = 0;
      return (s) => {
        // The hit records the material before the mine operation clears the tile.
        if (s.mined > mined && s.hit) {
          const { x, y, v } = s.hit;
          const item = v === 1 ? "stone" : ores[v - 2];
          if (item && tile(s, x, y) === 0 && s.bag[item] > bag[item])
            collected++;
        }
        mined = s.mined;
        Object.assign(bag, s.bag);
        return {
          value: `${collected} / 3`,
          progress: collected / 3,
          passed: collected >= 3,
        };
      };
    },
  },
  grid: {
    feature: { fi: "Tieverkon kytkentä", en: "Road connectivity" },
    how: {
      fi: "2: klikkaa talo niin, että tiehen jää yksi ruutu. 1: klikkaa väliruutua.",
      en: "2: place a home. Leave a one-tile gap to the road. 1: click the gap.",
    },
    proves: {
      fi: "Kun tie yhdistää talon kaupungintaloon, talo saa sähköä ja kaupunkiin mahtuu lisää asukkaita.",
      en: "A road to Town Hall powers the isolated home and makes room for more residents.",
    },
    metric: { fi: "Ilman tietä · paikat", en: "Isolated homes · beds" },
    demo: [
      { ticks: 40, keys: ["Digit2"], world: [2, 0.06, 2] },
      { ticks: 6, keys: ["Mouse0"], world: [2, 0.06, 2] },
      { ticks: 54, world: [2, 0.06, 2] },
      { ticks: 40, keys: ["Digit1"], world: [1, 0.06, 2] },
      { ticks: 6, keys: ["Mouse0"], world: [1, 0.06, 2] },
    ],
    track(initial) {
      let capacity = initial.capacity,
        revision = initial.revision;
      const isolated = new Set();
      return (s) => {
        let passed = false;
        if (revision !== s.revision) {
          const road = s.map[s.hover];
          if (road?.t === 0 && road.connected && s.capacity > capacity) {
            for (const k of isolated) {
              const home = s.map[k];
              if (home?.t === 1 && home.connected && home.online) passed = true;
            }
          }
          isolated.clear();
          s.map.forEach((b, k) => {
            if (b?.t === 1 && !b.connected) isolated.add(k);
          });
          capacity = s.capacity;
          revision = s.revision;
        }
        return {
          value: `${isolated.size} · ${capacity}`,
          progress: passed ? 1 : isolated.size ? 0.5 : 0,
          passed,
        };
      };
    },
  },
};
