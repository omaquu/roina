import * as T from "three";
import { hash } from "../atlas/math.js";
import { meshPacket } from "./packet.js";
export { meshPacket, chunkEdits, size } from "./packet.js";
export function mesh(s, cx, cz) {
  return geometry(meshPacket(s, cx, cz));
}
export function geometry(packet) {
  const g = new T.BufferGeometry();
  for (const [name, k] of [
    ["position", 3],
    ["normal", 3],
    ["color", 3],
    ["uv", 2],
    ["tile", 1],
  ])
    g.setAttribute(name, new T.BufferAttribute(packet[name], k));
  g.setIndex(new T.BufferAttribute(packet.indices, 1));
  g.computeBoundingSphere();
  return g;
}
export function surface() {
  const data = new Uint8Array(16 * 16 * 4);
  for (let i = 0; i < 256; i++) {
    const c = Math.floor(hash(i, 33) * 79 + 176);
    data.set([c, c, c, 255], i * 4);
  }
  const tex = new T.DataTexture(data, 16, 16);
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.magFilter = T.NearestFilter;
  tex.minFilter = T.NearestMipMapLinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  const mat = new T.MeshLambertMaterial({ vertexColors: true, map: tex });
  mat.onBeforeCompile = (shader) => {
    shader.vertexShader =
      "attribute float tile; varying float vTile;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nvTile=tile;",
      );
    shader.fragmentShader =
      "varying float vTile;\n" +
      shader.fragmentShader.replace(
        "#include <color_fragment>",
        `#include <color_fragment>
    float grain = texture2D(map, vMapUv).r;
    if (vTile<1.5 && fract(vMapUv.y)<grain*.80) diffuseColor.rgb=vec3(.31,.14,.065)*grain;
    if (abs(vTile-4.)<.1 || abs(vTile-12.)<.1) diffuseColor.rgb*=texture2D(map,vMapUv*vec2(1.,.24)).r*1.25;
    if (vTile>6.5 && vTile<8.5) diffuseColor.rgb=grain<.908?vec3(.16,.145,.215)*grain:diffuseColor.rgb*1.8;
    if (abs(vTile-9.)<.1) diffuseColor.rgb*=2.6;`,
      );
  };
  return mat;
}
