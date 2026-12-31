import { Group } from "three";
import { createCourier } from "../../engine/anime/index.js";
import { poseCourier } from "./dune-pose.js";

// Dune moves one local origin. Keep its traveller attached so the normal
// scene teardown owns it, even when a courier is visible on the last frame.
export class CourierSlot {
  root = new Group();
  actor = null;
  #revision = 0;
  #closed = false;
  #frame;

  constructor(traveller, open = null) {
    this.traveller = traveller;
    this.open = open;
    this.root.add(traveller.root);
  }
  pose(frame) {
    this.#frame = frame;
    if (this.actor) poseCourier(this.actor, frame);
    else this.traveller.pose(frame);
  }
  replace(raw) {
    if (this.#closed) throw new Error("Courier slot is closed");
    this.#revision++;
    const next = createCourier(raw, this.open);
    try {
      // The pause menu keeps drawing without advancing simulation.
      if (this.#frame) poseCourier(next, this.#frame);
      next.root.traverse((node) => {
        if (node.isMesh) node.castShadow = true;
      });
      this.root.add(next.root);
    } catch (error) {
      next.dispose();
      throw error;
    }
    this.actor?.dispose();
    this.traveller.root.visible = false;
    this.actor = next;
  }
  async importFile(file) {
    if (this.#closed) return false;
    const revision = ++this.#revision;
    if (file.size > 8192) throw new RangeError("Courier file exceeds 8 KiB");
    let text;
    try {
      text = await file.text();
    } catch (error) {
      if (revision !== this.#revision) return false;
      throw error;
    }
    if (revision !== this.#revision) return false;
    this.replace(JSON.parse(text));
    return true;
  }
  restore() {
    this.#revision++;
    this.actor?.dispose();
    this.actor = null;
    this.traveller.root.visible = true;
    if (this.#frame) this.traveller.pose(this.#frame);
  }
  dispose() {
    if (this.#closed) return;
    this.#closed = true;
    this.#frame = null;
    this.restore();
  }
}
