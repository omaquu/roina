// Isolated WebGL readback. The game has no visibility queries or readbacks.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { pathToFileURL } from "node:url";
import { chromium } from "playwright";

const url = pathToFileURL(process.argv[2]).href;
const native = (await readFile(process.argv[3], "utf8"))
  .trim()
  .split("\n")
  .map(JSON.parse);
const { pages, sizes, prefix, vertices } = JSON.parse(
  await readFile(process.argv[4], "utf8"),
);
const roots = pages.length / 21;
const size = (list) => list.reduce((sum, ids) => sum + 2 * ids.length, 0);
const pinned = size(pages.slice(0, roots));
const groups = Array.from({ length: 5 * roots }, (_, i) =>
  size(pages.slice(roots + 4 * i, roots + 4 * i + 4)),
);
const capacity =
  pinned +
  Math.min(2, roots) * Math.max(...groups.slice(0, roots)) +
  4 * Math.max(...groups.slice(roots));
const vertexCapacity =
  prefix +
  Math.min(2, roots) * Math.max(...sizes.slice(0, roots)) +
  4 * Math.max(...sizes.slice(roots));
const browser = await chromium.launch({
  args: ["--enable-unsafe-swiftshader"],
});
const errors = [];
const rows = (items, type) => items.filter((r) => r.type === type);
async function open(suffix) {
  const page = await browser.newPage({
    offline: true,
    viewport: { width: 640, height: 360 },
  });
  page.setDefaultTimeout(90000);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("request", (r) => {
    if (!r.url().startsWith(url)) errors.push(r.url());
  });
  await page.addInitScript(
    ({ vertices, vertexCapacity }) => {
      // Match all 40 bytes of each referenced vertex against the original
      // resident cook. The GL bank uses slot-local indices after streaming.
      const source = atob(vertices);
      const lookup = new Map();
      for (let i = 0; i < source.length; i += 40)
        lookup.set(source.slice(i, i + 40), i / 40);
      if (lookup.size !== source.length / 40) throw Error("Ambiguous fixture");
      const transfers = new WeakMap();
      let remap;
      window.vertexWrites = [];

      const proto = WebGL2RenderingContext.prototype;
      const get = proto.getExtension;
      proto.getExtension = function (name) {
        return name === "WEBGL_multi_draw" ? null : get.call(this, name);
      };
      window.allocations = [];
      window.uploads = [];
      const alloc = proto.bufferData;
      proto.bufferData = function (target, bytes, ...rest) {
        if (target === this.ELEMENT_ARRAY_BUFFER)
          window.allocations.push(bytes);
        return alloc.call(this, target, bytes, ...rest);
      };
      const write = proto.bufferSubData;
      proto.bufferSubData = function (target, offset, data, ...rest) {
        if (target === this.ELEMENT_ARRAY_BUFFER)
          window.uploads.push([offset, data.byteLength]);
        if (target === this.ARRAY_BUFFER) {
          const bank = this.getParameter(this.ARRAY_BUFFER_BINDING);
          if (!transfers.has(bank)) transfers.set(bank, []);
          const bytes = rest[1]
            ? rest[1] * data.BYTES_PER_ELEMENT
            : data.byteLength - (rest[0] ?? 0) * data.BYTES_PER_ELEMENT;
          transfers.get(bank).push([offset, bytes]);
          remap = undefined;
        }
        return write.call(this, target, offset, data, ...rest);
      };
      window.hold = false;
      window.cancelled = 0;
      window.FileReader = class extends FileReader {
        get readyState() {
          return window.hold ? FileReader.LOADING : super.readyState;
        }
        get result() {
          const bytes = super.result;
          if (location.search.includes("corrupt") && bytes)
            new Uint8Array(bytes)[bytes.byteLength - 1] ^= 1;
          return bytes;
        }
        abort() {
          window.cancelled++;
          super.abort();
        }
      };
      const draw = proto.drawElements;
      window.ranges = [];
      proto.drawElements = function (mode, count, type, offset) {
        if (mode !== this.TRIANGLES || type !== this.UNSIGNED_SHORT)
          throw Error("Unexpected geometry bank");
        const data = new Uint16Array(count);
        this.getBufferSubData(this.ELEMENT_ARRAY_BUFFER, offset, data);
        if (!remap) {
          const bank = this.getVertexAttrib(
            0,
            this.VERTEX_ATTRIB_ARRAY_BUFFER_BINDING,
          );
          const old = this.getParameter(this.ARRAY_BUFFER_BINDING);
          this.bindBuffer(this.ARRAY_BUFFER, bank);
          if (
            this.getBufferParameter(this.ARRAY_BUFFER, this.BUFFER_SIZE) !==
            vertexCapacity
          )
            throw Error("Unexpected vertex allocation");
          const raw = new Uint8Array(vertexCapacity);
          this.getBufferSubData(this.ARRAY_BUFFER, 0, raw);
          this.bindBuffer(this.ARRAY_BUFFER, old);
          remap = [];
          for (let i = 0; i < raw.length; i += 40)
            remap.push(
              lookup.get(String.fromCharCode(...raw.subarray(i, i + 40))),
            );
          window.vertexWrites = transfers.get(bank) ?? [];
        }
        window.ranges.push(
          Array.from(data, (id) => {
            if (remap[id] === undefined) throw Error("Invalid GPU vertex");
            return remap[id];
          }),
        );
        if (window.ranges.length > 8192) throw Error("Unexpected draw count");
        return draw.call(this, mode, count, type, offset);
      };
    },
    { vertices, vertexCapacity },
  );
  await page.goto(url + suffix);
  await page.waitForFunction(
    () =>
      window.roina ||
      ["error", "complete"].includes(document.body.dataset.state),
  );
  assert.notEqual(
    await page.getAttribute("body", "data-state"),
    "error",
    await page.textContent("#status"),
  );
  return page;
}

function verify(cuts, actual, writes, vertexWrites) {
  const resident = new Set();
  const expected = [];
  let previous = -1;
  for (const cut of cuts) {
    assert.equal(cut.failed, -1);
    assert.equal(cut.pinned, pinned);
    assert.equal(cut.capacity, capacity);
    assert.equal(cut.uploaded, groups[cut.loaded] ?? 0);
    assert.equal(cut.vertex_pinned, prefix);
    assert.equal(cut.vertex_capacity, vertexCapacity);
    assert.equal(cut.vertex_uploaded, sizes[cut.loaded] ?? 0);
    if (cut.evicted >= 0) assert.ok(resident.delete(cut.evicted));
    if (cut.loaded >= 0) {
      assert.equal(cut.loaded, previous);
      assert.ok(!resident.has(cut.loaded));
      resident.add(cut.loaded);
    }
    previous = cut.pending;
    assert.ok(resident.size <= 6 && cut.resident <= capacity);
    assert.equal(
      cut.resident,
      pinned + [...resident].reduce((n, p) => n + groups[p], 0),
    );
    assert.equal(
      cut.vertex_resident,
      prefix + [...resident].reduce((n, p) => n + sizes[p], 0),
    );
    assert.ok(cut.vertex_resident <= vertexCapacity);
    // The sample always fits in the frustum. Verify a disjoint, complete
    // cut and both ancestors of every selected leaf before GL comparison.
    let cursor = 0;
    for (const id of cut.ids) {
      const start =
        id < roots
          ? 16 * id
          : id < 5 * roots
            ? 4 * (id - roots)
            : id - 5 * roots;
      assert.equal(start, cursor);
      cursor += id < roots ? 16 : id < 5 * roots ? 4 : 1;
      for (let k = id; k >= roots; ) {
        k = Math.floor((k - roots) / 4);
        assert.ok(resident.has(k));
      }
      expected.push(pages[id]);
    }
    assert.equal(cursor, 16 * roots);
    assert.equal(size(cut.ids.map((id) => pages[id])), 6 * cut.triangles);
  }
  assert.equal(actual.length, expected.length);
  for (let i = 0; i < actual.length; i++)
    assert.deepEqual(actual[i], expected[i]);
  assert.deepEqual(
    writes.map(([, n]) => n),
    [
      ...pages.slice(0, roots).map((page) => page.length * 2),
      ...cuts.map((c) => c.uploaded).filter(Boolean),
    ],
  );
  const privateWrites = vertexWrites.filter(([offset]) => offset !== 0);
  assert.deepEqual(
    privateWrites.map(([, n]) => n),
    cuts.map((c) => c.vertex_uploaded).filter(Boolean),
  );
  for (const [offset, bytes] of privateWrites)
    assert.ok(offset >= prefix && offset + bytes <= vertexCapacity);
  for (const [offset, bytes] of writes.slice(roots))
    assert.ok(offset >= pinned && offset + bytes <= capacity);
}

async function live() {
  const game = await open("?qa");
  await game.waitForFunction(() => window.ranges.length >= 5);
  assert.deepEqual(await game.evaluate(() => window.ranges[0]), pages[0]);
  // Exclude the HUD to verify that the geometry itself changes.
  const snapshot = () =>
    game.screenshot({
      clip: { x: 220, y: 56, width: 200, height: 250 },
    });
  const initial = await snapshot();
  await game.keyboard.press("c");
  // Wait through two frames with the key released so the next edge is distinct.
  await game.waitForFunction(() =>
    window.ranges.slice(-3).every((ids) => ids.length === 850 * 3),
  );
  const coarse = await snapshot();
  assert.ok(!coarse.equals(initial));
  await game.keyboard.press("c");
  await game.waitForFunction(
    () =>
      window.ranges.length >= 13 &&
      window.ranges.slice(-13).reduce((n, ids) => n + ids.length, 0) ===
        1336 * 3,
  );
  const mixed = await game.evaluate(() => window.ranges.slice(-13));
  assert.deepEqual(mixed, [pages[1], ...pages.slice(9)]);
  const detail = await snapshot();
  assert.ok(!detail.equals(initial) && !detail.equals(coarse));
  // Delay the next actual read across reset and a camera-mode jump.
  await game.evaluate(() => {
    window.hold = true;
  });
  await game.keyboard.press("r");
  await game.waitForFunction(() =>
    window.ranges.slice(-4).every((ids) => ids.length === 850 * 3),
  );
  await game.keyboard.press("c");
  await game.waitForFunction(() => window.cancelled > 0);
  assert.ok((await snapshot()).equals(coarse));
  await game.keyboard.press("r");
  await game.waitForFunction(() => roina.frames >= 5);
  const loss = await game.locator("#screen").evaluate((c) => {
    const ext = c.getContext("webgl2").getExtension("WEBGL_lose_context");
    ext?.loseContext();
    return !!ext;
  });
  assert.ok(loss);
  await game.waitForSelector('body[data-state="error"] #restart');
  assert.match(await game.textContent("#status"), /context.*lost/i);
  await game.evaluate(() => {
    window.ranges.length = 0;
    window.hold = false;
  });
  await game.click("#restart");
  await game.waitForFunction(
    () =>
      document.body.dataset.state === "running" && window.ranges.length >= 5,
  );
  assert.deepEqual(
    await game.evaluate(() => window.ranges.slice(-4)),
    pages.slice(1, 5),
  );
  assert.ok(
    (await snapshot()).equals(initial),
    "Device restart changed geometry",
  );
  await game.close();

  const corrupt = await open("?qa&profile&corrupt");
  await corrupt.waitForFunction(() => roina.frames >= 8);
  const fault = await corrupt.evaluate(() => roinaProfile.rows);
  assert.ok(rows(fault, "meshtree").some((r) => r.failed === 0));
  assert.ok(rows(fault, "meshtree").every((r) => r.resident === 5100));
  assert.deepEqual(await corrupt.evaluate(() => window.uploads), [[0, 5100]]);
  assert.ok(rows(fault, "meshtree").every((r) => r.vertex_resident === prefix));
  assert.ok(
    await corrupt.evaluate(() =>
      window.vertexWrites.every(([offset]) => offset === 0),
    ),
  );
  await corrupt.close();
}

async function orbit() {
  const game = await open("?qa&profile");
  await game.keyboard.down("w");
  await game.keyboard.down("d");
  await game.waitForFunction(() => roina.frames >= 130);
  const trip = await game.evaluate(() => ({
    cuts: roinaProfile.rows.filter((r) => r.type === "meshtree"),
    actual: window.ranges,
    writes: window.uploads,
    vertexWrites: window.vertexWrites,
  }));
  verify(trip.cuts, trip.actual, trip.writes, trip.vertexWrites);
  const evictions = trip.cuts.filter((r) => r.evicted >= 0).length;
  assert.ok(evictions > 0 && capacity < size(pages));
  console.log(
    "Orbit verified",
    evictions,
    "replacements within",
    capacity,
    "of",
    size(pages),
    "bytes.",
  );
  await game.close();
}

try {
  const bench = await open("?qa&benchmark");
  await bench.waitForFunction(() =>
    ["complete", "error"].includes(document.body.dataset.state),
  );
  const web = await bench.evaluate(() => roinaProfile.rows);
  const cuts = rows(web, "meshtree");
  assert.equal(cuts.length, 96);
  assert.deepEqual(cuts, rows(native, "meshtree"));
  assert.deepEqual(rows(web, "result"), rows(native, "result"));
  assert.equal(rows(web, "result").length, 1);
  assert.deepEqual(await bench.evaluate(() => window.allocations), [capacity]);
  const actual = await bench.evaluate(() => window.ranges);
  verify(
    cuts,
    actual,
    await bench.evaluate(() => window.uploads),
    await bench.evaluate(() => window.vertexWrites),
  );
  await bench.close();
  if (roots === 1) {
    const counts = new Set(cuts.map((r) => r.triangles));
    for (const n of [850, 1114, 1400])
      assert.ok(counts.has(n), "Missing tier " + n);
    assert.ok(cuts.some((r) => r.triangles > 1114 && r.triangles < 1400));
    await live();
  } else {
    await orbit();
  }
  assert.deepEqual(errors, []);
  console.log(
    roots,
    "roots, 96 matching selections and",
    size(actual) / 2,
    "WebGL indices.",
  );
} finally {
  await browser.close();
}
