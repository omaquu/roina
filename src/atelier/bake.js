import * as T from "three";
// Rasterize the same signed-distance eye and mouth functions in the head's
// own UV chart. A glTF viewer knows textures, not onBeforeCompile hooks.
export function bakeFace(renderer, head, portrait) {
  const size = 1024,
    target = new T.WebGLRenderTarget(size, size, { depthBuffer: false });
  const snapshot = renderer.getRenderTarget();
  const mat = new T.ShaderMaterial({
    side: T.DoubleSide,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    uniforms: { ...portrait.uniforms, baseDye: { value: head.material.color } },
    vertexShader:
      "varying vec3 portraitMM;void main(){portraitMM=1000.*position;gl_Position=vec4(uv*2.-1.,0.,1.);}",
    fragmentShader: `${portrait.drawing}\nuniform vec3 baseDye;\nvoid main(){vec3 c=portrait(baseDye,1.);gl_FragColor=sRGBTransferOETF(vec4(c,1.));}`,
  });
  try {
    const scene = new T.Scene();
    const patch = new T.Mesh(head.geometry, mat);
    patch.frustumCulled = false;
    scene.add(patch);
    renderer.setRenderTarget(target);
    renderer.render(scene, new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 10));
    const data = new Uint8Array(size * size * 4);
    renderer.readRenderTargetPixels(target, 0, 0, size, size, data);
    const image = document.createElement("canvas");
    image.width = image.height = size;
    const ctx = image.getContext("2d");
    const pixels = ctx.createImageData(size, size);
    for (let y = 0; y < size; y++)
      pixels.data.set(
        data.subarray(y * size * 4, (y + 1) * size * 4),
        (size - y - 1) * size * 4,
      );
    ctx.putImageData(pixels, 0, 0);
    const map = new T.CanvasTexture(image);
    map.name = "Courier face ink";
    map.colorSpace = T.SRGBColorSpace;
    return map;
  } finally {
    renderer.setRenderTarget(snapshot);
    target.dispose();
    mat.dispose();
  }
}
