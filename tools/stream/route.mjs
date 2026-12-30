import { create, simulate } from "../../src/games/block/sim.js";

export function makeRoute() {
  const s = create();
  const tape = [];
  function hold(ticks, keys, dx = 0, dy = 0) {
    for (let i = 0; i < ticks; i++) {
      const down = ["ShiftLeft", ...keys];
      const tap = down.filter((code) => !tape.at(-1)?.down.includes(code));
      const input = { down, tap, dx, dy, locked: true, wheel: 0 };
      tape.push(input);
      simulate(s, 1 / 60, {
        ...input,
        down: (code) => down.includes(code),
        tap: (code) => tap.includes(code),
      });
    }
  }

  // Cross both axes, turn back toward spawn and place soil on its corner.
  hold(26, ["KeyW"]);
  hold(10, ["KeyA"]);
  hold(7, [], 137, 3);
  hold(1, ["KeyQ"], 137, 3);
  const edit = { x: 0, y: 19, z: 0, value: 2, tick: tape.length };
  if (s.edits["0,0"]?.[19] !== edit.value)
    throw new Error(`BlockCraft corner placement missed on tick ${edit.tick}`);

  // Back up to (-2,-4), outside the edited tile's 4.4-tile radius.
  // The diagonal leg skirts the trees and separates the last two crossings.
  hold(300, ["KeyS"]);
  hold(20, ["KeyS", "KeyD"]);
  hold(75, ["KeyS"]);

  // Run back toward the rebuilt tile, then step onto the placed block.
  hold(75, ["KeyW"]);
  hold(20, ["KeyW", "KeyA"]);
  hold(300, ["KeyW"]);
  hold(8, [], -137, -3);
  hold(11, ["KeyD"]);

  return {
    id: "corner-return-v1",
    seed: "BlockCraft fixed procedural world",
    tape,
    edit,
    finish: { x: s.x, y: s.y, z: s.z },
  };
}
