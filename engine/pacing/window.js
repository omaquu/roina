import { measureJS } from "./kernel.js";

const CAPACITY = 240;
const MIN_GAP_MS = 1000 / Number.MAX_VALUE; // A single gap must yield finite FPS.
const MAX_GAP_MS = 86_400_000;

// Submitted-frame timestamps in milliseconds, not simulation steps or GPU time.
export class FrameWindow {
  #gaps = new Float64Array(CAPACITY);
  #previous = -1;
  #next = 0;
  #count = 0;
  #measure;
  backend = "JS";

  constructor(open) {
    if (!open) return;
    try {
      const measure = open();
      if (typeof measure !== "function")
        throw new TypeError("Missing pacing kernel");
      this.#measure = measure;
      this.backend = "Blood";
    } catch {
      this.backend = "JS fallback";
    }
  }

  pause() {
    this.#previous = -1;
  }

  reset() {
    this.pause();
    this.#next = 0;
    this.#count = 0;
  }

  push(nowMs) {
    if (!Number.isFinite(nowMs) || nowMs < 0) return this.pause();
    const previous = this.#previous;
    this.#previous = nowMs;
    if (previous < 0) return;
    const gap = nowMs - previous;
    if (gap < MIN_GAP_MS || gap > MAX_GAP_MS) return;
    this.#gaps[this.#next] = gap;
    this.#next = (this.#next + 1) % CAPACITY;
    if (this.#count < CAPACITY) this.#count++;
  }

  #intervals() {
    const start = this.#count === CAPACITY ? this.#next : 0;
    const gaps = new Float64Array(this.#count);
    for (let i = 0; i < gaps.length; i++)
      gaps[i] = this.#gaps[(start + i) % CAPACITY];
    return gaps;
  }

  snapshot() {
    if (!this.#count) return null;
    if (this.#measure) {
      try {
        return { ...this.#measure(this.#intervals()), backend: this.backend };
      } catch {
        // Discard both the trapped kernel and its potentially modified input.
        this.#measure = null;
        this.backend = "JS fallback";
      }
    }
    return { ...measureJS(this.#intervals()), backend: this.backend };
  }
}
