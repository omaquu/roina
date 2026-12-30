import { layout, sees } from "../../games/iron/vision.js";

// A count of 61 alone cannot distinguish the old disk from the new one.
function ready(game, x, z) {
  if (game.tiles.size !== 61 || game.pool.pending.size || !game.mat.visible)
    return false;
  for (const [key, { a, b, obj }] of game.tiles) {
    if (
      key !== `${a},${b}` ||
      !Number.isInteger(a) ||
      !Number.isInteger(b) ||
      Math.hypot(a - x, b - z) > 4.4 ||
      !obj.visible ||
      obj.parent !== game.scene ||
      obj.material !== game.mat ||
      !(obj.geometry.index?.count > 0)
    )
      return false;
  }
  return true;
}
const center = (v) => Math.floor(v / 12);
const block = {
  feature: { fi: "Maaston lataus", en: "Terrain streaming" },
  how: {
    fi: "Juokse suoraan eteenpäin (W + vasen Shift) kahden aluerajan yli.",
    en: "Run straight ahead (W + left Shift) across two chunk boundaries.",
  },
  proves: {
    fi: "Vanha reuna poistuu. Kaikki 61 maastopalaa ovat paikallaan uuden sijainnin ympärillä.",
    en: "The old edge is gone. All 61 terrain meshes are attached around the new position.",
  },
  metric: { fi: "Aluerajat · palat", en: "Boundaries · tiles" },
  demo: [
    { ticks: 60 },
    { ticks: 150, keys: ["KeyW", "ShiftLeft"] },
    { ticks: 240 },
  ],
  track(initial) {
    const x0 = center(initial.x),
      z0 = center(initial.z);
    let accepted;
    return (s, _, game) => {
      const x = center(s.x),
        z = center(s.z),
        delta = Math.abs(x - x0) + Math.abs(z - z0);
      const stats = game.jobStats;
      accepted ??= stats.accepted;
      const complete =
        delta >= 2 &&
        (!stats.workers || stats.accepted > accepted) &&
        ready(game, x, z);
      return {
        value: `${delta}/2 · ${game.tiles.size}/61`,
        progress: complete ? 1 : Math.min(delta, 2) * 0.4,
        passed: complete,
      };
    };
  },
};
const rover = (a) => a.side < 0 && a.kind === "rover" && a.hp > 0;
const iron = {
  feature: { fi: "Sotahumu ja karttamuisti", en: "Fog of war and map memory" },
  how: {
    fi: "Siirrä kameraa D:llä. Lähetä vaunut oikealle hiiren oikealla napilla.",
    en: "Pan with D. Right-click east of your squad to send the rovers out.",
  },
  proves: {
    fi: "Vaunut paljastavat vähintään 30 uutta ruutua. Näköpiirin taakse jäänyt maasto ei unohdu.",
    en: "Rovers reveal at least 30 new cells. Terrain left outside their sight stays on the map.",
  },
  metric: { fi: "Uudet · muistissa", en: "New · remembered" },
  demo: [
    { ticks: 30, keys: ["KeyD"] },
    { ticks: 12 },
    { ticks: 1, keys: ["Mouse2"], world: [-20, 0, 4] },
    { ticks: 250 },
  ],
  track(initial) {
    const first = initial.history.slice(),
      previous = first.slice(),
      positions = new Map(),
      order = new Map(),
      discoveries = new Map();
    function snapshot(units) {
      for (const a of units) {
        if (!rover(a)) continue;
        if (!positions.has(a.id)) positions.set(a.id, {});
        const p = positions.get(a.id);
        p.x = a.x;
        p.z = a.z;
      }
    }
    snapshot(initial.units);
    let steps;
    return (s, i, { sight }) => {
      // Simulation has already moved the units. Keep the preceding tick's
      // coordinates, even between sight updates, and bind credit to these IDs.
      // Cancelling construction with Mouse2 leaves old goals but emits no click.
      const recipients =
        i.tap("Mouse2") && s.events.includes("click")
          ? s.units.filter(
              (a) =>
                rover(a) && s.selected.includes(a.id) && positions.has(a.id),
            )
          : null;
      if (recipients?.length) {
        order.clear();
        discoveries.clear();
        for (const a of recipients) {
          if (a.goal) order.set(a.id, { ...positions.get(a.id) });
        }
      }
      snapshot(s.units);
      if (steps === sight.steps && !recipients?.length) return;
      steps = sight.steps;
      const squad = s.units.filter((a) => rover(a) && order.has(a.id));
      const movers = squad.filter((a) => {
        const start = order.get(a.id);
        return Math.hypot(a.x - start.x, a.z - start.z) > 5;
      });
      let fresh = 0,
        remembered = 0;
      for (let j = 0; j < first.length; j++) {
        const c = s.history[j];
        if (previous[j] && !c)
          return {
            error: {
              fi: "Karttamuisti katosi.",
              en: "Explored terrain was lost.",
            },
          };
        const unseen = !previous[j];
        previous[j] = c;
        if (c === 1 && first[j] === 2) remembered++;
        if (!unseen || c !== 2 || !squad.length) continue;
        const point = {
          x: layout.originX + (j % layout.width) * layout.spacing,
          z: layout.originZ + Math.floor(j / layout.width) * layout.spacing,
        };
        // Register each discoverer only on the 0 -> 2 edge, before
        // another scout can walk over the same ground and take credit.
        const ids = squad.filter((a) => sees(a, point)).map((a) => a.id);
        if (ids.length) discoveries.set(j, { point, ids });
      }
      for (const [j, { point, ids }] of discoveries) {
        if (
          s.history[j] === 2 &&
          movers.some((a) => ids.includes(a.id) && sees(a, point))
        )
          fresh++;
      }
      const passed = fresh >= 30 && remembered > 0;
      return {
        value: `${fresh}/30 · ${remembered}`,
        progress: passed ? 1 : Math.min(0.95, fresh / 30),
        passed,
      };
    };
  },
};
export const engine = { block, iron };
