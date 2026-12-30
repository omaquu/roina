import { BaseGame } from "../../core/BaseGame.js";
import { embeddedModule } from "../../../engine/blood/embedded.js";
import { makeSand } from "../../../engine/sand/kernel.js";
import { makeSandMaterial } from "../../../engine/sand/material.js";
import bytes from "../../../engine/sand/sand.wasm?url&inline";
import descentBytes from "../../../engine/descent/descent.wasm?url&inline";
import { makeDescent } from "../../../engine/descent/kernel.js";
import { create } from "./sim.js";
import { sound } from "../expedition/view.js";
import { DuneTracks } from "./tracks.js";
import { DuneGround } from "./ground.js";
import { DuneContact } from "./contact.js";
import { makeSpray } from "./spray.js";
import { makeWake } from "./wake.js";
import { makeSunfins } from "./sunfins.js";
import { makeTraveller } from "./traveller.js";
import { DuneCamera } from "./camera.js";
import { DuneControls } from "./controls.js";
import { daylight } from "./daylight.js";
import { makeObservatory } from "./observatory.js";
import { makeBrushland } from "./brushland.js";
import { makeMesas } from "./mesas.js";
import { routeMarkers } from "./markers.js";
import { fieldGuide } from "./hud.js";

const load = embeddedModule(bytes);
const loadDescent = embeddedModule(descentBytes);
const tints = [
  0xe09447, 0xefaf7d, 0xf09156, 0xf2cbb1, 0xd78b56, 0xe3c4a4, 0xb79bb2,
  0xe7a977, 0xffc56c,
];

export default class Pilgrimage extends BaseGame {
  reviewShots = { hero: 0, ground: 1, traveller: 2, wide: 3 };
  diagnostics() {
    const r = this.tracks.reading();
    return `Sand: ${r.enabled ? r.backend : "off"} · ${r.bloodSteps}/${r.steps} Blood\n${r.bloodStamps} imprints (Blood) · ${r.pages} pages · ${r.evicted} retired\nSlide: ${r.slide.backend} · ${r.slide.bloodSteps}/${r.slide.solverSteps} Blood`;
  }
  setup() {
    const s = (this.s = create());
    const js = this.engine.options.get("kernel") === "js";
    this.spray = makeSpray(this.engine.reduce);
    this.wake = makeWake(this.engine.reduce);
    this.tracks = new DuneTracks(
      s,
      js ? null : () => makeSand(load()),
      this.spray,
      js ? null : () => makeDescent(loadDescent()),
    );
    this.materialRig = makeSandMaterial();
    this.sheet = new DuneGround(
      this.tracks.surface.store,
      this.materialRig.material,
    );
    this.hero = makeTraveller();
    this.contact = new DuneContact();
    this.lens = new DuneCamera(this.camera, this.engine.reduce);
    this.lightingRig = daylight(this);
    this.controls = new DuneControls(this);
    this.dial = makeObservatory();
    this.fins = makeSunfins();
    this.brushland = makeBrushland();
    this.scene.add(
      this.hero.root,
      this.sheet.mesh,
      this.spray.root,
      this.wake.root,
      this.fins,
      this.dial.root,
      this.brushland.root,
      makeMesas(),
    );
    this.markers = routeMarkers(this.scene, this.engine.reduce);
    this.guide = fieldGuide(this);
  }
  environment(hour, weather) {
    this.lightingRig.skyTime(hour, weather);
  }
  step(dt, i) {
    const level = this.s.level,
      enabled = this.tracks.enabled;
    this.controls.sample(i);
    this.tracks.step(dt, i);
    if (level !== this.s.level || enabled !== this.tracks.enabled)
      this.wake.clear();
    if (this.tracks.enabled)
      this.wake.advance(dt, this.s, this.tracks.frame, this.tracks.height);
    sound(this);
  }
  draw(dt) {
    const { s, hero, tracks } = this;
    const { x, y, z, level, yaw } = s;
    if (this.level !== level) {
      this.level = level;
      this.fins.visible = level === 0;
      this.brushland.place(level);
      this.materialRig.setTint(tints[level]);
    }
    this.sheet.follow(x, z, level, tracks.enabled);
    this.materialRig.setContacts(tracks.frame);
    hero.root.position.set(x, y, -z);
    hero.root.rotation.y = -yaw;
    hero.pose(this.contact.pose(s, tracks.frame, tracks.height));
    this.dial.follow(s);
    this.markers(s);
    this.lightingRig.follow(x, y, -z);
    this.lens.follow(s, dt);
    this.guide();
  }
}
