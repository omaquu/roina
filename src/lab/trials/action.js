import { grid, weight } from "../../games/extraction/sim.js";

// Loot can be reordered, and fit() can rotate the 3×2 iridium block.
function packSnapshot(s) {
  return {
    open: s.open,
    ore: s.boxes[s.open]?.items
      .filter((it) => it.type === "ore")
      .map((it) => it.id),
    kg: weight(s),
    cells: grid(s),
  };
}

// Check the transfer in either direction. The six cells must actually
// change between vacant and occupied by this ID, not overwrite other loot.
function movedOre(light, heavy, id) {
  return (
    heavy.kg - light.kg === 7 &&
    heavy.cells.length === 24 &&
    !light.cells.includes(id) &&
    heavy.cells.filter((cell) => cell === id).length === 6 &&
    heavy.cells.every((cell, i) => light.cells[i] === (cell === id ? 0 : cell))
  );
}

export const action = {
  cyber: {
    feature: { fi: "Rekyyli ja lataus", en: "Recoil and reload" },
    how: {
      fi: "Siirry hiukan vasemmalle (A). Ammu välilyönnillä, lataa R:llä ja odota.",
      en: "Step left with A. Fire with Space, then press R and wait for 18 rounds.",
    },
    proves: {
      fi: "Ase potkaisee ja lipas vajenee. Vasta latauksen päätyttyä lippaassa on taas 18 ammusta.",
      en: "Firing kicks the weapon back and spends ammo. The magazine returns to 18 only when the reload finishes.",
    },
    metric: { fi: "Ammuksia lippaassa", en: "Rounds in magazine" },
    demo: [
      { ticks: 12, keys: ["KeyA"] },
      { ticks: 16 },
      { ticks: 26, keys: ["Space"] },
      { ticks: 27 },
      { ticks: 4, keys: ["KeyR"] },
      { ticks: 90 },
    ],
    track(initial) {
      const full = initial.ammo;
      let ammo = full,
        kick = initial.kick,
        fired = false,
        loading = false;
      return (s) => {
        if (s.ammo < ammo && s.kick > kick && s.effects.length) fired = true;
        const passed =
          loading && s.reload <= 0 && ammo < full && s.ammo === full;
        loading = fired && s.reload > 0 && s.ammo < full;
        const value = passed
          ? `${full} → ${ammo} → ${s.ammo}`
          : fired
            ? `${full} → ${s.ammo}`
            : `${s.ammo}`;
        ammo = s.ammo;
        kick = s.kick;
        return {
          value,
          progress: passed ? 1 : loading ? 2 / 3 : fired ? 1 / 3 : 0,
          passed,
        };
      };
    },
  },
  extraction: {
    feature: { fi: "Repun ruudut ja paino", en: "Pack slots and weight" },
    how: {
      fi: "Pidä W, kunnes näet SEARCH CASE. Avaa (E), ota Iridium (1–3), palauta (X).",
      en: "Hold W until SEARCH CASE. Open (E), take Iridium (1–3), put it back (X).",
    },
    proves: {
      fi: "Iridium vie repusta kuusi ruutua ja painaa 7 kg. Kun palautat sen laatikkoon, ruudut vapautuvat.",
      en: "Iridium fills six pack slots and adds 7 kg. Returning it to the case frees those slots and removes the weight.",
    },
    metric: { fi: "Repun paino", en: "Pack weight" },
    demo: [
      { ticks: 36, keys: ["KeyW"] },
      { ticks: 22 },
      { ticks: 6, keys: ["KeyE"] },
      { ticks: 55 },
      { ticks: 6, keys: ["Digit1"] },
      { ticks: 65 },
      { ticks: 5, keys: ["KeyX"] },
    ],
    track(initial) {
      let prev = packSnapshot(initial),
        packed = null;
      return (s) => {
        const now = packSnapshot(s);
        if (prev.ore && prev.open === now.open && now.kg > prev.kg) {
          const ore = s.bag.find(
            (it) => it.type === "ore" && prev.ore.includes(it.id),
          );
          if (
            ore &&
            ((ore.w === 3 && ore.h === 2) || (ore.w === 2 && ore.h === 3)) &&
            (ore.cell % 6) + ore.w <= 6 &&
            !s.boxes[now.open].items.some((it) => it.id === ore.id) &&
            movedOre(prev, now, ore.id)
          )
            packed = { ...ore, source: now.open, before: prev.kg };
        }
        let value = `${now.kg} kg`,
          passed = false;
        if (packed) {
          const { id, source, before } = packed;
          const item = s.bag.find((it) => it.id === id);
          const returned = s.boxes[source]?.items.find((it) => it.id === id);
          if (
            !returned &&
            item?.type === "ore" &&
            item.cell === packed.cell &&
            item.w === packed.w &&
            item.h === packed.h
          )
            value = `${before} → ${now.kg} kg`;
          else {
            passed =
              !item && returned?.type === "ore" && movedOre(now, prev, id);
            if (passed) value = `${before} → ${prev.kg} → ${now.kg} kg`;
            packed = null;
          }
        }
        prev = now;
        const progress = packed ? 2 / 3 : now.ore ? 1 / 3 : 0;
        return { value, progress: passed ? 1 : progress, passed };
      };
    },
  },
  hollow: {
    feature: { fi: "Askelten kuuluvuus", en: "Footstep noise" },
    how: {
      fi: "Juokse (W + vasen Shift). Vapauta Shift ja hiivi 1,5 m (W + C).",
      en: "Sprint (W + left Shift). Release Shift and creep 1.5 m (W + C).",
    },
    proves: {
      fi: "Hiipiessä katsot alempaa ja askeleesi kuuluvat vain lähelle. Melumittari laskee, vaikka liikut.",
      en: "Creeping lowers your viewpoint and shortens the distance your footsteps carry, even as you keep moving.",
    },
    metric: { fi: "Kuuluvuus", en: "Noise radius" },
    demo: [
      { ticks: 24 },
      { ticks: 42, keys: ["KeyW", "ShiftLeft"] },
      { ticks: 80, keys: ["KeyW", "KeyC"] },
    ],
    track(initial) {
      let travel = initial.travel,
        loud = 0,
        standing = 0,
        quietDistance = 0;
      return (s) => {
        const step = s.travel - travel;
        travel = s.travel;
        // The HUD warns above walking noise (8 m). Stopping also lowers the
        // meter, so only count distance covered with the lower eye height.
        if (s.sprint && step > 0 && s.noise > 8) {
          loud = s.noise;
          standing = s.eye;
          quietDistance = 0;
        }
        if (
          !s.sprint &&
          step > 0 &&
          s.eye < standing &&
          s.noise > 0 &&
          s.noise < 8
        )
          quietDistance += step;
        const value =
          loud && s.noise < loud ? `${loud} → ${s.noise} m` : `${s.noise} m`;
        return {
          value,
          progress: loud ? 0.5 + 0.5 * Math.min(1, quietDistance / 1.5) : 0,
          passed: quietDistance >= 1.5,
        };
      };
    },
  },
};
