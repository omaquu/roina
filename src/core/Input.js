// A single event inbox. Edges survive zero-step frames, never repeat on catch-up steps.
export class Input {
  constructor(canvas, signal) {
    this.keys = new Set();
    this.pressed = new Set();
    this.released = new Set();
    this.x = this.y = 0;
    this.reset();
    const bind = (o, type, cb) => o.addEventListener(type, cb, { signal });
    const press = (k) => {
      if (!this.keys.has(k)) this.pressed.add(k);
      this.keys.add(k);
    };
    const release = (k) => {
      if (this.keys.delete(k)) this.released.add(k);
    };
    bind(window, "keydown", (e) => {
      if (
        e.target.matches("input,select,textarea") ||
        e.ctrlKey ||
        e.altKey ||
        e.metaKey ||
        e.repeat
      )
        return;
      if (e.target.closest("button")) return;
      if (e.code === "Space" || e.code.startsWith("Arrow")) e.preventDefault();
      press(e.code);
    });
    bind(window, "keyup", (e) => release(e.code));
    bind(window, "blur", () => this.reset());
    // A docked instrument strip changes the playable rectangle. Avoid a DOM
    // measurement on every mousemove; resize and pointer-down refresh it.
    let rect;
    this.resize = () => {
      rect = canvas.getBoundingClientRect();
    };
    const point = (e) => {
      if (this.locked) return;
      if (!rect) this.resize();
      if (!rect.width || !rect.height) return;
      this.x = (2 * (e.clientX - rect.left)) / rect.width - 1;
      this.y = 1 - (2 * (e.clientY - rect.top)) / rect.height;
    };
    bind(canvas, "pointerdown", (e) => {
      this.resize();
      point(e);
      press("Mouse" + e.button);
      if (!this.locked) canvas.setPointerCapture?.(e.pointerId);
    });
    bind(window, "pointerup", (e) => release("Mouse" + e.button));
    bind(canvas, "pointercancel", () => this.reset());
    bind(document, "mousemove", (e) => {
      if (this.locked || e.target === canvas) {
        point(e);
        this.dx += e.movementX;
        this.dy += e.movementY;
      }
    });
    bind(canvas, "contextmenu", (e) => e.preventDefault());
    bind(canvas, "wheel", (e) => {
      this.wheel += e.deltaY;
    });
    const act = (e) => {
      const el = e.target.closest("[data-action]");
      if (el) {
        this.action = el.dataset.action;
        el.blur();
      }
    };
    bind(document, "pointerdown", act);
    bind(document, "click", (e) => {
      if (!e.detail) act(e);
    });
  }
  get locked() {
    return !!document.pointerLockElement;
  }
  down(k) {
    return this.keys.has(k);
  }
  tap(k) {
    return this.pressed.has(k);
  }
  up(k) {
    return this.released.has(k);
  }
  consume() {
    this.dx = this.dy = this.wheel = 0;
    this.action = "";
    this.pressed.clear();
    this.released.clear();
  }
  reset() {
    this.consume();
    this.keys.clear();
  }
}
