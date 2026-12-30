import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { installWorkerAudit } from "../tools/stream/workers.mjs";

// Run the same serialized function Playwright gets, without module scope.
function page(search = "?qa&game=block", Worker = EventTarget) {
  const context = { location: { search }, URLSearchParams, Worker };
  context.window = context;
  runInNewContext(`(${installWorkerAudit})()`, context);
  return context;
}

class WorkerPort extends EventTarget {
  constructor(...args) {
    super();
    this.args = args;
  }
  postMessage(...args) {
    this.sent = args;
    const [data, options] = args;
    return structuredClone(
      data,
      Array.isArray(options) ? { transfer: options } : options,
    );
  }
  terminate() {
    return ++this.stops;
  }
  stops = 0;
  emit(data) {
    this.dispatchEvent(new MessageEvent("message", { data }));
  }
}

const named = { name: "roina-voxel" };
const job = (id, kernel = "Blood") => ({
  id,
  payload: { a: -1, b: 2, revision: 0, kernel, edits: {} },
});
const lane = (id, submitted = 0, replied = 0, failed = 0) => ({
  id,
  submitted,
  replied,
  failed,
});

const empty = {
  created: 0,
  terminated: 0,
  live: 0,
  submitted: 0,
  replied: 0,
  failed: 0,
  kernels: { Blood: 0, JS: 0 },
  lanes: [],
};

test("only Block QA pages opt in; jobs=0 starts with an empty audit", () => {
  for (const search of ["?game=block", "?qa", "?qa&game=other"]) {
    const p = page(search);
    assert.equal(p.Worker, EventTarget);
    assert.equal(p.__streamWorkers, undefined);
  }
  const p = page("?jobs=0&game=block&qa");
  assert.deepEqual(structuredClone(p.__streamWorkers()), empty);
  const blocked = page("?qa&game=block", null);
  assert.equal(blocked.Worker, null);
  assert.deepEqual(structuredClone(blocked.__streamWorkers()), empty);
});

test("kernel snapshots track the posted payload, not the configured mode", () => {
  const p = page("?qa&game=block&kernel=Blood", WorkerPort);
  const w = new p.Worker("blob:terrain", named);
  const message = job(1, "JS");
  w.postMessage(message);
  const first = p.__streamWorkers();
  message.payload.kernel = "Blood";
  w.emit({ id: 1, packet: {} });
  w.postMessage(job(2, "Blood"));
  assert.deepEqual(structuredClone(first.kernels), { Blood: 0, JS: 1 });
  const current = p.__streamWorkers();
  assert.deepEqual(structuredClone(current.kernels), { Blood: 1, JS: 1 });
  current.kernels.JS = -1;
  assert.deepEqual(structuredClone(p.__streamWorkers().kernels), {
    Blood: 1,
    JS: 1,
  });
});

test("identify named and unnamed terrain lanes, not unrelated traffic", () => {
  const p = page("?qa&game=block&jobs=0", WorkerPort);
  for (const options of [{ name: "other" }, undefined]) {
    const w = new p.Worker("blob:other", options);
    w.postMessage(options ? job(1) : { id: 1, payload: { a: 0, b: 0 } });
    for (const type of ["message", "error", "messageerror"])
      assert.equal(getEventListeners(w, type).length, 0);
    w.terminate();
  }
  assert.deepEqual(structuredClone(p.__streamWorkers()), empty);

  // Do not infer the result from jobs=0: unexpected use must be visible.
  const a = new p.Worker("blob:terrain", named);
  const b = new p.Worker("data:text/javascript,...", { name: undefined });
  assert.ok(a instanceof WorkerPort);
  assert.equal(a.args[1], named);
  const before = p.__streamWorkers();
  assert.deepEqual(structuredClone(before.lanes), [lane(1)]);
  a.postMessage({ id: 1, payload: { debug: true } });
  a.postMessage(job(1, "js"));
  a.postMessage(job(0, "JS"));
  a.postMessage({ id: 1, payload: { kernel: "Blood" } });
  a.postMessage(job(1));
  b.postMessage(job(2, "JS"));
  a.emit({ id: 2, packet: {} });
  b.emit({ id: 1, error: "wrong lane" });
  b.emit({ id: 2, packet: {} });
  b.emit({ id: 2, packet: {} });
  assert.deepEqual(structuredClone(p.__streamWorkers()), {
    ...empty,
    created: 2,
    live: 2,
    submitted: 2,
    replied: 1,
    kernels: { Blood: 1, JS: 1 },
    lanes: [lane(1, 1), lane(2, 1, 1)],
  });
  a.emit({ id: 1, packet: {} });
  assert.deepEqual(structuredClone(before.lanes), [lane(1)]);
  before.lanes[0].submitted = -1;
  assert.deepEqual(structuredClone(p.__streamWorkers().lanes), [
    lane(1, 1, 1),
    lane(2, 1, 1),
  ]);
});

test("termination counts once, late deliveries stay observable but cannot credit a restart", () => {
  const p = page(undefined, WorkerPort);
  const old = new p.Worker("blob:terrain", named);
  const received = [];
  old.addEventListener("message", (e) => received.push(e.data));
  old.postMessage(job(1));
  assert.equal(old.terminate(), 1);
  assert.equal(old.terminate(), 2);
  const next = new p.Worker("blob:terrain", named);
  next.postMessage(job(1));
  const late = { id: 1, packet: {} };
  old.emit(late);
  old.dispatchEvent(new Event("error"));
  old.postMessage(job(2));
  assert.equal(received[0], late);
  assert.deepEqual(structuredClone(p.__streamWorkers()), {
    ...empty,
    created: 2,
    terminated: 1,
    live: 1,
    submitted: 2,
    kernels: { Blood: 2, JS: 0 },
    lanes: [lane(1, 1), lane(2, 1)],
  });
  next.emit({ id: 1, packet: {} });
  next.terminate();
  assert.equal(p.__streamWorkers().live, 0);
  assert.equal(p.__streamWorkers().replied, 1);
});

test("worker failures remain visible to the pool even when it closes immediately", () => {
  const p = page(undefined, WorkerPort);
  for (const type of ["error", "messageerror", "message"]) {
    const w = new p.Worker("blob:terrain", named);
    if (type !== "error") w.postMessage(job(1));
    const event = new MessageEvent(type, {
      cancelable: true,
      data: { id: 1, error: "worker failed" },
    });
    let received;
    w.addEventListener(type, (e) => {
      received = e;
      if (!e.defaultPrevented) w.terminate();
      e.preventDefault();
    });
    assert.equal(w.dispatchEvent(event), false);
    assert.equal(received, event);
  }
  assert.deepEqual(structuredClone(p.__streamWorkers()), {
    ...empty,
    created: 3,
    terminated: 3,
    submitted: 2,
    failed: 3,
    kernels: { Blood: 2, JS: 0 },
    lanes: [lane(1, 0, 0, 1), lane(2, 1, 0, 1), lane(3, 1, 0, 1)],
  });
});

test("forwards both transfer overloads; only successful dispatch counts", () => {
  const p = page(undefined, WorkerPort);
  const w = new p.Worker("blob:terrain");
  for (const id of [1, 2]) {
    const buffer = new ArrayBuffer(16);
    const options = id === 1 ? [buffer] : { transfer: [buffer] };
    const message = { ...job(id), buffer };
    const copy = w.postMessage(message, options);
    assert.equal(w.sent[0], message);
    assert.equal(w.sent[1], options);
    assert.equal(copy.buffer.byteLength, 16);
    assert.equal(buffer.byteLength, 0);
    w.emit({ id, packet: {} });
  }
  const buffer = new ArrayBuffer(8);
  assert.throws(() => w.postMessage(job(3, "JS"), [buffer, buffer]), {
    name: "DataCloneError",
  });
  w.emit({ id: 3, packet: {} });
  assert.deepEqual(structuredClone(p.__streamWorkers().kernels), {
    Blood: 2,
    JS: 0,
  });
  assert.deepEqual(structuredClone(p.__streamWorkers().lanes), [
    lane(1, 2, 2, 1),
  ]);
});

test("inspection does not rerun accessors or replace native errors", () => {
  const error = new Error("constructor rejected");
  class Restricted extends WorkerPort {
    constructor(url, options) {
      if (!url) throw error;
      super(url, options.name);
    }
  }
  const p = page(undefined, Restricted);
  assert.throws(
    () => new p.Worker(null, named),
    (e) => e === error,
  );
  let reads = 0;
  const w = new p.Worker("blob:other", {
    get name() {
      reads++;
      return "";
    },
  });
  w.postMessage({
    get payload() {
      reads++;
      return {};
    },
  });
  const message = job(1);
  Object.defineProperty(message.payload, "kernel", {
    get() {
      reads++;
      return "JS";
    },
  });
  assert.equal(w.postMessage(message).payload.kernel, "JS");
  assert.equal(reads, 3);
  assert.deepEqual(structuredClone(p.__streamWorkers()), empty);
});
