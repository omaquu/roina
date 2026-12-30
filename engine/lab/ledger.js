// One bounded, in-memory reading per game. Starting a batch deliberately
// forgets older results: a stopped suite can never claim an old pass.
export class Ledger {
  #order;
  #rows = new Map();
  status = "manual";
  constructor(ids) {
    if (
      !Array.isArray(ids) ||
      !ids.length ||
      new Set(ids).size !== ids.length ||
      ids.some((id) => typeof id !== "string" || !id)
    )
      throw TypeError("Expected unique trial IDs");
    this.#order = ids.slice();
  }
  begin() {
    this.#rows.clear();
    this.status = "running";
  }
  stop() {
    if (this.status === "running") this.status = "stopped";
  }
  // Restart from the pause menu during the short post-result hold. Only
  // the latest row of this pass may be invalidated, even at the last game.
  repeat(id) {
    if (
      !["running", "complete"].includes(this.status) ||
      this.#order[this.size - 1] !== id ||
      !this.#rows.delete(id)
    )
      throw Error("No current batch result to retry");
    this.status = "running";
  }
  get next() {
    return this.status === "running" ? this.#order[this.#rows.size] : null;
  }
  get passed() {
    let n = 0;
    for (const r of this.#rows.values()) if (r.status === "passed") n++;
    return n;
  }
  get size() {
    return this.#rows.size;
  }
  get total() {
    return this.#order.length;
  }
  result(id) {
    return this.#rows.get(id)?.status;
  }
  record(id, trial, context = {}) {
    const { status, ticks, example, value, reason } = trial;
    if (
      !this.#order.includes(id) ||
      !(status === "passed" || status === "failed")
    )
      throw Error("Not a completed trial");
    if (this.next !== null && (this.next !== id || !example))
      throw Error("Unexpected batch result");
    if (this.next === null) this.status = "manual";
    this.#rows.set(
      id,
      structuredClone({
        ...context,
        id,
        example,
        value,
        status,
        ticks,
        reason,
      }),
    );
    if (this.status === "running" && this.size === this.total)
      this.status = "complete";
  }
  report() {
    const rows = this.#order
      .filter((id) => this.#rows.has(id))
      .map((id) => this.#rows.get(id));
    return {
      schema: 1,
      status: this.status,
      total: this.total,
      passed: this.passed,
      failed: this.size - this.passed,
      rows: structuredClone(rows),
    };
  }
}
