import { JobPool } from "../../../engine/jobs/pool.js";
import { BoundedRefill } from "../../../engine/jobs/refill.js";
import { chunkEdits, size } from "./packet.js";

// The simulation, not the renderer or the queue, owns position and revisions.
// A worker only gets a snapshot of a tile's current padded edit footprint.
export class TerrainJobs {
  accepted = 0;
  stale = 0;
  refill = null;
  constructor(world, width, spawn, enableRefill, commit) {
    const needed = ({ a, b, key, revision }, dispatch = true) => {
      const { x, z, revision: current } = world.s;
      if (revision !== current || world.tiles.has(key)) return false;
      const distance = Math.hypot(
        a - Math.floor(x / size),
        b - Math.floor(z / size),
      );
      // Only dispatch distant work. A tile already on its way may have
      // become near while the synchronous quota filled two other gaps.
      return distance <= 4.4 && (!dispatch || distance >= 1.5);
    };
    const payload = ({ a, b, revision }) => ({
      a,
      b,
      revision,
      kernel: world.kernel,
      edits: chunkEdits(world.s, a, b),
    });
    const attach = ({ key, payload: { a, b, revision } }, packet) => {
      if (!needed({ a, b, revision, key }, false)) {
        this.stale++;
        return;
      }
      commit(a, b, key, packet);
      this.accepted++;
    };
    this.pool = new JobPool(width, spawn, (job, packet) => {
      if (this.refill) this.refill.complete(job, packet);
      else attach(job, packet);
    });
    if (enableRefill && this.pool.lanes.length)
      this.refill = new BoundedRefill(this.pool, { needed, payload, attach });
    this.payload = payload;
    this.needed = needed;
  }
  draw(entries) {
    const pool = this.pool;
    if (this.refill) return this.refill.frame(entries);
    for (const entry of entries) {
      if (pool.pending.size >= pool.lanes.length) break;
      if (pool.pending.has(entry.key) || !this.needed(entry)) continue;
      if (!pool.submit(entry.key, this.payload(entry))) break;
    }
  }
  close() {
    this.refill?.close();
    this.pool.close();
  }
}
