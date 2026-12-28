// Loads the Blender-made villagers (Draco GLB), converts materials to soft toon + rim light, recolours kits.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

export const PLAYER_MODELS = ['p1', 'p2', 'p3', 'p4', 'p5', 'ai_p1', 'ai_t1'];
export const CROWD_MODELS = ['c_man', 'c_old', 'c_woman', 'c_woman2', 'c_boy', 'c_girl'];
export const KAKA_MODELS = ['k1', 'k2', 'k3', 'k4'];   // loaded only when the uncles' mode is first picked
export const ONCE = ['Kick', 'Pass', 'Tackle', 'Slide', 'Stumble', 'DiveL', 'DiveR', 'Throw'];

const draco = new DRACOLoader().setDecoderPath('./draco/');
const loader = new GLTFLoader().setDRACOLoader(draco);
export const loadModel = (name) => new Promise((res, rej) => loader.load(`./models/${name}.glb`, res, undefined, rej));

let grad;
export function softGradient() {   // 4 soft bands: anime-realistic shading
  if (grad) return grad;
  const vals = [88, 104, 124, 148, 176, 204, 228, 246, 255];   // smooth painterly ramp, soft terminator
  const data = new Uint8Array(vals.length * 4);
  vals.forEach((v, i) => data.set([v, v, v, 255], i * 4));
  grad = new THREE.DataTexture(data, vals.length, 1, THREE.RGBAFormat);
  grad.minFilter = grad.magFilter = THREE.LinearFilter;
  grad.needsUpdate = true;
  return grad;
}
export function rimToon(color, rim = 0.35) {
  const m = new THREE.MeshToonMaterial({ color, gradientMap: softGradient() });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.rimK = { value: rim };
    sh.fragmentShader = 'uniform float rimK;\n' + sh.fragmentShader.replace(
      '#include <opaque_fragment>',
      `float rimF = pow(1.0 - clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0), 3.0);
       outgoingLight += vec3(1.0, 0.86, 0.66) * rimF * rimK * 1.4 * diffuseColor.rgb;
       #include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'rimToon' + rim;
  return m;
}

const cache = new Map();
// AI-made characters: one painted texture. Soft toon light + rim, and the red jersey re-dyed to the team colour
// (pixels that are strongly red with g ~= b; skin, lips and orange shoes are left alone).
function aiMaterial(m, kit) {
  const shirt = kit && kit.shirt != null ? kit.shirt : null;
  const key = `AI|${m.map ? m.map.uuid : ''}|${shirt ?? ''}`;
  if (cache.has(key)) return cache.get(key);
  const out = new THREE.MeshToonMaterial({ map: m.map || null, color: 0xffffff, gradientMap: softGradient() });
  const dye = new THREE.Color(shirt ?? 0xd83a3f);
  out.onBeforeCompile = (sh) => {
    sh.uniforms.dye = { value: dye };
    sh.uniforms.useDye = { value: shirt != null ? 1 : 0 };
    sh.fragmentShader = 'uniform vec3 dye; uniform float useDye;\n' + sh.fragmentShader
      .replace('#include <map_fragment>', `#include <map_fragment>
        { vec3 c = diffuseColor.rgb;
          float gr = c.g / max(c.r, 1e-3), br = c.b / max(c.r, 1e-3);
          float red = smoothstep(0.2, 0.12, gr) * smoothstep(0.24, 0.15, br) * smoothstep(0.1, 0.05, abs(gr - br)) * smoothstep(0.04, 0.12, c.r);
          float shade = clamp(c.r / 0.55, 0.0, 1.6);
          diffuseColor.rgb = mix(c, dye * shade, red * useDye); }`)
      .replace('#include <opaque_fragment>', `float rimF = pow(1.0 - clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0), 3.0);
        outgoingLight += vec3(1.0, 0.86, 0.66) * rimF * 0.45 * diffuseColor.rgb;
        #include <opaque_fragment>`);
  };
  out.customProgramCacheKey = () => 'aiToon';
  out.name = 'AIBody';
  cache.set(key, out);
  return out;
}
function convert(m, kit) {
  const n = (m.name || '').replace(/\.\d+$/, '');
  let col = null;
  if (kit) {
    if (n === 'Shirt' || n === 'Top') col = kit.shirt;
    else if (n === 'Shorts' || n === 'Bottom') col = kit.shorts;
    else if (n === 'Trim') col = kit.trim;
    else if (n === 'Skin' && kit.skin != null) col = kit.skin;
    else if (n === 'Hair' && kit.hair != null) col = kit.hair;
  }
  if (n === 'AIBody') return aiMaterial(m, kit);
  // uncoloured parts keep their own colour: key on it, or a white cap would reuse another model's black hair
  const key = `${n}|${col ?? (m.color ? 'm' + m.color.getHexString() : '')}`;
  if (cache.has(key)) return cache.get(key);
  let out;
  if (n === 'Outline') out = new THREE.MeshBasicMaterial({ color: 0x1a1410 });
  else if (m.emissive && m.emissive.getHex() !== 0) out = new THREE.MeshBasicMaterial({ color: m.emissive.clone() });
  else out = rimToon(col != null ? new THREE.Color(col) : m.color.clone(), n === 'Skin' ? 0.28 : 0.4);
  out.name = n;
  cache.set(key, out);
  return out;
}

// Bake each part's material colour into vertex colours and merge all parts that share the skeleton into ONE
// skinned mesh: ~14 draw calls per villager become 1 (55 villagers on screen stay smooth).
let vcMat;
function mergeSkinned(obj) {
  const parts = [];
  obj.traverse((o) => { if (o.isSkinnedMesh && !Array.isArray(o.material)) parts.push(o); });
  if (parts.length < 2) return;
  const skel = parts[0].skeleton;
  if (parts.some((p) => p.skeleton.bones.length !== skel.bones.length)) return;
  const geos = parts.map((p) => {
    const g = p.geometry.clone();
    for (const n of Object.keys(g.attributes)) if (!['position', 'normal', 'skinIndex', 'skinWeight'].includes(n)) g.deleteAttribute(n);
    const c = p.material.color || new THREE.Color(1, 1, 1);
    const n = g.attributes.position.count, arr = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { arr[i * 3] = c.r; arr[i * 3 + 1] = c.g; arr[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    return g.index ? g : g.toNonIndexed();
  });
  const allIndexed = geos.every((g) => g.index);
  const merged = mergeGeometries(allIndexed ? geos : geos.map((g) => (g.index ? g.toNonIndexed() : g)));
  if (!merged) return;
  if (!vcMat) { vcMat = rimToon(new THREE.Color(1, 1, 1), 0.33); vcMat.vertexColors = true; vcMat.name = 'Merged'; }
  const m = new THREE.SkinnedMesh(merged, vcMat);
  m.bind(skel, parts[0].bindMatrix);
  m.castShadow = parts[0].castShadow; m.frustumCulled = false;
  parts[0].parent.add(m);
  m.position.copy(parts[0].position); m.quaternion.copy(parts[0].quaternion); m.scale.copy(parts[0].scale);
  for (const p of parts) p.parent.remove(p);
}

// Ink outline for the AI characters (they have no outline hull of their own): a back-face copy of the skinned
// mesh pushed out along the bind-pose normal BEFORE skinning, so it bends with the body.
let inkMat;
function addInk(obj) {
  const list = [];
  obj.traverse((o) => { if (o.isSkinnedMesh && o.material && o.material.name === 'AIBody') list.push(o); });
  if (!list.length) return;
  if (!inkMat) {
    inkMat = new THREE.MeshBasicMaterial({ color: 0x241a14, side: THREE.BackSide });
    inkMat.onBeforeCompile = (sh) => {
      sh.vertexShader = sh.vertexShader.replace('#include <begin_vertex>',
        'vec3 transformed = vec3(position) + normalize(normal) * 0.011;');
    };
    inkMat.customProgramCacheKey = () => 'ink';
  }
  for (const o of list) {
    const ink = new THREE.SkinnedMesh(o.geometry, inkMat);
    ink.bind(o.skeleton, o.bindMatrix);
    ink.frustumCulled = false; ink.castShadow = false;
    ink.position.copy(o.position); ink.quaternion.copy(o.quaternion); ink.scale.copy(o.scale);
    o.parent.add(ink);
  }
}

// kit: { shirt, shorts, trim } hex colours (sRGB)
const FOOT_SCALE = 0.72;
export function makePerson(src, kit, { shadow = true, outline = true } = {}) {
  const obj = SkeletonUtils.clone(src.scene);
  const bones = {};
  obj.traverse((o) => {
    if (o.isBone) bones[o.name] = o;
    if (o.isMesh) {
      o.material = Array.isArray(o.material) ? o.material.map((m) => convert(m, kit)) : convert(o.material, kit);
      o.castShadow = shadow;
      o.frustumCulled = false;
    }
  });
  mergeSkinned(obj);
  if (outline) addInk(obj);
  // the source model's shoes are oversized for the body: shrink the feet (about the ankle) so they read as normal shoes
  for (const n of Object.keys(bones)) if (/^foot\.?[LR]$/i.test(n)) bones[n].scale.setScalar(FOOT_SCALE);
  const mixer = new THREE.AnimationMixer(obj);
  const actions = {};
  for (const clip of src.animations) {
    if (!clip.userData.footFix) {   // drop scale keys on the feet so the clips don't undo the shrink
      clip.tracks = clip.tracks.filter((t) => !/^foot\.?[LR]\.scale$/i.test(t.name));
      clip.userData.footFix = true;
    }
    const a = mixer.clipAction(clip);
    if (ONCE.includes(clip.name)) { a.setLoop(THREE.LoopOnce); a.clampWhenFinished = true; }
    actions[clip.name] = a;
  }
  return { obj, mixer, actions, bones };
}

// bone lookup that survives GLTFLoader's name sanitising ("hand.R" -> "handR")
export const bone = (p, name) => p.bones[name] || p.bones[name.replace('.', '')];

// height of the hip joint when posed in `clip` at time 0 (used to seat people on benches / rickshaws)
export function hipHeight(src, clip) {
  const p = makePerson(src, null, { shadow: false });
  const a = p.actions[clip];
  if (a) a.play();
  p.mixer.update(0);
  p.obj.updateMatrixWorld(true);
  const h = bone(p, 'hips');
  return h ? h.getWorldPosition(new THREE.Vector3()).y : 0.8;
}

// ground speed (m/s) a locomotion clip "walks" at: how far a planted foot travels per second.
// Playing the clip at  speed / strideSpeed  keeps feet from sliding.
const strideCache = new Map();
export function strideSpeed(src, clip) {
  const key = src.uuid + clip;
  if (strideCache.has(key)) return strideCache.get(key);
  const p = makePerson(src, null, { shadow: false });
  const a = p.actions[clip];
  if (!a) return 4;
  a.play();
  // speed of the planted foot sliding backwards (relative to the hips) while it's on the ground
  const dur = a.getClip().duration, N = 48;
  const foot = bone(p, 'foot.L'), v = new THREE.Vector3();
  const ys = [], zs = [];
  for (let i = 0; i < N; i++) {
    p.mixer.setTime((i / N) * dur);
    p.obj.updateMatrixWorld(true);
    foot.getWorldPosition(v);
    ys.push(v.y); zs.push(v.z);
  }
  const ymin = Math.min(...ys);
  let sum = 0, n = 0;
  for (let i = 0; i < N; i++) {
    if (ys[i] > ymin + 0.025) continue;
    const dz = zs[(i + 1) % N] - zs[(i + N - 1) % N];
    sum += Math.abs(dz) / (2 * dur / N); n++;
  }
  const sp = n ? sum / n : 3;
  strideCache.set(key, sp);
  return sp;
}

// simple layered animation controller with cross-fades
export class Animator {
  constructor(p) { this.p = p; this.cur = null; this.lockT = 0; }
  play(name, fade = 0.2, timeScale = 1) {
    const a = this.p.actions[name];
    if (!a) return;
    if (this.cur === name) { a.timeScale = timeScale; return; }
    const prev = this.cur && this.p.actions[this.cur];
    a.enabled = true;
    a.reset().setEffectiveTimeScale(timeScale).setEffectiveWeight(1).play();
    if (prev) prev.crossFadeTo(a, fade, false);
    this.cur = name;
  }
  once(name, fade = 0.08, timeScale = 1) { this.cur = null; this.play(name, fade, timeScale); }
}
