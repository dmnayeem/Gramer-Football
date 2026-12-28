// Village pitch and surroundings: chalked grass pitch, bamboo goals with fishing nets, bamboo fence, swaying grass,
// bunting, tournament banner, tea stall with clay stove, ice-cream cart, painted rickshaws, houses, paddies, pond,
// trees, cows, goats, ducks, birds. Spots for the crowd are returned to main.js, which places the people.
import * as THREE from 'three';
import { isTouch } from './touch.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// merge every static mesh under `group` into one mesh per material (thousands of draw calls -> a handful)
export function mergeStatic(group) {
  group.updateMatrixWorld(true);
  const inv = group.matrixWorld.clone().invert();
  const buckets = new Map();
  const victims = [];
  group.traverse((o) => {
    if (!o.isMesh || o.isSkinnedMesh || o.isInstancedMesh || Array.isArray(o.material) || o.userData.keep) return;
    const key = o.material.uuid + (o.castShadow ? 's' : '') + (o.receiveShadow ? 'r' : '');
    if (!buckets.has(key)) buckets.set(key, { mat: o.material, cast: o.castShadow, recv: o.receiveShadow, geos: [] });
    let g = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
    for (const n of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(n)) g.deleteAttribute(n);
    if (!g.attributes.normal) g.computeVertexNormals();
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    g.applyMatrix4(inv.clone().multiply(o.matrixWorld));
    buckets.get(key).geos.push(g);
    victims.push(o);
  });
  for (const o of victims) { o.geometry = new THREE.BufferGeometry(); o.visible = false; }
  for (const o of victims) if (o.parent) o.parent.remove(o);
  for (const b of buckets.values()) {
    const m = new THREE.Mesh(mergeGeometries(b.geos), b.mat);
    m.castShadow = b.cast; m.receiveShadow = b.recv;
    group.add(m);
  }
  // drop now-empty groups
  const empties = [];
  group.traverse((o) => { if (o !== group && !o.isMesh && o.children.length === 0) empties.push(o); });
  for (const o of empties) o.parent && o.parent.remove(o);
}

export const FIELD = { L: 36, W: 22, goalW: 4.4, goalH: 2.0, goalD: 1.4 };
const HL = FIELD.L / 2, HW = FIELD.W / 2;
export const FENCE = { x: HL + 2.6, z: HW + 2.2 };

// ---------------------------------------------------------------- helpers
const gradCache = {};
export function toonGradient(steps = 3) {
  if (gradCache[steps]) return gradCache[steps];
  // soft ramp (linear filtered): light rolls over the forms like paint instead of hard cel bands
  const vals = steps === 3 ? [118, 150, 196, 232, 255] : steps === 4 ? [80, 150, 210, 255] : [120, 255];
  const data = new Uint8Array(vals.length * 4);
  vals.forEach((v, i) => data.set([v, v, v, 255], i * 4));
  const t = new THREE.DataTexture(data, vals.length, 1, THREE.RGBAFormat);
  t.minFilter = t.magFilter = steps === 3 ? THREE.LinearFilter : THREE.NearestFilter;
  t.needsUpdate = true;
  return (gradCache[steps] = t);
}
export function toon(color, opts = {}) {
  return new THREE.MeshToonMaterial({ color, gradientMap: toonGradient(3), ...opts });
}
// ---- painted surfaces: world-space noise breaks up flat colour the way brush work does
export const paintU = { uT: { value: 0 } };
const PAINT_GLSL = `
  float pH(vec3 p){ p = fract(p*0.3183099 + 0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
  float pN(vec3 x){ vec3 i = floor(x), f = fract(x); f = f*f*(3.0-2.0*f);
    return mix(mix(mix(pH(i), pH(i+vec3(1,0,0)), f.x), mix(pH(i+vec3(0,1,0)), pH(i+vec3(1,1,0)), f.x), f.y),
               mix(mix(pH(i+vec3(0,0,1)), pH(i+vec3(1,0,1)), f.x), mix(pH(i+vec3(0,1,1)), pH(i+vec3(1,1,1)), f.x), f.y), f.z); }
  float pF(vec3 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++){ v += a*pN(p); p = p*2.07 + 3.1; a *= 0.5; } return v; }
`;
// kind 'ground': big soft patches, dabbed strokes and slow cloud shadows drifting over the field
// kind 'leaf':   leaf clusters, dark cool undersides, sunlit warm tops
// kind 'wall':   weathered plaster: damp stains low down, soft mottling
function painted(mat, kind) {
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uT = paintU.uT;
    sh.vertexShader = 'varying vec3 vPW; varying vec3 vNW;\n' + sh.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n vPW = (modelMatrix * vec4(transformed, 1.0)).xyz; vNW = normalize(mat3(modelMatrix) * objectNormal);');
    const body = kind === 'ground' ? `
        vec2 q = vPW.xz;
        float big = pF(vec3(q * 0.07, 1.0));
        float dab = pN(vec3(q.x * 1.6 + q.y * 0.5, q.y * 4.2, 2.0));
        float fine = pN(vec3(q * 9.0, 3.0));
        vec3 tint = mix(vec3(0.86, 0.93, 0.84), vec3(1.10, 1.05, 0.86), smoothstep(0.32, 0.72, big));
        diffuseColor.rgb *= tint * (0.93 + dab * 0.12 + fine * 0.05);
        float cl = smoothstep(0.50, 0.66, pF(vec3(q * 0.035 + vec2(uT * 0.25, uT * 0.08), 5.0)));
        diffuseColor.rgb *= mix(vec3(1.0), vec3(0.74, 0.80, 0.90), cl);` : kind === 'leaf' ? `
        float clump = pF(vPW * 2.2);
        float leaf = pN(vPW * 7.5);
        float up = vNW.y * 0.5 + 0.5;
        vec3 shade = mix(vec3(0.55, 0.66, 0.74), vec3(1.12, 1.08, 0.86), smoothstep(0.25, 0.95, up * 0.75 + clump * 0.45));
        diffuseColor.rgb *= shade * (0.88 + leaf * 0.24);` : `
        float st = pF(vPW * vec3(1.3, 0.6, 1.3));
        float damp = 1.0 - smoothstep(0.0, 1.4, vPW.y) * 0.85;
        diffuseColor.rgb *= (0.92 + st * 0.16) * mix(vec3(1.0), vec3(0.78, 0.76, 0.70), damp * smoothstep(0.35, 0.7, st));`;
    sh.fragmentShader = 'uniform float uT; varying vec3 vPW; varying vec3 vNW;\n' + PAINT_GLSL + sh.fragmentShader.replace('#include <color_fragment>',
      '#include <color_fragment>\n' + body);
  };
  mat.customProgramCacheKey = () => 'paint-' + kind;
  return mat;
}
const OUTLINE = new THREE.MeshBasicMaterial({ color: 0x1c1812, side: THREE.BackSide });
function outlined(mesh, w = 0.03) {
  const o = new THREE.Mesh(mesh.geometry, OUTLINE);
  o.scale.setScalar(1 + w);
  mesh.add(o);
  return mesh;
}
const rand = (a, b) => a + Math.random() * (b - a);
const pick = (a) => a[(Math.random() * a.length) | 0];
function canvasTex(w, h, draw, repeat) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(...repeat); }
  return t;
}
function speckle(ctx, w, h, n, colors, rmin, rmax) {
  for (let i = 0; i < n; i++) {
    ctx.fillStyle = colors[(Math.random() * colors.length) | 0];
    ctx.beginPath();
    ctx.ellipse(Math.random() * w, Math.random() * h, rand(rmin, rmax), rand(rmin, rmax) * 0.6, Math.random() * 3, 0, 7);
    ctx.fill();
  }
}
const BN_FONT = '"Hind Siliguri","Baloo Da 2","Nirmala UI",sans-serif';
function textPlane(text, w, h, bg, fg, px = 64, border = null) {
  const tex = canvasTex(Math.round(w * 160), Math.round(h * 160), (ctx, cw, ch) => {
    ctx.fillStyle = bg; ctx.fillRect(0, 0, cw, ch);
    if (border) { ctx.strokeStyle = border; ctx.lineWidth = 10; ctx.strokeRect(8, 8, cw - 16, ch - 16); }
    ctx.fillStyle = fg; ctx.font = `bold ${px}px ${BN_FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, cw / 2, ch / 2 + px * 0.08);
  });
  return new THREE.Mesh(new THREE.PlaneGeometry(w, h), toon(0xffffff, { map: tex, side: THREE.DoubleSide }));
}

// ---------------------------------------------------------------- time of day
const TIMES = {
  noon: { sun: [0xfff4e0, 2.7], pos: [-12, 26, 18], hemi: [0xdff2ff, 0x5a7a3a, 1.1], sky: [0x2f7fe0, 0xcfe9f7, 0xfff2d8],
    fog: 0xcde8f5, exp: 1.0, bulbs: 0, sat: 0.97, cl: [0xffffff, 0xa9bcd6, 0xfff6e0, 0.50] },
  evening: { sun: [0xffc98a, 2.5], pos: [-26, 11, 14], hemi: [0xffe0c0, 0x5a6a3a, 0.95], sky: [0x4a72c8, 0xffc890, 0xff9a5a],
    fog: 0xf0c8a0, exp: 1.05, bulbs: 0.4, sat: 1.06, cl: [0xfff0dc, 0xb88a9a, 0xffb070, 0.53] },
  dusk: { sun: [0xff9a70, 1.2], pos: [-28, 5, 10], hemi: [0x8a8ad0, 0x3a3a3a, 0.75], sky: [0x26265a, 0xb06a8a, 0xff8a5a],
    fog: 0x7a6a8a, exp: 1.15, bulbs: 1, flood: 0.75, sat: 1.02, cl: [0xffb6a0, 0x5a4a86, 0xff8a6a, 0.55] },
  night: { sun: [0x9ab4ff, 0.55], pos: [18, 30, -14], hemi: [0x4a5a9a, 0x1a2018, 0.42], sky: [0x060a1e, 0x14204a, 0x2a3060],
    fog: 0x141c34, exp: 1.25, bulbs: 1.2, flood: 1, stars: 1, sat: 0.86, cl: [0x4a5684, 0x161c3a, 0x8090c8, 0.42] },
};

let _glow;
function glowTex() {
  if (_glow) return _glow;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  r.addColorStop(0, 'rgba(255,255,255,1)'); r.addColorStop(0.25, 'rgba(255,240,200,0.5)'); r.addColorStop(1, 'rgba(255,220,160,0)');
  g.fillStyle = r; g.fillRect(0, 0, 64, 64);
  _glow = new THREE.CanvasTexture(c); return _glow;
}

// ---------------------------------------------------------------- build
export function buildWorld(scene) {
  const world = { animated: [], crowdSpots: [], seats: [], smoke: [], bulbs: [], nets: [], fence: { x: FENCE.x - 0.1, z: FENCE.z - 0.1 } };
  const FX = FENCE.x, FZ = FENCE.z;

  // sky
  const skyU = { top: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, hor: { value: new THREE.Color() }, sun: { value: new THREE.Vector3() }, stars: { value: 0 },
    cLit: { value: new THREE.Color() }, cShade: { value: new THREE.Color() }, cRim: { value: new THREE.Color() }, cover: { value: 0.5 }, uT: { value: 0 } };
  // painted sky: gradient + big cumulus clouds (fbm), lit in soft bands with a warm sun-facing edge
  const sky = new THREE.Mesh(new THREE.SphereGeometry(220, 48, 24), new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyU,
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `varying vec3 vP; uniform vec3 top, mid, hor, sun, cLit, cShade, cRim; uniform float stars, cover, uT;
      float hash(vec3 p){ p = fract(p*0.3183099+0.1); p *= 17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }
      float h2(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n2(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.0-2.0*f);
        return mix(mix(h2(i), h2(i+vec2(1,0)), f.x), mix(h2(i+vec2(0,1)), h2(i+vec2(1,1)), f.x), f.y); }
      float fbm(vec2 p){ float v = 0.0, a = 0.55; for (int i = 0; i < 5; i++){ v += a*n2(p); p = p*2.03 + vec2(1.7, 9.2); a *= 0.5; } return v; }
      float cloud(vec2 uv){ float base = fbm(uv*0.32 + vec2(uT*0.003, 0.0));
        float puff = fbm(uv*1.3 - vec2(uT*0.005, 0.0));
        float v = base*0.85 + puff*0.3 - 0.15;
        return smoothstep(1.0-cover, 1.0-cover+0.12, v); }
      void main(){ float h = clamp(vP.y,0.0,1.0);
        vec3 c = mix(hor, mid, smoothstep(0.0,0.14,h)); c = mix(c, top, smoothstep(0.12,0.75,h));
        vec3 sd = normalize(sun);
        float s = max(dot(vP,sd),0.0);
        c += (vec3(1.0,0.85,0.6)*pow(s,300.0)*1.5 + vec3(1.0,0.8,0.55)*pow(s,6.0)*0.3) * (1.0 - stars*0.7);
        if (stars > 0.0) { vec3 q = floor(vP*260.0); float st = step(0.9975, hash(q)); c += vec3(0.9,0.95,1.0)*st*stars*smoothstep(0.05,0.3,h)*(0.5+0.5*hash(q+3.0)); }
        if (vP.y > -0.02) {
          vec2 uv = vP.xz / (vP.y + 0.12) * 1.4;
          float d = cloud(uv);
          if (d > 0.001) {
            vec2 toSun = normalize(sd.xz + 1e-4) * 0.18;
            float d2 = cloud(uv + toSun);
            float lit = clamp(0.62 + (d - d2) * 2.2 + (1.0 - d) * 0.25, 0.0, 1.0);
            lit = floor(lit * 3.0 + 0.5) / 3.0 * 0.7 + lit * 0.3;          // soft painted bands
            vec3 cc = mix(cShade, cLit, lit);
            cc += cRim * pow(1.0 - d, 2.0) * (0.35 + 0.65 * pow(s, 2.0));   // glowing edges, strongest near the sun
            float fade = smoothstep(-0.02, 0.06, vP.y) * (1.0 - smoothstep(0.55, 0.9, vP.y));
            c = mix(c, cc, d * fade * 0.97);
          }
        }
        gl_FragColor = vec4(c,1.0); }`,
  }));
  scene.add(sky);
  const hemi = new THREE.HemisphereLight(0xdff2ff, 0x5a7a3a, 1.1);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff1d6, 2.6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -24, right: 24, top: 18, bottom: -18, near: 1, far: 120 });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.025;
  scene.add(sun, sun.target);
  world.sun = sun;
  world.sunOffset = new THREE.Vector3();
  // the shadow box follows the action so shadows stay crisp
  world.focusShadow = (p) => { sun.target.position.set(p.x, 0, p.z); sun.position.copy(sun.target.position).add(world.sunOffset); };
  world.setTime = (key) => {
    const T = TIMES[key] || TIMES.evening;
    sun.color.set(T.sun[0]); sun.intensity = T.sun[1];
    world.sunOffset.set(...T.pos);
    hemi.color.set(T.hemi[0]); hemi.groundColor.set(T.hemi[1]); hemi.intensity = T.hemi[2];
    skyU.top.value.set(T.sky[0]); skyU.mid.value.set(T.sky[1]); skyU.hor.value.set(T.sky[2]);
    skyU.sun.value.copy(world.sunOffset).normalize();
    scene.fog = new THREE.Fog(T.fog, 55, 170);
    world.exposure = T.exp;
    for (const b of world.bulbs) { b.material.color.copy(b.userData.c).multiplyScalar(0.4 + T.bulbs * 2.5); }
    for (const l of world.lamps || []) l.intensity = T.bulbs * 8;
    for (const g of world.glows || []) g.material.opacity = T.bulbs > 0.5 ? 0.85 : 0;
    skyU.stars.value = T.stars || 0;
    world.gradeSat = T.sat;
    if (world.fireflies) world.fireflies.amt.value = key === 'night' ? 1 : key === 'dusk' ? 0.7 : 0;
    skyU.cLit.value.set(T.cl[0]); skyU.cShade.value.set(T.cl[1]); skyU.cRim.value.set(T.cl[2]); skyU.cover.value = T.cl[3];
    const fl = T.flood || 0;
    for (const f of world.floods || []) {
      f.light.intensity = fl * (window.__floodK ?? 9); f.light.visible = fl > 0;
      f.head.material.color.set(fl > 0 ? 0xffffff : 0x8a8a80).multiplyScalar(fl > 0 ? 3.2 : 1);
      f.cone.visible = fl > 0; f.cone.material.opacity = 0.9 * fl;
    }
    for (const w of world.windows || []) w.material.color.set(T.bulbs > 0.5 ? 0xffc870 : 0x3a4048).multiplyScalar(T.bulbs > 0.5 ? 1.6 : 1);
    world.focusShadow(new THREE.Vector3());
  };

  // ground + pitch
  const groundTex = canvasTex(512, 512, (ctx, w, h) => {
    ctx.fillStyle = '#5c9634'; ctx.fillRect(0, 0, w, h);
    speckle(ctx, w, h, 2600, ['#538c2e', '#6fa840', '#7cb248', '#5a9032', '#8a7a46'], 2, 9);
  }, [40, 40]);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(300, 300), painted(toon(0xffffff, { map: groundTex }), 'ground'));
  ground.rotation.x = -Math.PI / 2; ground.position.y = -0.02; ground.receiveShadow = true;
  scene.add(ground);
  const PX = 56;
  const pitchTex = canvasTex((FIELD.L + 4) * PX, (FIELD.W + 4) * PX, (ctx, w, h) => {
    for (let i = 0; i < 12; i++) { ctx.fillStyle = i % 2 ? '#68a83e' : '#5f9e38'; ctx.fillRect((i * w) / 12, 0, w / 12 + 1, h); }
    for (let i = 0; i < 70; i++) {   // big soft patches: the painted, uneven look of a real village pitch
      const x = Math.random() * w, y = Math.random() * h, r = rand(1.2, 4.5) * PX;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      const c = pick(['120,190,70', '90,160,50', '140,200,80', '100,150,55']);
      g.addColorStop(0, `rgba(${c},0.28)`); g.addColorStop(1, `rgba(${c},0)`);
      ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x, y, r * 1.4, r, Math.random() * 3, 0, 7); ctx.fill();
    }
    speckle(ctx, w, h, 16000, ['#5a9a34', '#78b448', '#4f8c2e', '#86c052', '#98c860', '#62a43c'], 1.2, 5);
    for (let i = 0; i < 2500; i++) {
      ctx.strokeStyle = pick(['rgba(40,90,20,0.25)', 'rgba(170,220,110,0.3)']); ctx.lineWidth = 1.2;
      const x = Math.random() * w, y = Math.random() * h; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + rand(-2, 2), y - rand(3, 7)); ctx.stroke();
    }
    for (const [x, y, r] of [[3.2 * PX, h / 2, 2.4], [w - 3.2 * PX, h / 2, 2.4], [w / 2, h / 2, 1.6], [5 * PX, h / 2, 1.5], [w - 5 * PX, h / 2, 1.5]]) {
      const g = ctx.createRadialGradient(x, y, 0, x, y, r * PX);
      g.addColorStop(0, 'rgba(176,146,96,0.85)'); g.addColorStop(0.6, 'rgba(160,140,90,0.4)'); g.addColorStop(1, 'rgba(170,140,90,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.ellipse(x, y, r * PX * 1.3, r * PX, 0, 0, 7); ctx.fill();
    }
    const ox = 2 * PX, oy = 2 * PX, L = FIELD.L * PX, W = FIELD.W * PX;
    ctx.strokeStyle = 'rgba(250,250,240,0.9)'; ctx.lineWidth = 0.12 * PX; ctx.lineCap = 'round';
    const line = (pts) => { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(ox + x * PX, oy + y * PX) : ctx.moveTo(ox + x * PX, oy + y * PX))); ctx.stroke(); };
    line([[0, 0], [FIELD.L, 0], [FIELD.L, FIELD.W], [0, FIELD.W], [0, 0]]);
    line([[FIELD.L / 2, 0], [FIELD.L / 2, FIELD.W]]);
    ctx.beginPath(); ctx.arc(ox + L / 2, oy + W / 2, 3 * PX, 0, 7); ctx.stroke();
    for (const side of [0, 1]) {
      const x0 = side ? FIELD.L : 0, d = side ? -1 : 1;
      line([[x0, FIELD.W / 2 - 5], [x0 + d * 5, FIELD.W / 2 - 5], [x0 + d * 5, FIELD.W / 2 + 5], [x0, FIELD.W / 2 + 5]]);
      line([[x0, FIELD.W / 2 - 3], [x0 + d * 1.8, FIELD.W / 2 - 3], [x0 + d * 1.8, FIELD.W / 2 + 3], [x0, FIELD.W / 2 + 3]]);
      ctx.fillStyle = 'rgba(250,250,240,0.9)'; ctx.beginPath(); ctx.arc(ox + (x0 + d * 3.6) * PX, oy + W / 2, 0.13 * PX, 0, 7); ctx.fill();
    }
    ctx.fillStyle = 'rgba(250,250,240,0.9)'; ctx.beginPath(); ctx.arc(ox + L / 2, oy + W / 2, 0.15 * PX, 0, 7); ctx.fill();
  });
  const pitch = new THREE.Mesh(new THREE.PlaneGeometry(FIELD.L + 4, FIELD.W + 4), painted(toon(0xffffff, { map: pitchTex }), 'ground'));
  world.animated.push((t) => (paintU.uT.value = t));
  pitch.rotation.x = -Math.PI / 2; pitch.position.y = 0.002; pitch.receiveShadow = true;
  scene.add(pitch);

  // swaying grass outside the pitch (instanced blade clumps, wind in the vertex shader)
  {
    const bladeG = new THREE.BufferGeometry();
    const pos = [], col = [];
    for (let k = 0; k < 4; k++) {
      const a = (k / 4) * Math.PI + rand(-0.3, 0.3), h = rand(0.18, 0.34), w = 0.035, ox = rand(-0.07, 0.07), oz = rand(-0.07, 0.07);
      const c = Math.cos(a), s = Math.sin(a), lean = rand(-0.06, 0.06);
      pos.push(ox - c * w, 0, oz - s * w, ox + c * w, 0, oz + s * w, ox + lean, h, oz + lean);
      col.push(0.25, 0.5, 0.15, 0.25, 0.5, 0.15, 0.62, 0.85, 0.35);
    }
    bladeG.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    bladeG.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    bladeG.computeVertexNormals();
    const gm = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
    const windU = { value: 0 };
    gm.onBeforeCompile = (sh) => {
      sh.uniforms.uWind = windU;
      sh.vertexShader = 'uniform float uWind;\n' + sh.vertexShader.replace('#include <begin_vertex>',
        `#include <begin_vertex>
         vec4 wp = instanceMatrix * vec4(0.0,0.0,0.0,1.0);
         float sway = sin(uWind*1.7 + wp.x*0.35 + wp.z*0.22) * 0.6 + sin(uWind*3.1 + wp.x) * 0.25;
         transformed.x += sway * position.y * 0.35; transformed.z += sway * position.y * 0.15;`);
    };
    const N = isTouch ? 14000 : 30000;
    const grass = new THREE.InstancedMesh(bladeG, gm, N);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3(), c = new THREE.Color();
    let n = 0;
    while (n < N) {
      const x = rand(-48, 48), z = rand(-34, 30);
      const inPitch = Math.abs(x) < HL + 1.2 && Math.abs(z) < HW + 1.2;
      const onRoad = Math.abs(z + FZ + 5.5) < 2.4;
      const inPond = Math.hypot((x - 32) / 1.5, z - 20) < 8;
      if (inPitch || onRoad || inPond) continue;
      const near = Math.abs(x) < FX + 0.6 && Math.abs(z) < FZ + 0.6;
      if (near && Math.random() < 0.6) continue;
      q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.random() * 6.3);
      s.setScalar(rand(0.7, 1.4) * (near ? 0.7 : 1));
      m.compose(p.set(x, 0, z), q, s);
      grass.setMatrixAt(n, m);
      grass.setColorAt(n, c.setHSL(rand(0.22, 0.29), rand(0.45, 0.6), rand(0.75, 1.05)));
      n++;
    }
    grass.receiveShadow = true;
    scene.add(grass);
    world.grass = grass; grass.userData.full = N;
    world.animated.push((t) => (windU.value = t));
  }

  // short tufts on the pitch (kept off the chalk lines) and wild flowers along the edges
  {
    const nearLine = (x, z) => {
      const ax = Math.abs(x), az = Math.abs(z), d = 0.25;
      if (Math.abs(ax - HL) < d && az <= HW + d) return true;
      if (Math.abs(az - HW) < d && ax <= HL + d) return true;
      if (Math.abs(x) < d) return true;
      if (Math.abs(Math.hypot(x, z) - 3) < d) return true;
      for (const [bx, bz] of [[5, 5], [1.8, 3]]) {
        const ix = HL - bx;
        if (Math.abs(ax - ix) < d && az <= bz + d && ax <= HL) return true;
        if (Math.abs(az - bz) < d && ax >= ix - d && ax <= HL) return true;
      }
      return false;
    };
    const tuftG = new THREE.BufferGeometry();
    const pos = [], col = [];
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI + rand(-0.4, 0.4), h = rand(0.06, 0.1), w = 0.03;
      const c = Math.cos(a), sn = Math.sin(a), lean = rand(-0.03, 0.03);
      pos.push(-c * w, 0, -sn * w, c * w, 0, sn * w, lean, h, lean);
      col.push(0.2, 0.42, 0.1, 0.2, 0.42, 0.1, 0.42, 0.68, 0.2);
    }
    tuftG.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    tuftG.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    tuftG.computeVertexNormals();
    const tm = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide, emissive: 0x2a4a12 });
    const NT = isTouch ? 5000 : 14000;
    const tufts = new THREE.InstancedMesh(tuftG, tm, NT);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), p = new THREE.Vector3(), c = new THREE.Color(), Y = new THREE.Vector3(0, 1, 0);
    let n = 0;
    while (n < NT) {
      const x = rand(-HL - 1.6, HL + 1.6), z = rand(-HW - 1.6, HW + 1.6);
      if (nearLine(x, z)) continue;
      if (Math.abs(x) > HL - 3.6 && Math.abs(x) < HL + 0.5 && Math.abs(z) < 2.6 && Math.random() < 0.8) continue;   // worn goalmouths
      q.setFromAxisAngle(Y, Math.random() * 6.3);
      sc.setScalar(rand(0.7, 1.3));
      m.compose(p.set(x, 0, z), q, sc);
      tufts.setMatrixAt(n, m);
      tufts.setColorAt(n, c.setHSL(rand(0.23, 0.28), rand(0.45, 0.6), rand(0.8, 1.05)));
      n++;
    }
    tufts.receiveShadow = true;
    scene.add(tufts);

    // flowers: tiny crossed cards, white / yellow / pink, in clumps outside the lines
    const fG = new THREE.BufferGeometry();
    const fp = [], fu = [];
    for (const r of [0, Math.PI / 2]) {
      const c = Math.cos(r) * 0.05, sn = Math.sin(r) * 0.05;
      fp.push(-c, 0.06, -sn, c, 0.06, sn, c, 0.16, sn, -c, 0.06, -sn, c, 0.16, sn, -c, 0.16, -sn);
    }
    fG.setAttribute('position', new THREE.Float32BufferAttribute(fp, 3));
    fG.computeVertexNormals();
    const petal = canvasTex(32, 32, (ctx) => {
      ctx.fillStyle = '#ffffff';
      for (let i = 0; i < 5; i++) { const a = i * 1.2566; ctx.beginPath(); ctx.ellipse(16 + Math.cos(a) * 7, 16 + Math.sin(a) * 7, 6, 4, a, 0, 7); ctx.fill(); }
      ctx.fillStyle = '#f2b82a'; ctx.beginPath(); ctx.arc(16, 16, 4, 0, 7); ctx.fill();
    });
    const uv = []; for (let i = 0; i < 2; i++) uv.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1);
    fG.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    const fm = new THREE.MeshLambertMaterial({ map: petal, alphaTest: 0.5, side: THREE.DoubleSide });
    const NF = isTouch ? 900 : 2600;
    const flowers = new THREE.InstancedMesh(fG, fm, NF);
    const tints = [0xffffff, 0xfff3a0, 0xffd0e0, 0xfff8f0, 0xffe070];
    n = 0;
    while (n < NF) {
      // clump centres: ring around the pitch, a few inside near the touchlines
      const ring = Math.random() < 0.85;
      let x, z;
      if (ring) { x = rand(-HL - 7, HL + 7); z = rand(-HW - 6, HW + 6); if (Math.abs(x) < HL + 0.8 && Math.abs(z) < HW + 0.8) continue; }
      else { x = rand(-HL, HL); z = (Math.random() < 0.5 ? -1 : 1) * rand(HW - 2.5, HW + 0.8); if (nearLine(x, z)) continue; }
      if (Math.abs(z + FZ + 5.5) < 2.4) continue;
      const k = 4 + ((Math.random() * 5) | 0);
      for (let j = 0; j < k && n < NF; j++) {
        q.setFromAxisAngle(Y, Math.random() * 6.3);
        sc.setScalar(rand(0.7, 1.25));
        m.compose(p.set(x + rand(-0.5, 0.5), 0, z + rand(-0.5, 0.5)), q, sc);
        flowers.setMatrixAt(n, m);
        flowers.setColorAt(n, c.set(pick(tints)));
        n++;
      }
    }
    scene.add(flowers);
    world.detail = [tufts, flowers];
  }

  // ---------------------------------------------------------------- bamboo
  const bambooMat = toon(0xd9b86a), bambooDark = toon(0xa9884a);
  const statics = new THREE.Group(); scene.add(statics);
  function bamboo(a, b, r = 0.06, parent = statics) {
    const g = new THREE.Group();
    const A = new THREE.Vector3(...a), Bv = new THREE.Vector3(...b);
    const len = A.distanceTo(Bv);
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r * 1.05, len, 8), bambooMat);
    m.castShadow = true;
    g.add(outlined(m, 0.12));
    for (let t = 0.5; t < len; t += 0.45) {
      const n = new THREE.Mesh(new THREE.CylinderGeometry(r * 1.18, r * 1.18, 0.035, 8), bambooDark);
      n.position.y = -len / 2 + t; g.add(n);
    }
    g.position.copy(A).lerp(Bv, 0.5);
    g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), Bv.clone().sub(A).normalize());
    parent.add(g);
    return g;
  }

  // goals: bamboo frame + fishing net that bulges where the ball hits
  const netTex = canvasTex(256, 256, (ctx, w, h) => {
    ctx.clearRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(248,248,240,0.95)'; ctx.lineWidth = 3;
    for (let i = 0; i <= 8; i++) {
      ctx.beginPath(); ctx.moveTo((i * w) / 8, 0); ctx.lineTo((i * w) / 8 + 6, h); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, (i * h) / 8); ctx.lineTo(w, (i * h) / 8 + 4); ctx.stroke();
    }
  });
  netTex.wrapS = netTex.wrapT = THREE.RepeatWrapping;
  for (const side of [-1, 1]) {
    const x = side * HL, gw = FIELD.goalW / 2, H = FIELD.goalH, D = FIELD.goalD;
    bamboo([x, 0, -gw], [x, H + 0.05, -gw], 0.07);
    bamboo([x, 0, gw], [x, H + 0.05, gw], 0.07);
    bamboo([x, H, -gw - 0.1], [x, H, gw + 0.1], 0.065);
    bamboo([x + side * D, 0, -gw], [x + side * D, H * 0.6, -gw], 0.05);
    bamboo([x + side * D, 0, gw], [x + side * D, H * 0.6, gw], 0.05);
    bamboo([x, H, -gw], [x + side * D, H * 0.6, -gw], 0.04);
    bamboo([x, H, gw], [x + side * D, H * 0.6, gw], 0.04);
    const mk = (w, h, rep, segW = 10, segH = 8) => {
      const t = netTex.clone(); t.needsUpdate = true; t.repeat.set(...rep);
      return new THREE.Mesh(new THREE.PlaneGeometry(w, h, segW, segH), new THREE.MeshBasicMaterial({ map: t, transparent: true, side: THREE.DoubleSide, depthWrite: false }));
    };
    const net = new THREE.Group();
    const back = mk(FIELD.goalW, H * 0.6, [5.5, 1.6], 28, 12);
    back.position.set(x + side * D, H * 0.3, 0); back.rotation.y = Math.PI / 2;
    const roofLen = Math.hypot(D, H * 0.4);
    const top = mk(FIELD.goalW, roofLen, [5.5, 1.8]);
    top.position.set(x + (side * D) / 2, H * 0.8, 0);
    top.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
    top.rotateX(-side * Math.atan2(H * 0.4, D));
    net.add(back, top);
    for (const s of [-1, 1]) {
      const sd = mk(D, H, [1.6, 2.5], 4, 6);
      const p = sd.geometry.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const u = (p.getX(i) + D / 2) / D, v = (p.getY(i) + H / 2) / H;
        p.setY(i, v * H * (1 - 0.4 * u) - H / 2);
      }
      sd.position.set(x + (side * D) / 2, H / 2, s * gw);
      if (side < 0) sd.scale.x = -1;
      net.add(sd);
    }
    scene.add(net);
    // cloth grid for the back net: u = outward bulge per vertex, edges tied to the frame
    back.updateMatrixWorld(true);
    const bp = back.geometry.attributes.position, NV = bp.count, cols = 29, rows = 13;
    const wz = new Float32Array(NV), wy = new Float32Array(NV);
    const tmp = new THREE.Vector3();
    for (let i = 0; i < NV; i++) { tmp.fromBufferAttribute(bp, i); back.localToWorld(tmp); wz[i] = tmp.z; wy[i] = tmp.y; }
    world.nets.push({
      side, back, x: x + side * D, wz, wy, cols, rows, u: new Float32Array(NV), v: new Float32Array(NV), quiet: 0,
      punch(z, y, power) {   // a kick into the net from outside / a shot: give the cloth a push
        for (let i = 0; i < NV; i++) { const d = Math.hypot(wz[i] - z, wy[i] - y); this.v[i] += power * 9 * Math.exp(-d * d * 2.2); }
        this.quiet = 0;
      },
    });
  }
  world.timeScale = 1;
  world.ballPos = null; world.ballR = 0.11;
  world.animated.push((t, rawDt) => {
    const dt = Math.min(0.05, rawDt) * (world.timeScale ?? 1);
    const B = world.ballPos;
    for (const n of world.nets) {
      const { u, v, cols, rows } = n;
      // contact: the ball pressing into the back net pushes the cloth out around it
      let pen = 0;
      if (B) pen = (B.x - n.x) * n.side + world.ballR;
      const touching = B && pen > 0 && Math.abs(B.z) < FIELD.goalW / 2 + 0.2 && B.y < FIELD.goalH;
      if (touching) n.quiet = 0;
      else if (n.quiet > 3) continue;
      n.quiet += dt;
      const steps = 3, h = dt / steps;
      for (let s2 = 0; s2 < steps; s2++) {
        for (let r = 1; r < rows - 1; r++) for (let c = 1; c < cols - 1; c++) {
          const i = r * cols + c;
          const lap = u[i - 1] + u[i + 1] + u[i - cols] + u[i + cols] - 4 * u[i];
          v[i] += (lap * 520 - u[i] * 26 - v[i] * 5.5) * h;
        }
        for (let i = 0; i < u.length; i++) u[i] += v[i] * h;
      }
      if (touching) {
        for (let i = 0; i < u.length; i++) {
          const r = (i / cols) | 0, c = i % cols;
          if (r === 0 || c === 0 || r === rows - 1 || c === cols - 1) continue;
          const d = Math.hypot(n.wz[i] - B.z, n.wy[i] - B.y);
          const target = pen * Math.max(0, 1 - Math.max(0, d - world.ballR * 0.6) / 0.85) ** 1.6;
          if (u[i] < target) { v[i] = Math.max(v[i], (target - u[i]) / Math.max(h, 1e-3) * 0.5); u[i] = target; }
        }
      }
      const p = n.back.geometry.attributes.position;
      for (let i = 0; i < u.length; i++) p.setZ(i, u[i] * n.side);
      p.needsUpdate = true;
    }
  });

  // bamboo fence (ball rebounds off it), gap in the near side
  const fenceRun = (a, b) => {
    const A = new THREE.Vector3(...a), Bv = new THREE.Vector3(...b);
    const n = Math.max(1, Math.round(A.distanceTo(Bv) / 2.2));
    for (let i = 0; i <= n; i++) { const p = A.clone().lerp(Bv, i / n); bamboo([p.x, 0, p.z], [p.x, 0.95, p.z], 0.045); }
    for (const y of [0.35, 0.8]) bamboo([A.x, y, A.z], [Bv.x, y, Bv.z], 0.035);
  };
  fenceRun([-FX, 0, -FZ], [FX, 0, -FZ]);
  fenceRun([-FX, 0, FZ], [-3, 0, FZ]);
  fenceRun([3, 0, FZ], [FX, 0, FZ]);
  fenceRun([-FX, 0, -FZ], [-FX, 0, FZ]);
  fenceRun([FX, 0, -FZ], [FX, 0, FZ]);

  // ---------------------------------------------------------------- bunting + string lights + banner
  const flagColors = [0xe8342e, 0x23a04f, 0xf6c933, 0x2a6fd6, 0xffffff, 0xf07a2a, 0xd8428a];
  const flagG = new THREE.BufferGeometry();
  flagG.setAttribute('position', new THREE.Float32BufferAttribute([-0.13, 0, 0, 0.13, 0, 0, 0, -0.3, 0], 3));
  flagG.computeVertexNormals();
  const flagM = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  const flagSpans = [];
  const bulbG = new THREE.SphereGeometry(0.045, 8, 6);
  function string(a, b, sag = 0.45, lights = true) {
    const A = new THREE.Vector3(...a), Bv = new THREE.Vector3(...b);
    const pts = [];
    const len = A.distanceTo(Bv), n = Math.round(len / 0.38);
    for (let i = 0; i <= n; i++) { const t = i / n; const p = A.clone().lerp(Bv, t); p.y -= Math.sin(t * Math.PI) * sag; pts.push(p); }
    const rope = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), n, 0.008, 4), toon(0x3a3030));
    scene.add(rope);
    flagSpans.push({ pts, dir: Bv.clone().sub(A).normalize() });
    if (lights) for (let i = 2; i < pts.length - 1; i += 3) {
      const c = new THREE.Color(pick([0xffd27a, 0xff8a7a, 0x9ae0ff, 0xb8ff9a]));
      const b = new THREE.Mesh(bulbG, new THREE.MeshBasicMaterial({ color: c.clone() }));
      b.userData.c = c; b.position.copy(pts[i]).add(new THREE.Vector3(0, -0.05, 0)); scene.add(b); world.bulbs.push(b);
    }
  }
  for (let x = -HL; x < HL; x += 6) {
    bamboo([x, 0, -FZ - 0.4], [x, 3.4, -FZ - 0.4], 0.05);
    if (x + 6 <= HL) string([x, 3.3, -FZ - 0.4], [x + 6, 3.3, -FZ - 0.4]);
  }
  bamboo([HL, 0, -FZ - 0.4], [HL, 3.4, -FZ - 0.4], 0.05);
  for (const s of [-1, 1]) {
    bamboo([s * (FX + 0.4), 0, -8], [s * (FX + 0.4), 3.4, -8], 0.05);
    bamboo([s * (FX + 0.4), 0, 8], [s * (FX + 0.4), 3.4, 8], 0.05);
    string([s * (FX + 0.4), 3.3, -8], [s * (FX + 0.4), 3.3, 8], 0.6);
    string([s * (FX + 0.4), 3.3, -8], [s * HL, 3.3, -FZ - 0.4], 0.5);
  }
  const nFlags = flagSpans.reduce((a, s) => a + s.pts.length, 0);
  const flags = new THREE.InstancedMesh(flagG, flagM, nFlags);
  const flagData = [];
  {
    let i = 0;
    const c = new THREE.Color();
    for (const s of flagSpans) for (const p of s.pts) {
      flagData.push({ p: p.clone(), yaw: Math.atan2(s.dir.x, s.dir.z) + Math.PI / 2, ph: Math.random() * 6 });
      flags.setColorAt(i, c.set(flagColors[i % flagColors.length])); i++;
    }
  }
  scene.add(flags);
  const fm = new THREE.Matrix4(), fq = new THREE.Quaternion(), fe = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1);
  world.animated.push((t) => {
    flagData.forEach((f, i) => {
      fe.set(Math.sin(t * 3 + f.ph) * 0.35, f.yaw, 0, 'YXZ');
      fm.compose(f.p, fq.setFromEuler(fe), one);
      flags.setMatrixAt(i, fm);
    });
    flags.instanceMatrix.needsUpdate = true;
  });
  bamboo([-5.2, 0, -FZ - 1.0], [-5.2, 3.0, -FZ - 1.0], 0.06);
  bamboo([5.2, 0, -FZ - 1.0], [5.2, 3.0, -FZ - 1.0], 0.06);
  const banner = textPlane('গ্রামের গোল — বার্ষিক ফুটবল টুর্নামেন্ট', 10, 1.1, '#fff3c8', '#b3262a', 92, '#2a8a4a');
  banner.position.set(0, 2.35, -FZ - 0.98); scene.add(banner);
  world.animated.push((t) => { banner.rotation.x = Math.sin(t * 1.3) * 0.03; });
  {
    bamboo([HL + 1.5, 0, -FZ - 1.2], [HL + 1.5, 5.2, -FZ - 1.2], 0.06);
    for (const a of [-0.6, 0.7]) {
      const horn = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.06, 0.6, 12, 1, true), toon(0xd8d8d0, { side: THREE.DoubleSide }));
      horn.position.set(HL + 1.5 + Math.sin(a) * 0.25, 5.0, -FZ - 1.2 + Math.cos(a) * 0.25);
      horn.rotation.set(Math.PI / 2, 0, 0); horn.rotateOnWorldAxis(new THREE.Vector3(0, 1, 0), a);
      horn.castShadow = true; scene.add(outlined(horn, 0.05));
    }
  }

  // ---------------------------------------------------------------- trees
  const leafMats = [0x3f8a2e, 0x4f9a34, 0x36782a, 0x5aa23c].map((c) => painted(toon(c), 'leaf'));
  const trunkMat = toon(0x7a5536);
  // point each lump's normals away from the centre of the whole crown: the crown then shades as one soft
  // volume (like a painted tree) instead of a heap of faceted balls
  function crownNormals(mesh, centre, k = 0.75) {
    const g = mesh.geometry, p = g.attributes.position, n = g.attributes.normal, v = new THREE.Vector3(), d = new THREE.Vector3(), nn = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).multiply(mesh.scale).add(mesh.position);
      d.copy(v).sub(centre).normalize();
      nn.fromBufferAttribute(n, i).lerp(d, k).normalize();
      n.setXYZ(i, nn.x, nn.y, nn.z);
    }
    n.needsUpdate = true;
  }
  function lumpyBall(r, mat) {
    const g = new THREE.IcosahedronGeometry(r, 3);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const v = new THREE.Vector3().fromBufferAttribute(p, i);
      v.multiplyScalar(1 + (Math.sin(v.x * 3.1) * Math.cos(v.z * 2.7) + Math.sin(v.y * 4.3)) * 0.06);
      p.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, mat); m.castShadow = true;
    return m;
  }
  function tree(x, z, h, crown, lumps = 14) {
    const g = new THREE.Group();
    const tr = new THREE.Mesh(new THREE.CylinderGeometry(crown * 0.08, crown * 0.13, h, 8), trunkMat);
    tr.position.y = h / 2; tr.castShadow = true; g.add(outlined(tr, 0.06));
    const crownG = new THREE.Group(); crownG.position.y = h; g.add(crownG);
    for (let i = 0; i < lumps; i++) {
      const b = lumpyBall(crown * rand(0.3, 0.46), pick(leafMats));
      b.position.set(rand(-1, 1) * crown * 0.75, rand(-0.1, 0.65) * crown, rand(-1, 1) * crown * 0.6);
      crownNormals(b, new THREE.Vector3(0, crown * 0.25, 0));
      crownG.add(b);
    }
    mergeStatic(crownG);
    const ph = Math.random() * 6;
    world.animated.push((t) => { crownG.rotation.z = Math.sin(t * 0.8 + ph) * 0.015; crownG.rotation.x = Math.cos(t * 0.6 + ph) * 0.012; });
    g.position.set(x, 0, z); scene.add(g);
    return g;
  }
  function banyan(x, z) {
    const g = tree(x, z, 4.5, 6.5, 30);
    for (let i = 0; i < 9; i++) {
      const r = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.08, 4.2, 5), trunkMat);
      r.position.set(rand(-4, 4), 2.1, rand(-3, 3)); g.add(r);
    }
    const plat = new THREE.Mesh(new THREE.CylinderGeometry(1.6, 1.7, 0.45, 20), toon(0xc8b090));
    plat.position.y = 0.22; plat.castShadow = plat.receiveShadow = true; g.add(outlined(plat, 0.01));
    return g;
  }
  const palmLeaf = painted(toon(0x4a9634, { side: THREE.DoubleSide }), 'leaf');
  function coconut(x, z, h) {
    const g = new THREE.Group();
    const lean = new THREE.Vector3(rand(-0.6, 0.6), 0, rand(-0.6, 0.6));
    const pts = [];
    for (let i = 0; i <= 8; i++) { const t = i / 8; pts.push(new THREE.Vector3(lean.x * t * t * 2, t * h, lean.z * t * t * 2)); }
    const trunk = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 16, 0.16, 7), toon(0x9a7d58));
    trunk.castShadow = true; g.add(outlined(trunk, 0.04));
    const top = new THREE.Group(); top.position.copy(pts[8]); g.add(top);
    for (let i = 0; i < 9; i++) {
      const leaf = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 3.6, 1, 6), palmLeaf);
      const p = leaf.geometry.attributes.position;
      for (let k = 0; k < p.count; k++) { const y = p.getY(k) + 1.8; p.setZ(k, -0.18 * y * y); p.setX(k, p.getX(k) * (1 - y / 4)); p.setY(k, y); }
      leaf.geometry.computeVertexNormals();
      leaf.rotation.set(-0.9, (i / 9) * Math.PI * 2, 0, 'YXZ'); leaf.castShadow = true; top.add(leaf);
    }
    for (let i = 0; i < 4; i++) {
      const c = new THREE.Mesh(new THREE.SphereGeometry(0.15, 8, 6), toon(0x6b8a2a));
      c.position.set(Math.cos(i * 1.6) * 0.22, -0.2, Math.sin(i * 1.6) * 0.22); top.add(c);
    }
    const ph = Math.random() * 6;
    world.animated.push((t) => { top.rotation.y = Math.sin(t * 0.5 + ph) * 0.06; top.rotation.z = Math.sin(t * 0.9 + ph) * 0.04; });
    g.position.set(x, 0, z); scene.add(g);
  }
  function banana(x, z) {
    const g = new THREE.Group();
    const st = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.14, 1.8, 7), toon(0x8fae4a)); st.position.y = 0.9; g.add(st);
    for (let i = 0; i < 6; i++) {
      const leaf = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 2.2, 1, 4), toon(0x5fb23a, { side: THREE.DoubleSide }));
      const p = leaf.geometry.attributes.position;
      for (let k = 0; k < p.count; k++) { const y = p.getY(k) + 1.1; p.setZ(k, -0.15 * y * y); p.setY(k, y); }
      leaf.geometry.computeVertexNormals();
      leaf.position.y = 1.7; leaf.rotation.set(-0.7, (i / 6) * Math.PI * 2, 0, 'YXZ'); leaf.castShadow = true; g.add(leaf);
    }
    g.position.set(x, 0, z); statics.add(g);
  }

  // ---------------------------------------------------------------- houses
  const tinTex = (base) => canvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
    for (let i = 0; i < 16; i++) { ctx.fillStyle = i % 2 ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.12)'; ctx.fillRect((i * w) / 16, 0, w / 32, h); }
    speckle(ctx, w, h, 60, ['rgba(150,70,30,0.45)', 'rgba(120,60,30,0.35)'], 6, 22);
  }, [3, 1]);
  const roofs = [tinTex('#9aa4ad'), tinTex('#b0603e'), tinTex('#6a8fb0'), tinTex('#a8aeb2')];
  const wallTex = (base, bamboo) => canvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
    if (bamboo) { for (let y = 0; y < h; y += 12) for (let x = (y / 12) % 2 ? 0 : 12; x < w; x += 24) { ctx.fillStyle = 'rgba(0,0,0,0.12)'; ctx.fillRect(x, y, 12, 12); } }
    else speckle(ctx, w, h, 300, ['rgba(120,80,40,0.18)', 'rgba(255,240,210,0.2)'], 3, 12);
  }, [2, 1]);
  const walls = [wallTex('#c9a172', false), wallTex('#d7b884', true), wallTex('#b88a5c', false), wallTex('#e2cfa2', true)];
  const winMat = new THREE.MeshBasicMaterial({ color: 0x3a4048 });   // windows glow warm after dark
  const plinthMat = toon(0xa8835a);
  const shutterMats = [toon(0x2e8a7a), toon(0x3a62b0), toon(0x8a3a3a), toon(0x5a8a3a)];
  world.windows = [{ material: winMat }];
  function house(x, z, w, d, h, rotY, k) {
    const g = new THREE.Group();
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), painted(toon(0xffffff, { map: walls[k % 4] }), 'wall'));
    body.position.y = h / 2; body.castShadow = body.receiveShadow = true; g.add(outlined(body, 0.012));
    const door = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.7), toon(0x5a3a22)); door.position.set(0, 0.85, d / 2 + 0.01); g.add(door);
    for (const s of [-1, 1]) { const win = new THREE.Mesh(new THREE.PlaneGeometry(0.7, 0.6), winMat); win.position.set(s * w * 0.3, h * 0.6, d / 2 + 0.01); g.add(win); }
    const roofMat = toon(0xffffff, { map: roofs[k % 4], side: THREE.DoubleSide });
    for (const s of [-1, 1]) {
      const r = new THREE.Mesh(new THREE.PlaneGeometry(w + 0.6, d * 0.62), roofMat);
      r.position.set(0, h + d * 0.2, s * d * 0.25); r.rotation.x = -Math.PI / 2 + s * -0.62; r.castShadow = true; g.add(r);
    }
    const gable = new THREE.Shape([new THREE.Vector2(-d / 2, 0), new THREE.Vector2(d / 2, 0), new THREE.Vector2(0, d * 0.42)]);
    for (const s of [-1, 1]) {
      const gm = new THREE.Mesh(new THREE.ShapeGeometry(gable), toon(0xffffff, { map: walls[k % 4], side: THREE.DoubleSide }));
      gm.rotation.y = Math.PI / 2; gm.position.set((s * w) / 2, h, 0); g.add(gm);
    }
    if (k % 2 === 0) {   // clothes line with a drying saree / lungi
      const cl = new THREE.Group();
      bamboo([-w / 2 - 0.6, 0, d / 2 + 1.4], [-w / 2 - 0.6, 1.8, d / 2 + 1.4], 0.03, cl);
      bamboo([w / 2 + 0.6, 0, d / 2 + 1.4], [w / 2 + 0.6, 1.8, d / 2 + 1.4], 0.03, cl);
      for (let i = 0; i < 3; i++) {
        const cloth = new THREE.Mesh(new THREE.PlaneGeometry(rand(0.7, 1.3), rand(0.8, 1.2), 4, 4), toon(pick([0xd8428a, 0x2a8a8a, 0xf2b733, 0x3a5ac8, 0xe0e0d8]), { side: THREE.DoubleSide }));
        cloth.position.set(-w / 2 + 0.2 + i * (w / 2.6), 1.25, d / 2 + 1.4); cloth.userData.keep = true; cl.add(cloth);
        const ph = Math.random() * 6;
        world.animated.push((t) => { cloth.rotation.x = Math.sin(t * 1.6 + ph) * 0.18; });
      }
      g.add(cl);
    }
    {   // mud plinth, front veranda under a lean-to tin awning on bamboo posts, coloured window shutters
      const pl = new THREE.Mesh(new THREE.BoxGeometry(w + 0.5, 0.3, d + 2.0), plinthMat);
      pl.position.set(0, 0.15, 0.75); pl.receiveShadow = true; g.add(pl);
      const vd = 1.6;
      for (const px of [-w / 2 + 0.2, 0, w / 2 - 0.2]) bamboo([px, 0.3, d / 2 + vd - 0.15], [px, h * 0.78, d / 2 + vd - 0.15], 0.045, g);
      const aw = new THREE.Mesh(new THREE.PlaneGeometry(w + 0.4, vd + 0.3), roofMat);
      aw.position.set(0, h * 0.84, d / 2 + vd / 2); aw.rotation.x = -Math.PI / 2 + 0.28; aw.castShadow = true; g.add(aw);
      const sh = shutterMats[k % shutterMats.length];
      for (const s2 of [-1, 1]) for (const e of [-1, 1]) {
        const sp = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.66), sh);
        sp.position.set(s2 * w * 0.3 + e * 0.53, h * 0.6, d / 2 + 0.02); sp.rotation.y = e * 0.5; g.add(sp);
      }
    }
    g.position.set(x, 0, z); g.rotation.y = rotY; statics.add(g);
    return g;
  }

  // ---------------------------------------------------------------- tea stall (চায়ের দোকান)
  world.vendors = [];
  function teaStall(x, z, rotY) {
    const g = new THREE.Group();
    const wood = toon(0x8a6040), woodD = toon(0x6a4528);
    const counter = new THREE.Mesh(new THREE.BoxGeometry(2.8, 1, 1), wood);
    counter.position.set(0, 0.5, 0); counter.castShadow = counter.receiveShadow = true; g.add(outlined(counter, 0.012));
    const top = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.06, 1.15), woodD); top.position.set(0, 1.02, 0); g.add(top);
    for (const [px, pz] of [[-1.4, -0.9], [1.4, -0.9], [-1.4, 0.75], [1.4, 0.75]]) bamboo([px, 0, pz], [px, 2.6, pz], 0.05, g);
    const roof = new THREE.Mesh(new THREE.BoxGeometry(3.6, 0.05, 2.4), toon(0xffffff, { map: roofs[1] }));
    roof.position.set(0, 2.62, 0); roof.rotation.x = 0.12; roof.castShadow = true; g.add(roof);
    const shelf = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.05, 0.35), woodD); shelf.position.set(0, 1.55, -0.75); g.add(shelf);
    for (let i = 0; i < 7; i++) {   // glass jars of biscuits and chanachur
      const jar = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.28, 12), new THREE.MeshPhongMaterial({ color: 0xcfe8f0, transparent: true, opacity: 0.55, shininess: 80 }));
      jar.position.set(-1.1 + i * 0.37, 1.72, -0.75); g.add(jar);
      const fill = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.18, 10), toon(pick([0xd8a050, 0xc87a3a, 0xf0d070, 0xe05a3a, 0x9a6a3a])));
      fill.position.copy(jar.position).add(new THREE.Vector3(0, -0.04, 0)); g.add(fill);
    }
    const chula = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.34, 0.35, 14), toon(0xa0603a));   // clay stove
    chula.position.set(1.0, 1.22, 0.05); g.add(outlined(chula, 0.03));
    const fire = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), new THREE.MeshBasicMaterial({ color: 0xff8a2a }));
    fire.position.set(1.0, 1.2, 0.33); fire.scale.set(1, 0.6, 0.4); g.add(fire);
    world.animated.push((t) => { fire.scale.y = 0.55 + Math.sin(t * 17) * 0.08 + Math.sin(t * 7) * 0.05; });
    const kettle = new THREE.Mesh(new THREE.SphereGeometry(0.19, 14, 10), new THREE.MeshPhongMaterial({ color: 0xc8c8d0, shininess: 90, specular: 0x888888 }));
    kettle.scale.y = 0.85; kettle.position.set(1.0, 1.55, 0.05); g.add(kettle);
    const spout = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.04, 0.25, 8), kettle.material);
    spout.position.set(0.82, 1.6, 0.05); spout.rotation.z = 1.0; g.add(spout);
    for (let i = 0; i < 6; i++) {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.028, 0.08, 10), new THREE.MeshPhongMaterial({ color: 0xc87a3a, transparent: true, opacity: 0.85 }));
      c.position.set(-0.9 + i * 0.14, 1.09, 0.3); g.add(c);
    }
    const bunch = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), toon(0xe8c840)); bunch.scale.set(0.8, 1.3, 0.8);
    bunch.position.set(-1.15, 2.1, 0.55); g.add(outlined(bunch, 0.04));
    for (let i = 0; i < 6; i++) {
      const pk = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 0.22), toon(pick([0xe8342e, 0xf6c933, 0x2a6fd6, 0x23a04f]), { side: THREE.DoubleSide }));
      pk.position.set(-0.7 + i * 0.25, 2.25, 0.74); g.add(pk);
    }
    const sign = textPlane('মামার চা দোকান', 2.2, 0.5, '#f4d24a', '#7a1f1f', 58);
    sign.position.set(0, 2.32, 0.78); g.add(sign);
    const bench = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.08, 0.42), woodD); bench.position.set(0, 0.45, 1.5); bench.castShadow = true; g.add(bench);
    for (const s of [-1, 1]) { const l = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.45, 0.36), woodD); l.position.set(s * 1.15, 0.22, 1.5); g.add(l); }
    const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.07, 10, 8), new THREE.MeshBasicMaterial({ color: 0xffe0a0 }));
    bulb.userData.c = new THREE.Color(0xffe0a0); bulb.position.set(0, 2.45, 0.2); g.add(bulb); world.bulbs.push(bulb);
    const lamp = new THREE.PointLight(0xffc080, 0, 9, 1.6); lamp.position.set(0, 2.3, 0.6); g.add(lamp);
    (world.lamps ||= []).push(lamp);
    g.position.set(x, 0, z); g.rotation.y = rotY; scene.add(g);
    g.updateMatrixWorld(true);
    world.smoke.push(g.localToWorld(new THREE.Vector3(1.0, 1.85, 0.05)));
    for (const sx of [-0.9, -0.3, 0.4, 1.0]) world.seats.push({ pos: g.localToWorld(new THREE.Vector3(sx, 0.45, 1.5)), rot: rotY, y: 0.45 });
    world.vendors.push({ pos: g.localToWorld(new THREE.Vector3(-0.3, 0, -0.45)), rot: rotY, kind: 'tea' });
  }

  // ---------------------------------------------------------------- ice-cream cart (আইসক্রিম গাড়ি)
  function iceCream(x, z, rotY) {
    const g = new THREE.Group();
    const boxTex = canvasTex(400, 200, (ctx, w, h) => {
      for (let i = 0; i < 8; i++) { ctx.fillStyle = i % 2 ? '#ffffff' : '#e8342e'; ctx.fillRect(0, (i * h) / 8, w, h / 8 + 1); }
      ctx.fillStyle = '#fff6d0'; ctx.fillRect(20, 40, w - 40, h - 80);
      ctx.fillStyle = '#1f4fa8'; ctx.font = `bold 72px ${BN_FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText('আইসক্রিম', w / 2, h / 2 + 6);
    });
    const red = toon(0xe8342e);
    const box = new THREE.Mesh(new THREE.BoxGeometry(1.3, 0.8, 0.8), [red, red, toon(0xf4f0e8), red, toon(0xffffff, { map: boxTex }), toon(0xffffff, { map: boxTex })]);
    box.position.y = 0.95; box.castShadow = true; g.add(box);
    const lid = new THREE.Mesh(new THREE.BoxGeometry(1.34, 0.08, 0.84), toon(0x2a6fd6)); lid.position.y = 1.39; g.add(lid);
    const dark = toon(0x2a2a30);
    const spokeTex = canvasTex(128, 128, (ctx, w) => {
      ctx.clearRect(0, 0, w, w); ctx.strokeStyle = '#d8d8d8'; ctx.lineWidth = 3;
      for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; ctx.beginPath(); ctx.moveTo(w / 2, w / 2); ctx.lineTo(w / 2 + Math.cos(a) * w / 2, w / 2 + Math.sin(a) * w / 2); ctx.stroke(); }
    });
    for (const s of [-1, 1]) {
      const w = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.03, 6, 20), dark); w.position.set(-0.3, 0.3, s * 0.48); g.add(w);
      const sp = new THREE.Mesh(new THREE.CircleGeometry(0.29, 16), new THREE.MeshBasicMaterial({ map: spokeTex, transparent: true, side: THREE.DoubleSide }));
      sp.position.copy(w.position); g.add(sp);
    }
    bamboo([0.7, 0.55, 0], [1.2, 1.1, 0], 0.025, g);
    bamboo([0, 1.4, 0], [0, 2.6, 0], 0.02, g);
    const um = new THREE.Mesh(new THREE.ConeGeometry(1.1, 0.45, 12, 1, true), new THREE.MeshToonMaterial({ gradientMap: toonGradient(3), side: THREE.DoubleSide, map: canvasTex(256, 32, (ctx, w, h) => { for (let i = 0; i < 12; i++) { ctx.fillStyle = i % 2 ? '#f6c933' : '#2a9a5a'; ctx.fillRect((i * w) / 12, 0, w / 12 + 1, h); } }) }));
    um.position.y = 2.6; um.castShadow = true; g.add(um);
    const bell = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), toon(0xf2c84a)); bell.position.set(1.18, 1.12, 0); g.add(bell);
    g.position.set(x, 0, z); g.rotation.y = rotY; scene.add(g); g.updateMatrixWorld(true);
    world.vendors.push({ pos: g.localToWorld(new THREE.Vector3(1.45, 0, 0.1)), rot: rotY - Math.PI / 2, kind: 'ice' });
    world.iceCream = g.position.clone();
  }

  // ---------------------------------------------------------------- rickshaws with painted hoods and back panels
  const road = new THREE.Mesh(new THREE.PlaneGeometry(220, 4.4), toon(0xffffff, { map: canvasTex(512, 64, (ctx, w, h) => { ctx.fillStyle = '#c8a878'; ctx.fillRect(0, 0, w, h); speckle(ctx, w, h, 900, ['#b89868', '#d8b888', '#a88858'], 1, 4); }, [20, 1]) }));
  road.rotation.x = -Math.PI / 2; road.position.set(0, 0.012, -FZ - 5.5); road.receiveShadow = true; scene.add(road);
  const artTex = (hue) => canvasTex(256, 192, (ctx, w, h) => {
    ctx.fillStyle = `hsl(${hue},75%,45%)`; ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#fff4c0'; ctx.beginPath(); ctx.ellipse(w / 2, h / 2, w * 0.38, h * 0.36, 0, 0, 7); ctx.fill();
    for (let i = 0; i < 8; i++) {
      ctx.fillStyle = `hsl(${(hue + 120 + i * 40) % 360},85%,55%)`;
      const a = (i / 8) * Math.PI * 2, x = w / 2 + Math.cos(a) * w * 0.28, y = h / 2 + Math.sin(a) * h * 0.26;
      for (let k = 0; k < 5; k++) { ctx.beginPath(); ctx.ellipse(x + Math.cos(k * 1.26) * 7, y + Math.sin(k * 1.26) * 7, 6, 4, k * 1.26, 0, 7); ctx.fill(); }
    }
    ctx.fillStyle = '#2a6a3a'; ctx.beginPath(); ctx.moveTo(w * 0.3, h * 0.62); ctx.quadraticCurveTo(w / 2, h * 0.2, w * 0.7, h * 0.62); ctx.fill();
    ctx.fillStyle = '#e8342e'; ctx.beginPath(); ctx.arc(w / 2, h * 0.38, 16, 0, 7); ctx.fill();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 6; ctx.strokeRect(5, 5, w - 10, h - 10);
  });
  world.rickshaws = [];
  function rickshaw(phase, hue, dir) {
    const r = new THREE.Group();
    const body = new THREE.Group(); r.add(body);
    const dark = toon(0x2a2a30), chrome = new THREE.MeshPhongMaterial({ color: 0xd8d8e0, shininess: 100, specular: 0x999999 });
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.18, 1.05), toon(0x2f6fd0)); seat.position.set(-0.45, 0.82, 0); body.add(outlined(seat, 0.03));
    const back = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.6, 1.05), toon(0x2f6fd0)); back.position.set(-0.78, 1.1, 0); body.add(back);
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(1.0, 0.7), toon(0xffffff, { map: artTex(hue), side: THREE.DoubleSide }));
    panel.position.set(-0.86, 0.75, 0); panel.rotation.y = Math.PI / 2; body.add(panel);
    const hoodTex = canvasTex(256, 128, (ctx, w, h) => {
      ctx.fillStyle = `hsl(${hue},70%,40%)`; ctx.fillRect(0, 0, w, h);
      for (let i = 0; i < 9; i++) { ctx.fillStyle = `hsl(${(hue + 50 * i) % 360},80%,60%)`; ctx.beginPath(); ctx.arc((i + 0.5) * w / 9, h * 0.75, 9, 0, 7); ctx.fill(); }
      ctx.strokeStyle = '#f6e090'; ctx.lineWidth = 5; for (const y of [h * 0.3, h * 0.55]) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke(); }
    });
    const hood = new THREE.Mesh(new THREE.SphereGeometry(0.66, 14, 8, 0, Math.PI, 0, Math.PI / 2), toon(0xffffff, { map: hoodTex, side: THREE.DoubleSide }));
    hood.scale.set(0.95, 1.05, 0.85); hood.rotation.y = Math.PI / 2; hood.position.set(-0.55, 1.2, 0); hood.castShadow = true; body.add(hood);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.05, 0.05), chrome); bar.position.set(0.45, 0.62, 0); body.add(bar);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.6), chrome); handle.position.set(1.25, 1.12, 0); body.add(handle);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.75), chrome); stem.position.set(1.22, 0.75, 0); body.add(stem);
    const rSeat = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.07, 0.2), toon(0x6a3a22)); rSeat.position.set(0.72, 1.02, 0); body.add(rSeat);
    const spokeTex = canvasTex(128, 128, (ctx, w) => {
      ctx.clearRect(0, 0, w, w); ctx.strokeStyle = '#e0e0e8'; ctx.lineWidth = 2.5;
      for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; ctx.beginPath(); ctx.moveTo(w / 2, w / 2); ctx.lineTo(w / 2 + Math.cos(a) * w / 2, w / 2 + Math.sin(a) * w / 2); ctx.stroke(); }
      ctx.fillStyle = `hsl(${hue},80%,55%)`; ctx.beginPath(); ctx.arc(w / 2, w / 2, 10, 0, 7); ctx.fill();
    });
    const wheels = [];
    for (const [wx, wz, rr] of [[-0.45, 0.6, 0.42], [-0.45, -0.6, 0.42], [1.2, 0, 0.36]]) {
      const w = new THREE.Group(); w.position.set(wx, rr, wz);
      w.add(new THREE.Mesh(new THREE.TorusGeometry(rr, 0.035, 6, 24), dark));
      w.add(new THREE.Mesh(new THREE.CircleGeometry(rr - 0.02, 20), new THREE.MeshBasicMaterial({ map: spokeTex, transparent: true, side: THREE.DoubleSide })));
      body.add(w); wheels.push(w);
    }
    r.traverse((o) => { if (o.isMesh && o.material !== OUTLINE) o.castShadow = true; });
    scene.add(r);
    const rider = new THREE.Object3D(); rider.position.set(0.72, 1.02, 0); rider.rotation.y = Math.PI / 2; body.add(rider);
    const passenger = new THREE.Object3D(); passenger.position.set(-0.42, 0.9, 0); passenger.rotation.y = Math.PI / 2; body.add(passenger);
    const rk = { group: r, rider, passenger, speed: rand(1.8, 2.6), dir };
    world.rickshaws.push(rk);
    world.animated.push((t) => {
      const L = 140;
      const x = (((t * rk.speed + phase) % L) + L) % L - L / 2;
      r.position.set(dir * x, 0, -FZ - 5.5 + dir * 0.9);
      r.rotation.y = dir > 0 ? 0 : Math.PI;
      for (const w of wheels) w.rotation.z = -t * rk.speed * 2.5;
      body.position.y = Math.abs(Math.sin(t * 9 + phase)) * 0.015;
    });
  }
  rickshaw(0, 0, 1); rickshaw(60, 200, 1); rickshaw(30, 140, -1);

  // ---------------------------------------------------------------- paddies, pond, haystacks, animals, birds
  const paddyTex = canvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = '#b8c94a'; ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 8) { ctx.fillStyle = y % 16 ? '#a6bb3e' : '#cad75a'; ctx.fillRect(0, y, w, 4); }
    speckle(ctx, w, h, 400, ['#d9cf5a', '#9cb43a'], 1, 3);
  }, [6, 6]);
  for (const [x, z, w, d] of [[-30, -30, 22, 12], [-6, -34, 20, 10], [18, -31, 22, 12], [44, -10, 16, 30], [-46, 6, 14, 26]]) {
    const p = new THREE.Mesh(new THREE.PlaneGeometry(w, d), toon(0xffffff, { map: paddyTex }));
    p.rotation.x = -Math.PI / 2; p.position.set(x, 0.1, z); p.receiveShadow = true; scene.add(p);
    const ail = new THREE.Mesh(new THREE.BoxGeometry(w + 0.6, 0.25, d + 0.6), toon(0x8a6a44)); ail.position.set(x, -0.05, z); scene.add(ail);
  }
  const pondU = { t: { value: 0 } };
  const pond = new THREE.Mesh(new THREE.CircleGeometry(7, 48), new THREE.ShaderMaterial({
    uniforms: pondU,
    vertexShader: 'varying vec2 vU; void main(){ vU = position.xy; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
    fragmentShader: `varying vec2 vU; uniform float t;
      void main(){ float r = length(vU)/7.0; vec3 c = mix(vec3(0.16,0.46,0.55), vec3(0.32,0.6,0.52), r);
      float w = sin(vU.x*3.0 + t*1.3)*sin(vU.y*2.6 - t*1.1); c += smoothstep(0.82,1.0,w)*0.28; gl_FragColor = vec4(c,1.0);}`,
  }));
  pond.rotation.x = -Math.PI / 2; pond.scale.set(1.5, 1, 1); pond.position.set(32, 0.03, 20); scene.add(pond);
  world.animated.push((t) => (pondU.t.value = t));
  const bank = new THREE.Mesh(new THREE.RingGeometry(7, 7.8, 48), toon(0x8a6a44)); bank.rotation.x = -Math.PI / 2; bank.scale.set(1.5, 1, 1); bank.position.set(32, 0.02, 20); scene.add(bank);
  for (let i = 0; i < 5; i++) {   // ducks
    const d = new THREE.Group();
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.18, 10, 8), toon(0xf8f8f0)); b.scale.set(1.4, 0.8, 1); d.add(b);
    const h = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), toon(0xf8f8f0)); h.position.set(0.2, 0.15, 0); d.add(h);
    const bk = new THREE.Mesh(new THREE.ConeGeometry(0.03, 0.1, 6), toon(0xf09a2a)); bk.rotation.z = -Math.PI / 2; bk.position.set(0.31, 0.14, 0); d.add(bk);
    scene.add(d);
    const r0 = rand(2, 5), ph = Math.random() * 6, sp = rand(0.08, 0.16);
    world.animated.push((t) => { const a = t * sp + ph; d.position.set(32 + Math.cos(a) * r0 * 1.4, 0.06, 20 + Math.sin(a) * r0); d.rotation.y = Math.atan2(Math.sin(a), -Math.cos(a) * 1.4) * -1 + Math.PI; });
  }
  {
    const boat = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, 4, 12, 1, true, Math.PI / 2, Math.PI), toon(0x6a4a2a, { side: THREE.DoubleSide }));
    boat.rotation.z = Math.PI / 2; boat.scale.set(1, 1, 0.7); boat.position.set(24, 0.25, 24); boat.rotation.y = 0.6; scene.add(boat);
  }
  function haystack(x, z, s = 1) {
    const g = new THREE.Group();
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 3.6 * s), bambooMat); pole.position.y = 1.8 * s; g.add(pole);
    const hay = new THREE.Mesh(new THREE.ConeGeometry(1.3 * s, 2.8 * s, 12, 3), toon(0xe0b850)); hay.position.y = 1.4 * s; hay.castShadow = true; g.add(outlined(hay, 0.02));
    g.position.set(x, 0, z); statics.add(g);
  }
  function quadruped(x, z, rotY, scale, col, horns) {
    const g = new THREE.Group();
    const m = toon(col);
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 0.9, 4, 10), m); body.rotation.z = Math.PI / 2; body.position.y = 0.95; body.castShadow = true; g.add(outlined(body, 0.03));
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.38, 0.32), m); head.position.set(0.95, 0.85, 0); head.rotation.z = -0.5; g.add(outlined(head, 0.04));
    for (const s of [-1, 1]) {
      if (horns) { const horn = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.2, 6), toon(0xe8e0c8)); horn.position.set(1.0, 1.1, s * 0.13); g.add(horn); }
      for (const fx of [-0.45, 0.45]) { const leg = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.06, 0.7, 6), m); leg.position.set(fx, 0.35, s * 0.2); leg.castShadow = true; g.add(leg); }
    }
    g.scale.setScalar(scale);
    g.position.set(x, 0, z); g.rotation.y = rotY; scene.add(g);
    const ph = Math.random() * 6;
    world.animated.push((t) => { head.rotation.z = -0.5 - 0.35 * Math.max(0, Math.sin(t * 0.7 + ph)); });
  }
  for (let i = 0; i < 7; i++) {   // birds circling high up
    const bird = new THREE.Group();
    const wingG = new THREE.BufferGeometry(); wingG.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, 0.5, 0, -0.15, 0, 0, -0.3], 3));
    const wm = new THREE.MeshBasicMaterial({ color: 0x2a2a30, side: THREE.DoubleSide, fog: false });
    const L = new THREE.Mesh(wingG, wm), R = new THREE.Mesh(wingG, wm); R.scale.x = -1; bird.add(L, R); scene.add(bird);
    const r0 = rand(18, 30), h = rand(22, 30), ph = (i / 7) * 0.8, sp = 0.12;
    world.animated.push((t) => {
      const a = t * sp + ph; bird.position.set(Math.cos(a) * r0 - 10, h + Math.sin(t * 0.5 + i) * 0.8, Math.sin(a) * r0 - 35);
      bird.rotation.y = -a; const f = Math.sin(t * 9 + i) * 0.6; L.rotation.z = f; R.rotation.z = -f;
    });
  }
  world.animated.push((t) => (skyU.uT.value = t));
  {   // bicycle leaning near the banyan
    const b = new THREE.Group(), dk = toon(0x2a2a30);
    for (const x of [-0.5, 0.5]) { const w = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.025, 6, 20), dk); w.position.set(x, 0.33, 0); b.add(w); }
    const fr = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.04, 0.04), toon(0x2a6fd6)); fr.position.set(0, 0.55, 0); fr.rotation.z = 0.15; b.add(fr);
    b.position.set(-HL - 6.5, 0, -HW - 2.2); b.rotation.set(0, 0.3, 0.18); scene.add(b);
  }

  // ---------------------------------------------------------------- layout
  banyan(-HL - 8.5, -HW - 6);
  tree(HL + 8, -HW - 8, 4, 4.5);
  tree(-HL - 12, HW + 8, 4, 4);
  tree(10, -HW - 13, 3.5, 4);
  tree(-17, -HW - 13, 3.5, 3.8);
  tree(HL + 13, HW - 2, 3.8, 4.2);
  tree(HL + 9, HW + 9, 3.6, 3.8);
  for (const [x, z, h] of [[-HL - 5, -HW + 2, 9], [-HL - 6.5, 4, 10], [HL + 5.5, -4, 9.5], [HL + 6, 6, 8.5], [-8, -HW - 10, 10], [16, -HW - 10.5, 9],
    [26, 28, 10], [38, 14, 9], [-26, 22, 9.5], [-36, -14, 10], [0, -HW - 14, 11]]) coconut(x, z, h);
  for (const [x, z] of [[-HL - 4, HW + 4], [-HL - 2.5, HW + 5], [HL + 4.5, -HW - 3.5], [22, -HW - 8], [-24, -HW - 8]]) banana(x, z);
  house(-12, -HW - 19, 6, 4.5, 2.6, 0, 0);
  house(3, -HW - 20, 7, 5, 2.8, 0, 1);
  house(17, -HW - 18, 5.5, 4.5, 2.5, 0.08, 2);
  house(-27, -HW - 16, 6, 4.5, 2.6, 0.25, 3);
  house(31, -HW - 14, 6, 5, 2.7, -0.35, 0);
  house(-HL - 16, 4, 6, 5, 2.6, Math.PI / 2, 1);
  house(-HL - 14, 18, 5.5, 4.5, 2.5, Math.PI / 2 + 0.3, 2);
  teaStall(-11, -FZ - 2.3, 0);
  iceCream(9, -FZ - 1.6, 0.15);
  haystack(-HL - 7, HW + 1, 1); haystack(-HL - 9.5, HW + 3.5, 0.85); haystack(HL + 10, HW + 6, 1.1);
  quadruped(24, 30, 0.6, 1, 0xf2efe6, true); quadruped(-34, 30, -0.4, 1, 0x8a5a3a, true); quadruped(46, 2, 2.2, 1, 0xf2efe6, true);
  quadruped(HL + 7, -HW - 3, 2.4, 0.5, 0xf8f8f0, false); quadruped(HL + 8.5, -HW - 1.8, 1.4, 0.45, 0x2a2420, false);

  // ---------------------------------------------------------------- the wider village (story-book depth)
  world.glows = [];
  const plaster = (base) => canvasTex(256, 256, (ctx, w, h) => {
    ctx.fillStyle = base; ctx.fillRect(0, 0, w, h);
    speckle(ctx, w, h, 220, ['rgba(90,70,50,0.12)', 'rgba(255,255,240,0.14)'], 4, 16);
    for (let i = 0; i < 10; i++) {   // rain streaks under the parapet
      const x = Math.random() * w, g = ctx.createLinearGradient(0, 0, 0, h * 0.5);
      g.addColorStop(0, 'rgba(60,50,40,0.28)'); g.addColorStop(1, 'rgba(60,50,40,0)');
      ctx.fillStyle = g; ctx.fillRect(x, 0, rand(4, 12), h * rand(0.2, 0.5));
    }
  }, [1, 1]);
  const plasters = ['#e8d7b4', '#9fc7c0', '#e8b7a0', '#c9d98a', '#f0e6d0', '#b4c4e0', '#e6c46a'].map((c) => painted(toon(0xffffff, { map: plaster(c) }), 'wall'));
  const shutterTex = canvasTex(64, 128, (ctx, w, h) => {
    ctx.fillStyle = '#8a9096'; ctx.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 6) { ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(0, y, w, 1.5); ctx.fillStyle = 'rgba(255,255,255,0.15)'; ctx.fillRect(0, y + 2, w, 1); }
  });
  const shutterMat = toon(0xffffff, { map: shutterTex });
  const tankMat = toon(0x22262a), rodMat = toon(0x6a5a50), darkMat = toon(0x2a2a2e), stripeMats = [0xd8423a, 0x2a8a5a, 0x3a6ac8, 0xe0a020].map((c) => canvasTex(64, 64, (ctx, w, h) => {
    for (let i = 0; i < 8; i++) { ctx.fillStyle = i % 2 ? '#f4efe4' : '#' + c.toString(16).padStart(6, '0'); ctx.fillRect((i * w) / 8, 0, w / 8 + 1, h); }
  })).map((t) => toon(0xffffff, { map: t, side: THREE.DoubleSide }));
  function roofTop(g, w, d, y, k) {   // parapet, black water tank, and the steel rods of the next floor-to-be
    const par = new THREE.Mesh(new THREE.BoxGeometry(w + 0.1, 0.45, d + 0.1), plasters[(k + 2) % plasters.length]);
    par.position.y = y + 0.2; g.add(par);
    if (k % 2 === 0) {
      const tank = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.55, 1.1, 12), tankMat);
      tank.position.set(rand(-w / 4, w / 4), y + 1.0, rand(-d / 4, d / 4)); tank.castShadow = true; g.add(outlined(tank, 0.03));
    }
    if (k % 3 === 1) for (let i = 0; i < 6; i++) {
      const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.3, 4), rodMat);
      rod.position.set((i % 3 - 1) * w * 0.4, y + 1.05, (i < 3 ? -1 : 1) * d * 0.38); g.add(rod);
    }
  }
  // shop row along the road: plaster, rolling shutters, striped awning, Bangla signboard, glowing doorway at night
  const SIGNS = ['মায়ের দোয়া স্টোর', 'রহিম টেলিকম', 'চা-বিস্কুট', 'ভাই ভাই হোটেল', 'নিউ মডেল টেইলার্স', 'বিসমিল্লাহ ফার্মেসি', 'সোনালী মুদি ঘর', 'বন্ধু সেলুন'];
  const SIGN_COLS = [['#1f6f4a', '#fff6d8'], ['#b8302a', '#fff2c0'], ['#1f4f9a', '#ffffff'], ['#f2c230', '#5a1a10']];
  function shop(x, z, w, floors, k) {
    const g = new THREE.Group(), d = 3.4, fh = 3.0, H = floors * fh;
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, H, d), plasters[k % plasters.length]);
    body.position.y = H / 2; body.castShadow = body.receiveShadow = true; g.add(outlined(body, 0.008));
    const open = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.7, 1.25), winMat);   // lit shop inside, shutter half up
    open.position.set(0, 0.65, d / 2 + 0.01); g.add(open);
    const sh = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.7, 1.15), shutterMat);
    sh.position.set(0, 1.85, d / 2 + 0.02); g.add(sh);
    const aw = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.9, 1.3), stripeMats[k % stripeMats.length]);
    aw.position.set(0, 2.55, d / 2 + 0.55); aw.rotation.x = -Math.PI / 2 + 0.55; aw.castShadow = true; g.add(aw);
    const [bg, fg] = SIGN_COLS[k % SIGN_COLS.length];
    const sign = textPlane(SIGNS[k % SIGNS.length], Math.min(w * 0.9, 4.2), 0.7, bg, fg, 62, fg);
    sign.position.set(0, 3.25 > H - 0.3 ? H - 0.45 : 3.25, d / 2 + 0.05); sign.userData.keep = true; g.add(sign);
    for (let f = 1; f < floors; f++) for (const sx of [-1, 1]) {
      const win = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.0), Math.random() < 0.6 ? winMat : darkMat);
      win.position.set(sx * w * 0.25, f * fh + 1.5, d / 2 + 0.02); g.add(win);
    }
    roofTop(g, w, d, H, k);
    g.position.set(x, 0, z); statics.add(g);
  }
  // pucca houses further back: 2-3 storeys, rows of windows, so the skyline steps up behind the tin roofs
  function pucca(x, z, w, d, floors, rotY, k) {
    const g = new THREE.Group(), fh = 2.9, H = floors * fh;
    const body = new THREE.Mesh(new THREE.BoxGeometry(w, H, d), plasters[k % plasters.length]);
    body.position.y = H / 2; body.castShadow = true; g.add(outlined(body, 0.008));
    const cols = Math.max(2, Math.round(w / 2.2));
    for (let f = 0; f < floors; f++) for (let c = 0; c < cols; c++) {
      const lit = Math.random() < 0.55;
      const win = new THREE.Mesh(new THREE.PlaneGeometry(0.8, 1.0), lit ? winMat : darkMat);
      win.position.set(-w / 2 + (c + 0.5) * (w / cols), f * fh + 1.5, d / 2 + 0.02); g.add(win);
      if (f > 0 && c % 2 === 0) {   // little balcony slab
        const b = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.12, 0.7), plasters[(k + 3) % plasters.length]);
        b.position.set(win.position.x, f * fh + 0.85, d / 2 + 0.35); g.add(b);
      }
    }
    roofTop(g, w, d, H, k);
    g.position.set(x, 0, z); g.rotation.y = rotY; statics.add(g);
  }
  function mosque(x, z, s) {
    const g = new THREE.Group(), white = toon(0xf4f1e8), green = toon(0x3a9a6a), gold = toon(0xe0b840);
    const base = new THREE.Mesh(new THREE.BoxGeometry(9, 5, 7), white); base.position.y = 2.5; base.castShadow = true; g.add(outlined(base, 0.01));
    const drum = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 2.4, 1.2, 20), white); drum.position.y = 5.6; g.add(drum);
    const dome = new THREE.Mesh(new THREE.SphereGeometry(2.6, 22, 12, 0, Math.PI * 2, 0, Math.PI / 2), green); dome.position.y = 6.2; dome.scale.y = 1.15; g.add(outlined(dome, 0.02));
    const fin = new THREE.Mesh(new THREE.ConeGeometry(0.15, 1.2, 6), gold); fin.position.y = 9.6; g.add(fin);
    for (const sx of [-1, 1]) {
      const mn = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 12, 10), white); mn.position.set(sx * 5.2, 6, 2.6); g.add(outlined(mn, 0.02));
      const bal = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 0.3, 10), white); bal.position.set(sx * 5.2, 9.5, 2.6); g.add(bal);
      const cap = new THREE.Mesh(new THREE.SphereGeometry(0.6, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), green); cap.position.set(sx * 5.2, 12, 2.6); cap.scale.y = 1.4; g.add(cap);
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.18, 8, 6), new THREE.MeshBasicMaterial({ color: 0xa0ffc0 }));
      lamp.position.set(sx * 5.2, 12.9, 2.6); lamp.userData.c = new THREE.Color(0x60ff90); g.add(lamp); world.bulbs.push(lamp);
    }
    for (let i = -1; i <= 1; i++) {   // arches
      const a = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 2.4), winMat); a.position.set(i * 2.6, 1.6, 3.51); g.add(a);
    }
    g.position.set(x, 0, z); g.scale.setScalar(s); scene.add(g);
  }
  function farTree(x, z, h, crown) {   // cheap static tree for the back rows
    const g = new THREE.Group();
    const tr = new THREE.Mesh(new THREE.CylinderGeometry(crown * 0.08, crown * 0.12, h, 6), trunkMat); tr.position.y = h / 2; g.add(tr);
    for (let i = 0; i < 6; i++) {
      const b = new THREE.Mesh(new THREE.IcosahedronGeometry(crown * rand(0.4, 0.6), 1), pick(leafMats));
      b.position.set(rand(-1, 1) * crown * 0.7, h + rand(-0.1, 0.6) * crown, rand(-1, 1) * crown * 0.5);
      crownNormals(b, new THREE.Vector3(0, h + crown * 0.25, 0)); g.add(b);
    }
    g.position.set(x, 0, z); statics.add(g);
  }
  function bambooGrove(x, z, n = 26) {
    const leaf = leafMats[2];
    for (let i = 0; i < n; i++) {
      const bx = x + rand(-2.2, 2.2), bz = z + rand(-1.6, 1.6), h = rand(6, 10), lx = rand(-1.2, 1.2), lz = rand(-0.8, 0.8);
      bamboo([bx, 0, bz], [bx + lx, h, bz + lz], 0.07);
      const c = new THREE.Mesh(new THREE.IcosahedronGeometry(rand(0.9, 1.5), 1), leaf);
      c.position.set(bx + lx * 1.05, h - 0.4, bz + lz); c.scale.set(1, 0.6, 1); statics.add(c);
    }
  }
  // electric poles along the far edge of the road, sagging wires, a street bulb on every other pole
  const poleMat = toon(0xb8b4aa), wireMat = toon(0x1e1e22);
  const poleTops = [];
  for (let x = -46, i = 0; x <= 46; x += 11.5, i++) {
    const pz = -FZ - 8.1;
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.16, 8, 6), poleMat); pole.position.set(x, 4, pz); pole.castShadow = true; statics.add(pole);
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 1.6), poleMat); bar.position.set(x, 7.6, pz); statics.add(bar);
    poleTops.push(new THREE.Vector3(x, 7.6, pz));
    if (i % 2 === 0) {
      const arm = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 1.2), poleMat); arm.position.set(x, 5.6, pz + 0.6); statics.add(arm);
      const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffe0a0 }));
      bulb.position.set(x, 5.45, pz + 1.15); bulb.userData.c = new THREE.Color(0xffd890); scene.add(bulb); world.bulbs.push(bulb);
      const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: 0xffd8a0, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
      glow.scale.set(3.5, 3.5, 1); glow.position.copy(bulb.position); scene.add(glow); world.glows.push(glow);
    }
  }
  for (let i = 0; i < poleTops.length - 1; i++) for (const off of [-0.65, 0, 0.65]) {
    const a = poleTops[i].clone().add(new THREE.Vector3(0, 0, off)), b = poleTops[i + 1].clone().add(new THREE.Vector3(0, 0, off));
    const pts = []; for (let k = 0; k <= 10; k++) { const t = k / 10; pts.push(a.clone().lerp(b, t).add(new THREE.Vector3(0, -0.9 * 4 * t * (1 - t), 0))); }
    statics.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 12, 0.022, 4), wireMat));
  }

  // layout of the wider village
  const ROW1 = -FZ - 11.2;   // shops just behind the poles
  { let k = 0; for (const [x0, x1] of [[-22, -4], [7, 25]]) { let x = x0; while (x < x1) { const w = rand(3.4, 4.6); shop(x + w / 2, ROW1, w, Math.random() < 0.2 ? 2 : 1, k++); x += w + 0.08; } } }
  // back rows: mostly tin houses among trees, now and then a two-storey pucca house
  { let k = 0; for (let x = -56; x < 56; x += rand(9, 12)) {
      const z = rand(-43, -38);
      if (Math.random() < 0.28) pucca(x, z, rand(5, 6.5), 5.5, 2, rand(-0.1, 0.1), k);
      else house(x, z, rand(5, 6.5), rand(4, 5), rand(2.5, 2.9), rand(-0.15, 0.15), k);
      farTree(x + rand(4, 6), z - rand(2, 4), rand(2.5, 4), rand(3, 4.2));
      k++;
  } }
  for (let x = -70; x <= 70; x += rand(5, 8)) farTree(x, rand(-52, -47), rand(3, 4.5), rand(3.5, 4.8));
  for (const s2 of [-1, 1]) { let k = 1; for (let z = -30; z < 26; z += rand(9, 12)) {
      if (s2 > 0 && z > 10) continue;   // the pond side stays open
      house(s2 * rand(48, 52), z, rand(5, 6), 4.5, 2.6, -s2 * Math.PI / 2, k++);
      farTree(s2 * rand(54, 58), z + rand(-2, 2), rand(3, 4), rand(3.5, 4.5));
  } }
  mosque(-6, -62, 1.15);
  for (let x = -80; x <= 80; x += rand(4, 7)) farTree(x, rand(-72, -58), rand(3, 5), rand(3.5, 5));
  for (let z = -50; z <= 40; z += rand(5, 8)) { farTree(-rand(60, 70), z, rand(3, 5), rand(3.5, 5)); farTree(rand(60, 70), z, rand(3, 5), rand(3.5, 5)); }
  bambooGrove(-40, -24); bambooGrove(42, -27, 22); bambooGrove(-45, 24, 20); bambooGrove(46, 31, 18);

  // ---------------------------------------------------------------- crowd spots (people are placed by main.js)
  for (let x = -HL + 1; x <= HL - 1; x += rand(1.0, 1.8)) {   // far side along the fence
    if (x > -13.5 && x < -8.5) continue;   // tea stall
    if (x > 7.5 && x < 11) continue;       // ice-cream cart
    world.crowdSpots.push({ pos: new THREE.Vector3(x + rand(-0.2, 0.2), 0, -FZ - rand(0.6, 1.6)), rot: Math.atan2(-x * 0.05, 1) });
  }
  for (const s of [-1, 1]) for (let z = -HW + 2; z <= HW - 2; z += rand(1.4, 2.2)) {   // behind the goals
    if (Math.abs(z) < 3.5) continue;
    world.crowdSpots.push({ pos: new THREE.Vector3(s * (FX + rand(0.7, 1.6)), 0, z), rot: -s * Math.PI / 2 + rand(-0.2, 0.2) });
  }
  for (const x of [-15, -6.5, 3.5, 13.5]) world.seats.push({ pos: new THREE.Vector3(x, 0.82, -FZ - 0.05), rot: 0, y: 0.82, kid: true });
  for (let i = 0; i < 5; i++) {   // on the banyan platform
    const a = -0.2 + i * 0.4;
    world.seats.push({ pos: new THREE.Vector3(-HL - 8.5 + Math.sin(a) * 1.75, 0.45, -HW - 6 + Math.cos(a) * 1.75), rot: a, y: 0.45 });
  }
  // floodlights for night matches: 4 tall bamboo poles along the touchlines
  world.floods = [];
  for (const [x, z] of [[-10, -1], [10, -1], [-10, 1], [10, 1]]) {
    const pz = z * (HW + 1.7);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.1, 7.4, 8), bambooMat);
    pole.position.set(x, 3.7, pz); pole.castShadow = true; scene.add(pole);
    const arm = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.08, 0.08), bambooDark);
    arm.position.set(x, 7.2, pz - z * 0.15); scene.add(arm);
    const head = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.34, 0.12), new THREE.MeshBasicMaterial({ color: 0x8a8a80 }));
    head.position.set(x, 7.0, pz - z * 0.3); head.rotation.x = z * 0.5; scene.add(head);
    const light = new THREE.SpotLight(0xfff2dc, 0, 46, 0.75, 0.55, 1.1);
    light.position.copy(head.position);
    light.target.position.set(x * 0.4, 0, -z * 2);
    scene.add(light, light.target);
    // glow halo around the lamp (sprite, always faces the camera; bloom does the rest)
    const cone = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), color: 0xfff0c8, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
    cone.scale.set(3.2, 3.2, 1); cone.position.copy(head.position);
    scene.add(cone);
    world.floods.push({ light, head, cone });
  }
  // fireflies over the grass at dusk and night: soft additive points drifting around the pitch edges
  {
    const NFF = isTouch ? 60 : 140;
    const g = new THREE.BufferGeometry();
    const base = new Float32Array(NFF * 3), ph = new Float32Array(NFF);
    for (let i = 0; i < NFF; i++) {
      let x, z;
      do { x = rand(-HL - 8, HL + 8); z = rand(-HW - 6, HW + 7); } while (Math.abs(x) < HL - 2 && Math.abs(z) < HW - 2 && Math.random() < 0.8);
      base.set([x, rand(0.25, 2.2), z], i * 3); ph[i] = Math.random() * 100;
    }
    g.setAttribute('position', new THREE.BufferAttribute(base.slice(), 3));
    g.setAttribute('ph', new THREE.BufferAttribute(ph, 1));
    const fu = { uT: { value: 0 }, amt: { value: 0 }, map: { value: glowTex() }, size: { value: 70 } };
    const fm = new THREE.ShaderMaterial({
      uniforms: fu, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
      vertexShader: `attribute float ph; uniform float uT, size; varying float vA;
        void main(){ vec3 p = position + vec3(sin(uT*0.4+ph)*0.9, sin(uT*0.7+ph*1.3)*0.35, cos(uT*0.33+ph*0.7)*0.9);
          vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_Position = projectionMatrix * mv;
          vA = pow(0.5 + 0.5*sin(uT*2.2 + ph*5.0), 3.0);
          gl_PointSize = size * (0.5 + vA*0.6) / -mv.z; }`,
      fragmentShader: `uniform sampler2D map; uniform float amt; varying float vA;
        void main(){ float a = texture2D(map, gl_PointCoord).r; gl_FragColor = vec4(vec3(0.85, 1.0, 0.45) * a * vA * amt * 1.6, 1.0); }`,
    });
    const flies = new THREE.Points(g, fm);
    flies.frustumCulled = false;
    scene.add(flies);
    world.animated.push((t) => (fu.uT.value = t));
    world.fireflies = fu;
  }
  mergeStatic(statics);
  world.setTime('evening');
  return world;
}
