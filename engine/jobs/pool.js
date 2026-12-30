// Pull scheduling: caller retains its priority queue. One outstanding job per lane.
export class JobPool {
  lanes = [];
  pending = new Set();
  failed = false;
  constructor(width, spawn, complete, timeout = 5000) {
    const fail = () => {
      this.failed = true;
      this.close();
    };
    this.fail = fail;
    try {
      for (let i = 0; i < width; i++) {
        const worker = spawn(),
          lane = { worker, job: null };
        this.lanes.push(lane);
        worker.onerror = (event) => {
          event.preventDefault();
          fail();
        };
        worker.onmessageerror = fail;
        worker.onmessage = ({ data }) => {
          const job = lane.job;
          if (!job) return;
          if (data?.id !== job.id || data.error || data.packet == null) {
            fail();
            return;
          }
          clearTimeout(lane.timer);
          this.pending.delete(job.key);
          lane.job = null;
          complete(job, data.packet);
        };
      }
    } catch {
      fail();
    }
    this.timeout = timeout;
  }
  serial = 0;
  submit(key, payload) {
    const lane = this.lanes.find((l) => !l.job);
    if (!lane || this.pending.has(key)) return false;
    this.pending.add(key);
    const id = ++this.serial;
    lane.job = { key, id, payload };
    lane.timer = setTimeout(this.fail, this.timeout);
    try {
      lane.worker.postMessage({ id, payload });
      return true;
    } catch {
      this.fail();
      return false;
    }
  }
  close() {
    for (const lane of this.lanes) {
      clearTimeout(lane.timer);
      lane.job = null;
      lane.worker.terminate();
    }
    this.lanes.length = 0;
    this.pending.clear();
  }
}
