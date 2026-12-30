import test from "node:test";
import assert from "node:assert/strict";
import { JobPool } from "../engine/jobs/pool.js";

function fixture(t, { width = 2, failAt } = {}) {
  const workers = [],
    completed = [];
  // Track live deadlines even after failure, when another timeout would be silent.
  const timers = new Set();
  t.mock.method(globalThis, "setTimeout", (run, ms) => {
    const timer = { run, ms };
    timers.add(timer);
    return timer;
  });
  t.mock.method(globalThis, "clearTimeout", (timer) => timers.delete(timer));

  function spawn() {
    if (workers.length === failAt) throw new Error("Worker unavailable");
    const worker = {
      messages: [],
      postMessage(message) {
        this.messages.push(message);
      },
      terminate: t.mock.fn(),
      reply(data) {
        this.onmessage({ data });
      },
    };
    workers.push(worker);
    return worker;
  }
  const pool = new JobPool(width, spawn, (job, packet) => {
    completed.push({ job, packet });
  });

  function assertStopped(failed, packets = []) {
    assert.equal(pool.failed, failed);
    assert.equal(pool.lanes.length, 0);
    assert.equal(pool.pending.size, 0);
    assert.equal(timers.size, 0);
    assert.equal(pool.submit("new", {}), false);
    for (const worker of workers) {
      assert.equal(worker.terminate.mock.callCount(), 1);
      // A matching reply already queued before termination must not commit.
      const last = worker.messages.at(-1);
      if (last) worker.reply({ id: last.id, packet: "late" });
    }
    assert.deepEqual(
      completed.map(({ packet }) => packet),
      packets,
    );
    pool.close();
    assert.equal(pool.failed, failed);
    for (const worker of workers)
      assert.equal(worker.terminate.mock.callCount(), 1);
  }
  return { pool, workers, timers, completed, assertStopped };
}

test("JobPool rejects duplicates with a spare lane and never queues overflow", (t) => {
  const { pool, workers, timers, assertStopped } = fixture(t);
  assert.equal(pool.submit("a", { revision: 1 }), true);
  assert.equal(pool.submit("a", { revision: 2 }), false);
  assert.equal(pool.submit("b", {}), true);
  assert.equal(pool.submit("c", {}), false);
  assert.deepEqual(pool.pending, new Set(["a", "b"]));
  assert.deepEqual(
    workers.map((w) => w.messages.length),
    [1, 1],
  );
  assert.equal(timers.size, 2);
  pool.close();
  assertStopped(false);
});

test("JobPool releases only the replying lane and reuses its key with a fresh ID", (t) => {
  const {
    pool,
    workers: [a, b],
    timers,
    completed,
  } = fixture(t);
  const payload = { revision: 4 };
  pool.submit("a", {});
  pool.submit("b", payload);
  const [first, second] = timers;
  const { id } = b.messages[0];
  assert.deepEqual(b.messages[0], { id, payload });
  assert.notEqual(id, a.messages[0].id);
  b.reply({ id, packet: "mesh" });
  b.reply({ id, packet: "duplicate" });
  assert.deepEqual(completed, [
    { job: { key: "b", id, payload }, packet: "mesh" },
  ]);
  assert.deepEqual(pool.pending, new Set(["a"]));
  assert.equal(timers.size, 1);
  assert.ok(timers.has(first) && !timers.has(second));
  assert.equal(pool.submit("b", { revision: 5 }), true);
  const next = b.messages[1].id;
  assert.notEqual(next, id);
  b.reply({ id: next, packet: "updated" });
  a.reply({ id: a.messages[0].id, packet: "original" });
  assert.deepEqual(
    completed.map(({ packet }) => packet),
    ["mesh", "updated", "original"],
  );
  assert.equal(pool.pending.size, 0);
  assert.equal(timers.size, 0);
  assert.equal(pool.failed, false);
  pool.close();
});

test("JobPool cannot commit an old reply to the same key after reuse", (t) => {
  const {
    pool,
    workers: [worker],
    assertStopped,
  } = fixture(t, { width: 1 });
  assert.equal(pool.submit("a", { revision: 1 }), true);
  const { id } = worker.messages[0];
  worker.reply({ id, packet: "first" });
  assert.equal(pool.submit("a", { revision: 2 }), true);
  worker.reply({ id, packet: "stale" });
  assertStopped(true, ["first"]);
});

test("JobPool with zero lanes stays disabled without reporting failure", (t) => {
  const { workers, assertStopped } = fixture(t, { width: 0 });
  assert.equal(workers.length, 0);
  assertStopped(false);
});

test("JobPool rolls back partial construction when a worker cannot start", (t) => {
  const { workers, assertStopped } = fixture(t, { width: 3, failAt: 1 });
  assert.equal(workers.length, 1);
  assertStopped(true);
});

test("JobPool rejects a throwing dispatch and cancels other work", (t) => {
  const { pool, workers, assertStopped } = fixture(t);
  assert.equal(pool.submit("a", {}), true);
  workers[1].postMessage = () => {
    throw new Error("Cannot clone payload");
  };
  assert.equal(pool.submit("b", {}), false);
  assertStopped(true);
});

for (const [reason, trigger] of [
  ["null envelope", ([a]) => a.reply(null)],
  ["missing packet", ([a]) => a.reply({ id: a.messages[0].id })],
  ["null packet", ([a]) => a.reply({ id: a.messages[0].id, packet: null })],
  ["missing ID", ([a]) => a.reply({ packet: "bad" })],
  [
    "another lane's ID",
    ([a, b]) => a.reply({ id: b.messages[0].id, packet: "wrong" }),
  ],
  [
    "worker-reported failure",
    ([a]) => a.reply({ id: a.messages[0].id, error: "failed" }),
  ],
  ["messageerror", ([a]) => a.onmessageerror(new Event("messageerror"))],
  [
    "error",
    ([a]) => {
      const event = new Event("error", { cancelable: true });
      a.onerror(event);
      assert.equal(event.defaultPrevented, true);
    },
  ],
  [
    "timeout",
    (_, timers) => {
      const [expired] = timers;
      assert.equal(expired.ms, 5000);
      timers.delete(expired);
      expired.run();
    },
  ],
]) {
  test(`JobPool shuts down every lane on ${reason}`, (t) => {
    const { pool, workers, timers, assertStopped } = fixture(t);
    assert.equal(pool.submit("a", {}), true);
    assert.equal(pool.submit("b", {}), true);
    assert.equal(timers.size, 2);
    trigger(workers, timers);
    assertStopped(true);
  });
}
