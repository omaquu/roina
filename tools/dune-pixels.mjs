// Serialized as one page task. No camera, character, animation, spray or
// control ticks elapse between paired readbacks. Never part of timed play.
export function probeSand() {
  const e = window.roina;
  e.renderer.setAnimationLoop(null);
  e.switch("dune");
  const g = e.game,
    gl = e.renderer.getContext(),
    { sheet, tracks } = g;
  const dt = 1 / 60;
  const buttons = (...keys) => ({
    down: (k) => keys.includes(k),
    tap: () => false,
    up: () => false,
    dx: 0,
    dy: 0,
    wheel: 0,
    action: "",
  });
  const walk = buttons("KeyW"),
    idle = buttons();
  const strikes = [];
  for (let tick = 0; tick < 460; tick++) {
    g.fixedUpdate(dt, tick < 232 ? walk : idle);
    for (const hit of tracks.frame.strikes) strikes.push(hit);
  }
  const { x, z, level } = g.s;
  const readings = tracks.reading();
  if (!strikes.length || g.spray.count || tracks.surface.active)
    throw Error("Missing settled walk");
  const width = gl.drawingBufferWidth,
    height = gl.drawingBufferHeight;
  const pixels = width * height;
  function capture() {
    g.render(0);
    if (
      e.renderer.getRenderTarget() !== null ||
      !e.renderer.info.render.triangles ||
      gl.isContextLost()
    )
      throw Error("No final draw");
    const bytes = new Uint8Array(4 * pixels);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, bytes);
    if (gl.getError() !== 0) throw Error("Readback error");
    return bytes;
  }
  function diff(a, b, region) {
    let changed = 0,
      local = 0,
      energy = 0,
      peak = 0;
    for (let k = 0; k < a.length; k += 4) {
      let d = 0;
      for (let c = k; c < k + 3; c++) d = Math.max(d, Math.abs(a[c] - b[c]));
      if (d < 4) continue;
      changed++;
      if (region) {
        const u = ((k / 4) % width) - region.x,
          v = Math.floor(k / 4 / width) - region.y;
        if (u * u + v * v <= region.r ** 2) local++;
      }
      energy += d;
      peak = Math.max(peak, d);
    }
    return { changed, local, peak, mean: energy / pixels };
  }
  // Frame the actual track, not a texture test card. Light is held constant.
  g.lens.set(1);
  g.lightingRig.set(1);
  g.controls.surface(0);
  g.update(0);
  const attrs = sheet.mesh.geometry.attributes;
  const vertices = attrs.position.array.slice(),
    revision = tracks.surface.store.revision;
  const pom = capture();
  g.materialRig.setContacts({ grounded: false, feet: tracks.frame.feet });
  const lifted = capture();
  g.materialRig.setContacts(tracks.frame);
  g.controls.surface(1);
  const normals = capture();
  g.controls.surface(2);
  const smooth = capture();
  const unchanged = () =>
    vertices.every((x, j) => x === attrs.position.array[j]);
  if (!unchanged()) throw Error("Changing the shader moved the ground");
  g.controls.surface(0);
  const roundtrip = diff(pom, capture());
  g.controls.surface(2);
  const stamp = strikes.find(
    (f) =>
      z - f.z >= 0.75 &&
      z - f.z <= 2.4 &&
      tracks.surface.store.offset(f.x, f.z) < -0.01,
  );
  if (!stamp) throw Error("Missing trailing print");
  const vector = g.hit.clone();
  function screen(x, y, z) {
    vector.set(x, y, z).project(g.camera);
    return {
      x: (1 + vector.x) * 0.5 * width,
      y: (1 + vector.y) * 0.5 * height,
      r: 0.072 * height,
    };
  }
  const spot = screen(stamp.x, tracks.height(stamp.x, stamp.z), -stamp.z);
  const contact = diff(pom, lifted, screen(x, g.s.y, -z));
  if (spot.x < 0 || spot.y < 0 || spot.x >= width || spot.y >= height)
    throw Error("Test print is out of frame");
  // Isolate only the ground. No moving actor, particles or contact shadow
  // are needed to distinguish a real boot impression from hard ground.
  g.hero.root.visible = false;
  g.materialRig.setContacts({ grounded: false, feet: tracks.frame.feet });
  const cuts = capture();
  sheet.follow(x, z, level, false);
  const changed = vertices.reduce(
    (n, value, i) => n + (value !== attrs.position.array[i]),
    0,
  );
  if (attrs.displacementMM.array.some(Boolean))
    throw Error("Deformation survived opt-out");
  const firm = capture();
  sheet.follow(x, z, level, true);
  if (!unchanged() || revision !== tracks.surface.store.revision)
    throw Error("Restoring the sheet changed history");
  const returned = diff(cuts, capture());
  g.hero.root.visible = true;
  g.materialRig.setContacts(tracks.frame);
  // Only disable the actor as a caster. Suppress self-shadow on the costume
  // in both draws so it cannot impersonate a shadow cast onto the ground.
  g.controls.surface(0);
  g.lens.set(0);
  g.update(0);
  const cast = [];
  g.hero.root.traverse((o) => {
    if (o.isMesh && o.castShadow) {
      cast.push([o, o.receiveShadow]);
      o.receiveShadow = false;
    }
  });
  const lights = [];
  for (const k of [0, 1, 2]) {
    g.lightingRig.set(k);
    g.update(0);
    const dir = g.sun.position.clone().sub(g.sun.target.position).normalize();
    if (dir.distanceTo(g.sky.material.uniforms.sunDir.value) > 1e-8)
      throw Error("Light and disc disagree");
    const image = capture();
    for (const [o] of cast) o.castShadow = false;
    const flat = capture();
    for (const [o] of cast) o.castShadow = true;
    // Intersect the ray from the middle of the body with the sampled dune.
    let u = 0,
      lo = 0,
      hi = 16;
    for (let i = 0; i < 18; i++) {
      u = (lo + hi) * 0.5;
      if (g.s.y + 1 - dir.y * u > tracks.height(x - dir.x * u, z + dir.z * u))
        lo = u;
      else hi = u;
    }
    const at = screen(x - dir.x * u, g.s.y + 1 - dir.y * u, -z - dir.z * u);
    at.r = 0.135 * height;
    lights.push({
      image,
      shadow: diff(image, flat, at),
      direction: dir.toArray(),
      at,
    });
  }
  for (const [o, r] of cast) o.receiveShadow = r;
  // Repeat at speed with the *same* runner physics, not a synthetic trail.
  // The plume, both grooves and mineral glints must leave independent signals.
  g.lightingRig.set(0);
  const slide = buttons("ShiftLeft");
  for (let tick = 0; tick < 248; tick++) g.fixedUpdate(dt, slide);
  g.lens.set(0);
  g.update(0);
  const on = capture();
  g.wake.root.visible = false;
  const hidden = capture();
  const wake = diff(on, hidden);
  const wakeCount = g.wake.count;
  g.spray.root.visible = false;
  g.hero.root.visible = false;
  g.lens.set(1);
  g.update(0);
  const carve = capture();
  const running = tracks.reading();
  sheet.follow(g.s.x, g.s.z, level, false);
  const original = capture();
  sheet.follow(g.s.x, g.s.z, level, true);
  const grooves = diff(carve, original);
  if (diff(carve, capture()).changed)
    throw Error("Slide grooves failed to restore");
  // Compare identical lighting, shadow, displacement and camera. Also sample a
  // half-pixel lens shift with the same pixel footprint (no simulation step).
  const glints = [];
  function crystals() {
    const projection = g.camera.projectionMatrix;
    const ox = projection.elements[8];
    g.materialRig.setGlints(true);
    const glitter = capture();
    g.materialRig.setGlints(false);
    const dull = capture();
    projection.elements[8] = ox + 1 / width;
    const dullMove = capture();
    g.materialRig.setGlints(true);
    const glitterMove = capture();
    projection.elements[8] = ox;
    if (diff(glitter, capture()).changed)
      throw Error("Glint toggle changed the restored image");
    const d = diff(glitter, dull);
    glints.push({
      light: g.lightingRig.index,
      ...d,
      halfPixel: diff(glitter, glitterMove),
      control: diff(dull, dullMove),
    });
  }
  crystals();
  g.lightingRig.set(1);
  g.update(0);
  crystals();
  g.spray.root.visible = g.hero.root.visible = g.wake.root.visible = true;
  // A deliberately changed inspection hour must affect both direct and sky light.
  g.environment(11, 0.6);
  g.update(0);
  const inspection = g.sun.position
    .clone()
    .sub(g.sun.target.position)
    .normalize()
    .distanceTo(g.sky.material.uniforms.sunDir.value);
  if (inspection > 1e-8 || g.scene.fog.density < 0.025)
    throw Error("Broken inspector override");
  const styles = [];
  for (const style of ["cel", "analog", "toy", "voxel", "pbr"]) {
    e.pipeline.set(style, g);
    g.render(0);
    if (gl.getError() || !e.renderer.info.render.triangles)
      throw Error("Bad draw: " + style);
    styles.push(style);
  }
  return {
    width,
    height,
    pixels,
    contact,
    wake,
    wakeCount,
    grooves,
    running,
    glints,
    readings,
    styles,
    changed,
    roundtrip,
    returned,
    print: diff(cuts, firm, spot),
    pom: diff(pom, normals),
    relief: diff(normals, smooth),
    casters: cast.length,
    lights: lights.map(({ shadow, direction, at }) => ({
      shadow,
      direction,
      at,
    })),
    dawnNoon: diff(lights[0].image, lights[1].image),
    noonDusk: diff(lights[1].image, lights[2].image),
    dawnDusk: diff(lights[0].image, lights[2].image),
  };
}
