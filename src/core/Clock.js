export class FixedClock {
  constructor(hz = 60) {
    this.interval = 1 / hz;
    this.reset();
  }
  reset() {
    this.remainder = 0;
    this.ticks = 0;
  }
  advance(elapsed, tick) {
    this.remainder += Math.min(0.15, Math.max(0, elapsed));
    while (this.remainder + 1e-10 >= this.interval) {
      this.remainder -= this.interval;
      this.ticks++;
      if (tick(this.interval) === false) {
        this.remainder = 0;
        break;
      }
    }
  }
}
