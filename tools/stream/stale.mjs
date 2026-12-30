// An untimed revision race, deliberately separate from the gameplay tape.
// Select a job that the real pool has ALREADY sent and invalidate that exact
// tile before the browser can deliver the reply. A global stale count alone
// could be explained by some other lane.
export function staleWitness() {
  const game = window.roina.game;
  if (game.pool.pending.size || game.s.revision !== 0)
    throw Error("Expected a clean spawn and no pending terrain");
  game.s.x += 36;
  game.stream();
  const lane = game.pool.lanes.find(({ job }) => job);
  if (!lane) throw Error("Streaming did not submit any jobs");
  const {
    id,
    key,
    payload: { a, b, revision },
  } = lane.job;
  const x = a * 12,
    z = b * 12;
  const edits = { [`${x},${z}`]: { 42: 9 } };
  if (game.tiles.has(key) || !game.pool.pending.has(key))
    throw Error("Job was not in flight");
  game.s.edits = structuredClone(edits);
  game.s.revision++;
  game.s.dirty.push([x, z]);
  game.stream();
  const worker = lane.worker;
  const original = worker.onmessage;
  return new Promise((resolve, reject) => {
    const deadline = setTimeout(
      () => reject(Error(`Missing stale reply ${id} for ${key}`)),
      10000,
    );
    worker.onmessage = function (event) {
      worker.onmessage = original;
      clearTimeout(deadline);
      const before = game.jobStats;
      try {
        original.call(this, event);
        const after = game.jobStats;
        // A refill may reissue the very same key inside this callback. It
        // must be a different job using the newer edit, never the old one.
        const replacement = game.pool.lanes.find(
          (l) => l.job?.key === key,
        )?.job;
        const renewed =
          after.policy === "refill" &&
          replacement?.id > id &&
          replacement.payload.revision === revision + 1 &&
          replacement.payload.edits[`${x},${z}`]?.[42] === 9;
        resolve({
          id,
          key,
          edits,
          rejected:
            event.data?.id === id &&
            !!event.data.packet &&
            !after.failed &&
            game.s.revision === revision + 1 &&
            after.stale === before.stale + 1 &&
            before.accepted === after.accepted &&
            !game.tiles.has(key) &&
            (game.pool.pending.has(key) ? renewed : !replacement),
        });
      } catch (error) {
        reject(error);
      }
    };
  });
}
