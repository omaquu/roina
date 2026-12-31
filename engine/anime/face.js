import * as THREE from "three";

// Cross-sections in millimetres: height, half-width, front, back,
// bridge projection, bridge half-width. The tip belongs to the same skin.
const stations = [
  [-142, 0.25, 72.25, 71.75],
  [-141, 8, 77, 61],
  [-138, 16, 82, 44],
  [-132, 26, 88, 17],
  [-123, 40, 94, -14],
  [-116, 50, 97, -32],
  [-108, 60, 100, -49],
  [-102, 66, 101.5, -59],
  [-97, 70, 104, -66],
  [-93, 73, 106.5, -70],
  [-89, 76, 107, -74],
  [-85, 79, 109, -78],
  [-80, 82, 110, -82],
  [-74, 85, 111, -86],
  [-68, 87.6, 112.3, -90, 0.4, 11],
  [-64, 89.2, 113.1, -92, 3.4, 11],
  [-61, 90.3, 113.8, -94, 9.5, 10.4],
  [-58, 91.3, 114.5, -96, 16, 9.6],
  [-56, 91.8, 114.9, -97, 18.4, 9],
  [-54, 92.4, 115.1, -98, 18.8, 8.6],
  [-51, 93.3, 115.4, -99, 17.6, 8.4],
  [-45, 94.7, 115.7, -101, 14.5, 8.2],
  [-37, 96.2, 115.8, -104, 10.6, 8.1],
  [-29, 97.4, 115.7, -107, 7, 8.4],
  [-21, 98.4, 115.4, -109, 4.1, 9.4],
  [-12, 99.3, 115.1, -111, 2.2, 10],
  [-5, 99.8, 115, -112, 1, 11],
  [0, 100, 115, -113, 0.6, 12],
  [8, 100.7, 114.9, -114],
  [19, 101.7, 114.5, -115],
  [33, 102.6, 113, -115],
  [47, 102.9, 110.3, -114],
  [60, 102, 106, -111],
  [72, 99, 101, -106],
  [86, 93.6, 93, -99],
  [100, 86, 82, -89],
  [112, 77, 71, -78],
  [123, 67, 58, -66],
  [132, 55, 45, -54],
  [139, 41, 32, -40],
  [144, 26, 18, -27],
  [146, 15, 8, -18],
  [147, 0.25, -4.75, -5.25],
];

function sculpt(loft) {
  const n = 128;
  const rows = stations.map(([y, w, front, back]) => [
    y / 1000,
    w / 1000,
    (front - back) / 2000,
    0,
    (front + back) / 2000,
  ]);
  const geo = loft(rows, n);
  const p = geo.attributes.position;
  const bell = (a) => Math.exp(-a * a);
  for (let i = 0; i < p.count; i++) {
    const row = Math.floor(i / (n + 1));
    const [y, , , , bridge = 0, width = 10] = stations[row];
    const [, rx, rz, , cz] = rows[row];
    const x = Math.abs(p.getX(i)) * 1000;
    const z = p.getZ(i);
    const c = (z - cz) / rz;
    if (c <= 0) continue;
    // Broad front plane; taper the correction into the forehead and mandible.
    const across = x / (1000 * rx);
    const cheek = 0.35 * rz * across * across * c * bell((y + 20) / 60);
    const socket = bell((x - 44) / 26) * bell((y + 11) / 18);
    const lip = bell(x / 21) * bell((y + 88) / 8);
    const relief = bridge * bell(x / width) - 1.65 * socket + 1.5 * lip;
    p.setZ(i, z + cheek + 0.001 * c * relief);
  }
  geo.computeVertexNormals();
  // The loft duplicates the back meridian for UVs. Keep both normals welded.
  const normals = geo.attributes.normal;
  const seam = new THREE.Vector3();
  for (let i = 0; i < p.count; i += n + 1) {
    seam
      .set(
        0,
        normals.getY(i) + normals.getY(i + n),
        normals.getZ(i) + normals.getZ(i + n),
      )
      .normalize();
    normals.setXYZ(i, seam.x, seam.y, seam.z);
    normals.setXYZ(i + n, seam.x, seam.y, seam.z);
  }
  return geo;
}

// One local-space drawing on the loft, not decals stacked above the cheeks.
// Signed distances are in mm. Positive distances are outside a brush stroke.
const drawing = /* glsl */ `
varying vec3 portraitMM;
uniform vec3 irisDye;
uniform vec3 browDye;
uniform float eyeSize;
uniform float lidOpen;
uniform float glance;
uniform float intent;
float coverInk(float d) {
  float aa = max(.055, .55*fwidth(d));
  return 1.0-smoothstep(-aa,aa,d);
}
float ovalInk(vec2 p, vec2 r) {
  return coverInk((length(p/r)-1.0)*min(r.x,r.y));
}
float nib(vec2 p, vec2 a, vec2 b, float w0, float w1) {
  vec2 ab = b-a;
  float t = clamp(dot(p-a,ab)/dot(ab,ab),0.,1.);
  return coverInk(length(p-a-t*ab)-mix(w0,w1,t));
}
vec3 portrait(vec3 skinLight, float facing) {
  vec2 p = vec2(abs(portraitMM.x),portraitMM.y);
  float sideOfFace = sign(portraitMM.x);
  vec3 ink = vec3(.009,.005,.017);
  vec3 sepia = vec3(.115,.029,.041);
  vec3 paper = vec3(1.,.963,.90);
  vec3 col = skinLight;
  vec2 cheek = (p-vec2(57.,-43.))/vec2(28.,13.);
  cheek.y -= .21*cheek.x;
  col *= mix(vec3(1.),vec3(1.055,.69,.74),.72*exp(-dot(cheek,cheek)));
  float blush = nib(p,vec2(53.,-45.),vec2(56.,-40.),.30,.65);
  blush += nib(p,vec2(59.,-44.),vec2(61.5,-39.5),.40,.56);
  blush += nib(p,vec2(65.,-43.),vec2(66.5,-40.),.40,.31);
  col = mix(col,sepia,.25*blush);

  vec3 cheekBase = col;
  // Slightly lifted outer canthus. Upper lid travels over a stationary iris.
  vec2 e = (p-vec2(44.,-12.))/vec2(.35+.65*eyeSize,eyeSize);
  float u = e.x/26.;
  float arch = max(0.,1.-u*u);
  float tilt = 3.45*u - 2.;
  float lower = tilt - 11.6*pow(arch,.72)*(1.-.22*u);
  float upper = tilt + 16.*pow(arch,.72)*(1.+.22*u);
  float rest = tilt - 5.2*arch;
  float topY = mix(rest,upper,lidOpen);
  float botY = mix(rest,lower,lidOpen);
  float aperture = coverInk(max(max(e.y-topY,botY-e.y),abs(e.x)-26.));
  float t = clamp(.5+.5*u,0.,1.);
  float fold = coverInk(max(abs(e.y-upper-6.2+1.6*u)-.59*arch,abs(e.x+2.)-21.));
  col = mix(col,sepia,.60*fold);
  col *= mix(vec3(1.),vec3(.92,.74,.74),ovalInk(e-vec2(1.,7.),vec2(26.,12.))*.60);
  vec3 white = mix(paper,vec3(.59,.59,.70),coverInk(topY-e.y-5.3));

  // Indigo limbal ring, bright lower crescent, violet under-lid wash.
  vec2 q = vec2((e.x+1.8)*sideOfFace-glance,e.y-2.0);
  vec2 iris = q/vec2(14.25,16.35);
  float r = length(iris);
  vec3 sea = mix(irisDye*.28+ink, irisDye, smoothstep(-.65,.53,-iris.y));
  float tide = coverInk(length((iris-vec2(.0,.32))*vec2(1.,1.17))-.90);
  sea = mix(sea,irisDye*.38+ink,.68*tide);
  vec3 pale = mix(irisDye,vec3(.92,1.,.87),.42);
  float arc = coverInk(max(r-.83, .62-length(iris-vec2(-.07,.08))));
  sea = mix(sea,pale,arc*smoothstep(.15,.83,-iris.y));
  sea = mix(sea,ink,coverInk(.03+length((q-vec2(0.,1.1))/vec2(7.5,11.))-1.));
  sea = mix(ink,sea,coverInk(r-.88));
  sea = mix(sea,ink,.56*coverInk(q.y*-1.+4.8+.17*q.x));
  vec3 eye = mix(white,sea,coverInk(r-1.));
  float windowLight = ovalInk(q-vec2(-5.45,6.45),vec2(4.0,4.55));
  float glint = ovalInk(q-vec2(6.6,-7.0),vec2(2.1,2.4));
  float pin = ovalInk(q-vec2(-10.2,1.55),vec2(1.32,1.47));
  eye = mix(eye,vec3(1.32),max(windowLight,max(glint,pin)));
  eye = mix(eye,pale,ovalInk(q-vec2(8.7,3.8),vec2(1.7,.98))*.84);
  col = mix(col,eye,aperture*smoothstep(.01,.12,lidOpen));

  // Press down on the outer third, then lift away in three tapered flicks.
  float weight = .30 + 1.95*pow(arch,.55)*(.64+.82*t) + .80*t;
  float lash = coverInk(max(abs(e.y-topY-.5*weight)-weight,abs(e.x)-26.));
  float lift = mix(-2.,6.5,lidOpen);
  lash = max(lash,nib(e,vec2(25.3,2.),vec2(33.,2.+lift),1.72,.05));
  lash = max(lash,nib(e,vec2(23.,mix(.4,7.,lidOpen)),vec2(29.,4.+lift),1.45,.04));
  lash = max(lash,nib(e,vec2(20.,mix(-1.,10.,lidOpen)),vec2(23.7,6.8+lift),1.12,.03));
  float under = coverInk(max(abs(e.y-botY)-(.3+1.08*t*t),abs(e.x-7.)-19.));
  under = max(under,nib(e,vec2(23.,-2.),vec2(28.,-3.),.93,.03));
  col = mix(col,ink,.88*under*lidOpen);
  col = mix(col,ink,lash);

  float bx = (p.x-45.)/28.;
  float by = 22.4+4.0*bx-6.8*bx*bx-2.3*bx*bx*bx + 1.2*sideOfFace + intent*(bx-1.);
  float bw = (2.55-1.18*bx)*pow(max(0.,1.-bx*bx),.52);
  col = mix(col,browDye,coverInk(max(abs(p.y-by)-bw,abs(p.x-45.)-28.)));
  // Let only the outer strokes die away before crossing the far silhouette.
  float temple = smoothstep(52.,61.,p.x)*(1.-smoothstep(.115,.28,facing));
  col = mix(col,cheekBase,temple);

  vec2 nose = portraitMM.xy;
  float tip = nib(nose,vec2(-1.5,-54.4),vec2(-.5,-51.),1.15,.42);
  col = mix(col,paper,.67*tip);
  float nostril = nib(p,vec2(3.2,-62.4),vec2(7.3,-60.6),.82,.15);
  col = mix(col,sepia,.89*nostril);
  col = mix(col,sepia,.55*nib(nose,vec2(1.5,-59.),vec2(4.2,-55.6),.76,.14));

  // A small crooked smile, with a split bow and reflected light below it.
  float x = nose.x/22.;
  float bow = -89.5+3.45*x*x+.84*x+.66*exp(-x*x*54.);
  float taper = max(0.,1.-x*x);
  float lip = coverInk(max(abs(nose.y-bow+.7)-3.4*taper,abs(nose.x)-22.));
  col = mix(col,col*vec3(1.04,.52,.62),lip*.84);
  float smile = coverInk(max(abs(nose.y-bow)-(.42+1.03*sqrt(taper)),abs(nose.x)-22.));
  col = mix(col,vec3(.085,.012,.026),smile);
  col = mix(col,paper,.82*nib(nose,vec2(-6.,-92.3),vec2(1.,-92.8),.64,.35));
  col = mix(col,sepia,.46*ovalInk(nose-vec2(0.,-98.),vec2(6.,.83)));
  return mix(skinLight,col,smoothstep(29.,53.,portraitMM.z));
}
`;

export function makeFace({ loft, recipe, paint }) {
  const root = new THREE.Group();
  root.name = "Courier portrait";
  function add(name, geo, mat) {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = name;
    root.add(mesh);
    return mesh;
  }
  const skin = paint(recipe.skin);
  const face = paint(recipe.skin);
  const uniform = {
    irisDye: { value: new THREE.Color(recipe.iris) },
    browDye: {
      value: new THREE.Color(recipe.hair).lerp(
        new THREE.Color("#231523"),
        0.72,
      ),
    },
    eyeSize: { value: recipe.eye },
    lidOpen: { value: 1 },
    glance: { value: 0 },
    intent: { value: 0 },
  };
  const baseCompile = face.onBeforeCompile.bind(face);
  const baseKey = face.customProgramCacheKey();
  face.customProgramCacheKey = () => baseKey + "-courier-portrait-v1";
  face.onBeforeCompile = (shader, renderer) => {
    baseCompile(shader, renderer);
    Object.assign(shader.uniforms, uniform);
    shader.vertexShader =
      "varying vec3 portraitMM;\n" +
      shader.vertexShader.replace(
        "#include <begin_vertex>",
        "#include <begin_vertex>\nportraitMM = position * 1000.;",
      );
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\n" + drawing)
      .replace(
        "#include <opaque_fragment>",
        "outgoingLight = portrait(outgoingLight, dot(normal, isOrthographic ? vec3(0.,0.,1.) : normalize(vViewPosition)));\n#include <opaque_fragment>",
      );
  };
  const head = sculpt(loft);
  add("Jaw · cheeks · bridge", head, face);
  const line = new THREE.MeshBasicMaterial({
    color: "#301d2d",
    side: THREE.BackSide,
  });
  const hull = add("Portrait contour", head, line);
  hull.scale.set(1.014, 1.011, 1.012);

  const recess = paint(
    new THREE.Color(recipe.skin).multiply(new THREE.Color("#d39089")).getHex(),
  );
  const ear = new THREE.SphereGeometry(1, 24, 16);
  for (const s of [-1, 1]) {
    const outer = add("Helix", ear, skin);
    outer.position.set(0.097 * s, -0.033, 0.002);
    outer.scale.set(0.015, 0.031, 0.014);
    outer.rotation.z = -s * 0.23;
    const bowl = add("Ear hollow", ear, recess);
    bowl.position.set(0.1 * s, -0.031, 0.011);
    bowl.scale.set(0.008, 0.02, 0.006);
    bowl.rotation.z = -s * 0.24;
    const fold = add("Ear fold", ear, skin);
    fold.position.set(0.097 * s, -0.036, 0.016);
    fold.scale.set(0.004, 0.012, 0.003);
    fold.rotation.z = -s * 0.36;
  }
  function pose(t, pace = 0, phase = t * (4 + 7 * pace)) {
    const cycle = THREE.MathUtils.euclideanModulo(t, 8.35);
    const dt = cycle < 4.2 ? cycle - 2.63 : cycle - 6.19;
    const opening = THREE.MathUtils.smoothstep(
      Math.abs(dt),
      0.018,
      dt < 0 ? 0.094 : 0.155,
    );
    uniform.lidOpen.value = opening * (1 - 0.055 * pace);
    uniform.glance.value = 1.1 * Math.sin(t * 1.08) + 0.37 * Math.sin(t * 2.7);
    uniform.intent.value = pace * (1.55 + 0.18 * Math.sin(phase));
  }
  return { root, pose, portrait: { drawing, uniforms: uniform } };
}
