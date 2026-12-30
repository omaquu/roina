// Opt-in pull scheduler. The caller owns the pool and lends one ordered array
// per draw. Forward JobPool's completion callback here after it frees a lane.
export class BoundedRefill {
  stats = { issued: 0, refilled: 0, highWater: 0 };
  #pool;
  #needed;
  #payload;
  #attach;
  #limit;
  #entries;
  #next = 0;
  #end = 0;
  #used = 0;

  constructor(
    pool,
    { needed, payload, attach, limit = 2 * pool.lanes.length },
  ) {
    this.#pool = pool;
    this.#needed = needed;
    this.#payload = payload;
    this.#attach = attach;
    this.#limit = Math.max(1, Math.min(16, Math.floor(limit) || 1));
  }

  frame(entries) {
    if (!this.#pool?.lanes.length) return this.close();
    this.#entries = entries;
    this.#next = 0;
    this.#end = entries.length;
    // A reply already in flight can still cost an attachment this draw.
    this.#used = this.#pool.pending.size;
    this.stats.highWater = Math.max(this.stats.highWater, this.#used);
    this.#dispatch(false);
  }

  close() {
    this.#pool = null;
    this.#entries = null;
    this.#end = 0;
  }

  complete(job, packet) {
    if (!this.#pool?.lanes.length) return this.close();
    this.#attach(job, packet);
    this.#dispatch(true);
  }

  #dispatch(refilling) {
    const pool = this.#pool;
    while (this.#next < this.#end && this.#used < this.#limit) {
      // Only a full pool needs to retain the remaining requests for later.
      if (pool.pending.size >= pool.lanes.length) return;
      const entry = this.#entries[this.#next++];
      if (pool.pending.has(entry.key) || !this.#needed(entry)) continue;
      if (!this.#pool?.lanes.length) return this.close();
      const payload = this.#payload(entry);
      // Charge before submit: an inline adapter could complete immediately.
      this.#used++;
      if (!this.#pool || !pool.submit(entry.key, payload)) break;
      this.stats.issued++;
      if (refilling) this.stats.refilled++;
      this.stats.highWater = Math.max(this.stats.highWater, this.#used);
    }
    this.#entries = null;
    this.#end = 0;
  }
}
