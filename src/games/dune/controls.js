// Diagnostic switches are local to Dune; none of them change global engine
// defaults, the URL, or any of the other games. See the accompanying HUD.
export class DuneControls {
  constructor(game) {
    this.game = game;
    const {
      engine: { options },
      tracks,
      lens,
      lightingRig,
    } = game;
    const view = options.get("view"),
      light = options.get("light");
    lens.set(/^[0-3]$/.test(view) ? Number(view) : 0);
    lightingRig.set(/^[0-2]$/.test(light) ? Number(light) : 0);
    this.surface(options.get("pom") === "0" ? 1 : 0);
    tracks.enable(options.get("sand") !== "0");
  }
  surface(n) {
    this.detail = n;
    this.game.materialRig.setParallax(n === 0);
    this.game.materialRig.setRelief(n === 2 ? 0 : 0.028);
  }
  sample(i) {
    const { lens, lightingRig, tracks, engine } = this.game;
    if (i.tap("KeyC") || i.action === "sand-view") lens.next();
    if (i.tap("KeyL") || i.action === "sand-light") {
      engine.override = false;
      lightingRig.set((lightingRig.index + 1) % 3);
    }
    if (i.tap("KeyV") || i.action === "sand-detail")
      this.surface((this.detail + 1) % 3);
    if (i.tap("KeyG") || i.action === "sand-physical")
      tracks.enable(!tracks.enabled);
  }
}
