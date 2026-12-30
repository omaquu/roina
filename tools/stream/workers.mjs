// Serialized by page.addInitScript before the game constructs its pool.
export function installWorkerAudit() {
  const query = new URLSearchParams(location.search);
  if (!query.has("qa") || query.get("game") !== "block") return;

  const lanes = [];
  const kernels = { Blood: 0, JS: 0 };
  let terminated = 0;
  window.__streamWorkers = () => ({
    created: lanes.length,
    terminated,
    live: lanes.length - terminated,
    submitted: lanes.reduce((sum, lane) => sum + lane.submitted, 0),
    replied: lanes.reduce((sum, lane) => sum + lane.replied, 0),
    failed: lanes.reduce((sum, lane) => sum + lane.failed, 0),
    kernels: { ...kernels },
    lanes: lanes.map((lane) => ({ ...lane })),
  });
  if (typeof window.Worker !== "function") return;

  // Only inspect plain data fields. Let the native API invoke any getters
  // or reject uncloneable objects itself.
  function field(obj, key) {
    if (!obj || typeof obj !== "object") return;
    try {
      return Object.getOwnPropertyDescriptor(obj, key)?.value;
    } catch {
      return undefined;
    }
  }

  function terrainDispatch(data) {
    const id = field(data, "id");
    if (!Number.isSafeInteger(id) || id < 1) return;
    const p = field(data, "payload");
    const kernel = field(p, "kernel");
    const edits = field(p, "edits");
    if (
      (kernel === "Blood" || kernel === "JS") &&
      Number.isInteger(field(p, "a")) &&
      Number.isInteger(field(p, "b")) &&
      Number.isInteger(field(p, "revision")) &&
      edits &&
      typeof edits === "object"
    )
      return { id, kernel };
  }

  window.Worker = class extends window.Worker {
    #lane;
    #pending;
    #inactive = false;

    constructor(...args) {
      super(...args);
      // Both Vite blob and data-URL wrappers forward the name. If omitted,
      // defer attaching listeners until the first terrain dispatch.
      const name = field(args[1], "name");
      if (name === "roina-voxel") this.#observe();
      else if (name) this.#inactive = true;
    }

    #observe() {
      const lane = {
        id: lanes.length + 1,
        submitted: 0,
        replied: 0,
        failed: 0,
      };
      lanes.push(lane);
      this.#lane = lane;
      // Capture before the pool's handlers can synchronously close all lanes.
      const fail = () => {
        if (this.#inactive) return;
        this.#pending = undefined;
        lane.failed++;
      };
      this.addEventListener("error", fail, true);
      this.addEventListener("messageerror", fail, true);
      this.addEventListener(
        "message",
        ({ data }) => {
          if (this.#pending === undefined || data?.id !== this.#pending) return;
          if (data.error) return fail();
          if (!data.packet) return;
          this.#pending = undefined;
          lane.replied++;
        },
        true,
      );
    }

    terminate(...args) {
      const result = super.terminate(...args);
      if (this.#lane && !this.#inactive) terminated++;
      this.#inactive = true;
      this.#pending = undefined;
      return result;
    }

    postMessage(...args) {
      const dispatch = !this.#inactive && terrainDispatch(args[0]);
      if (!dispatch) return super.postMessage(...args);
      if (!this.#lane) this.#observe();
      try {
        const result = super.postMessage(...args);
        this.#lane.submitted++;
        kernels[dispatch.kernel]++;
        // JobPool permits exactly one outstanding ID per worker. Never
        // retain requests, transferred buffers or a history of replies.
        this.#pending = dispatch.id;
        return result;
      } catch (error) {
        this.#lane.failed++;
        throw error;
      }
    }
  };
}
