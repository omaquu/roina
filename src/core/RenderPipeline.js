import * as T from "three";
export const styles = ["pbr", "cel", "analog", "toy", "voxel"];
const vertexShader = `varying vec2 v; void main(){v=uv; gl_Position=vec4(position.xy,0.,1.);}`;
const fragmentShader = `
uniform sampler2D frame;uniform int style;uniform vec2 pixel;uniform float sec;varying vec2 v;
// Three provides luminance() in the shader prefix.
float rand(vec2 u){return fract(sin(dot(u,vec2(12.9898,78.233)))*43758.54);}
void main(){
 vec2 uv=v;
 if(style==2)uv.x+=.0015*sin(uv.y*41.+sec*4.)+.003*(rand(vec2(floor(uv.y*160.),floor(sec*9.)))-.5);
 vec3 c=texture2D(frame,uv).rgb;
 if(style==1){
 float g=luminance(c),e=0.;for(int i=0;i<4;i++){float a=float(i)*1.570796;vec3 other=texture2D(frame,uv+pixel*vec2(cos(a),sin(a))*1.15).rgb;e=max(e,luminance(other)-g);}
 c=mix(c,floor(c*16.+.5)/16.,.23)*(1.-.33*smoothstep(.115,.55,e));
 }else if(style==2){
 c.r=texture2D(frame,uv+vec2(.002,0.)).r;c.b=texture2D(frame,uv-vec2(.002,0.)).b;
 c=mix(c,vec3(luminance(c)),.21)*vec3(.97,1.08,1.03)*(.88+.12*sin(v.y/pixel.y*3.1416))+.019*rand(uv+sec);
 c*=1.-.8*dot(uv-.5,uv-.5);
 }else if(style==3){
 vec3 glow=vec3(0.);for(int i=0;i<12;i++){float a=float(i)*2.39996;vec3 t=texture2D(frame,uv+vec2(cos(a),sin(a))*pixel*(float(i)+2.)).rgb;glow+=max(t-.78,0.);}
 c=mix(vec3(luminance(c)),c,1.16)+glow*.052;
 }else if(style==4){c=mix(vec3(luminance(c)),c,1.13);}
 gl_FragColor=vec4(max(c,vec3(0.)),1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;
export class RenderPipeline {
  constructor(renderer) {
    this.r = renderer;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = T.PCFShadowMap;
    renderer.info.autoReset = false;
    this.rt = new T.WebGLRenderTarget(1, 1, {
      type: renderer.extensions.has("EXT_color_buffer_float")
        ? T.HalfFloatType
        : T.UnsignedByteType,
    });
    this.screen = new T.Scene();
    this.cam = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.u = {
      frame: { value: this.rt.texture },
      pixel: { value: new T.Vector2() },
      style: { value: 0 },
      sec: { value: 0 },
    };
    this.quad = new T.Mesh(
      new T.PlaneGeometry(2, 2),
      new T.ShaderMaterial({
        vertexShader,
        fragmentShader,
        uniforms: this.u,
        depthTest: false,
        depthWrite: false,
      }),
    );
    this.screen.add(this.quad);
  }
  resize() {
    const s = this.r.getDrawingBufferSize(new T.Vector2());
    this.u.pixel.value.set(1 / s.x, 1 / s.y);
    let f = this.style === "analog" ? Math.min(1, 400 / s.y) : 1;
    this.rt.setSize(Math.round(s.x * f), Math.round(s.y * f));
  }
  set(style, game) {
    this.style = style;
    this.u.style.value = styles.indexOf(style);
    this.r.toneMapping =
      style === "pbr" ? T.ACESFilmicToneMapping : T.NoToneMapping;
    this.r.toneMappingExposure = 1.05;
    this.rt.texture.magFilter =
      style === "analog" ? T.NearestFilter : T.LinearFilter;
    this.rt.samples = ["analog", "pbr"].includes(style)
      ? 0
      : Math.min(this.r.capabilities.maxSamples, 4);
    this.rt.dispose();
    this.resize();
    if (style === "pbr" && !game.scene.environment) {
      const generator = new T.PMREMGenerator(this.r),
        env = new T.Scene();
      const dome = game.sky.clone();
      dome.visible = true;
      env.add(dome);
      const target = generator.fromScene(env, 0, 0.1, 850, { size: 64 });
      game.scene.environment = target.texture;
      game.scene.environmentIntensity = 0.38;
      game.cleanup(() => target.dispose());
      generator.dispose();
    }
    // Material hooks are scoped to this world, including third-party standard meshes.
    const seen = new Set();
    game.scene.traverse((o) => {
      if (!o.isMesh) return;
      for (const m of [].concat(o.material || [])) {
        if (seen.has(m) || m.isShaderMaterial) continue;
        seen.add(m);
        if (!m.userData.roinaBase) {
          m.userData.roinaBase = {
            compile: m.onBeforeCompile,
            key: m.customProgramCacheKey(),
          };
        }
        const base = m.userData.roinaBase;
        m.customProgramCacheKey = () => base.key + "_" + style;
        m.onBeforeCompile = function (shader, r) {
          base.compile.call(this, shader, r);
          if (style === "analog")
            shader.vertexShader = shader.vertexShader.replace(
              "#include <project_vertex>",
              `#include <project_vertex>
 gl_Position.xy=floor(gl_Position.xy/gl_Position.w*vec2(320.,200.)+.5)*gl_Position.w/vec2(320.,200.);`,
            );
          if (
            style === "cel" &&
            (m.isMeshToonMaterial ||
              m.isMeshStandardMaterial ||
              m.isMeshLambertMaterial)
          )
            shader.fragmentShader = shader.fragmentShader.replace(
              "#include <opaque_fragment>",
              `outgoingLight+=vec3(.18,.14,.12)*pow(1.-clamp(dot(normal,normalize(vViewPosition)),0.,1.),3.);
 #include <opaque_fragment>`,
            );
        };
        m.needsUpdate = true;
      }
    });
  }
  draw(scene, camera, dt) {
    const r = this.r;
    r.info.reset();
    this.u.sec.value += dt;
    if (this.style === "pbr") {
      r.render(scene, camera);
      return;
    }
    r.setRenderTarget(this.rt);
    r.render(scene, camera);
    r.setRenderTarget(null);
    r.render(this.screen, this.cam);
  }
  dispose() {
    this.rt.dispose();
    this.quad.geometry.dispose();
    this.quad.material.dispose();
  }
}
