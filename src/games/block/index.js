import * as T from "three";
import { BaseGame } from "../../core/BaseGame.js";
import {
  create,
  simulate,
  slots,
  blocks,
  names,
  palette,
  picks,
  height,
  sea,
} from "./sim.js";
import { surface, mesh, size, geometry, chunkEdits } from "./terrain.js";
import TerrainWorker from "./terrain.worker.js?worker&inline";
import { JobPool } from "../../../engine/jobs/pool.js";
import { hash, mix, clamp, tau, price } from "../atlas/math.js";
import { Batch, hud, audio, bar } from "../atlas/view.js";

export default class Block extends BaseGame {
  setup() {
    this.lockPointer = true;
    this.s = create();
    this.b = new Batch(this.scene);
    this.hand = new Batch(this.camera);
    this.tiles = new Map();
    const options = new URLSearchParams(location.search);
    const request = options.get("jobs");
    this.kernel = options.get("kernel") === "js" ? "JS" : "Blood";
    const auto = Math.max(
      1,
      Math.min(4, (navigator.hardwareConcurrency || 2) - 1),
    );
    const width = /^[0-8]$/.test(request) ? Number(request) : auto;
    this.accepted = 0;
    this.stale = 0;
    this.pool = new JobPool(
      width,
      () => new TerrainWorker({ name: "roina-voxel" }),
      ({ key, payload: { a, b, revision } }, packet) => {
        const { x, z } = this.s;
        if (
          this.tiles.has(key) ||
          this.s.revision !== revision ||
          Math.hypot(a - Math.floor(x / size), b - Math.floor(z / size)) > 4.4
        ) {
          this.stale++;
          return;
        }
        this.attach(a, b, key, geometry(packet));
        this.accepted++;
      },
    );
    this.cleanup(() => this.pool.close());
    this.mat = surface();
    this.rev = 0;
    this.camera.fov = 73;
    this.camera.updateProjectionMatrix();
    this.sun.castShadow = false;
    this.wire = new T.LineSegments(
      new T.EdgesGeometry(new T.BoxGeometry(1.007, 1.007, 1.007)),
      new T.LineBasicMaterial({ color: 0xfff1af }),
    );
    this.scene.add(this.wire);
    this.glow = new T.PointLight(0xffdaae, 10, 9);
    this.scene.add(this.glow);
    this.water = new T.Mesh(
      new T.PlaneGeometry(136, 136),
      new T.MeshStandardMaterial({
        color: 0x26c8d3,
        roughness: 0.27,
        transparent: true,
        opacity: 0.8,
      }),
    );
    this.water.rotation.x = -Math.PI / 2;
    this.scene.add(this.water);
    this.stepColor = -1;
  }
  step(dt, i) {
    simulate(this.s, dt, i);
    audio(this);
  }
  get jobStats() {
    return {
      kernel: this.pool.lanes.length ? this.kernel : "JS sync",
      workers: this.pool.lanes.length,
      accepted: this.accepted,
      stale: this.stale,
      failed: this.pool.failed,
    };
  }
  attach(a, b, k, g) {
    const obj = new T.Mesh(g, this.mat);
    this.scene.add(obj);
    this.tiles.set(k, { a, b, obj });
  }
  stream() {
    const s = this.s,
      x = Math.floor(s.x / size),
      z = Math.floor(s.z / size),
      pending = [];
    const edits =
      s.revision === this.rev
        ? []
        : s.dirty.slice(-Math.min(s.revision - this.rev, 32));
    this.rev = s.revision;
    for (const [key, p] of this.tiles) {
      if (Math.hypot(p.a - x, p.b - z) > 4.4) {
        p.obj.removeFromParent();
        p.obj.geometry.dispose();
        this.tiles.delete(key);
      } else if (
        edits.length &&
        edits.some(
          ([a, b]) =>
            Math.abs(a - p.a * size - 5.5) < 7 &&
            Math.abs(b - p.b * size - 5.5) < 7,
        )
      ) {
        p.obj.geometry.dispose();
        p.obj.geometry = mesh(s, p.a, p.b);
      }
    }
    for (let a = x - 4; a <= x + 4; a++)
      for (let b = z - 4; b <= z + 4; b++) {
        const k = a + "," + b,
          d = Math.hypot(a - x, b - z);
        if (d <= 4.4 && !this.tiles.has(k)) pending.push({ a, b, k, d });
      }
    pending.sort((a, b) => a.d - b.d);
    // Keep spawn and edits immediately visible. No worker support: original JS path.
    let quota = this.tiles.size ? 2 : 12;
    for (const { a, b, k, d } of pending) {
      if (!this.pool.lanes.length || d < 1.5) {
        if (!quota--) break;
        this.attach(a, b, k, mesh(s, a, b));
      } else if (!this.pool.pending.has(k)) {
        if (this.pool.pending.size === this.pool.lanes.length) break;
        if (
          !this.pool.submit(k, {
            a,
            b,
            kernel: this.kernel,
            revision: s.revision,
            edits: chunkEdits(s, a, b),
          })
        )
          break;
      }
    }
  }
  draw() {
    const s = this.s,
      t = s.t,
      b = this.b,
      day = clamp(s.light * 1.6 + 0.5, 0, 1),
      cave = s.y < height(Math.floor(s.x), Math.floor(s.z)) - 1;
    const tone = Math.round(day * 48) + (cave ? 50 : 0);
    if (this.stepColor !== tone) {
      this.stepColor = tone;
      const col = (a, c) => new T.Color(a).lerp(new T.Color(c), day);
      this.world({
        sky: col(0x101539, 0x1759ed),
        horizon: col(0x61365e, 0x9ddfff),
        fog: cave ? 0x251e40 : col(0x212145, 0x9ccdff),
        density: cave ? 0.08 : 0.015,
        power: mix(0.27, 2.38, day),
        fill: mix(0.62, 1.75, day),
        sun: col(0x9caaff, 0xffefcf),
      });
    }
    this.stream();
    this.water.position.set(s.x, sea + Math.sin(t * 1.6) * 0.035, s.z);
    this.water.visible = !cave;
    this.camera.rotation.set(s.pitch, -s.yaw, 0, "YXZ");
    this.camera.position.set(
      s.x,
      s.y + 1.54 + (s.walking ? Math.sin(s.pace * 2) * 0.034 : 0),
      s.z,
    );
    this.glow.position.copy(this.camera.position);
    this.glow.intensity = cave || s.night ? 13 : 0.6;
    this.wire.visible = !!s.target;
    if (s.target) {
      const { x, y, z } = s.target;
      this.wire.position.set(x + 0.5, y + 0.5, z + 0.5);
    }
    b.begin();
    if (!cave) {
      for (let j = 0; j < 52; j++) {
        const a = hash(j) * tau,
          r = 55 + hash(j, 8) * 19,
          x = s.x + Math.cos(a) * r,
          z = s.z + Math.sin(a) * r,
          h = 19 + hash(j, 2) * 22;
        for (let k = 0; k < 10; k++)
          b.box(
            x,
            9 + (h * k) / 10,
            z,
            24 - 2.4 * k,
            h / 10 + 0.2,
            21 - k * 2,
            k >= 7 ? 0xf9fcff : 0x70618b,
          );
        if (j % 2 === 0) {
          b.box(
            s.x + Math.cos(a + t * 0.004) * 44,
            31 + hash(j) * 7,
            s.z + Math.sin(a + t * 0.004) * 44,
            13,
            1.2,
            5,
            0xf3faff,
          );
          b.box(
            s.x + Math.cos(a + t * 0.004) * 44 + 2,
            32.2 + hash(j) * 7,
            s.z + Math.sin(a + t * 0.004) * 44,
            5,
            1.8,
            4,
            0xfffefa,
          );
        }
      }
      for (let i = -13; i < 14; i++)
        for (let j = -13; j < 14; j++) {
          const x = Math.floor(s.x) + i,
            z = Math.floor(s.z) + j,
            y = height(x, z) + 1,
            r = hash(x, z, 36);
          if (s.edits[x + "," + z] || r > 0.45) continue;
          if (y < sea) {
            if (r < 0.135)
              b.box(
                x + 0.5,
                sea + 0.045,
                z + 0.5,
                0.8,
                0.019,
                0.067,
                0x9cf7f4,
                Math.sin(t + r) * 0.11,
              );
            continue;
          }
          if (y < 16 || y > 23) continue;
          for (let k = 0; k < 3; k++) {
            const h = 0.14 + hash(x, z, k + 11) * 0.36;
            b.box(
              x + 0.24 * k + 0.24,
              y + h / 2,
              z + 0.34 + hash(x, k) * 0.38,
              0.095,
              h,
              0.11,
              k === 2 ? 0xa9d644 : 0x62992a,
              0,
              Math.sin(t * 2 + r * 24) * 0.16,
            );
          }
          if (r < 0.102)
            b.box(
              x + 0.5,
              y + 0.47,
              z + 0.5,
              0.19,
              0.26,
              0.18,
              r < 0.036 ? 0xb076ef : 0xfff8bf,
            );
        }
    }
    for (const [n, a] of s.altars.entries())
      if (Math.hypot(a.x - s.x, a.z - s.z) < 54) {
        const c = n < s.stage ? 0x71ffb1 : n === s.stage ? 0xffde57 : 0xa69bc6;
        b.push(a.x + 0.5, a.y, a.z + 0.5);
        for (const d of [-1, 1]) {
          b.box(d * 1.65, 1.6, 0, 0.72, 3.2, 0.72, 0x455168);
          b.box(d * 1.65, 2.47, 0, 0.77, 0.24, 0.77, c);
        }
        b.box(0, 3.2, 0, 4, 0.65, 0.84, 0x273953);
        b.jewel(0, 1.81 + Math.sin(t) * 0.18, 0, 1.46, t, c);
        b.box(0, 9, 0, 0.11, 11, 0.11, c, 0, 0, 0, "lit");
        b.pop();
      }
    for (const m of s.mobs) {
      b.push(
        m.x,
        m.y,
        m.z,
        Math.atan2(s.x - m.x, s.z - m.z),
        0,
        0,
        m.heavy ? 1.27 : 1,
      );
      b.box(0, 0.84, 0, 0.69, 0.78, 0.51, m.stagger > 0 ? 0xfdeca4 : 0x593967);
      b.box(0, 1.52, 0, 0.88, 0.68, 0.67, 0x282642);
      for (const a of [-1, 1]) {
        b.box(
          a * 0.24,
          1.5,
          0.345,
          0.19,
          0.088,
          0.07,
          0xff5566,
          0,
          0,
          0,
          "lit",
        );
        b.box(
          a * 0.2,
          0.27,
          Math.sin(t * 8) * a * 0.18,
          0.29,
          0.54,
          0.32,
          0x302638,
        );
        b.box(a * 0.48, 1, 0.28, 0.23, 0.26, 0.71, 0x74609c);
      }
      b.pop();
    }
    if (s.pulse > 0.38) {
      const r = (0.85 - s.pulse) * 13;
      b.put(
        "ring",
        s.x,
        s.y + 0.67,
        s.z,
        r,
        r,
        r,
        0x96fff4,
        0,
        0,
        Math.PI / 2,
        "lit",
      );
    }
    b.end();
    const h = this.hand;
    h.begin();
    h.push(0.47, -0.332, -0.65, -0.13, 0.53, -s.thump * 1.8, 0.76);
    h.box(0, -0.02, 0, 0.072, 0.63, 0.08, 0x985e39);
    h.box(0, -0.17, 0, 0.15, 0.17, 0.2, 0xdda46f);
    const pick = [0xb8bec9, 0xe4ddbb, 0xff9637, 0x51e9ec][s.pick];
    h.box(0, 0.297, 0, 0.44, 0.121, 0.134, pick);
    h.box(0, 0.308, 0, 0.105, 0.15, 0.152, 0x76513a);
    h.box(-0.25, 0.236, 0, 0.102, 0.136, 0.11, pick);
    h.box(0.238, 0.259, 0, 0.086, 0.093, 0.11, pick);
    h.pop();
    h.end();
    const a = s.altars[Math.min(s.stage, 4)],
      dx = a.x + 0.5 - s.x,
      dz = a.z + 0.5 - s.z,
      angle = Math.atan2(dx, -dz) - s.yaw;
    const hot = slots
      .map(
        (id, j) =>
          `<span style="display:inline-block;background:#14202ef2;padding:4px 8px;min-width:42px;border:2px solid ${s.slot === j ? "#ffeb99" : "#8c93a2"};color:${s.slot === j ? "#ffeb99" : "#fff"}">${j + 1} · ${s.bag[id]}<br><i style="display:inline-block;width:10px;height:10px;background:#${palette[blocks[j]].toString(16).padStart(6, "0")}"></i> ${id}</span>`,
      )
      .join("");
    const help = s.guide
      ? "Mine logs and dig below turf for stone. Amber needs pick I · Star glass below Y10 needs II.<br>L craft 4 lamps (wood + amber) · Place around a ward. Leaves drop fruit. H heals."
      : "G field guide";
    hud(
      this,
      `<span style="color:#ff8582">♥ ${Math.ceil(s.hp)}</span>　${s.night ? "Moonrise" : "Day " + (Math.floor(t / 205) + 1)}　Y ${Math.floor(s.y)}　● ${s.bag.amber} amber　◆ ${s.bag.star} star`,
      `<span style="display:inline-block;transform:rotate(${angle.toFixed(2)}rad);color:#ffe870">↑</span> ${a.name} · ${Math.round(Math.hypot(dx, dz))} m · ${s.stage}/5 wards<br>${s.raid ? `R pulse · ${s.mobs.length + s.raid - 1} shades · Ward ${bar(s.integrity, 100)}` : `E raise ward · ${price(a.cost)}`}<br>${s.pick < 3 ? "C pick " + (s.pick + 1) + " · " + price(picks[s.pick]) : "Star pick"} · H fruit ×${s.bag.fruit}`,
      "WASD · Shift climb · Space jump · Click / arrows look · Hold LMB or F mine · RMB / Q place · R pulse · " +
        help,
      `<div>${hot}</div>`,
      `<div style="position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);font-size:23px">+</div>${s.load > 0 ? `<div style="position:absolute;top:54%;width:100%;text-align:center">${names[s.target?.id] || ""} ${bar(s.load, 1, "#ffec72")}</div>` : ""}`,
    );
  }
}
