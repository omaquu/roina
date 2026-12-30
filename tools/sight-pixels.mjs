// Playwright page function. Sample the live fog material, geometry and data
// one pixel per world cell, without lighting, HUD, postprocessing or units.
// This is an untimed check, not a feature or a replacement for a real draw.
export function sightPixels() {
  const { game, pipeline, renderer } = roina;
  const mesh = game.scene.children.find(
    (obj) => obj.material?.uniforms?.mapFog?.value === game.fog,
  );
  if (
    !mesh ||
    !mesh.visible ||
    !mesh.material.visible ||
    !mesh.material.transparent
  )
    throw Error("Missing fog surface");
  const scene = new game.scene.constructor();
  const quad = mesh.clone(false);
  scene.add(quad);
  const camera = pipeline.cam.clone(false);
  Object.assign(camera, {
    left: -48,
    right: 48,
    bottom: -34,
    top: 34,
    near: 0.1,
    far: 200,
  });
  camera.position.set(0, 100, 0);
  camera.up.set(0, 0, -1);
  camera.lookAt(0, 0, 0);
  camera.updateProjectionMatrix();
  const oldTarget = renderer.getRenderTarget(),
    oldColor = renderer.getClearColor(game.sun.color.clone()),
    oldAlpha = renderer.getClearAlpha();
  const target = pipeline.rt.clone();
  target.samples = 0;
  target.texture.type = game.fog.type;
  target.texture.internalFormat = null;
  target.setSize(48, 34);
  const bytes = new Uint8Array(48 * 34 * 4);
  const alpha = [255, 134, 0].map((v) => {
    const t = Math.max(0, Math.min(1, (v / 255 - 0.02) / 0.98));
    return Math.round(255 * 0.87 * t * t * (3 - 2 * t));
  });
  // gl.readPixels returns the bottom row first. The north edge is at z=-34.
  function sample() {
    renderer.setRenderTarget(target);
    renderer.setClearColor(0, 0);
    renderer.clear();
    renderer.render(scene, camera);
    renderer.readRenderTargetPixels(target, 0, 0, 48, 34, bytes);
    let errors = 0,
      worst = 0;
    const counts = [0, 0, 0];
    for (let j = 0; j < game.s.history.length; j++) {
      const state = game.s.history[j],
        index = (33 - Math.floor(j / 48)) * 48 + (j % 48);
      counts[state]++;
      const diff = Math.abs(bytes[4 * index + 3] - alpha[state]);
      if (diff > 1) errors++;
      worst = Math.max(worst, diff);
    }
    return { counts, errors, worst };
  }
  try {
    const live = sample();
    // Deliberate negative control on the local clone only. It must fail so
    // we know orientation is being checked, not just a set of three colors.
    quad.scale.z *= -1;
    const flipped = sample();
    const { backend, steps, bloodSteps, explored, visible } = game.sight;
    return {
      info: {
        backend,
        steps,
        bloodSteps,
        explored,
        visible,
        ...window.proof,
        gl: renderer.getContext().getError(),
      },
      gpu: { live, reversedMismatches: flipped.errors },
    };
  } finally {
    renderer.setRenderTarget(oldTarget);
    renderer.setClearColor(oldColor, oldAlpha);
    target.dispose();
  }
}
