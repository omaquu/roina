import test from "node:test";
import assert from "node:assert/strict";
import { Input } from "../src/core/Input.js";
test("canvas-relative NDC tracks the game viewport when the lab strip moves or folds", (t) => {
  const canvas = new EventTarget(),
    ctrl = new AbortController();
  let height = 600,
    top = 120;
  canvas.getBoundingClientRect = () => ({ left: 90, top, width: 1100, height });
  for (const [k, v] of Object.entries({
    window: new EventTarget(),
    document: new EventTarget(),
    innerWidth: 1280,
    innerHeight: 720,
  })) {
    const prev = Object.getOwnPropertyDescriptor(globalThis, k);
    Object.defineProperty(globalThis, k, { value: v, configurable: true });
    t.after(() => {
      if (prev) Object.defineProperty(globalThis, k, prev);
      else delete globalThis[k];
    });
  }
  const i = new Input(canvas, ctrl.signal);
  const click = (clientX, clientY) =>
    canvas.dispatchEvent(
      Object.assign(new Event("pointerdown"), { clientX, clientY, button: 2 }),
    );
  click(640, 420);
  assert.deepEqual([i.x, i.y], [0, 0]);
  assert.ok(i.tap("Mouse2"));
  i.consume();
  assert.ok(!i.tap("Mouse2"));
  click(90, 120);
  assert.deepEqual([i.x, i.y], [-1, 1]);
  height = 680;
  top = 40;
  click(640, 380);
  assert.deepEqual([i.x, i.y], [0, 0]);
  click(1190, 720);
  assert.deepEqual([i.x, i.y], [1, -1]);
  ctrl.abort();
  click(90, 120);
  assert.deepEqual([i.x, i.y], [1, -1]);
});
