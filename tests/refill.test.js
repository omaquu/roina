import test from "node:test";
import assert from "node:assert/strict";
import { JobPool } from "../engine/jobs/pool.js";
import { BoundedRefill } from "../engine/jobs/refill.js";

const entries = (...keys) => keys.map((key) => ({ key }));

// Keep JobPool's watchdogs off the real clock. Each reply is a separate,
// explicitly delivered worker event, never an inline postMessage response.
function setup(t, width, options = {}) {
  const timers = t.mock.method(globalThis, "setTimeout", () => ({}));
  t.mock.method(globalThis, "clearTimeout", () => {});
  const workers = [],
    sent = [],
    attached = [];
  const pool = new JobPool(
    width,
    () => {
      const worker = {
        postMessage({ id, payload }) {
          this.id = id;
          sent.push(payload.key);
        },
        // Empty replies are faults since R-002. Unspecified fixture data
        // means a successful, non-null result for these scheduler tests.
        reply(packet = {}) {
          this.onmessage({ data: { id: this.id, packet } });
        },
        terminate() {
          this.stopped = true;
        },
      };
      workers.push(worker);
      return worker;
    },
    (job, packet) => refill.complete(job, packet),
  );
  t.after(() => pool.close());
  const refill = new BoundedRefill(pool, {
    needed: () => true,
    payload: ({ key }) => ({ key }),
    attach: (job, packet) => attached.push([job.key, packet]),
    ...options,
  });
  return { pool, refill, workers, sent, attached, timers };
}

test("two replies between draws refill immediately, without recycling credit", (t) => {
  const { refill, workers, sent, attached, timers } = setup(t, 2);
  refill.frame(entries("a", "b", "c", "d", "e"));
  assert.deepEqual(sent, ["a", "b"]);
  workers[1].reply(10);
  assert.deepEqual(sent, ["a", "b", "c"]);
  workers[0].reply(20);
  assert.deepEqual(sent, ["a", "b", "c", "d"]);
  workers[1].reply(30);
  workers[0].reply(40);
  assert.deepEqual(attached, [
    ["b", 10],
    ["a", 20],
    ["c", 30],
    ["d", 40],
  ]);
  assert.equal(sent.length, 4);
  assert.equal(timers.mock.callCount(), 4); // JobPool only
  assert.deepEqual(refill.stats, { issued: 4, refilled: 2, highWater: 4 });
});

test("dispatch skips pending keys without building payloads or changing priority", (t) => {
  const built = [];
  const { refill, pool, sent } = setup(t, 3, {
    payload: ({ key }) => {
      built.push(key);
      return { key };
    },
  });
  const queue = Object.freeze(entries("z", "z", "m", "a", "later"));
  refill.frame(queue);
  assert.deepEqual(built, ["z", "m", "a"]);
  assert.deepEqual(sent, built);
  assert.equal(pool.pending.size, 3);
});

test("an edit between replies invalidates a job and the unsent candidates", (t) => {
  let revision = 1;
  const stale = [],
    built = [],
    resident = new Set();
  const { refill, workers, sent } = setup(t, 2, {
    needed: (entry) => entry.revision === revision && !resident.has(entry.key),
    payload: ({ key }) => {
      built.push(key);
      return { key, revision };
    },
    attach: ({ key, payload }) => {
      if (payload.revision !== revision) stale.push(key);
      else resident.add(key);
    },
  });
  // The duplicate checks that attach runs before the next eligibility test.
  const missing = () =>
    entries("a", "b", "a", "c", "d", "e").map((e) => ({ ...e, revision }));
  refill.frame(missing());
  resident.add("c"); // Host supplied this synchronously after the draw.
  workers[0].reply();
  assert.deepEqual(sent, ["a", "b", "d"]);
  revision++;
  workers[1].reply();
  workers[0].reply();
  assert.deepEqual(stale, ["b", "d"]);
  assert.deepEqual(built, ["a", "b", "d"]);
  refill.frame(missing());
  workers[0].reply();
  assert.deepEqual(sent, ["a", "b", "d", "b", "d", "e"]);
  assert.ok(resident.has("b"));
});

test("a draw replaces the queue and reserves credit for outstanding replies", (t) => {
  const { refill, workers, sent, pool } = setup(t, 2, { limit: 3 });
  refill.frame(entries("x", "y", "old", "discard"));
  workers[0].reply();
  refill.frame(entries("y", "z", "w", "v"));
  assert.deepEqual([...pool.pending], ["y", "old"]);
  workers[0].reply(); // Only one new send allowed this draw.
  workers[1].reply();
  assert.deepEqual(sent, ["x", "y", "old", "z"]);
  refill.frame(entries("w", "v", "u")); // One outstanding; two new sends.
  workers[0].reply();
  workers[1].reply();
  assert.deepEqual(sent, ["x", "y", "old", "z", "w", "v"]);
  assert.deepEqual(refill.stats, { issued: 6, refilled: 3, highWater: 3 });
});

for (const [limit, expected] of [
  [undefined, 16],
  [100, 16],
  [0, 1],
  [1.9, 1],
]) {
  test(`draw limit ${limit ?? "default"} on 18 lanes: ${expected} issued`, (t) => {
    const { refill, sent } = setup(t, 18, { limit });
    refill.frame(entries(...Array.from({ length: 18 }, (_, i) => i)));
    assert.equal(sent.length, expected);
    assert.equal(refill.stats.highWater, expected);
  });
}

test("closing during attach stops refills and late replies but leaves the pool owned by the host", (t) => {
  const attached = [];
  const { refill, workers, pool, sent } = setup(t, 2, {
    attach({ key }) {
      attached.push(key);
      refill.close();
    },
  });
  refill.frame(entries("a", "b", "c"));
  workers[1].reply();
  assert.deepEqual([...pool.pending], ["a"]);
  assert.equal(pool.lanes.length, 2);
  workers[0].reply();
  refill.frame(entries("d"));
  refill.close();
  assert.deepEqual(attached, ["b"]);
  assert.deepEqual(sent, ["a", "b"]);
  pool.close();
  assert.ok(workers.every((w) => w.stopped));
});

test("a host shutdown stops dispatch even inside payload preparation", (t) => {
  const { refill, pool, sent } = setup(t, 2, {
    payload(entry) {
      refill.close();
      return { key: entry.key };
    },
  });
  refill.frame(entries("a", "b"));
  assert.deepEqual(sent, []);
  assert.equal(pool.pending.size, 0);
});

test("zero lanes leave the synchronous path entirely to the host", (t) => {
  const { refill, timers, pool } = setup(t, 0, {
    needed: assert.fail,
    payload: assert.fail,
    attach: assert.fail,
  });
  refill.frame(entries("a", "b"));
  assert.equal(pool.failed, false);
  assert.equal(timers.mock.callCount(), 0);
  assert.deepEqual(refill.stats, { issued: 0, refilled: 0, highWater: 0 });
});

test("a failed refill stops at the failed send and ignores late replies", (t) => {
  const built = [];
  const { refill, pool, workers, sent, attached } = setup(t, 2, {
    payload: ({ key }) => {
      built.push(key);
      return { key };
    },
  });
  refill.frame(entries("a", "b", "c", "d"));
  workers[1].postMessage = () => {
    throw new Error("post failed");
  };
  workers[1].reply(1);
  assert.equal(pool.failed, true);
  assert.equal(pool.pending.size, 0);
  assert.ok(workers.every((w) => w.stopped));
  workers[0].reply(2);
  refill.frame(entries("e"));
  assert.deepEqual(built, ["a", "b", "c"]);
  assert.deepEqual(sent, ["a", "b"]);
  assert.deepEqual(attached, [["b", 1]]);
  assert.deepEqual(refill.stats, { issued: 2, refilled: 0, highWater: 2 });
});

test("a closed pool cannot forward packets or trigger new work", (t) => {
  const { pool, refill, sent, attached, workers } = setup(t, 1);
  refill.frame(entries("a", "b"));
  const job = pool.lanes[0].job;
  pool.close();
  workers[0].reply();
  refill.complete(job, "late");
  refill.frame(entries("c"));
  assert.deepEqual(sent, ["a"]);
  assert.deepEqual(attached, []);
});

test("only the supplied draw range is scanned when every entry is obsolete", (t) => {
  const queue = entries("a", "b");
  const checked = [];
  const { refill, sent } = setup(t, 1, {
    needed({ key }) {
      checked.push(key);
      if (checked.length < 10) queue.push({ key: "later" });
      return false;
    },
    payload: assert.fail,
  });
  refill.frame(queue);
  assert.deepEqual(checked, ["a", "b"]);
  assert.deepEqual(sent, []);
});

test("even a synchronous adapter cannot reenter before a send consumes credit", (t) => {
  const { refill, workers, attached } = setup(t, 1);
  workers[0].postMessage = function ({ id }) {
    this.onmessage({ data: { id, packet: id } });
  };
  refill.frame(entries("a", "b", "c", "d"));
  assert.deepEqual(attached, [
    ["a", 1],
    ["b", 2],
  ]);
  assert.deepEqual(refill.stats, { issued: 2, refilled: 1, highWater: 2 });
});

test("an already pending job can go stale without blocking fresh work", (t) => {
  const stale = [];
  const { pool, refill, sent, workers } = setup(t, 1, {
    attach: (job) => stale.push(job.key),
  });
  assert.ok(pool.submit("old", { key: "old" }));
  refill.frame(entries("new", "later"));
  assert.deepEqual(refill.stats, { issued: 0, refilled: 0, highWater: 1 });
  workers[0].reply();
  assert.deepEqual(stale, ["old"]);
  assert.deepEqual(sent, ["old", "new"]);
  assert.deepEqual(refill.stats, { issued: 1, refilled: 1, highWater: 2 });
});
