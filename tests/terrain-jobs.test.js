import test from "node:test";
import assert from "node:assert/strict";
import { TerrainJobs } from "../src/games/block/jobs.js";
import { meshPacket } from "../src/games/block/packet.js";

function scene(t, enabled = true, width = 2) {
  const world = {
    s: { x: 0.5, z: 0.5, revision: 0, edits: {} },
    tiles: new Map(),
    kernel: "Blood",
  };
  const sent = [],
    commits = [];
  const scheduler = new TerrainJobs(
    world,
    width,
    () => ({
      postMessage(msg) {
        sent.push({ msg, worker: this });
      },
      terminate() {
        this.closed = true;
      },
    }),
    enabled,
    (a, b, key, data) => {
      assert.equal(world.tiles.has(key), false);
      world.tiles.set(key, data);
      commits.push(key);
    },
  );
  t.after(() => scheduler.close());
  const entry = (a, b) => ({
    a,
    b,
    key: `${a},${b}`,
    revision: world.s.revision,
  });
  const reply = (n) => {
    const {
      worker,
      msg: {
        id,
        payload: { a, b, edits },
      },
    } = sent[n];
    worker.onmessage({ data: { id, packet: meshPacket({ edits }, a, b) } });
  };
  return { world, entry, sent, commits, scheduler, reply };
}

test("terrain control waits for the next draw, the bounded alternative uses a freed lane", (t) => {
  for (const enabled of [false, true]) {
    const { world, entry, sent, commits, scheduler, reply } = scene(t, enabled);
    const ordered = [
      entry(2, 0),
      entry(0, -2),
      entry(2, 1),
      entry(3, 0),
      entry(-4, 0),
    ];
    scheduler.draw(ordered);
    assert.equal(sent.length, 2);
    reply(1);
    reply(0);
    assert.deepEqual(commits, ["0,-2", "2,0"]);
    assert.equal(sent.length, enabled ? 4 : 2);
    if (!enabled)
      scheduler.draw(ordered.filter((e) => !world.tiles.has(e.key)));
    reply(2);
    reply(3);
    assert.equal(sent.length, 4);
    scheduler.draw(ordered.filter((e) => !world.tiles.has(e.key)));
    reply(4);
    assert.equal(world.tiles.size, 5);
    assert.equal(scheduler.accepted, 5);
    assert.equal(scheduler.stale, 0);
    assert.equal(scheduler.refill?.stats.refilled ?? 0, enabled ? 2 : 0);
  }
});
test("an in-flight far job remains valid when movement makes it near but not yet resident", (t) => {
  for (const enabled of [false, true]) {
    const { world, entry, sent, commits, scheduler, reply } = scene(
      t,
      enabled,
      8,
    );
    const far = entry(-2, 1);
    scheduler.draw([far]);
    assert.equal(sent.length, 1);
    world.s.x = -0.5;
    // Synchronous work used its quota on the other two newly near tiles.
    world.tiles.set("-2,0", {});
    world.tiles.set("-2,-1", {});
    scheduler.draw([far]);
    reply(0);
    assert.deepEqual(commits, ["-2,1"]);
    assert.equal(scheduler.stale, 0);
    assert.equal(scheduler.accepted, 1);
    assert.equal(sent.length, 1);
  }
});
test("already attached near meshes are never overwritten by a worker reply", (t) => {
  const { world, entry, commits, scheduler, reply } = scene(t);
  scheduler.draw([entry(-2, 1)]);
  world.s.x = -0.5;
  const immediate = {};
  world.tiles.set("-2,1", immediate);
  reply(0);
  assert.equal(world.tiles.get("-2,1"), immediate);
  assert.equal(scheduler.stale, 1);
  assert.deepEqual(commits, []);
});
test("edit and movement between replies invalidate the actual queued requests", (t) => {
  const { world, entry, sent, commits, scheduler, reply } = scene(t);
  const list = () => [entry(2, 0), entry(2, 1), entry(-3, 0), entry(-4, 0)];
  scheduler.draw(list());
  reply(0);
  assert.equal(sent.length, 3);
  world.s.edits["24,12"] = { 42: 9 };
  world.s.revision++;
  reply(1);
  assert.equal(sent.length, 3);
  assert.equal(scheduler.stale, 1);
  world.s.x = 48.5;
  reply(2);
  assert.equal(scheduler.stale, 2);
  assert.deepEqual(commits, ["2,0"]);
  assert.equal(sent.length, 3);
  scheduler.draw(list().slice(1));
  assert.equal(sent.length, 4);
  assert.equal(sent[3].msg.payload.revision, 1);
  assert.deepEqual(sent[3].msg.payload.edits, world.s.edits);
  reply(3);
  assert.deepEqual(world.tiles.get("2,1"), meshPacket(world.s, 2, 1));
  assert.ok(world.tiles.get("2,1").tile.includes(9));
});
test("no dispatch after closure, when the nearest tile became synchronous, or with a disabled pool", (t) => {
  const { world, entry, sent, scheduler, reply } = scene(t, true, 1);
  scheduler.draw([entry(2, 0), entry(3, 0)]);
  world.s.x = 36.5;
  reply(0);
  assert.equal(sent.length, 1);
  scheduler.draw([entry(5, 0)]);
  assert.equal(sent.length, 2);
  scheduler.close();
  reply(1);
  assert.equal(scheduler.pool.pending.size, 0);
  assert.equal(world.tiles.has("5,0"), false);
  assert.equal(sent[1].worker.closed, true);
  const sync = scene(t, true, 0);
  sync.scheduler.draw([entry(2, 0)]);
  assert.equal(sync.sent.length, 0);
  assert.equal(sync.scheduler.refill, null);
});
