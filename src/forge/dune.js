import Pilgrimage from "../games/dune/index.js";
import { embeddedModule } from "../../engine/blood/embedded.js";
import bytes from "../../engine/anime/anime.wasm?url&inline";
import { CourierSlot } from "./slot.js";
import { mountPicker } from "./picker.js";

const open = embeddedModule(bytes);

// Only the optional build registers this subclass. The original Dune draw
// loop still supplies placement, time and ankle contacts to hero.pose().
export default class ForgeDune extends Pilgrimage {
  setup() {
    super.setup();
    const js = this.engine.options.get("kernel") === "js";
    this.hero = new CourierSlot(this.hero, js ? null : open);
    this.scene.add(this.hero.root);
    this.cleanup(() => this.hero.dispose());
    mountPicker(this, this.hero);
  }
  diagnostics() {
    const stats = this.hero.actor?.loft;
    return (
      super.diagnostics() +
      (stats
        ? `\nCourier: ${stats.backend} · ${stats.bloodCalls}/${stats.calls} Blood`
        : "\nCourier: off")
    );
  }
}
