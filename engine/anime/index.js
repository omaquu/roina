import * as T from "three";
import { makeBody } from "./body.js";
import { makeFace } from "./face.js";
import { makeHair } from "./hair.js";
import { recipe } from "./recipe.js";
import { createLoft } from "./loft.js";

// Give each actor its own material palette and lifetime. Keep the two cel
// transitions finite-width and light-facing so they do not crawl on turns.
function paint(color) {
  const m = new T.MeshToonMaterial({ color });
  m.customProgramCacheKey = () => "roina-courier-1";
  m.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <gradientmap_pars_fragment>",
        `
 vec3 getGradientIrradiance(vec3 n, vec3 l){
   float c=dot(n,l);
   float w=max(.012,.5*fwidth(c));
   vec3 shade=mix(vec3(.30,.24,.34),vec3(.75,.72,.76),smoothstep(.015-w,.015+w,c));
   return mix(shade,vec3(1.),smoothstep(.58-w,.58+w,c));
 }`,
      )
      .replace(
        "#include <opaque_fragment>",
        `
 #if NUM_DIR_LIGHTS > 0
   float border=1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.);
   outgoingLight+=smoothstep(.59,.62,border)*max(0.,dot(normal,directionalLights[0].direction))*vec3(.21,.16,.12);
 #endif
 #include <opaque_fragment>`,
      );
  };
  return m;
}
export function createCourier(raw, open = null) {
  const current = recipe(raw),
    loft = createLoft(open);
  const settings = { paint, loft, recipe: current };
  const root = new T.Group(),
    socket = new T.Group();
  root.name = current.name;
  root.scale.setScalar(current.height / 1.72);
  socket.name = "Head socket";
  socket.position.y = 1.565;
  socket.scale.setScalar(current.head);
  const body = makeBody(settings),
    face = makeFace(settings),
    hair = makeHair(settings);
  root.add(body.root, socket);
  socket.add(face.root, hair.root);
  const owned = new Set();
  let vertices = 0,
    triangles = 0;
  root.traverse((o) => {
    if (!o.isMesh) return;
    owned.add(o.geometry);
    vertices += o.geometry.attributes.position.count;
    triangles +=
      (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3;
    for (const mat of [o.material].flat()) {
      owned.add(mat);
      for (const tex of Object.values(mat)) if (tex?.isTexture) owned.add(tex);
      for (const u of Object.values(mat.uniforms ?? {}))
        if (u?.value?.isTexture) owned.add(u.value);
    }
  });
  return {
    root,
    recipe: current,
    portrait: face.portrait,
    loft,
    vertices,
    triangles,
    // A game may supply its stride in radians. Blink and hair stay on the
    // seconds clock even when the feet stop or change cadence.
    pose(t, pace = 0, phase = t * (4 + 7 * pace), bank = 0) {
      socket.rotation.set(
        0.025 * Math.sin(2 * phase) * pace,
        0.048 * Math.sin(t * 0.73) - 0.07 * Math.sin(phase) * pace,
        0.015 * Math.cos(t * 1.1),
      );
      body.pose?.(t, pace, phase, bank);
      face.pose?.(t, pace, phase);
      hair.pose?.(t, pace);
    },
    dispose() {
      root.removeFromParent();
      for (const x of owned) x.dispose();
      owned.clear();
    },
  };
}
