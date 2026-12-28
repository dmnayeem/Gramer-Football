// গ্রামের গোল — 4v4 village football.
// Attack: arrows move, S pass (hold = harder), W through ball, A lob, D shoot (hold, release in the green), Q dribble cut,
// Space sprint (stamina). Defend: D poke tackle, A slide tackle, S hold = press the carrier, C switch player.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { buildWorld, FIELD, toonGradient } from './world.js';
import { loadModel, makePerson, Animator, hipHeight, strideSpeed, PLAYER_MODELS, CROWD_MODELS, KAKA_MODELS } from './people.js';
import { Particles } from './fx.js';
import { Sfx } from './sfx.js';
import { setupTouch, isTouch } from './touch.js';
// style.css is linked in index.html so the page is styled before the game script loads

const HL = FIELD.L / 2, HW = FIELD.W / 2, GW = FIELD.goalW / 2, GH = FIELD.goalH;
const BN = '০১২৩৪৫৬৭৮৯';
const bn = (n) => String(n).replace(/\d/g, (d) => BN[d]);
const clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp, rnd = THREE.MathUtils.randFloatSpread;
const TEAMS = [
  { name: 'উত্তর পাড়া', css: '#d83a3f', kit: { shirt: 0xd83a3f, shorts: 0xf4f1ea, trim: 0xffffff }, gkKit: { shirt: 0xf2b733, shorts: 0x2a2a2a, trim: 0x2a2a2a } },
  { name: 'দক্ষিণ পাড়া', css: '#2f9e4f', kit: { shirt: 0x2f9e4f, shorts: 0x23314f, trim: 0xf4e04a }, gkKit: { shirt: 0x3aa0d8, shorts: 0x1a1a1a, trim: 0xffffff } },
];
const SKINS = [0xc98d62, 0xb27650, 0x9a6440, 0xd8a07a];
// uncles: sando genji in the team colour, a lungi in a second colour; grey hair and beards stay as modelled
const KAKA_KITS = [
  { kit: { shirt: 0xd83a3f, shorts: 0x2a4a8a, trim: 0xf4f1ea, hair: null }, gkKit: { shirt: 0xf2b733, shorts: 0x5a3a2a, trim: 0xf4f1ea, hair: null } },
  { kit: { shirt: 0x2f9e4f, shorts: 0x6a2a3a, trim: 0xf4e04a, hair: null }, gkKit: { shirt: 0x3aa0d8, shorts: 0x3a3a3a, trim: 0xf4f1ea, hair: null } },
];
const KAKA_ROSTER = [
  [['k3', 'gk', 1], ['k2', 'def', 0], ['k1', 'mid', 2], ['k4', 'fwd', 3]],
  [['k4', 'gk', 0], ['k1', 'def', 3], ['k2', 'mid', 1], ['k3', 'fwd', 2]],
];
const HAIRS = [0x1a1412, 0x231a15, 0x2e2018];
// model, role, skin index for each team (variety: nobody shares model + skin)
const ROSTER = [
  [['p3', 'gk', 2], ['p1', 'def', 0], ['ai_t1', 'mid', 3], ['ai_p1', 'fwd', 1]],
  [['p2', 'gk', 1], ['p3', 'def', 3], ['ai_t1', 'mid', 0], ['ai_p1', 'fwd', 2]],
];
const DIFF = {
  easy: { label: 'সহজ', react: 0.55, tackle: 0.25, slide: 0.0, speed: 0.86, pass: 0.35, keeper: 0.72, shootDist: 9, err: 1.35 },
  medium: { label: 'মাঝারি', react: 0.35, tackle: 0.38, slide: 0.12, speed: 0.95, pass: 0.55, keeper: 0.88, shootDist: 11, err: 1.1 },
  hard: { label: 'কঠিন', react: 0.2, tackle: 0.52, slide: 0.25, speed: 1.02, pass: 0.75, keeper: 1.02, shootDist: 13, err: 0.9 },
};
const RUN = 5.0, SPRINT = 7.4, ACC = 22, DEC = 28, BALL_R = 0.12, G = 9.8, STEP = 1 / 60;
const MATCH_TIME = 150, WIN_GOALS = 3;

// ---------------------------------------------------------------- renderer / scene / post
const canvas = document.getElementById('game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
const weak = isTouch && ((navigator.deviceMemory || 8) <= 4 || (navigator.hardwareConcurrency || 8) <= 4);
let pixelRatio = Math.min(devicePixelRatio, weak ? 1 : isTouch ? 1.25 : 1.75);
renderer.setPixelRatio(pixelRatio);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = isTouch ? THREE.PCFShadowMap : THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.NeutralToneMapping;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(38, 16 / 9, 0.1, 420);
const world = buildWorld(scene);
renderer.toneMappingExposure = world.exposure;
if (isTouch) world.sun.shadow.mapSize.set(1024, 1024);
const fx = new Particles(scene);
const sfx = new Sfx();
const rt = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: weak ? 0 : isTouch ? 2 : 4 });   // phones too: no jagged, shimmering edges
// graphics level: auto picks from the device; high / medium / low are fixed (auto also adapts to frame rate)
const GFX = {
  high: { pr: 2, shadow: 2048, soft: true, shadows: true, bloom: true, grass: 1, detail: true },
  // phones sit close to the eye: keep resolution up and save frame time on shadows / grass instead
  medium: { pr: 1.75, shadow: 1024, soft: false, shadows: true, bloom: true, grass: 0.5, detail: true },
  low: { pr: 1.35, shadow: 512, soft: false, shadows: false, bloom: false, grass: 0.25, detail: false },
};
const autoGfx = () => (weak ? 'low' : isTouch ? 'medium' : 'high');
let gfxSetting = 'auto', gfxLevel = 'high';
const composer = new EffectComposer(renderer, rt);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.22, 0.45, 0.9);
composer.addPass(bloom);
if (weak) bloom.enabled = false;
composer.addPass(new OutputPass());
// story-book colour grade (after tone mapping, in display colours): richer colour, warm highlights,
// slightly cool shadows, gentle S-curve and a soft vignette
const grade = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, rep: { value: 0 }, uT: { value: 0 }, sat: { value: 1.14 }, warm: { value: new THREE.Color(1.03, 1.0, 0.95) }, cool: { value: new THREE.Color(0.95, 0.98, 1.05) }, vig: { value: 0.28 } },
  vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
  fragmentShader: `uniform sampler2D tDiffuse; uniform float sat, vig, rep, uT; uniform vec3 warm, cool; varying vec2 vUv;
    void main(){ vec4 t = texture2D(tDiffuse, vUv); vec3 c = t.rgb;
      float l = dot(c, vec3(0.299, 0.587, 0.114));
      c = mix(vec3(l), c, sat);
      c *= mix(cool, warm, smoothstep(0.15, 0.75, l));
      c = mix(c, c*c*(3.0-2.0*c), 0.22);
      // shadows lean blue-violet, lights lean gold: the palette of a painted background
      c += (vec3(-0.012, 0.0, 0.03) * (1.0 - smoothstep(0.0, 0.45, l)) + vec3(0.02, 0.01, -0.02) * smoothstep(0.55, 1.0, l));
      // faint canvas tooth so flat areas don't look like plastic
      vec2 px = vUv * vec2(1600.0, 900.0);
      float tooth = fract(sin(dot(floor(px / 2.0), vec2(12.9898, 78.233))) * 43758.5453);
      c *= 0.985 + tooth * 0.03;
      vec2 d = vUv - 0.5; c *= 1.0 - vig * smoothstep(0.25, 0.85, dot(d, d) * 2.2);
      if (rep > 0.0) {   // replay: warm old-village-TV look - faded colour, soft scanlines, grain, rounded dark corners
        float l2 = dot(c, vec3(0.299, 0.587, 0.114));
        vec3 tv = mix(vec3(l2), c, 0.55) * vec3(1.08, 1.0, 0.84) + vec3(0.03, 0.02, 0.0);
        tv *= 0.93 + 0.07 * sin(vUv.y * 900.0 + uT * 6.0);
        float n = fract(sin(dot(vUv * 731.0 + uT * 61.0, vec2(12.9898, 78.233))) * 43758.5453);
        tv += (n - 0.5) * 0.06;
        vec2 q = abs(d) * 2.0; float corner = smoothstep(0.82, 1.0, length(max(q - 0.55, 0.0)) * 2.2 + max(q.x, q.y) * 0.25);
        tv *= 1.0 - corner * 0.75;
        c = mix(c, tv, rep);
      }
      gl_FragColor = vec4(c, t.a); }`,
});
composer.addPass(grade);
function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  composer.setPixelRatio(pixelRatio);
  composer.setSize(innerWidth, innerHeight);
  bloom.resolution.set(innerWidth / 2, innerHeight / 2);
  camera.aspect = innerWidth / innerHeight;
  // keep about the same width of pitch in view on every screen shape (wide phone, 16:9 PC, 4:3 tablet)
  camera.fov = clamp(2 * Math.atan(Math.tan((31 * Math.PI) / 180) / camera.aspect) * 180 / Math.PI, 34, 58);
  camera.updateProjectionMatrix();
  fx.setScale(innerHeight * pixelRatio);
}
addEventListener('resize', resize);
resize();

// ---------------------------------------------------------------- input (keyboard + gamepad)
const keys = {};            // logical keys of the controller being processed right now
const pressed = new Set();
const phys = {}, physHit = new Set();                 // keyboard, by physical key code
const aux = { keys: {}, pressed: new Set() };         // touch buttons (always player 1)
const padSrc = [0, 1].map(() => ({ keys: {}, pressed: new Set(), dir: new THREE.Vector3(), prev: {} }));
// actions every player has, with their default keys
const ACTIONS = [['ArrowUp', 'উপরে'], ['ArrowDown', 'নিচে'], ['ArrowLeft', 'বামে'], ['ArrowRight', 'ডানে'], ['s', 'পাস / বদল'], ['d', 'শট / ট্যাকল'], [' ', 'জোরে দৌড়'], ['w', 'থ্রু পাস (ঐচ্ছিক)'], ['a', 'লব / স্লাইড (ঐচ্ছিক)'], ['q', 'ড্রিবল কাট (ঐচ্ছিক)'], ['c', 'খেলোয়াড় বদল (ঐচ্ছিক)']];
const DEFAULT_MAPS = {
  solo: { ArrowUp: 'ArrowUp', ArrowDown: 'ArrowDown', ArrowLeft: 'ArrowLeft', ArrowRight: 'ArrowRight', s: 'KeyS', w: 'KeyW', a: 'KeyA', d: 'KeyD', q: 'KeyQ', ' ': 'Space', c: 'KeyC' },
  p1: { ArrowUp: 'KeyW', ArrowDown: 'KeyS', ArrowLeft: 'KeyA', ArrowRight: 'KeyD', s: 'KeyF', w: 'KeyR', a: 'KeyT', d: 'KeyG', q: 'KeyE', ' ': 'ShiftLeft', c: 'KeyQ' },
  p2: { ArrowUp: 'ArrowUp', ArrowDown: 'ArrowDown', ArrowLeft: 'ArrowLeft', ArrowRight: 'ArrowRight', s: 'KeyK', w: 'KeyI', a: 'KeyO', d: 'KeyL', q: 'KeyJ', ' ': 'ShiftRight', c: 'KeyU' },
};
const store = { get(k, d) { try { const v = localStorage.getItem('gg-' + k); return v ? JSON.parse(v) : d; } catch { return d; } }, set(k, v) { try { localStorage.setItem('gg-' + k, JSON.stringify(v)); } catch {} } };
const keyMaps = {};
for (const k in DEFAULT_MAPS) keyMaps[k] = { ...DEFAULT_MAPS[k], ...store.get('keys-' + k, {}) };
const makeCtl = (id, team, mapKey) => ({ id, team, mapKey, human: null, passHold: null, charging: false, charge: 0, aimZ: 0, switchCd: 0 });
let controllers = [makeCtl(1, 0, 'solo')], activeCtl = null;
let remapCapture = null;
addEventListener('keydown', (e) => {
  if (remapCapture) { e.preventDefault(); remapCapture(e.code); return; }
  if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ' '].includes(e.key)) e.preventDefault();
  if (!phys[e.code]) physHit.add(e.code);
  phys[e.code] = true;
  sfx.unlock(); sfx.crowdStart();
});
addEventListener('keyup', (e) => { phys[e.code] = false; });
addEventListener('blur', () => { for (const k in phys) phys[k] = false; });
// rebuild the logical keys for one controller from its key map + its gamepad (+ touch for player 1)
function loadInput(c) {
  for (const k in keys) delete keys[k];
  pressed.clear();
  const map = keyMaps[c.mapKey];
  for (const L in map) { const code = map[L]; if (phys[code]) keys[L] = true; if (physHit.has(code)) pressed.add(L); }
  const srcs = [padSrc[c.id - 1]]; if (c.id === 1) srcs.push(aux);
  for (const src of srcs) { for (const k in src.keys) if (src.keys[k]) keys[k] = true; for (const k of src.pressed) pressed.add(k); }
  if (c.id === 1) {   // menu / pause keys belong to player 1
    if (phys.Escape) keys.Escape = true; if (physHit.has('Escape')) pressed.add('Escape');
    if (physHit.has('Enter') || physHit.has('NumpadEnter')) pressed.add('Enter');
  }
}
function clearHits() { physHit.clear(); aux.pressed.clear(); for (const s of padSrc) s.pressed.clear(); pressed.clear(); }
const ctlHuman = (c) => (c === activeCtl ? game.human : c.human);
const isHumanTeam = (t) => controllers.some((c) => c.team === t);
const isControlled = (q) => controllers.some((c) => ctlHuman(c) === q);
// make controller c the one the rest of the code sees as "the human"
function useCtl(c) {
  if (!c) return;
  if (activeCtl !== c) {
    if (activeCtl) Object.assign(activeCtl, { human: game.human, passHold: game.passHold, charging: game.charging, charge: game.charge, aimZ: game.aimZ, switchCd: game.switchCd });
    Object.assign(game, { human: c.human, humanTeam: c.team, passHold: c.passHold, charging: c.charging, charge: c.charge, aimZ: c.aimZ, switchCd: c.switchCd });
    activeCtl = c;
  }
  loadInput(c);
}
const hit = (k) => pressed.has(k);
const skipKey = () => hit(' ') || hit('Enter') || physHit.has('Space');
addEventListener('pointerdown', () => { sfx.unlock(); }, { passive: true });
const touch = setupTouch({ keys: aux.keys, pressed: aux.pressed, onAny: () => { sfx.unlock(); sfx.crowdStart(); } });
const PAD = { 0: 's', 1: 'd', 2: 'a', 3: 'w', 4: 'c', 5: ' ', 7: ' ', 6: 'q', 9: 'Enter' };
function pollPad() {   // first gamepad -> player 1, second -> player 2
  const pads = (navigator.getGamepads ? [...navigator.getGamepads()] : []).filter((p) => p && p.connected);
  padSrc.forEach((src, i) => {
    const gp = pads[i]; src.dir.set(0, 0, 0);
    if (!gp) return;
    const [x, y] = gp.axes;
    if (Math.hypot(x, y) > 0.25) src.dir.set(x, 0, y);
    for (const [bi, k] of Object.entries(PAD)) {
      const on = !!gp.buttons[bi]?.pressed;
      if (on && !src.prev[bi]) { src.pressed.add(k); sfx.unlock(); sfx.crowdStart(); }
      if (on !== !!src.prev[bi]) src.keys[k] = on;
      src.prev[bi] = on;
    }
  });
}
function inputDir() {
  const v = new THREE.Vector3((keys.ArrowRight ? 1 : 0) - (keys.ArrowLeft ? 1 : 0), 0, (keys.ArrowDown ? 1 : 0) - (keys.ArrowUp ? 1 : 0));
  const c = activeCtl || controllers[0];
  const pd = padSrc[c.id - 1].dir;
  if (pd.lengthSq()) v.copy(pd);
  if (c.id === 1 && (touch.dir.x || touch.dir.z)) v.set(touch.dir.x, 0, touch.dir.z);
  return v.lengthSq() > 1 ? v.normalize() : v;
}

// ---------------------------------------------------------------- UI
const $ = (id) => document.getElementById(id);
const ui = { score: [$('s0'), $('s1')], time: $('time'), msg: $('msg'), banner: $('banner'), bubbles: $('bubbles'), menu: $('menu'), end: $('end'), power: $('power'), stam: $('stam'), letterbox: $('letterbox'), skip: $('skip'), repBar: document.querySelector('#letterbox .rbar i') };
$('n0').textContent = TEAMS[0].name; $('n1').textContent = TEAMS[1].name;
document.documentElement.style.setProperty('--t0', TEAMS[0].css);
document.documentElement.style.setProperty('--t1', TEAMS[1].css);
let msgTimer = 0;
function flash(text, t = 1.2) { ui.msg.textContent = text; ui.msg.classList.add('show'); msgTimer = t; }
document.querySelectorAll('[data-tod]').forEach((b) => b.addEventListener('click', () => {
  document.querySelectorAll('[data-tod]').forEach((x) => x.classList.toggle('on', x === b));
  world.setTime(b.dataset.tod);
  renderer.toneMappingExposure = world.exposure;
}));

// ---------------------------------------------------------------- goal speed lines (2D overlay)
const speedLines = (() => {
  const cv = document.createElement('canvas'); cv.id = 'speedlines'; document.body.appendChild(cv);
  const ctx = cv.getContext('2d');
  let t = -1, at = null, rays = [];
  const fit = () => { cv.width = innerWidth * Math.min(devicePixelRatio, 1.5); cv.height = innerHeight * Math.min(devicePixelRatio, 1.5); };
  addEventListener('resize', fit); fit();
  return {
    start(p) {
      at = p.clone(); t = 0;
      rays = Array.from({ length: 48 }, () => ({ a: Math.random() * Math.PI * 2, w: 0.004 + Math.random() * 0.014, r0: 0.08 + Math.random() * 0.18, c: Math.random() < 0.22 ? '#ffd23a' : Math.random() < 0.3 ? '#ff8a3a' : '#ffffff' }));
    },
    stop() { t = -1; ctx.clearRect(0, 0, cv.width, cv.height); },
    draw(dt) {
      if (t < 0) return;
      t += dt;
      const life = 0.85;
      ctx.clearRect(0, 0, cv.width, cv.height);
      if (t > life) { t = -1; return; }
      const sp = at.clone().project(camera);
      const cx = (sp.x * 0.5 + 0.5) * cv.width, cy = (-sp.y * 0.5 + 0.5) * cv.height;
      const R = Math.hypot(cv.width, cv.height);
      const fade = t < 0.08 ? t / 0.08 : 1 - (t - 0.08) / (life - 0.08);
      const grow = 1 + t * 0.6;
      for (const r of rays) {
        const a = r.a + Math.sin(t * 40 + r.a * 9) * 0.004;
        const r0 = (0.12 + r.r0) * R * 0.42 * grow, r1 = R;
        ctx.fillStyle = r.c; ctx.globalAlpha = fade * 0.55;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0);
        ctx.lineTo(cx + Math.cos(a + r.w) * r1, cy + Math.sin(a + r.w) * r1);
        ctx.lineTo(cx + Math.cos(a - r.w) * r1, cy + Math.sin(a - r.w) * r1);
        ctx.closePath(); ctx.fill();
      }
      // white impact flash ring
      ctx.globalAlpha = Math.max(0, 0.9 - t * 4);
      ctx.strokeStyle = '#fffbe8'; ctx.lineWidth = 10 * (1 - t);
      ctx.beginPath(); ctx.arc(cx, cy, 40 + t * 900, 0, 7); ctx.stroke();
      ctx.globalAlpha = 1;
    },
  };
})();

// ---------------------------------------------------------------- ball
function makeBall() {
  const g = new THREE.IcosahedronGeometry(BALL_R, 3);
  const ico = new THREE.IcosahedronGeometry(1, 0).attributes.position;
  const centers = [];
  for (let i = 0; i < ico.count; i++) {
    const v = new THREE.Vector3().fromBufferAttribute(ico, i).normalize();
    if (!centers.some((c) => c.distanceTo(v) < 0.01)) centers.push(v);
  }
  const col = [];
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i += 3) {
    const c = new THREE.Vector3();
    for (let k = 0; k < 3; k++) c.add(new THREE.Vector3().fromBufferAttribute(p, i + k));
    c.normalize();
    const dark = centers.some((v) => v.dot(c) > 0.93);
    for (let k = 0; k < 3; k++) col.push(...(dark ? [0.06, 0.06, 0.08] : [1, 1, 1]));
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const m = new THREE.Mesh(g, new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: toonGradient(3) }));
  m.castShadow = true;
  const o = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x15120e, side: THREE.BackSide }));
  o.scale.setScalar(1.12);
  m.add(o);
  const wrap = new THREE.Group(); wrap.add(m); scene.add(wrap);
  const shadow = new THREE.Mesh(new THREE.CircleGeometry(BALL_R * 1.15, 16), new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.25, depthWrite: false }));
  shadow.rotation.x = -Math.PI / 2;
  scene.add(shadow);
  // motion trail for hard shots
  const trail = new THREE.Mesh(new THREE.PlaneGeometry(1, BALL_R * 1.6), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
  scene.add(trail);
  return { mesh: wrap, spinMesh: m, shadow, trail, pos: new THREE.Vector3(0, BALL_R, 0), prev: new THREE.Vector3(0, BALL_R, 0), vel: new THREE.Vector3(), owner: null, last: null, intended: null, spin: new THREE.Vector3() };
}

// ---------------------------------------------------------------- player
const ringGeo = new THREE.RingGeometry(0.4, 0.5, 32);
const PSCALE = 1.14;   // players a little taller than the villagers' base mesh: longer, calmer strides
class Player {
  constructor(src, team, role, skin, idx, kaka = false) {
    const base = kaka ? KAKA_KITS[team] : TEAMS[team];
    const kit = { skin: SKINS[skin], hair: HAIRS[idx % HAIRS.length], ...(role === 'gk' ? base.gkKit : base.kit) };
    this.kaka = kaka;
    this.speedK = kaka ? 0.9 : 1;   // the uncles are a step slower (and lean on the ball a little more)
    Object.assign(this, makePerson(src, kit));
    this.obj.scale.setScalar(PSCALE);
    this.obj.rotation.order = 'YXZ';
    this.stride = { Walk: strideSpeed(src, 'Walk') * PSCALE, Run: strideSpeed(src, 'Run') * PSCALE, Sprint: strideSpeed(src, 'Sprint') * PSCALE };
    this.pitch = 0; this.roll = 0; this.turn = 0;
    this.anim = new Animator(this);
    this.team = team; this.role = role; this.idx = idx;
    this.attack = team === 0 ? 1 : -1;
    this.home = homeFor(team, role);
    this.pos = new THREE.Vector3(); this.prev = new THREE.Vector3(); this.vel = new THREE.Vector3();
    this.heading = this.prevHeading = team === 0 ? Math.PI / 2 : -Math.PI / 2;
    this.lock = 0; this.cool = 0; this.tackleCool = 0; this.stun = 0; this.dodgeCool = 0;
    this.stamina = 1; this.sprinting = false; this.sprintAI = 0; this.think = Math.random() * 0.3;
    this.pending = null; this.hold = 0; this.slide = null; this.dive = null; this.runTo = null; this.runT = 0; this.poke = null;
    scene.add(this.obj);
    const ring = new THREE.Mesh(ringGeo, new THREE.MeshBasicMaterial({ color: TEAMS[team].kit.shirt, transparent: true, opacity: 0.5, depthWrite: false }));
    ring.rotation.x = -Math.PI / 2;
    this.ring = ring; scene.add(ring);
    this.anim.play(role === 'gk' ? 'KeeperReady' : 'Idle', 0);
  }
  get forward() { return new THREE.Vector3(Math.sin(this.heading), 0, Math.cos(this.heading)); }
  once(name, lock, ts = 1) { this.anim.once(name, 0.07, ts); this.lock = lock; }
  // locomotion blend: keep the foot phase when switching walk/run/sprint so the cross-fade has no pop
  loco(name, ts) {
    const a = this.anim;
    if (a.cur === name) { this.actions[name].timeScale = ts; return; }
    const LOOPS = ['Walk', 'Run', 'Sprint'];
    const prev = a.cur && this.actions[a.cur];
    const frac = prev && LOOPS.includes(a.cur) ? (prev.time % prev.getClip().duration) / prev.getClip().duration : 0;
    a.play(name, 0.22, ts);
    if (LOOPS.includes(name)) this.actions[name].time = frac * this.actions[name].getClip().duration;
  }
}
const FORM = { gk: new THREE.Vector3(-HL + 1, 0, 0), def: new THREE.Vector3(-9.5, 0, 1.5), mid: new THREE.Vector3(-4, 0, -4.5), fwd: new THREE.Vector3(-1.5, 0, 4) };
function homeFor(team, role) { const h = FORM[role].clone(); if (team === 1) { h.x *= -1; h.z *= -1; } return h; }

// ---------------------------------------------------------------- game state + markers
const game = {
  state: 'loading', diff: DIFF.medium, diffKey: 'medium', score: [0, 0], time: MATCH_TIME, players: [], ball: null, human: null, humanTeam: 0,
  timer: 0, timeScale: 1, kickTeam: 0, bubbleCd: 0, stats: {}, shotLog: [], fans: [], rec: [], replay: null, shake: 0, excite: 0, auto: false,
};
const marker = new THREE.Mesh(new THREE.ConeGeometry(0.15, 0.28, 3), new THREE.MeshBasicMaterial({ color: 0xffd84a }));
marker.rotation.x = Math.PI;
scene.add(marker);
// painted marker textures (drawn once on canvases)
function paintTex(size, draw) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  const ctx = c.getContext('2d'); draw(ctx, size);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
const markMat = (map, op = 1) => new THREE.MeshBasicMaterial({ map, transparent: true, opacity: op, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
const flatPlane = (w, mat) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w), mat); m.rotation.set(-Math.PI / 2, 0, Math.PI); return m; };
// ring: a chunky chalk-paint circle with an ink edge, dashed spinner on the outside
const ringTex = paintTex(256, (ctx, S) => {
  const c = S / 2;
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(30,20,12,0.55)'; ctx.lineWidth = 30; ctx.beginPath(); ctx.arc(c, c, 78, 0, 7); ctx.stroke();
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 20; ctx.beginPath(); ctx.arc(c, c, 78, 0, 7); ctx.stroke();
  ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(c, c, 62, 0, 7); ctx.stroke();
});
const spinTex = paintTex(256, (ctx, S) => {
  const c = S / 2; ctx.lineCap = 'round';
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    ctx.strokeStyle = 'rgba(30,20,12,0.5)'; ctx.lineWidth = 14; ctx.beginPath(); ctx.arc(c, c, 106, a, a + 0.42); ctx.stroke();
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 8; ctx.beginPath(); ctx.arc(c, c, 106, a, a + 0.42); ctx.stroke();
  }
});
// chevron: two stacked arrow heads in front of the ring (points to +Y of the texture = forward)
const chevTex = paintTex(256, (ctx, S) => {
  ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  const chev = (y, w) => { ctx.beginPath(); ctx.moveTo(S / 2 - w, y + w * 0.75); ctx.lineTo(S / 2, y); ctx.lineTo(S / 2 + w, y + w * 0.75); };
  for (const [y, w, a] of [[18, 44, 1], [62, 34, 0.7]]) {
    ctx.strokeStyle = 'rgba(30,20,12,0.6)'; ctx.lineWidth = 26; chev(y, w); ctx.stroke();
    ctx.strokeStyle = `rgba(255,255,255,${a})`; ctx.lineWidth = 16; chev(y, w); ctx.stroke();
  }
});
const humanRing = new THREE.Group();
const hrBase = flatPlane(1.5, markMat(ringTex)); hrBase.position.y = 0.03;
const hrSpin = flatPlane(1.5, markMat(spinTex, 0.9)); hrSpin.position.y = 0.032;
const hrChev = flatPlane(1.5, markMat(chevTex)); hrChev.position.set(0, 0.034, 0.95);
humanRing.add(hrBase, hrSpin, hrChev);
humanRing.setColor = (hex) => { for (const m of [hrBase, hrSpin, hrChev]) m.material.color.set(hex); };
scene.add(humanRing);
const dirArrow = new THREE.Object3D();   // kept for code that toggles it; the chevron lives on the ring now
// pass target: four corner brackets that close in and spin (a lock-on)
const lockTex = paintTex(256, (ctx, S) => {
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  const c = S / 2, r = 96, k = 44;
  for (let i = 0; i < 4; i++) {
    ctx.save(); ctx.translate(c, c); ctx.rotate(i * Math.PI / 2);
    for (const [col, w] of [['rgba(30,20,12,0.7)', 30], ['#ffffff', 19]]) {
      ctx.strokeStyle = col; ctx.lineWidth = w;
      ctx.beginPath(); ctx.moveTo(-r, -r + k); ctx.lineTo(-r, -r); ctx.lineTo(-r + k, -r); ctx.stroke();
    }
    ctx.restore();
  }
  ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.beginPath(); ctx.arc(c, c, 60, 0, 7); ctx.fill();
});
const passRing = flatPlane(1.75, markMat(lockTex));
passRing.material.color.set(0x8ff0ff);
scene.add(passRing);
const aimMark = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.035, 8, 24), new THREE.MeshBasicMaterial({ color: 0xffd84a }));
aimMark.visible = false;
scene.add(aimMark);
// player 2 (2-player mode): pink ring, own lock-on and aim
const cloneMat = (o) => { o.traverse((m) => { if (m.material) m.material = m.material.clone(); }); return o; };
const p2 = { ring: cloneMat(humanRing.clone()), lock: cloneMat(passRing.clone()), aim: cloneMat(aimMark.clone()) };
const [p2Base, p2Spin, p2Chev] = p2.ring.children;
for (const m of p2.ring.children) m.material.color.set(0xff6fd0);
p2.lock.material.color.set(0xffa6e8);
scene.add(p2.ring, p2.lock, p2.aim);
p2.ring.visible = p2.lock.visible = p2.aim.visible = false;
const ptags = [1, 2].map((n) => { const el = document.createElement('div'); el.className = 'ptag p' + n; el.textContent = n === 1 ? '১' : '২'; document.body.appendChild(el); return el; });

// ---------------------------------------------------------------- loading
async function init() {
  const names = [...PLAYER_MODELS, ...CROWD_MODELS];
  let done = 0;
  const srcs = {};
  await Promise.all(names.map((n) => loadModel(n).then((g) => { srcs[n] = g; $('loadbar').style.width = (++done / names.length) * 100 + '%'; })));
  ROSTER.forEach((list, team) => list.forEach(([m, role, skin], i) => game.players.push(new Player(srcs[m], team, role, skin, team * 4 + i))));
  rosters.normal = game.players;
  game.ball = makeBall();
  buildCrowd(srcs);
  loadModel('chacha').then(buildChacha).catch(() => {});   // the strolling uncle: optional, loads after the rest
  $('loading').remove();
  showMenu();
  requestAnimationFrame(loop);
}

// ---------------------------------------------------------------- crowd (villagers watching, vendors, rickshaw pullers)
const TOPS = [0xe8342e, 0x2a6fd6, 0xf2b733, 0x23a04f, 0xf4f1ea, 0xd8428a, 0x8a4ad8, 0xf07a2a, 0x3aa0a0, 0xffffff];
const BOTTOMS = [0x2a3a6a, 0x3a6a3a, 0x6a2a2a, 0x2a2a2a, 0x5a4a8a, 0xd8428a, 0x2a8a8a, 0xb05a2a];
const pick = (a) => a[(Math.random() * a.length) | 0];
function buildCrowd(srcs) {
  const sitHip = {}, pedalHip = {};
  for (const n of CROWD_MODELS) { sitHip[n] = hipHeight(srcs[n], 'Sit'); pedalHip[n] = hipHeight(srcs[n], 'Pedal'); }
  const make = (name, base, opts = {}) => {
    const kit = { shirt: pick(TOPS), shorts: pick(BOTTOMS), skin: pick(SKINS), hair: pick(HAIRS) };
    const per = makePerson(srcs[name], kit, { shadow: !!opts.shadow });
    const f = { ...per, name, base, team: Math.random() < 0.5 ? 0 : 1, react: 0, anim: null, ts: 0.85 + Math.random() * 0.3 };
    f.anim = new Animator(f);
    f.anim.play(base, 0, f.ts);
    f.actions[base].time = Math.random() * f.actions[base].getClip().duration;
    game.fans.push(f);
    return f;
  };
  const adults = ['c_man', 'c_old', 'c_woman', 'c_woman2', 'c_man', 'c_woman'];
  world.crowdSpots.forEach((s, i) => {
    if (isTouch && i % 2) return;
    const kid = Math.random() < 0.3;
    const f = make(kid ? pick(['c_boy', 'c_girl']) : pick(adults), 'Idle', { shadow: i % 3 === 0 });
    f.obj.position.copy(s.pos); f.obj.rotation.y = s.rot;
    if (s.pos.x > HL) f.team = 1; else if (s.pos.x < -HL) f.team = 0;
    scene.add(f.obj);
  });
  world.seats.forEach((s) => {
    const name = s.kid ? pick(['c_boy', 'c_girl']) : pick(['c_man', 'c_old', 'c_man', 'c_woman2']);
    const f = make(name, Math.random() < 0.5 ? 'Sit' : 'SitCheer');
    f.seated = true;
    f.obj.position.set(s.pos.x, s.y - sitHip[name] + 0.08, s.pos.z); f.obj.rotation.y = s.rot;
    scene.add(f.obj);
  });
  for (const v of world.vendors) {
    const f = make(v.kind === 'tea' ? 'c_man' : 'c_old', 'Idle', { shadow: true });
    f.vendor = true;
    f.obj.position.copy(v.pos); f.obj.rotation.y = v.rot;
    scene.add(f.obj);
  }
  if (world.iceCream) for (let i = 0; i < 3; i++) {   // kids waiting at the ice-cream cart
    const f = make(pick(['c_boy', 'c_girl']), i === 1 ? 'Wave' : 'Idle', { shadow: true });
    const a = 0.6 + i * 0.7;
    f.obj.position.set(world.iceCream.x + 1.4 + Math.cos(a) * 1.1, 0, world.iceCream.z + Math.sin(a) * 1.1);
    f.obj.lookAt(world.iceCream.x + 1.4, 0, world.iceCream.z);
    scene.add(f.obj);
  }
  world.rickshaws.forEach((rk, i) => {
    const f = make('c_man', 'Pedal', { shadow: true });
    f.obj.position.y = -pedalHip.c_man + 0.06;
    rk.rider.add(f.obj); f.rider = true;
    if (i !== 1) {
      const name = i ? 'c_woman' : 'c_old';
      const pz = make(name, 'Sit', { shadow: true });
      pz.obj.position.y = -sitHip[name] + 0.07;
      rk.passenger.add(pz.obj); pz.rider = true;
    }
  });
}
// ---------------------------------------------------------------- চাচা: an old villager who strolls along the touchline, stops to watch, cheers
const b0 = () => game.ball;
function buildChacha(src) {
  const per = makePerson(src, null, { shadow: true });
  const c = { ...per, name: 'chacha', team: -1, react: 0, ts: 1, chacha: true };
  c.anim = new Animator(c);
  c.stride = strideSpeed(src, 'Walk');
  c.obj.scale.setScalar(1.0);
  c.pos = new THREE.Vector3(-6, 0, -(HW + 1.1));
  c.goal = null; c.wait = 2; c.mode = 'watch';
  c.obj.position.copy(c.pos);
  c.anim.play('Idle', 0, 1);
  scene.add(c.obj);
  c.mixer.update(0); c.obj.updateMatrixWorld(true);
  addBambooStick(c);
  game.chacha = c;
}
// a bamboo walking stick, gripped in the hand that hangs out to the side (the other one rests on his hip)
function addBambooStick(c) {
  const root = new THREE.Vector3(); c.obj.getWorldPosition(root);
  const hands = Object.entries(c.bones).filter(([n]) => /^hand\.?[LR]$/i.test(n)).map(([, b]) => {
    const w = new THREE.Vector3(); b.getWorldPosition(w); return { b, w };
  });
  if (!hands.length) return;
  const pole = new THREE.Vector3(); c.obj.getWorldDirection(pole);   // forward
  // the stick hand is held out in front; the other rests back on his hip
  const fz = (x) => c.obj.worldToLocal(x.clone()).z;
  const h = hands.sort((a, b) => fz(b.w) - fz(a.w))[0];
  const grip = h.w.clone().addScaledVector(pole, 0.01);
  const top = 0.24, len = grip.y - root.y + top;
  const stick = new THREE.Group();
  const cane = new THREE.MeshLambertMaterial({ color: 0xc9a25a }), knot = new THREE.MeshLambertMaterial({ color: 0x8a6a32 });
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.017, 0.02, len, 8), cane);
  shaft.castShadow = true; stick.add(shaft);
  for (let y = -len / 2 + 0.18; y < len / 2 - 0.02; y += 0.27) {   // the nodes of the bamboo
    const k = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.018, 8), knot);
    k.position.y = y; stick.add(k);
  }
  const cap = new THREE.Mesh(new THREE.CircleGeometry(0.017, 8), knot);   // cut end on top
  cap.rotation.x = -Math.PI / 2; cap.position.y = len / 2; stick.add(cap);
  stick.position.set(grip.x, grip.y + top - len / 2, grip.z);
  stick.rotation.z = 0.04;   // a slight lean, like in the picture
  scene.add(stick);
  h.b.attach(stick);   // from now on it follows the hand (walk bob, cheering)
  c.stick = stick;
}
function updateChacha(dt) {
  const c = game.chacha; if (!c) return;
  const b = game.ball, lane = -(HW + 1.1);
  if (c.react > 0) { c.react -= dt; if (c.react <= 0) { c.mode = 'watch'; c.wait = 1 + Math.random() * 2; c.anim.play('Idle', 0.4, 1); } }
  else if (c.mode === 'watch') {
    c.wait -= dt;
    const want = Math.atan2(b.pos.x - c.pos.x, b.pos.z - c.pos.z);   // keeps an eye on the ball
    c.obj.rotation.y = angleLerp(c.obj.rotation.y, want, Math.min(1, dt * 3));
    if (c.wait <= 0) {   // stroll to a new spot, roughly following the play
      const tx = clamp(b.pos.x * 0.6 + (Math.random() - 0.5) * 14, -HL + 2, HL - 2);
      c.goal = new THREE.Vector3(tx, 0, lane + (Math.random() - 0.5) * 0.6);
      c.mode = 'walk'; c.anim.play('Walk', 0.3, 0.8 / Math.max(0.5, c.stride));
    }
  } else if (c.mode === 'walk') {
    const d = c.goal.clone().sub(c.pos); d.y = 0;
    const L = d.length();
    if (L < 0.15) { c.mode = 'watch'; c.wait = 3 + Math.random() * 5; c.anim.play('Idle', 0.4, 1); }
    else {
      c.pos.addScaledVector(d.normalize(), Math.min(L, 0.8 * dt));
      c.obj.rotation.y = angleLerp(c.obj.rotation.y, Math.atan2(d.x, d.z), Math.min(1, dt * 5));
    }
  }
  c.obj.position.copy(c.pos);
  c.mixer.update(dt);
}
function crowdReact(kind, team) {
  const c = game.chacha;
  if (c && (kind === 'goal' || Math.random() < 0.7)) {
    c.react = kind === 'goal' ? 4 : 2; c.mode = 'react';
    c.anim.play(kind === 'goal' ? 'Celebrate' : pick(['Clap', 'Wave']), 0.25, 1);
    c.obj.rotation.y = Math.atan2(b0().pos.x - c.pos.x, b0().pos.z - c.pos.z);
  }
  for (const f of game.fans) {
    if (f.rider || f.vendor) continue;
    let a = null;
    if (kind === 'goal') a = f.team === team ? (f.seated ? 'SitCheer' : 'Celebrate') : (f.seated ? 'Sit' : 'Sad');
    else if (kind === 'chance') a = f.seated ? 'SitCheer' : Math.random() < 0.6 ? 'Clap' : 'Wave';
    if (!a) continue;
    f.react = kind === 'goal' ? 4 + Math.random() : 1.6 + Math.random();
    f.anim.play(a, 0.25, f.ts);
  }
}
function updateCrowd(dt) {
  updateChacha(dt);
  for (const f of game.fans) {
    if (f.react > 0) { f.react -= dt; if (f.react <= 0) f.anim.play(f.base, 0.4, f.ts); }
    else if (!f.rider && !f.vendor && Math.random() < dt * 0.02) { f.react = 2 + Math.random() * 2; f.anim.play(f.seated ? 'SitCheer' : pick(['Clap', 'Wave', 'Idle']), 0.4, f.ts); }
    f.mixer.update(dt);
  }
}

// ---------------------------------------------------------------- flow
function showMenu() {
  cleanupMode(); setControllers('solo'); panel('main');
  game.state = 'menu';
  ui.menu.classList.add('show');
  ui.end.classList.remove('show');
  ui.letterbox.classList.remove('show');
  document.body.classList.add('cine');
  resetPositions(0);
}
document.querySelectorAll('[data-diff]').forEach((b) => b.addEventListener('click', () => startMatch(b.dataset.diff, game.wantKaka ? 'kaka' : 'match')));
$('again').addEventListener('click', () => restartCurrent());
$('tomenu').addEventListener('click', showMenu);
// two squads: the boys (default) and the village uncles; only one is in the scene at a time
const rosters = { normal: null, kaka: null };
let kakaLoading = null;
async function loadKaka() {
  if (rosters.kaka) return rosters.kaka;
  if (!kakaLoading) kakaLoading = (async () => {
    flash('কাকারা মাঠে আসছেন…', 3);
    const srcs = {};
    await Promise.all(KAKA_MODELS.map((n) => loadModel(n).then((g) => (srcs[n] = g))));
    const list = [];
    KAKA_ROSTER.forEach((l, team) => l.forEach(([m, role, skin], i) => list.push(new Player(srcs[m], team, role, skin, team * 4 + i, true))));
    for (const p of list) { scene.remove(p.obj); scene.remove(p.ring); }
    rosters.kaka = list;
    return list;
  })();
  return kakaLoading;
}
function useRoster(kind) {
  const next = rosters[kind];
  if (!next || game.players === next) return;
  for (const p of game.players) { scene.remove(p.obj); scene.remove(p.ring); }
  for (const p of next) { scene.add(p.obj); scene.add(p.ring); }
  game.players = next;
  game.human = null; game.ball.owner = null;
}
function startMatch(d, mode = 'match') {
  useRoster(mode === 'kaka' ? 'kaka' : 'normal');
  cleanupMode(); game.mode = mode; setControllers(mode);
  if (mode === 'versus') document.body.classList.add('mode-versus');
  renderHint();
  game.diffKey = d; game.diff = DIFF[d];
  game.score = [0, 0]; game.time = MATCH_TIME; game.stats = {}; game.shotLog = [];
  ui.menu.classList.remove('show'); ui.end.classList.remove('show');
  document.body.classList.remove('cine');
  updateScore();
  kickoff(Math.random() < 0.5 ? 0 : 1);
}
function resetPositions(team) {
  for (const p of game.players) {
    p.pos.copy(p.home);
    if (p.role !== 'gk' && p.team !== team) p.pos.x -= p.attack * 1.5;
    p.prev.copy(p.pos);
    p.vel.set(0, 0, 0); p.heading = p.prevHeading = p.team === 0 ? Math.PI / 2 : -Math.PI / 2;
    p.lock = 0; p.stun = 0; p.pending = null; p.cool = 0; p.slide = null; p.dive = null; p.runTo = null; p.poke = null; p.stamina = 1; p.downT = 0; p.air = 0; p.pitch = 0;
    p.celebrate = null; p.celebrateAnim = null; p.sprinting = false; p.air = 0;
    p.mixer.stopAllAction(); p.anim.cur = null;
    p.anim.play(p.role === 'gk' ? 'KeeperReady' : 'Idle', 0);
  }
  const b = game.ball;
  if (b) { b.pos.set(0, BALL_R, 0); b.prev.copy(b.pos); b.vel.set(0, 0, 0); b.owner = null; b.intended = null; }
  const taker = game.players.find((p) => p.team === team && p.role === 'fwd');
  if (taker) { taker.pos.set(-taker.attack * 0.45, 0, 0); taker.prev.copy(taker.pos); }
}
function kickoff(team) {
  game.kickTeam = team;
  resetPositions(team);
  game.state = 'kickoff'; game.timer = 1.4; game.timeScale = 1; game.rec = [];
  ui.letterbox.classList.remove('show');
  document.body.classList.remove('cine');
  const taker = game.players.find((p) => p.team === team && p.role === 'fwd');
  game.ball.owner = taker;
  for (const c of controllers) setHuman(team === c.team ? taker : game.players.find((p) => p.team === c.team && p.role === 'fwd'));
  flash('খেলা শুরু!', 1.2);
  sfx.whistle();
}
function updateScore() { ui.score[0].textContent = bn(game.score[0]); ui.score[1].textContent = bn(game.score[1]); }
function goal(team) {
  const b = game.ball;
  game.score[team]++;
  updateScore();
  game.state = 'goal'; game.timer = isModeLite() ? 1.3 : 2.3; game.goalSide = team === 0 ? 1 : -1; game.goalTeam = team;
  game.timeScale = 0.04; game.goalT = 0; game.goalCut = true;
  speedLines.start(game.ball.mesh.position);
  ui.skip.classList.add('show');
  game.scorer = b.last && b.last.team === team ? b.last : game.players.find((p) => p.team === team && p.role === 'fwd');
  game.ownGoal = !!(b.last && b.last.team !== team);
  game.repStart = game.rec.length;
  game.shake = 0.35;
  if (isModeLite()) modeGoal(team);
  ui.banner.innerHTML = isModeLite() ? '<div class="g">গোওওল!</div>' : `<div class="g">গোওওল!</div><div class="t"><span style="background:${TEAMS[0].css}">${TEAMS[0].name}</span> ${bn(game.score[0])} - ${bn(game.score[1])} <span style="background:${TEAMS[1].css}">${TEAMS[1].name}</span></div>`;
  ui.banner.classList.remove('show'); void ui.banner.offsetWidth; ui.banner.classList.add('show');
  sfx.goal();
  crowdReact('goal', team);
  goalShouts(team);
  const s = game.goalSide;
  fx.sparks(b.pos.clone(), 40);
  fx.confetti(new THREE.Vector3(s * (HL + 3.5), 2, 0), 90, 6);
  fx.confetti(new THREE.Vector3(s * (HL - 4), 2.5, -HW - 2.5), 70, 6);
  marker.visible = humanRing.visible = passRing.visible = dirArrow.visible = false;
  game.charging = false; game.passHold = null;
}
function goalShouts(team) {
  const scorer = game.scorer;
  const mates = game.players.filter((p) => p.team === team && !p.benched && p !== scorer);
  const foes = game.players.filter((p) => p.team !== team && !p.benched && p.role !== 'gk');
  const yell = mates.length ? pick(mates) : scorer;
  if (yell) setTimeout(() => { sfx.vbusy = 0; shout(yell, pick(['goal1', 'goal2', 'goal1', 'goal2', 'ash']), 'pass'); }, 250);
  const curse = foes.length ? pick(foes) : null;
  if (curse) setTimeout(() => { if (['goal', 'celebrate', 'replay'].includes(game.state)) { sfx.vbusy = 0; shout(curse, pick(['keeper', 'keeper', 'miss']), 'pass'); } }, 2100);
}
function skipGoal() {   // jump the whole goal sequence (slow-mo, celebration, replay)
  if (!['goal', 'celebrate', 'replay'].includes(game.state)) return;
  if (game.state === 'replay') { endReplay(); return; }
  game.timeScale = 1; game.replay = null;
  for (const p of game.players) p.celebrate = null;
  nextAfterGoal();
}
ui.skip.addEventListener('pointerdown', (e) => { e.stopPropagation(); skipGoal(); });
function startCelebration() {
  game.state = 'celebrate'; game.timer = 3.0; game.timeScale = 1;
  const s = game.goalSide, team = game.goalTeam, scorer = game.scorer;
  game.celebSpot = new THREE.Vector3(s * (HL - 4), 0, -HW + 2);
  for (const p of game.players) {
    p.pending = null; p.slide = null; p.dive = null; p.lock = 0; p.stun = 0; p.downT = 0; p.air = 0; p.pitch = 0;
    if (p.team === team) p.celebrate = p === scorer ? 'scorer' : 'mate';
    else p.celebrate = 'sad';
  }
  game.ball.owner = null;
  game.ball.vel.multiplyScalar(0.3);
}
function startReplay() {
  const all = game.rec;
  const end = all.length;
  const start = Math.max(0, game.repStart - Math.round(3.0 / STEP));
  if (end - start < 30) { nextAfterGoal(); return; }
  game.state = 'replay';
  game.replay = { frames: all.slice(start, end), t: 0, speed: 0.6 };
  ui.letterbox.classList.add('show');
  document.body.classList.add('cine');
  for (const p of game.players) p.repAnim = null;
}
function endReplay() {
  ui.skip.classList.remove('show');
  ui.letterbox.classList.remove('show');
  for (const p of game.players) { p.mixer.stopAllAction(); p.anim.cur = null; }
  game.replay = null;
  nextAfterGoal();
}
function nextAfterGoal() {
  if (isModeLite()) { modeAfterGoal(); return; }
  ui.letterbox.classList.remove('show'); document.body.classList.remove('cine');
  ui.skip.classList.remove('show'); speedLines.stop();
  if (game.score[game.goalTeam] >= WIN_GOALS) endMatch();
  else kickoff(1 - game.goalTeam);
}
function endMatch() {
  game.state = 'end';
  const [a, b] = game.score;
  $('endtitle').textContent = a === b ? 'ড্র হলো!' : `${TEAMS[a > b ? 0 : 1].name} জিতেছে!`;
  $('endscore').innerHTML = `<span style="background:${TEAMS[0].css}">${TEAMS[0].name}</span> ${bn(a)} - ${bn(b)} <span style="background:${TEAMS[1].css}">${TEAMS[1].name}</span>`;
  ui.end.classList.add('show');
  document.body.classList.add('cine');
  sfx.whistle(true);
  if (a !== b) crowdReact('goal', a > b ? 0 : 1);
}

// ---------------------------------------------------------------- helpers
const flat = (v) => new THREE.Vector3(v.x, 0, v.z);
const teammates = (p) => game.players.filter((q) => q.team === p.team && q !== p);
const opponents = (p) => game.players.filter((q) => q.team !== p.team);
const goalCenter = (attack) => new THREE.Vector3(attack * HL, 0, 0);
function nearestOpp(p) { let best = null, d = 1e9; for (const q of opponents(p)) { const dd = q.pos.distanceTo(p.pos); if (dd < d) { d = dd; best = q; } } return [best, d]; }
function setHuman(p) {
  if (!p || p.role === 'gk') return;
  if (game.drill && game.drill.lockHuman && game.human && p.team === game.drill.team) return;
  const c = controllers.find((k) => k.team === p.team); if (!c) return;
  if (c === activeCtl) game.human = p; else c.human = p;
}
const openness = (p) => nearestOpp(p)[1];
const keeperOf = (team) => game.players.find((q) => q.team === team && q.role === 'gk');
function laneClear(from, to, team) {
  const d = flat(to).sub(flat(from)); const L = d.length(); d.normalize();
  for (const q of game.players) {
    if (q.team === team) continue;
    const v = flat(q.pos).sub(flat(from)); const t = v.dot(d);
    if (t > 0.5 && t < L - 0.3 && v.clone().sub(d.clone().multiplyScalar(t)).length() < 0.85) return false;
  }
  return true;
}
function angleLerp(a, b, t) { let d = b - a; d = Math.atan2(Math.sin(d), Math.cos(d)); return a + d * t; }

// ---------------------------------------------------------------- kicking
const CONTACT = { Kick: 8 / 18, Pass: 6 / 13, Throw: 9 / 21 };
function queueKick(p, anim, fn, ts = 1.6) {
  if (p.pending) return false;
  const delay = p.actions[anim].getClip().duration * CONTACT[anim] / ts;
  p.pending = { t: delay, fn };
  p.once(anim, delay + 0.16, ts);
  return true;
}
// the point on the rolling ball's path the receiver can reach first (so he steps INTO the pass, not waits)
function meetPoint(p, b) {
  const bv = flat(b.vel), sp = bv.length();
  const pp = flat(p.pos), bp = flat(b.pos);
  if (sp < 1) return bp;
  const d = bv.clone().divideScalar(sp);
  const stop = sp / ROLL_K;
  for (let x = 0; x <= stop; x += 0.4) {
    const pt = bp.clone().addScaledVector(d, x);
    const vx = Math.max(0.3, sp - ROLL_K * x);
    const tBall = Math.log(sp / vx) / ROLL_K;
    const tMe = Math.max(0, pt.distanceTo(pp) - 0.5) / RUN;
    if (tMe <= tBall + 0.05) return pt;
  }
  return bp.addScaledVector(d, stop);
}
function launch(p, vel, kind, extra = {}) {
  const b = game.ball;
  b.owner = null; b.last = p; p.cool = 0.3; b.kickAge = 0;
  b.vel.copy(vel);
  b.intended = extra.to || null;
  b.kind = kind;
  b.spin.set(0, extra.curl || 0, 0);
  game.stats[kind] = (game.stats[kind] || 0) + 1;
  if (kind === 'shot') {
    game.shotLog.push({ team: p.team, from: [+b.pos.x.toFixed(1), +b.pos.z.toFixed(1)], v: vel.length().toFixed(1), res: null });
    if (vel.length() > 19) game.shake = Math.max(game.shake, 0.12);
  }
  // the human follows a pass to its receiver straight away
  if (extra.to && isHumanTeam(p.team) && extra.to.role !== 'gk') setHuman(extra.to);
  if (kind === 'pass' && game.state === 'play' && !(game.drill && game.drill.quiet) && (isHumanTeam(p.team) || Math.random() < 0.35)) {
    const long = vel.length() > 15 || vel.y > 2;
    if (long && Math.random() < 0.6 && shout(p, 'ash', 'pass')) { /* the name carries over the whole pitch */ } else
    bubble(p, p.kaka ? (long ? pick(['ধর বাবা!', 'লম্বা দিলাম!']) : extra.through ? 'দৌড়াও মিয়া!' : pick(['এই নাও!', 'ধরো!', 'পাস!'])) : long ? pick(['লম্বা পাস!', 'নে ধর!']) : extra.through ? 'দৌড়া!' : pick(['পাস!', 'পাস!', 'নে!']), 'pass');
  }
  sfx.kick(Math.min(1, vel.length() / 24));
  fx.dust(b.pos, vel.clone().normalize(), kind === 'shot' ? 9 : 4, 0xcbb58a, kind === 'shot' ? 1.2 : 0.6);
}
// pick the teammate best matching the wanted direction
function pickReceiver(p, dir) {
  const want = dir && dir.lengthSq() ? dir.clone().normalize() : p.forward;
  let best = null, bs = -1e9;
  for (const q of teammates(p)) {
    const v = flat(q.pos).sub(flat(p.pos)); const dist = v.length();
    if (dist < 1) continue;
    const align = v.normalize().dot(want);
    const s = align * 2.6 - dist / 16 + (q.role === 'gk' ? -1.6 : 0) + Math.min(openness(q), 5) * 0.14 + (laneClear(p.pos, q.pos, p.team) ? 0.4 : 0);
    if (s > bs) { bs = s; best = q; }
  }
  return best;
}
const ROLL_K = 1.05;
// where should the ball go so the moving receiver meets it? (iterate travel time a few times)
// where the receiver will BE when the ball arrives: a running teammate gets the ball in front of him, not behind
function passTarget(from, q, kind, power = null) {
  const v = flat(q.vel);
  let tgt = flat(q.pos);
  if (v && v.length() > 0.5) {
    for (let i = 0; i < 4; i++) {
      const dist = flat(tgt).sub(flat(from)).length();
      const v0 = kind === 'lob' ? 0 : groundVel(from, tgt, power).length();
      const T = kind === 'lob' ? clamp(0.55 + dist * 0.045, 0.75, 1.5) : Math.log(v0 / Math.max(0.5, v0 - ROLL_K * dist)) / ROLL_K;
      tgt = flat(q.pos).addScaledVector(v, Math.min(T, 2.2) + 0.15);   // +0.15: a little in front, so he runs onto it
    }
  }
  return tgt;
}
function groundVel(from, to, power = null) {
  const d = flat(to).sub(flat(from)); const dist = d.length(); d.normalize();
  const arrive = 5.5 + Math.min(dist, 20) * 0.12;   // speed left when it reaches the receiver
  let sp = arrive + ROLL_K * dist;
  if (power != null) sp *= 0.9 + power * 0.35;
  return d.multiplyScalar(clamp(sp, 7.5, 24)).setY(0.0);
}
function lobVel(from, to) {
  const d = flat(to).sub(flat(from)); const dist = d.length(); d.normalize();
  const T = clamp(0.55 + dist * 0.045, 0.75, 1.5);
  return d.multiplyScalar(dist / T * 0.82).setY(0.5 * G * T);
}
function doPass(p, kind, dir, power = null) {
  const q = pickReceiver(p, dir);
  if (!q) return false;
  const aimAt = () => {
    const t = passTarget(game.ball.pos, q, kind, power);
    if (kind === 'through') {
      t.add(new THREE.Vector3(q.attack * 4.2, 0, 0)).add(q.vel.clone().multiplyScalar(0.5));
      if (dir && dir.lengthSq()) t.addScaledVector(dir, 1.5);
    }
    t.x = clamp(t.x, -HL + 0.6, HL - 0.6); t.z = clamp(t.z, -HW + 0.6, HW - 0.6);
    return t;
  };
  if (kind === 'through') { q.runTo = aimAt(); q.runT = 2.2; }
  return queueKick(p, kind === 'lob' ? 'Kick' : 'Pass', () => {
    // aim at the moment of the kick, not the button press: the receiver has kept running during the wind-up
    const target = kind === 'through' ? q.runTo || aimAt() : aimAt();
    const v = kind === 'lob' ? lobVel(game.ball.pos, target) : groundVel(game.ball.pos, target, power);
    launch(p, v, 'pass', { to: q, through: kind === 'through' });
  }, kind === 'lob' ? 1.7 : 1.6);
}
// power 0..1: 0.55-0.88 is the sweet zone; above it the ball sails over the bar
function doShoot(p, power, aimZ, aimY = null) {
  const at = p.attack;
  const dist = Math.hypot(at * HL - p.pos.x, p.pos.z);
  const human = isHumanTeam(p.team) && !game.auto;
  const sweet = power >= 0.55 && power <= 0.88;
  let err = (sweet ? 0.12 : 0.12 + Math.min(Math.abs(power - 0.55), Math.abs(power - 0.88)) * 1.8) + dist * 0.022 + (p.sprinting ? 0.15 : 0);
  if (!human) err *= game.diff.err;
  const z = aimZ + rnd(err * 1.6);
  let y = aimY != null ? aimY : 0.3 + power * 0.95;
  if (power > 0.9) y += (power - 0.9) * 16;
  y = clamp(y + rnd(err * 0.8), 0.15, 4);
  const speed = 12 + power * 15;
  return queueKick(p, 'Kick', () => {
    const b = game.ball;
    const target = new THREE.Vector3(at * (HL + 0.3), y, z);
    const d = flat(target).sub(flat(b.pos)); const L = Math.max(0.5, d.length()); d.normalize();
    const T = L / speed;
    const v = d.multiplyScalar(speed);
    v.y = (target.y - b.pos.y) / T + 0.5 * G * T;
    launch(p, v, 'shot', { curl: rnd(1.2) });
  }, 1.75);
}
// standing poke tackle
// Knock a player off his feet: pushed along dir, lifted a little, lies down for a moment. No fouls are given.
function knockDown(o, dir, power, cry = true) {
  if (!o || o.benched || o.air > 0) return;
  o.stun = 0.8 + power * 0.8; o.cool = o.stun; o.lock = 0; o.pending = null; o.slide = null; o.dive = null; o.runTo = null;
  o.vel.set(dir.x, 0, dir.z).normalize().multiplyScalar(2 + power * 5);
  o.air = 0.001; o.airV = 1.2 + power * 3;
  o.once('Stumble', o.stun, 1.1);
  o.downMax = o.downT = o.stun;   // flat on the grass, then straight back up - nobody gets injured
  fx.dust(o.pos, dir, 8, 0xcbb58a, 1);
  game.shake = Math.max(game.shake, 0.06 + power * 0.1);
  if (cry) { const c = pick(['uf', 'mago', 'ah']); sfx.vbusy = 0; if (!shout(o, c, 'pass')) bubble(o, LINES[c], 'pass'); }
}
function pokeTackle(p) {
  if (p.tackleCool > 0 || p.lock > 0) return;
  p.tackleCool = 0.85;
  p.once('Tackle', 0.42, 1.7);
  p.poke = { t: 0.13 };
  sfx.tackle();
}
function resolvePoke(p) {
  const b = game.ball, o = b.owner;
  const reachPt = flat(p.pos).addScaledVector(p.forward, 0.55);
  const human = isHumanTeam(p.team) && !game.auto;
  if (o && o.team !== p.team && o.role !== 'gk' && flat(o.pos).distanceTo(reachPt) < 1.05) {
    let chance = human ? 0.7 : game.diff.tackle + 0.2;
    if (o.sprinting) chance -= 0.1;
    if (o.dodgeT > 0) chance -= 0.45;   // a well-timed cut beats the tackle
    if (Math.random() < chance) {
      game.stats.tackle = (game.stats.tackle || 0) + 1;
      b.owner = null; b.last = p;
      knockDown(o, flat(o.pos).sub(flat(p.pos)), 0.35);
      b.vel.copy(flat(p.pos).sub(flat(b.pos)).normalize().multiplyScalar(1.5).addScaledVector(p.forward, 1.2)).setY(0.6);
      p.cool = 0;
      if (human) flash('কেড়ে নিলাম!', 0.8); else if (o === game.human) flash('বল কেড়ে নিল!', 0.8);
      fx.dust(o.pos, p.forward, 6);
      return;
    }
  }
  const victim = game.players.find((q) => q.team !== p.team && q !== b.owner && !q.benched && q.role !== 'gk' && flat(q.pos).distanceTo(reachPt) < 0.8);
  if (victim) knockDown(victim, flat(victim.pos).sub(flat(p.pos)), 0.3);
  if (!b.owner && b.pos.distanceTo(reachPt.setY(BALL_R)) < 0.9 && b.pos.y < 0.6) { b.vel.addScaledVector(p.forward, 3); b.last = p; }
}
function slideTackle(p, dir) {
  if (p.tackleCool > 0 || p.lock > 0 || p.slide) return;
  const d = dir && dir.lengthSq() ? dir.clone().normalize() : p.forward;
  p.heading = Math.atan2(d.x, d.z);
  p.tackleCool = 1.5;
  p.slide = { t: 0, dir: d, hit: false };
  p.once('Slide', 0.95, 1.25);
  sfx.slide();
  fx.turf(p.pos, d, 8);
}
function updateSlide(p, dt) {
  const s = p.slide;
  s.t += dt;
  const sp = s.t < 0.5 ? lerp(8.2, 2.5, s.t / 0.5) : Math.max(0, 2.5 - (s.t - 0.5) * 8);
  p.vel.copy(s.dir).multiplyScalar(sp);
  if (s.t < 0.5 && Math.random() < 0.5) fx.dust(p.pos, s.dir, 1, 0xa88a5a, 0.6);
  const b = game.ball, foot = flat(p.pos).addScaledVector(s.dir, 0.65);
  if (!s.hit && s.t < 0.55) {
    const o = b.owner;
    if (o && o.team !== p.team && o.role !== 'gk' && flat(o.pos).distanceTo(foot) < 0.85) {
      s.hit = true;
      const clean = o.dodgeT > 0 ? Math.random() < 0.3 : Math.random() < 0.85;
      if (clean) {
        b.owner = null; b.last = p;
        knockDown(o, s.dir, 0.8);
        b.vel.copy(s.dir).multiplyScalar(5.5).add(new THREE.Vector3(rnd(2.5), 0.9, rnd(2.5)));
        game.stats.slide = (game.stats.slide || 0) + 1;
        sfx.tackle(); fx.turf(o.pos, s.dir, 10); game.shake = Math.max(game.shake, 0.1);
        flash(p.team === game.humanTeam ? 'দারুণ স্লাইড!' : 'স্লাইড ট্যাকল!', 0.8);
      }
    } else if (!o && b.pos.y < 0.5 && flat(b.pos).distanceTo(foot) < 0.75) {
      s.hit = true; b.last = p;
      b.vel.copy(s.dir).multiplyScalar(5).setY(0.6);
    }
  }
  if (s.t < 0.55) for (const q of game.players) {
    if (q.team === p.team || q === b.owner || q.benched || q.air > 0 || q.stun > 0) continue;
    if (flat(q.pos).distanceTo(foot) < 0.7) { knockDown(q, s.dir, 0.65); sfx.tackle(); flash('পা কেটে ফেলে দিল!', 0.7); }
  }
  if (s.t > 0.95) p.slide = null;
}
function dodge(p, dir) {
  if (p.dodgeCool > 0 || p.stamina < 0.12 || p.lock > 0) return;
  const f = p.forward;
  let side = dir && dir.lengthSq() ? dir.clone().normalize() : new THREE.Vector3(-f.z, 0, f.x);
  if (Math.abs(side.dot(f)) > 0.8) side = new THREE.Vector3(-f.z, 0, f.x).multiplyScalar(Math.random() < 0.5 ? 1 : -1);
  p.vel.copy(side).multiplyScalar(6.8);
  p.dodgeT = 0.32; p.dodgeCool = 0.9; p.stamina -= 0.12;
  fx.dust(p.pos, side, 4);
}

// ---------------------------------------------------------------- AI
function aiOutfield(p, dt, hasBall, teamHasBall) {
  const b = game.ball, D = game.diff;
  const target = new THREE.Vector3();
  let speed = RUN * D.speed;
  const bp = flat(b.pos);
  p.sprintAI -= dt;
  if (hasBall) {
    p.think -= dt;
    const goalC = goalCenter(p.attack);
    const toGoal = goalC.clone().sub(p.pos);
    const gd = toGoal.length();
    const [opp, od] = nearestOpp(p);
    if (p.think <= 0 && !p.pending) {
      p.think = D.react * 0.6 + Math.random() * 0.25;
      const keeper = keeperOf(1 - p.team);
      if (gd < D.shootDist && Math.abs(p.pos.z) < 9) {
        const aimZ = (keeper.pos.z > 0 ? -1 : 1) * GW * (0.5 + Math.random() * 0.3);
        doShoot(p, 0.58 + Math.random() * 0.3, aimZ);
        return { target: p.pos.clone(), speed: 0 };
      }
      if (od < 2.6 || Math.random() < D.pass * 0.25) {
        const mates = teammates(p).filter((q) => q.role !== 'gk' && laneClear(p.pos, q.pos, p.team));
        const score = (q) => (q.pos.x - p.pos.x) * p.attack * 0.5 + Math.min(openness(q), 6);
        mates.sort((a, c) => score(c) - score(a));
        if (mates.length && Math.random() < D.pass + (od < 1.6 ? 0.3 : 0)) {
          const q = mates[0];
          const dirv = flat(q.pos).sub(flat(p.pos)).normalize();
          const ahead = (q.pos.x - p.pos.x) * p.attack;
          doPass(p, ahead > 3 && Math.random() < 0.45 ? 'through' : !laneClear(p.pos, q.pos, p.team) ? 'lob' : 'ground', dirv);
          return { target: p.pos.clone(), speed: 0 };
        }
      }
      if (opp && od < 1.4 && Math.random() < 0.3) dodge(p, null);
      if (od > 1.5 && Math.random() < 0.35 && p.stamina > 0.4) p.sprintAI = 0.8;
    }
    const dir = toGoal.normalize();
    if (opp && od < 3.5) {
      const away = flat(p.pos).sub(flat(opp.pos)).normalize();
      dir.add(away.multiplyScalar((3.5 - od) * 0.45)).normalize();
    }
    if (Math.abs(p.pos.z) > HW - 1.5) dir.z -= Math.sign(p.pos.z) * 0.6;
    target.copy(p.pos).addScaledVector(dir, 3);
    speed *= 0.92;
  } else if (!b.owner) {
    const chaser = closestTo(p.team, bp, true);
    if (b.intended === p) {
      target.copy(meetPoint(p, b));
    } else if (chaser === p) {
      target.copy(meetPoint(p, b));
      const d = p.pos.distanceTo(bp);
      p.sprintAI = 0.3;
      if (d < 4.5 && d > 1.2 && Math.random() < dt * 2.5 * (game.diff.react < 0.3 ? 1.4 : 1)) { p.dashDir = target.clone().sub(flat(p.pos)).setY(0).normalize(); if ((p.dashCd || 0) <= 0) { p.dashT = 0.28; p.dashCd = 1.6; } }
    } else if (game.players.filter((q) => q.team === p.team && q.role !== 'gk' && !q.benched).sort((a, c) => a.pos.distanceTo(bp) - c.pos.distanceTo(bp))[1] === p && p.pos.distanceTo(bp) < 12) {
      target.copy(bp).lerp(flat(p.pos), 0.35);   // second man: close the space without both crashing in
    } else if (p.runTo && p.runT > 0) target.copy(p.runTo);
    else target.copy(formation(p, teamHasBall));
  } else if (teamHasBall) {
    if (p.runTo && p.runT > 0) { target.copy(p.runTo); p.sprintAI = 0.3; }
    else {
      target.copy(formation(p, true));
      const [opp, od] = nearestOpp(p);
      if (opp && od < 3) target.add(flat(p.pos).sub(flat(opp.pos)).normalize().multiplyScalar(2));
    }
  } else {
    const owner = b.owner;
    const presser = closestTo(p.team, flat(owner.pos), true);
    if (presser === p) {
      const goalSide = goalCenter(-p.attack).sub(owner.pos).normalize().multiplyScalar(0.9);
      target.copy(owner.pos).add(goalSide);
      const d = p.pos.distanceTo(owner.pos);
      if (d > 3) p.sprintAI = 0.3;
      if (d < 1.4 && Math.random() < dt / (D.react + 0.3)) pokeTackle(p);
      else if (d < 2.3 && d > 1.2 && Math.random() < dt * D.slide && owner.vel.length() > 3) slideTackle(p, flat(owner.pos).addScaledVector(owner.vel, 0.25).sub(flat(p.pos)));
    } else {
      target.copy(formation(p, false));
      let mark = null, md = 1e9;
      for (const q of opponents(p)) if (q !== owner && q.role !== 'gk') { const d = q.pos.distanceTo(target); if (d < md) { md = d; mark = q; } }
      if (mark && md < 6) target.lerp(mark.pos.clone().add(goalCenter(-p.attack).sub(mark.pos).normalize().multiplyScalar(1.2)), 0.55);
    }
  }
  return { target, speed };
}
function formation(p, attacking) {
  const b = game.ball;
  const h = p.home.clone();
  h.x += b.pos.x * 0.5 + p.attack * (attacking ? 6 : -1.5);
  h.z += b.pos.z * 0.3;
  h.x = clamp(h.x, -HL + 2, HL - 2);
  h.z = clamp(h.z, -HW + 1.5, HW - 1.5);
  return h;
}
function closestTo(team, pt, excludeHuman) {
  let best = null, d = 1e9;
  for (const q of game.players) {
    if (q.team !== team || q.role === 'gk' || q.stun > 0 || q.slide) continue;
    if (q.benched || (excludeHuman && isControlled(q) && !game.auto)) continue;
    const dd = q.pos.distanceTo(pt);
    if (dd < d) { d = dd; best = q; }
  }
  const hh = excludeHuman && !game.auto ? controllers.map(ctlHuman).find((x) => x && x.team === team) : null;
  if (hh && hh.pos.distanceTo(pt) < d - 0.5) return hh;
  return best;
}
// keeper: stays IN FRONT of the goal line (never behind it), dives at shots, holds then rolls it out
function aiKeeper(p, dt) {
  const b = game.ball, D = game.diff;
  const gx = -p.attack * HL;
  if (b.owner === p) {
    p.hold += dt;
    if (p.hold > 0.25 && p.anim.cur !== 'KeeperHold' && p.lock <= 0) p.anim.play('KeeperHold', 0.2);
    const humanKeeper = isHumanTeam(p.team) && !game.auto;
    const want = humanKeeper && (hit('s') || hit('w') || hit('a')) ? inputDir() : null;
    if ((p.hold > 1.1 || want) && !p.pending) {
      const q = want && want.lengthSq() ? pickReceiver(p, want) : teammates(p).sort((a, c) => openness(c) - openness(a))[0];
      const target = flat(q.pos).addScaledVector(q.vel, 0.4);
      queueKick(p, 'Throw', () => {
        const far = target.distanceTo(p.pos) > 11;
        launch(p, far ? lobVel(game.ball.pos, target) : groundVel(game.ball.pos, target), 'pass', { to: q });
      }, 1.5);
    }
    return { target: new THREE.Vector3(gx + p.attack * 1.0, 0, 0), speed: 1.5 };
  }
  p.hold = 0;
  const toBall = flat(b.pos).sub(new THREE.Vector3(gx, 0, 0));
  const out = Math.min(1.7, 0.6 + toBall.length() * 0.06);
  const target = new THREE.Vector3(gx, 0, 0).addScaledVector(toBall.normalize(), out);
  target.z = clamp(target.z, -GW - 0.2, GW + 0.2);
  target.x = gx + p.attack * Math.max(0.5, Math.abs(target.x - gx));
  // rush out for a loose ball in the box
  if (!b.owner && Math.abs(b.pos.x - gx) < 4.5 && Math.abs(b.pos.z) < 4 && b.vel.length() < 6) {
    const nearest = closestTo(1 - p.team, flat(b.pos), false);
    if (!nearest || nearest.pos.distanceTo(b.pos) > p.pos.distanceTo(b.pos)) target.copy(flat(b.pos));
  }
  if (!b.owner && b.vel.x * p.attack < -4 && p.lock <= 0 && !p.dive) {
    const t = (gx + p.attack * 0.5 - b.pos.x) / b.vel.x;
    if (t > 0 && t < 1.3) {
      const zc = b.pos.z + b.vel.z * t;
      const yc = b.pos.y + b.vel.y * t - 0.5 * G * t * t;
      if (Math.abs(zc) < GW + 0.6 && yc < GH + 0.4) {
        target.z = clamp(zc, -GW, GW);
        const lateral = zc - p.pos.z;
        if (Math.abs(lateral) > 0.7 && t < 0.5 + 0.2 * D.keeper) {
          const charLeft = p.attack > 0 ? lateral < 0 : lateral > 0;
          p.once(charLeft ? 'DiveL' : 'DiveR', 1.0, 1.4);
          p.dive = { vz: clamp(lateral / Math.max(t, 0.25), -6, 6) * D.keeper, t: 0.5 };
        }
      }
    }
  }
  return { target, speed: RUN * 0.75 * D.keeper };
}

// ---------------------------------------------------------------- human control
function humanControl(p, dt) {
  const b = game.ball;
  const dir = inputDir();
  const has = b.owner === p;
  p.sprinting = !!keys[' '] && p.stamina > 0.05 && dir.lengthSq() > 0;
  let sp = (p.sprinting ? SPRINT : RUN) * (has ? 0.94 : 1) * (p.speedK || 1);
  const v = dir.clone().multiplyScalar(sp);
  if (!b.owner && b.intended === p) {   // receiving a pass: go meet the ball
    const m = meetPoint(p, b);
    const t = m.sub(flat(p.pos)); t.y = 0;
    if (dir.lengthSq() < 0.01) {
      if (t.length() > 0.25) v.copy(t.normalize().multiplyScalar(Math.min(RUN, 2 + t.length() * 4)));
    } else if (t.length() < 7) {
      // still holding a direction: bend the run onto the ball's line so it isn't left behind
      const k = 0.6;
      v.lerp(t.normalize().multiplyScalar(v.length()), k);
    }
  }
  if (has && !p.pending) {
    // pass charge: tap = auto power, hold = harder
    for (const [k, kind] of [['s', 'ground'], ['w', 'through'], ['a', 'lob']]) {
      if (hit(k)) game.passHold = { k, kind, t: 0 };
    }
    if (game.passHold) {
      game.passHold.t += dt;
      if (!keys[game.passHold.k] || game.passHold.t > 0.7) {
        const h = game.passHold; game.passHold = null;
        let kind = h.kind;
        if (h.k === 's') {   // one pass button: the game picks ground / through / lob from the situation
          const q = pickReceiver(p, dir);
          if (q) {
            const ahead = (q.pos.x - p.pos.x) * p.attack;
            if (!laneClear(p.pos, q.pos, p.team)) kind = 'lob';
            else if (ahead > 4 && (q.vel.x * p.attack > 1.5 || openness(q) > 5)) kind = 'through';
          }
        }
        const power = kind === 'lob' || h.t < 0.16 ? null : clamp((h.t - 0.16) / 0.5, 0, 1) * 0.6 + 0.4;
        doPass(p, kind, dir, power);
      }
    }
    if (hit('q') || hit('a')) dodge(p, dir);   // with the ball the slide button is a quick sliding cut past the defender
    if (keys.d && !game.passHold) {
      if (!game.charging) {
        game.charging = true; game.charge = 0;
        const k = keeperOf(1 - p.team);
        game.aimZ = clamp((k.pos.z > 0 ? -1 : 1) * GW * 0.6 + (p.pos.z > 0 ? -0.3 : 0.3), -GW + 0.25, GW - 0.25);
      }
      game.charge = Math.min(1, game.charge + dt / 0.95);
      game.aimZ = clamp(game.aimZ + dir.z * dt * 5.5, -GW + 0.2, GW - 0.2);
      v.multiplyScalar(0.3);
    } else if (game.charging) {
      game.charging = false;
      doShoot(p, game.charge, game.aimZ);
    }
  } else {
    game.charging = false; game.passHold = null;
    if (!has) {
      if (keys.s && b.owner && b.owner.team !== p.team) {   // press: run at the carrier, goal-side
        const t = flat(b.owner.pos).addScaledVector(goalCenter(-p.attack).sub(flat(b.owner.pos)).normalize(), 0.8).sub(flat(p.pos));
        if (t.length() > 0.35) v.copy(t.normalize().multiplyScalar(p.sprinting ? SPRINT : RUN));
        else v.set(0, 0, 0);
      }
      if (hit('s')) {
        const near = game.players.filter((q) => q.team === p.team && q.role !== 'gk' && !q.benched && q !== p)
          .sort((a, c) => a.pos.distanceTo(b.pos) - c.pos.distanceTo(b.pos))[0];
        if (near && near.pos.distanceTo(b.pos) < p.pos.distanceTo(b.pos) - 1) { setHuman(near); game.switchCd = 1; }
      }
      if (hit('d')) {
        const carrier = b.owner && b.owner.team !== p.team ? b.owner : null;
        const cd = carrier ? carrier.pos.distanceTo(p.pos) : 99;
        if (cd < 2.0) { if (p.sprinting) slideTackle(p, dir); else pokeTackle(p); }
        else dash(p, dir);   // nobody to tackle close by: burst toward the ball
      }
      if (hit('a')) slideTackle(p, dir);
    }
  }
  if (p.dashT > 0) v.copy(p.dashDir).multiplyScalar(DASH * (p.speedK || 1));
  return v;
}
// dash: a short burst of speed (0.3 s), aimed at where the loose ball / the carrier will be
const DASH = 10.5;
function dash(p, dir) {
  if ((p.dashCd || 0) > 0 || p.stun > 0 || p.slide || p.pending) return false;
  const b = game.ball;
  let t;
  if (!b.owner) t = meetPoint(p, b).sub(flat(p.pos));
  else if (b.owner.team !== p.team) t = flat(b.owner.pos).addScaledVector(flat(b.owner.vel), 0.3).sub(flat(p.pos));
  else t = dir.lengthSq() > 0.01 ? dir.clone() : p.forward;
  t.y = 0;
  if (t.lengthSq() < 0.01) return false;
  if (dir.lengthSq() > 0.01 && t.clone().normalize().dot(dir) < 0.3) t.copy(dir);   // the stick wins if it points elsewhere
  p.dashDir = t.normalize(); p.dashT = 0.3; p.dashCd = 1.1;
  p.vel.copy(p.dashDir).multiplyScalar(DASH * 0.85);
  p.heading = Math.atan2(p.dashDir.x, p.dashDir.z);
  fx.dust(p.pos, p.dashDir.clone().negate(), 8);
  sfx.kick?.(0.15);
  return true;
}

// ---------------------------------------------------------------- simulation step
function updatePlayers(dt) {
  const b = game.ball;
  const teamHas = [b.owner && b.owner.team === 0, b.owner && b.owner.team === 1];
  const play = game.state === 'play';
  if (play && !game.auto) for (const c of controllers) {
    useCtl(c);
    if (!game.human) continue;
    if (b.owner && b.owner.team === game.humanTeam && b.owner.role !== 'gk') setHuman(b.owner);
    else if (!teamHas[game.humanTeam] && !(b.intended && b.intended.team === game.humanTeam)) {
      game.switchCd = (game.switchCd || 0) - dt;
      const c = closestTo(game.humanTeam, flat(b.pos), false);
      if (c && c !== game.human && game.switchCd <= 0 && !game.human.slide && c.pos.distanceTo(b.pos) < game.human.pos.distanceTo(b.pos) - 2.2) { setHuman(c); game.switchCd = 0.7; }
    }
    if (hit('c') && b.owner !== game.human) {
      const list = game.players.filter((q) => q.team === game.humanTeam && q.role !== 'gk' && q !== game.human && !q.benched).sort((a, c) => a.pos.distanceTo(b.pos) - c.pos.distanceTo(b.pos));
      if (list[0]) { setHuman(list[0]); game.switchCd = 1; }
    }
  }
  for (const p of game.players) {
    if (p.benched) continue;
    p.prev.copy(p.pos); p.prevHeading = p.heading;
    p.cool -= dt; p.tackleCool -= dt; p.lock -= dt; p.stun -= dt; p.dodgeCool -= dt; p.runT -= dt;
    p.dashT = (p.dashT || 0) - dt; p.dashCd = (p.dashCd || 0) - dt;
    if (p.dashT > 0 && !p.dashHit && game.state === 'play') {   // shoulder charge: running into someone at full burst drops him
      const q = game.players.find((q) => q.team !== p.team && !q.benched && q.role !== 'gk' && q.air <= 0 && q.stun <= 0 && q.pos.distanceTo(p.pos) < 0.75);
      if (q) {
        p.dashHit = true;
        if (b.owner === q) { b.owner = null; b.last = p; b.vel.copy(p.dashDir).multiplyScalar(3.5).setY(0.5); }
        knockDown(q, p.dashDir || q.pos.clone().sub(p.pos), 0.55); sfx.tackle(); flash('ধাক্কা মেরে ফেলে দিল!', 0.7);
      }
    } else if (!(p.dashT > 0)) p.dashHit = false;
    p.dodgeT = (p.dodgeT || 0) - dt;
    if (p.pending) { p.pending.t -= dt; if (p.pending.t <= 0) { const fn = p.pending.fn; p.pending = null; if (b.owner === p) fn(); } }
    if (p.poke) { p.poke.t -= dt; if (p.poke.t <= 0) { p.poke = null; resolvePoke(p); } }
    let target = null, speed = 0, manual = null;
    p.sprinting = false;
    if (play && p.stun <= 0 && !p.slide) {
      const pc = game.auto ? null : controllers.find((c) => ctlHuman(c) === p);
      if (pc) { useCtl(pc); manual = humanControl(p, dt); }
      else if (p.drillSpot) { target = p.drillSpot; speed = RUN; }
      else if (p.role === 'gk') { const kc = !game.auto && controllers.find((c) => c.team === p.team); if (kc) useCtl(kc); ({ target, speed } = aiKeeper(p, dt)); }
      else ({ target, speed } = aiOutfield(p, dt, b.owner === p, teamHas[p.team]));
      if (!manual && p.sprintAI > 0 && p.stamina > 0.1) p.sprinting = true;
    } else if (game.state === 'celebrate' && p.celebrate) ({ target, speed } = celebrateTarget(p));
    // desired velocity
    const want = new THREE.Vector3();
    if (manual) want.copy(manual);
    else if (target) {
      const d = flat(target).sub(flat(p.pos)); const L = d.length();
      if (L > 0.15) want.copy(d.normalize()).multiplyScalar(Math.min(speed * (p.sprinting ? SPRINT / RUN : 1) * (p.speedK || 1), L * 3));
      if (p.dashT > 0 && p.dashDir) want.copy(p.dashDir).multiplyScalar(DASH * 0.92 * (p.speedK || 1));
    }
    if (p.lock > 0 && !p.dive && !p.slide) want.multiplyScalar(0.2);
    if (p.stun > 0) want.set(0, 0, 0);
    // stamina
    if (p.sprinting) p.stamina = Math.max(0, p.stamina - dt * 0.32); else p.stamina = Math.min(1, p.stamina + dt * 0.16);
    if (p.slide) updateSlide(p, dt);
    else if (p.dive) { p.dive.t -= dt; p.vel.set(0, 0, p.dive.vz); if (p.dive.t <= 0) p.dive = null; }
    else if (p.air > 0) {   // knocked off his feet by the ball: fly, fall, land
      p.airV -= G * dt; p.air += p.airV * dt;
      if (p.air <= 0) { p.air = 0; p.vel.multiplyScalar(0.35); fx.dust(p.pos, p.vel.clone().normalize(), 6, 0xcbb58a, 0.8); }
    }
    else if (p.dodgeT > 0) { /* keep the burst velocity */ }
    else {
      // acceleration-limited steering: quick to start, quick to stop, no ice-skating
      const dv = want.clone().sub(p.vel);
      const accel = want.lengthSq() > p.vel.lengthSq() ? ACC : DEC;
      const turnPenalty = p.vel.lengthSq() > 4 && want.lengthSq() > 1 && p.vel.clone().normalize().dot(want.clone().normalize()) < -0.2 ? 0.65 : 1;
      const maxDv = accel * turnPenalty * dt;
      if (dv.length() > maxDv) dv.setLength(maxDv);
      p.vel.add(dv);
    }
    p.pos.addScaledVector(p.vel, dt);
    // keeper never stands behind his own goal line
    if (p.role === 'gk') {
      const gx = -p.attack * HL;
      if ((p.pos.x - gx) * p.attack < 0.3) p.pos.x = gx + p.attack * 0.3;
    }
    p.pos.x = clamp(p.pos.x, -world.fence.x + 0.4, world.fence.x - 0.4);
    p.pos.z = clamp(p.pos.z, -world.fence.z + 0.4, world.fence.z - 0.4);
    // facing
    const sp = Math.hypot(p.vel.x, p.vel.z);
    let face = null;
    if (sp > 0.35 && !p.dive && !p.slide) face = Math.atan2(p.vel.x, p.vel.z);
    if (p.role === 'gk' && !p.dive && b.owner !== p && play) face = Math.atan2(b.pos.x - p.pos.x, b.pos.z - p.pos.z);
    if (manual && game.charging) face = Math.atan2(p.attack * HL - p.pos.x, game.aimZ - p.pos.z);
    if (face !== null && (p.lock <= 0 || p.dodgeT > 0)) {
      const rate = b.owner === p ? 9 : 12;
      p.heading = angleLerp(p.heading, face, Math.min(1, rate * dt));
    }
    // body lean: into the turn (centripetal) and forward when accelerating
    {
      let dh = p.heading - p.prevHeading; dh = Math.atan2(Math.sin(dh), Math.cos(dh));
      p.turn += (dh / dt - p.turn) * Math.min(1, 8 * dt);
      const fwdAcc = p.vel.length() - (p.lastSp || 0); p.lastSp = p.vel.length();
      const wantPitch = p.slide || p.dive || p.lock > 0 ? 0 : clamp(sp * 0.012 + (fwdAcc / dt) * 0.006, -0.06, 0.16);
      const wantRoll = p.slide || p.dive ? 0 : clamp(-p.turn * sp * 0.022, -0.3, 0.3);
      p.pitch += (wantPitch - p.pitch) * Math.min(1, 6 * dt);
      if (p.downT > 0) {   // knocked over: fall back flat, lie there, spring back up
        p.downT -= dt;
        const el = p.downMax - p.downT, rise = 0.45;
        const k = el < 0.22 ? el / 0.22 : p.downT < rise ? Math.max(0, p.downT / rise) : 1;
        p.pitch = -1.4 * Math.sin(k * Math.PI / 2);
        if (p.downT <= 0) { p.downT = 0; p.pitch = 0; p.stun = Math.min(p.stun, 0); p.cool = Math.min(p.cool, 0); }
      }
      p.roll += (wantRoll - p.roll) * Math.min(1, 7 * dt);
    }
    // animation
    if (p.lock <= 0 && !p.celebrateAnim) {
      if (b.owner === p && p.role === 'gk') { /* KeeperHold handled in AI */ }
      // clip chosen by speed, played exactly as fast as the feet travel (no skating, no stomping)
      else if (sp > 5.6) p.loco('Sprint', clamp(sp / p.stride.Sprint, 0.75, 1.5));
      else if (sp > 2.6) p.loco('Run', clamp(sp / p.stride.Run, 0.7, 1.6));
      else if (sp > 0.3) p.loco('Walk', clamp(sp / p.stride.Walk, 0.5, 1.6));
      else p.anim.play(p.role === 'gk' && play ? 'KeeperReady' : 'Idle', 0.25);
    }
  }
  // separation (sliding/diving players can be run over)
  for (let i = 0; i < game.players.length; i++) for (let j = i + 1; j < game.players.length; j++) {
    const a = game.players[i], c = game.players[j];
    const d = flat(a.pos).sub(flat(c.pos)); const L = d.length();
    if (L < 0.6 && L > 1e-4) { d.multiplyScalar((0.6 - L) / L / 2); a.pos.add(d); c.pos.sub(d); }
  }
}
function celebrateTarget(p) {
  const scorer = game.scorer, spot = game.celebSpot;
  if (p.celebrate === 'scorer') {
    const d = p.pos.distanceTo(spot);
    if (d > 0.8) { setCeleb(p, 'Airplane'); return { target: spot, speed: 5.2 }; }
    setCeleb(p, 'Celebrate'); return { target: p.pos.clone(), speed: 0 };
  }
  if (p.celebrate === 'mate') {
    const tgt = scorer.pos.clone().add(new THREE.Vector3(Math.cos(p.idx * 2.1) * 1.1, 0, Math.sin(p.idx * 2.1) * 1.1));
    if (p.pos.distanceTo(tgt) > 0.7) { p.celebrateAnim = null; return { target: tgt, speed: p.role === 'gk' ? 3 : 5.5 }; }
    setCeleb(p, 'Celebrate'); return { target: p.pos.clone(), speed: 0 };
  }
  setCeleb(p, 'Sad');
  return { target: p.pos.clone(), speed: 0 };
}
function setCeleb(p, name) { p.celebrateAnim = name; if (p.anim.cur !== name) p.anim.play(name, 0.25); }

function updateBall(dt) {
  const b = game.ball;
  b.prev.copy(b.pos);
  b.kickAge = (b.kickAge || 0) + dt;
  if (b.owner) {
    const o = b.owner;
    if (o.role === 'gk') {   // held at the chest, always on the pitch side of the line
      // in the hands, in front of the chest: the ball's whole width stays outside the body
      const t = flat(o.pos).addScaledVector(o.forward, 0.5);
      b.pos.set(t.x, 1.02, t.z);
      b.vel.set(0, 0, 0);
    } else {
      const fw = o.forward;
      const sp = Math.hypot(o.vel.x, o.vel.z);
      o.touch = (o.touch || 0) + dt * (2.2 + sp * 0.45);
      const push = 0.5 - 0.5 * Math.cos(o.touch * Math.PI * 2);   // a touch every stride or two
      const lead = 0.36 + sp * 0.04 + push * Math.min(1, sp / 4) * (o.sprinting ? 0.45 : 0.22);
      const tx = o.pos.x + fw.x * lead, tz = o.pos.z + fw.z * lead;
      const k = Math.min(1, 20 * dt);
      b.pos.x += (tx - b.pos.x) * k; b.pos.z += (tz - b.pos.z) * k; b.pos.y = BALL_R;
      b.vel.set((b.pos.x - b.prev.x) / dt, 0, (b.pos.z - b.prev.z) / dt);
    }
    if (o.stun > 0) b.owner = null;
  } else {
    b.vel.y -= G * dt;
    if (b.spin.y && b.pos.y > BALL_R + 0.05) { const side = new THREE.Vector3(-b.vel.z, 0, b.vel.x).normalize(); b.vel.addScaledVector(side, b.spin.y * dt); }
    b.pos.addScaledVector(b.vel, dt);
    if (b.pos.y < BALL_R) {
      b.pos.y = BALL_R;
      if (b.vel.y < -1.2) { b.vel.y *= -0.5; b.vel.x *= 0.86; b.vel.z *= 0.86; if (b.vel.y > 2) fx.dust(b.pos, null, 2, 0xcbb58a, 0.4); } else b.vel.y = 0;
      b.spin.y *= 0.5;
    }
    if (b.pos.y <= BALL_R + 0.01) { const f = Math.exp(-1.05 * dt); b.vel.x *= f; b.vel.z *= f; }
    else { const f = Math.exp(-0.1 * dt); b.vel.x *= f; b.vel.z *= f; }
    const sl = game.shotLog[game.shotLog.length - 1];
    if (sl && !sl.res && Math.abs(b.pos.x) > HL) sl.res = [+b.pos.y.toFixed(2), +b.pos.z.toFixed(2)];
    goalBox(b);
    collideGoal(b);
    const F = world.fence;
    if (Math.abs(b.pos.x) > F.x) { b.pos.x = Math.sign(b.pos.x) * F.x; b.vel.x *= -0.5; sfx.kick(0.15); }
    if (Math.abs(b.pos.z) > F.z) { b.pos.z = Math.sign(b.pos.z) * F.z; b.vel.z *= -0.5; sfx.kick(0.15); }
    // goal: the WHOLE ball must cross the line between the posts and under the bar
    if (game.state === 'play' && b.inGoal && b.inGoal === Math.sign(b.pos.x) && Math.abs(b.pos.x) > HL + BALL_R) {
      goal(b.pos.x > 0 ? 0 : 1);
      return;
    }
    // near miss: crowd "ooh"
    if (game.state === 'play' && b.kind === 'shot' && Math.abs(b.pos.x) > HL + 0.3 && !b.oohed) {
      b.oohed = true; sfx.ooh(); crowdReact('chance', 0);
      missShout(b.last);
    }
    if (game.state === 'play' && !bodyHit(b)) tryControl(b);
  }
  if (b.owner || b.vel.length() < 3) { b.oohed = false; if (b.kind === 'shot' && b.vel.length() < 3) b.kind = null; }
}
// The goal is a solid box. The ONLY way in is through the mouth: the ball's path must cross the goal line
// between the posts and under the bar. Coming from the side, the back or the roof it bounces off the net.
// (Checked on the swept path prev -> pos so a 30 m/s shot can't tunnel through the thin net.)
function goalBox(b) {
  if (Math.abs(b.pos.x) < HL - 0.5) { b.inGoal = 0; return; }
  for (const side of [-1, 1]) {
    const gx = side * HL, D = FIELD.goalD;
    const pd = (b.prev.x - gx) * side, nd = (b.pos.x - gx) * side;
    const inBox = (d, z, y) => d > 0 && d < D + BALL_R && Math.abs(z) < GW + BALL_R && y < GH + BALL_R;
    const now = inBox(nd, b.pos.z, b.pos.y), was = inBox(pd, b.prev.z, b.prev.y);
    if (b.inGoal === side) {
      if (nd <= 0) b.inGoal = 0;   // rolled back out through the mouth
      continue;
    }
    if (!now) continue;
    if (pd <= 0 && nd > 0) {   // crossing the goal line this step: where?
      const t = pd / (pd - nd);
      const zc = b.prev.z + (b.pos.z - b.prev.z) * t, yc = b.prev.y + (b.pos.y - b.prev.y) * t;
      if (Math.abs(zc) < GW - BALL_R * 0.6 && yc < GH - BALL_R * 0.6) { b.inGoal = side; b.crossZ = zc; b.crossY = yc; continue; }
      // hit the frame from the front
      b.pos.x = gx - side * (BALL_R + 0.02); b.vel.x = -b.vel.x * 0.45;
      if (Math.hypot(b.vel.x, b.vel.z) > 4) { sfx.post(); sfx.ooh(); game.shake = Math.max(game.shake, 0.1); }
      continue;
    }
    if (was && !b.inGoal) {   // already stuck inside illegally (e.g. spawned there): push it out the back
      b.pos.x = gx + side * (D + BALL_R + 0.05); b.vel.x = Math.abs(b.vel.x) * side * 0.3; continue;
    }
    // entering from outside, not through the mouth: bounce off whichever net it came through
    sfx.kick(0.12);
    if (pd >= D + BALL_R) { b.pos.x = gx + side * (D + BALL_R + 0.01); b.vel.x = Math.abs(b.vel.x) * side * 0.35; b.vel.z *= 0.6; }
    else if (Math.abs(b.prev.z) >= GW + BALL_R) {
      const sz = Math.sign(b.prev.z); b.pos.z = sz * (GW + BALL_R + 0.01); b.vel.z = Math.abs(b.vel.z) * sz * 0.35; b.vel.x *= 0.6;
    } else { b.pos.y = GH + BALL_R + 0.01; b.vel.y = Math.abs(b.vel.y) * 0.35; }
    b.pos.y = Math.max(b.pos.y, BALL_R);
    if (world.nets) for (const n of world.nets) if (n.side === side) n.punch(b.pos.z, b.pos.y, 0.3);
  }
}
function collideGoal(b) {
  for (const side of [-1, 1]) {
    const gx = side * HL;
    for (const pz of [-GW, GW]) {   // posts
      const dx = b.pos.x - gx, dz = b.pos.z - pz;
      const d = Math.hypot(dx, dz);
      if (d < BALL_R + 0.07 && b.pos.y < GH + 0.05) {
        const n = new THREE.Vector3(dx, 0, dz).normalize();
        const vn = b.vel.dot(n); if (vn < 0) { b.vel.addScaledVector(n, -1.7 * vn); if (-vn > 4) { sfx.post(); game.shake = Math.max(game.shake, 0.1); sfx.ooh(); } }
        b.pos.x = gx + n.x * (BALL_R + 0.08); b.pos.z = pz + n.z * (BALL_R + 0.08);
      }
    }
    if (Math.abs(b.pos.z) < GW && Math.abs(b.pos.x - gx) < 0.18 && Math.abs(b.pos.y - GH) < BALL_R + 0.06) {   // crossbar
      const up = b.pos.y > GH;
      b.vel.y = up ? Math.abs(b.vel.y) * 0.6 + 1 : -Math.abs(b.vel.y) * 0.6 - 1;
      b.vel.x *= -0.4; sfx.post(); sfx.ooh(); game.shake = Math.max(game.shake, 0.1);
    }
    const inside = b.inGoal === side && (b.pos.x - gx) * side > 0;
    if (inside) {
      const depth = (b.pos.x - gx) * side;
      const backD = FIELD.goalD - BALL_R - 0.02;
      if (depth > backD) {   // soft net: it catches the ball, stretches, and lets it drop
        const pen = depth - backD;
        b.vel.x -= side * pen * 900 * STEP;
        b.vel.x *= 0.93; b.vel.z *= 0.9; if (b.vel.y > 0) b.vel.y *= 0.9;
        if (b.vel.x * side < 0) b.vel.x = side * Math.max(b.vel.x * side * 0.55, -1.6);   // the net gives the ball back softly
        if (pen > 0.7) { b.pos.x = gx + side * (backD + 0.7); if (b.vel.x * side > 0) b.vel.x = 0; }
      }
      if (Math.abs(b.pos.z) > GW - 0.15) { b.pos.z = Math.sign(b.pos.z) * (GW - 0.15); b.vel.z *= -0.2; }
      const roof = GH - depth * 0.4 / FIELD.goalD * GH;
      if (b.pos.y > roof - 0.15) { b.pos.y = roof - 0.15; b.vel.y = -Math.abs(b.vel.y) * 0.2; }
    } else if ((b.pos.x - gx) * side > 0 && (b.pos.x - gx) * side < FIELD.goalD && Math.abs(Math.abs(b.pos.z) - GW) < 0.12 && b.pos.y < GH) {
      b.vel.z *= -0.3; b.pos.z = Math.sign(b.pos.z) * (GW + 0.13);
    }
  }
}
// A hard-struck ball that hits a body: the player is knocked off his feet (keeper too) and the ball
// flies off wide/back - it never carries on through him into the goal. No fouls are ever given.
const BH_N = new THREE.Vector3(), BH_D = new THREE.Vector3(), BH_S = new THREE.Vector3();
function bodyHit(b) {
  const sp = b.vel.length();
  if (b.owner || !(b.kind === 'shot' ? sp > 13 : sp > 19)) return false;
  if (b.pos.y > 1.85) return false;
  const ax = b.prev.x, az = b.prev.z, dx = b.pos.x - ax, dz = b.pos.z - az, L2 = dx * dx + dz * dz || 1e-6;
  for (const p of game.players) {
    if (p.benched || p.air > 0 || p === b.intended) continue;
    if (p === b.last && (b.kickAge || 0) < 0.3) continue;   // the kicker himself, at the moment of the kick
    const gk = p.role === 'gk';
    if (gk && sp < 19) continue;   // ordinary saves: the keeper's hands (tryControl) deal with those
    const t = clamp(((p.pos.x - ax) * dx + (p.pos.z - az) * dz) / L2, 0, 1);
    const cx = ax + dx * t, cz = az + dz * t;
    if (Math.hypot(p.pos.x - cx, p.pos.z - cz) > (gk ? 0.46 : 0.38)) continue;
    // --- hit
    const shooter = b.kind === 'shot' ? b.last : null;
    const power = clamp((sp - 13) / 15, 0, 1);
    BH_D.set(b.vel.x, 0, b.vel.z).normalize();
    p.stun = 0.85 + power * 0.75; p.cool = p.stun; p.lock = 0; p.pending = null; p.slide = null; p.dive = null; p.runTo = null;
    p.vel.copy(BH_D).multiplyScalar(2.5 + power * 4.5);
    p.air = 0.001; p.airV = 1.5 + power * 2.7;
    p.once('Stumble', p.stun, 1.1); p.downMax = p.downT = p.stun;
    // ball: off to the side and back where it came from
    BH_N.set(cx - p.pos.x, 0, cz - p.pos.z);
    if (BH_N.lengthSq() < 1e-4) BH_N.set(-BH_D.z, 0, BH_D.x).multiplyScalar(Math.random() < 0.5 ? 1 : -1);
    BH_N.normalize();
    BH_S.set(-BH_D.z, 0, BH_D.x); if (BH_S.dot(BH_N) < 0) BH_S.negate();
    const out = sp * (0.3 + Math.random() * 0.14);
    b.vel.copy(BH_D).multiplyScalar(-out * 0.45).addScaledVector(BH_S, out * 0.9);
    if (gk) b.vel.x = p.attack * Math.max(2.5, Math.abs(b.vel.x));   // always back out, away from his goal
    b.vel.y = 2 + Math.random() * 2.5;
    b.pos.set(p.pos.x + BH_N.x * 0.5, Math.max(b.pos.y, 0.4), p.pos.z + BH_N.z * 0.5);
    b.prev.copy(b.pos);
    b.kind = null; b.intended = null; b.inGoal = 0; b.last = p; b.kickAge = 0;
    sfx.kick(0.7); sfx.ooh(); game.shake = Math.max(game.shake, 0.12 + power * 0.1);
    fx.dust(p.pos, BH_D, 10, 0xcbb58a, 1.2);
    flash(gk ? 'কিপারের গায়ে লেগে ছিটকে গেল!' : 'গায়ে লেগে ছিটকে গেল!', 0.9);
    { const cry = pick(['uf', 'mago', 'ah']); sfx.vbusy = 0; if (!shout(p, cry, 'pass')) bubble(p, LINES[cry], 'pass'); }
    if (shooter && shooter.team !== p.team) missShout(shooter);
    crowdReact('chance', p.team);
    return true;
  }
  return false;
}
function tryControl(b) {
  const sp = b.vel.length();
  for (const p of game.players) {
    if (p.cool > 0 || p.stun > 0 || p.slide) continue;
    const gk = p.role === 'gk';
    const intended = b.intended === p;
    const reach = gk ? (p.dive ? 1.25 : 0.8) * (isHumanTeam(p.team) ? 0.95 : game.diff.keeper) : intended ? 1.05 : 0.62;
    const d = Math.hypot(b.pos.x - p.pos.x, b.pos.z - p.pos.z);
    const hmax = gk ? 2.3 : intended ? 1.1 : 0.75;
    const inBody = gk && d < 0.5 && b.pos.y < 1.8;   // the keeper's body is solid even when his hands miss
    if ((d < reach || inBody) && b.pos.y < hmax) {
      if (gk) {
        const ownGoalX = -p.attack * HL;
        if (Math.abs(p.pos.x - ownGoalX) > 5.5) continue;
        // KEY FIX: a keeper cannot gather a ball that is already over his line
        if ((b.pos.x - ownGoalX) * p.attack < 0.08) continue;
        if (sp > 8) {
          const skill = isHumanTeam(p.team) && !game.auto ? 0.85 : game.diff.keeper;
          const save = clamp(skill * 0.95 - (sp - 12) * 0.035 - Math.abs(b.pos.z - p.pos.z) * 0.45 - Math.max(0, b.pos.y - 1.3) * 0.4, 0.12, 0.9);
          if (Math.random() > save) {
            // the hands missed, but a ball that hits the keeper's body bounces off it, wide of the goal
            if (d < 0.55 && b.pos.y < 1.8) {
              const zs = Math.sign(b.pos.z - p.pos.z) || (Math.random() < 0.5 ? -1 : 1);
              b.vel.set(p.attack * (Math.abs(b.vel.x) * 0.3 + 2), 2 + Math.random() * 2, zs * (5 + Math.random() * 4));
              b.pos.x = p.pos.x + p.attack * 0.45;
              if (b.kind === 'shot') missShout(b.last);
              b.last = p; p.cool = 0.5; sfx.kick(0.5); flash('গায়ে লেগে বাইরে!', 0.9); crowdReact('chance', p.team);
              return;
            }
            p.cool = 0.6; continue;
          }
        }
        if (sp > 15 && Math.random() < 0.6) {   // parry out, away from goal
          b.vel.x = p.attack * Math.abs(b.vel.x) * 0.35; b.vel.z += rnd(8); b.vel.y = 2.5;
          if (b.kind === 'shot') missShout(b.last);
          b.last = p; p.cool = 0.4; sfx.kick(0.5); flash('দারুণ সেভ!', 0.9); crowdReact('chance', p.team); return;
        }
        game.stats.gkCatch = (game.stats.gkCatch || 0) + 1;
        if (b.kind === 'shot' && sp > 8 && b.last && b.last.team !== p.team) missShout(b.last);
        b.owner = p; b.last = p; b.vel.set(0, 0, 0); b.intended = null; p.hold = 0;
        if (sp > 8) { flash('কিপার ধরে ফেলল!', 0.9); sfx.ooh(); }
        return;
      }
      if (sp > 13 && !intended) {
        p.cool = 0.3;
        if (Math.random() < 0.22) { b.vel.multiplyScalar(-0.3); b.vel.y = 1.5; flash('ব্লক!', 0.6); return; }
        continue;
      }
      if (b.last && b.last.team !== p.team) game.stats.intercept = (game.stats.intercept || 0) + 1;
      if (intended) game.stats.passOK = (game.stats.passOK || 0) + 1;
      b.owner = p; b.last = p; b.intended = null; p.runTo = null; p.touch = 0;
      if (sp > (intended ? 15 : 11)) { b.owner = null; b.vel.multiplyScalar(0.25).setY(0.3); p.cool = 0.12; }   // heavy first touch
      if (isHumanTeam(p.team) && b.owner === p) setHuman(p);
      return;
    }
  }
}


// The run clip is very upright. Real runners lean into the run (more when sprinting) and bank into turns:
// add that on top of the animation, on the spine, after the mixer has posed the body.
const _up = new THREE.Vector3(0, 1, 0), _ax = new THREE.Vector3(), _q = new THREE.Quaternion(), _pq = new THREE.Quaternion();
function bodyLean(p, dt) {
  const spine = p.bones.spine; if (!spine || dt <= 0) return;
  // a clip without spine keys leaves last frame's lean in place: put the un-leaned pose back first
  if (p._spineOut && spine.quaternion.equals(p._spineOut)) spine.quaternion.copy(p._spineIn);
  const sp = Math.hypot(p.vel.x, p.vel.z);
  const busy = p.pending || p.slide || p.dive || p.stun > 0 || p.role === 'gk';
  const fwdT = (busy ? 0 : clamp((sp - 1.5) / (SPRINT - 1.5), 0, 1) * (p.sprinting ? 0.3 : 0.22)) + (p.kaka && !p.dive && !p.slide ? 0.12 : 0);
  const dh = Math.atan2(Math.sin(p.heading - (p.lastHeading ?? p.heading)), Math.cos(p.heading - (p.lastHeading ?? p.heading)));
  p.lastHeading = p.heading;
  const turnT = busy ? 0 : clamp((dh / dt) * sp * -0.012, -0.18, 0.18);
  const k = 1 - Math.exp(-8 * dt);
  p.leanF = lerp(p.leanF || 0, fwdT, k); p.leanS = lerp(p.leanS || 0, turnT, k);
  p._spineIn = (p._spineIn || new THREE.Quaternion()).copy(spine.quaternion);
  if (Math.abs(p.leanF) + Math.abs(p.leanS) < 0.003) { p._spineOut = null; return; }
  spine.parent.getWorldQuaternion(_pq).invert();
  const fw = p.forward;
  _ax.crossVectors(_up, fw).applyQuaternion(_pq).normalize();
  spine.quaternion.premultiply(_q.setFromAxisAngle(_ax, p.leanF));
  _ax.copy(fw).applyQuaternion(_pq).normalize();
  spine.quaternion.premultiply(_q.setFromAxisAngle(_ax, p.leanS));
  p._spineOut = (p._spineOut || new THREE.Quaternion()).copy(spine.quaternion);
}
// ---------------------------------------------------------------- replay recording / playback
function record() {
  const b = game.ball;
  game.rec.push({
    b: [b.pos.x, b.pos.y, b.pos.z], q: b.spinMesh.quaternion.toArray(),
    p: game.players.map((p) => { const c = p.anim.cur; return [p.pos.x, p.pos.z, p.heading, c, c ? p.actions[c].time : 0]; }),
  });
  if (game.rec.length > 480 && game.state === 'play') game.rec.shift();
}
function applyFrame(f) {
  const b = game.ball;
  b.mesh.position.set(f.b[0], f.b[1], f.b[2]); b.spinMesh.quaternion.fromArray(f.q);
  game.players.forEach((p, i) => {
    const [x, z, h, c, t] = f.p[i];
    p.obj.position.set(x, 0, z); p.obj.rotation.y = h;
    if (c && p.repAnim !== c) { p.mixer.stopAllAction(); p.actions[c].reset().setEffectiveWeight(1).play(); p.repAnim = c; }
    if (c) { p.actions[c].time = t; p.mixer.update(0); }
  });
  return b.mesh.position;
}

// ---------------------------------------------------------------- camera
const camPos = new THREE.Vector3(0, 13, 26), camLook = new THREE.Vector3(), focus = new THREE.Vector3();
function updateCamera(dt, t) {
  const b = game.ball;
  let pos, look, k = 3;
  if (game.state === 'menu' || game.state === 'loading') {
    const a = t * 0.06;
    pos = new THREE.Vector3(Math.sin(a) * 27, 7.5 + Math.sin(t * 0.13) * 1.5, Math.cos(a) * 25 + 2);
    look = new THREE.Vector3(0, 1, -2);
  } else if (game.state === 'goal') {
    const s = game.goalSide;
    if (game.goalT < 1.25) {
      // beside the goal, low, a little behind the line: the back net bulges in profile with the ball in it
      const zs = b.pos.z > 0 ? -1 : 1;   // stand on the side away from the ball so the posts don't block it
      pos = new THREE.Vector3(s * (HL - 1.6), 1.35, zs * (GW + 2.6));
      look = new THREE.Vector3(b.pos.x * 0.6 + s * (HL + FIELD.goalD) * 0.4, Math.max(0.6, b.pos.y * 0.8), b.pos.z * 0.7);
      k = 12;
    } else {
      pos = new THREE.Vector3(s * (HL - 5.5), 2.4, b.pos.z * 0.4 + 5.5);
      look = new THREE.Vector3(s * (HL + 0.6), 1.0, b.pos.z * 0.5);
      k = 4;
    }
    if (game.goalCut) { game.goalCut = false; camPos.copy(pos); camLook.copy(look); }
  } else if (game.state === 'celebrate' && game.scorer) {
    const sc = game.scorer.pos;
    pos = new THREE.Vector3(sc.x - game.goalSide * 2.5, 2.1, sc.z + 4.6);
    look = new THREE.Vector3(sc.x, 1.1, sc.z);
    k = 2.6;
  } else if (game.state === 'replay' && game.replay) {
    const rb = game.replay.ballPos || b.pos;
    const s = game.goalSide;
    const late = game.replay.t > 0.55;
    pos = late ? new THREE.Vector3(s * (HL + 3.2), 1.6, rb.z * 0.5 + 2.2) : new THREE.Vector3(rb.x - s * 4.5, 1.9, rb.z + 5.2);
    look = new THREE.Vector3(rb.x, 0.7, rb.z);
    k = late ? 6 : 4;
  } else {
    // broadcast cam: follows the play with look-ahead, leans in near the box
    const o = b.owner;
    const ahead = o ? o.forward.multiplyScalar(1.8).addScaledVector(o.vel, 0.25) : flat(b.vel).multiplyScalar(0.3);
    ahead.x = clamp(ahead.x, -4, 4); ahead.z = clamp(ahead.z, -3, 3);
    const tgt = flat(b.pos).add(ahead);
    focus.lerp(tgt, 1 - Math.exp(-4 * dt));
    const tx = clamp(focus.x, -HL + 4.5, HL - 4.5);
    const tz = clamp(focus.z, -HW + 3, HW - 3);
    const box = clamp((Math.abs(focus.x) - (HL - 10)) / 8, 0, 1);
    const fast = clamp(b.vel.length() / 20, 0, 1);
    // place the camera so the bottom edge of the screen always reaches past the play toward the near
    // touchline: players on the near side never drop out of view, on any screen shape
    const tilt = (25 * Math.PI) / 180, halfV = (camera.fov * Math.PI) / 360;
    const h = 7.2 - box * 0.8 + fast * 0.5;
    const zNeed = Math.min(HW + 1.2, tz + 6);
    const cz = zNeed + h / Math.tan(tilt + halfV);
    pos = new THREE.Vector3(tx, h, cz);
    look = new THREE.Vector3(tx, 0, cz - h / Math.tan(tilt));
    k = 3.4;
  }
  if (window.__camOverride) { pos = window.__camOverride.pos; look = window.__camOverride.look; k = 50; }   // debug view
  const kk = 1 - Math.exp(-k * dt);
  camPos.lerp(pos, kk); camLook.lerp(look, kk);
  camera.position.copy(camPos);
  if (game.shake > 0) {
    game.shake = Math.max(0, game.shake - dt);
    const a = game.shake * 0.6;
    camera.position.x += rnd(a); camera.position.y += rnd(a);
  }
  camera.lookAt(camLook);
}

// ---------------------------------------------------------------- visuals
const v3 = new THREE.Vector3();
function toScreen(p, y) { v3.set(p.x, y, p.z).project(camera); return [(v3.x * 0.5 + 0.5) * innerWidth, (-v3.y * 0.5 + 0.5) * innerHeight, v3.z < 1]; }
function updateVisuals(alpha, dt) {
  const b = game.ball;
  const inPlay = game.state === 'play' || game.state === 'kickoff';
  if (game.state !== 'replay') {
    for (const p of game.players) {
      p.obj.position.lerpVectors(p.prev, p.pos, alpha);
      p.obj.position.y = p.air || 0;
      p.obj.rotation.y = angleLerp(p.prevHeading, p.heading, alpha);
      p.obj.rotation.x = p.pitch; p.obj.rotation.z = p.roll;
    }
    b.mesh.position.lerpVectors(b.prev, b.pos, alpha);
    const sp = Math.hypot(b.vel.x, b.vel.z);
    if (sp > 0.05) b.spinMesh.rotateOnWorldAxis(v3.set(b.vel.z, 0, -b.vel.x).normalize(), (sp * dt * game.timeScale) / BALL_R);
  }
  for (const p of game.players) {
    p.ring.position.set(p.obj.position.x, 0.02, p.obj.position.z);
    p.ring.visible = inPlay && !p.benched && !isControlled(p);
    p.ring.material.opacity = b.owner === p ? 0.85 : 0.38;
  }
  const bm = b.mesh.position;
  {   // squash flat against the back net while it is pressing into it
    const pen = Math.abs(bm.x) > HL ? Math.abs(bm.x) - (HL + FIELD.goalD - BALL_R - 0.02) : -1;
    const k = pen > 0 && Math.abs(bm.z) < GW && bm.y < GH ? Math.min(0.32, pen * 0.9) : 0;
    b.squash = (b.squash || 0) + (k - (b.squash || 0)) * Math.min(1, dt * 30);
    b.mesh.scale.set(1 - b.squash, 1 + b.squash * 0.5, 1 + b.squash * 0.5);
  }
  b.shadow.position.set(bm.x, 0.025, bm.z);
  b.shadow.scale.setScalar(1 + bm.y * 0.5);
  b.shadow.material.opacity = 0.3 / (1 + bm.y);
  // trail on hard, airborne shots
  const bsp = b.vel.length();
  const tr = b.trail;
  if (!b.owner && bsp > 14 && game.state !== 'replay') {
    const len = bsp * 0.05;
    tr.material.opacity = Math.min(0.35, (bsp - 14) * 0.05);
    tr.scale.x = len;
    tr.position.copy(bm).addScaledVector(b.vel, -len / bsp / 2);
    const a0 = bm.clone().project(camera), a1 = bm.clone().add(b.vel).project(camera);
    tr.quaternion.copy(camera.quaternion);
    tr.rotateZ(Math.atan2((a1.y - a0.y), (a1.x - a0.x) * camera.aspect));
  } else tr.material.opacity = 0;
  // human markers
  const h = game.human;
  const show = h && inPlay && !game.auto;
  marker.visible = humanRing.visible = !!show;
  dirArrow.visible = !!show && h.vel.length() > 0.5;
  if (show) {
    const hp = h.obj.position;
    marker.position.set(hp.x, 1.95 + Math.sin(performance.now() / 160) * 0.05, hp.z);
    const tNow = performance.now() / 1000;
    humanRing.position.set(hp.x, 0, hp.z);
    humanRing.rotation.y = h.obj.rotation.y;
    const hasBall = b.owner === h;
    humanRing.setColor(h.stamina < 0.25 ? 0xff8a3a : hasBall ? 0xffe14a : 0xffd84a);
    hrSpin.rotation.z = Math.PI + tNow * (hasBall ? 2.4 : 1.1);
    const pul = 1 + Math.sin(tNow * 7) * (hasBall ? 0.05 : 0.025);
    hrBase.scale.setScalar(pul); hrSpin.scale.setScalar(pul);
    hrChev.visible = h.vel.length() > 0.5 || hasBall;
    hrChev.position.z = 0.92 + Math.sin(tNow * 9) * 0.06;
  }
  if (game.mode === 'versus') drawP2(b, inPlay, dt);
  else { p2.ring.visible = p2.lock.visible = p2.aim.visible = false; ptags[0].style.display = ptags[1].style.display = 'none'; }
  // pass target preview
  const preview = show && b.owner === h && !h.pending && !game.charging ? pickReceiver(h, inputDir()) : null;
  passRing.visible = !!preview;
  if (preview) {
    if (passRing._who !== preview) { passRing._who = preview; passRing._t = 0; }
    passRing._t += dt;
    passRing.position.set(preview.obj.position.x, 0.036, preview.obj.position.z);
    const lk = Math.max(0, 1 - passRing._t * 5);   // snap in from wide when the target changes
    const s = 1 + lk * 0.7 + Math.sin(performance.now() / 140) * 0.05; passRing.scale.set(s, s, s);
    passRing.rotation.z = Math.PI + performance.now() / 900 + lk * 1.5;
  }
  // shot aim reticle + power bar
  aimMark.visible = !!game.charging && !!show;
  ui.power.style.display = aimMark.visible ? 'block' : 'none';
  if (aimMark.visible) {
    let y = 0.3 + game.charge * 0.95; if (game.charge > 0.9) y += (game.charge - 0.9) * 16;
    aimMark.position.set(h.attack * (HL + 0.05), Math.min(y, 3), game.aimZ);
    aimMark.rotation.y = Math.PI / 2;
    aimMark.material.color.set(game.charge > 0.88 ? 0xff4a3a : game.charge >= 0.55 ? 0x6fe04a : 0xffd84a);
    const [sx, sy] = toScreen(h.obj.position, 2.3);
    ui.power.style.left = sx - 36 + 'px'; ui.power.style.top = sy + 'px';
    ui.power.firstElementChild.style.width = game.charge * 100 + '%';
    ui.power.classList.toggle('over', game.charge > 0.88);
  }
  // stamina bar
  const stShow = show && h.stamina < 0.98;
  ui.stam.style.display = stShow ? 'block' : 'none';
  if (stShow) {
    const [sx, sy] = toScreen(h.obj.position, -0.05);
    ui.stam.style.left = sx - 23 + 'px'; ui.stam.style.top = sy + 6 + 'px';
    ui.stam.firstElementChild.style.width = h.stamina * 100 + '%';
    ui.stam.classList.toggle('low', h.stamina < 0.25);
  }
  // "পাস দে!" bubbles
  game.bubbleCd -= dt;
  if (game.state === 'play' && h && b.owner === h && game.bubbleCd <= 0 && !game.auto && !game.drill) {
    const cand = teammates(h).filter((q) => q.role !== 'gk' && openness(q) > 3.5 && (q.pos.x - h.pos.x) * h.attack > -1);
    if (cand.length) {
      const q = cand[(Math.random() * cand.length) | 0];
      const onLeft = -(q.pos.z - h.pos.z) * h.attack > 4;   // left of the attack direction
      const line = onLeft && Math.random() < 0.6 ? 'left' : pick(['pass1', 'here', 'pass2']);
      if (!shout(q, line)) bubble(q, q.kaka ? pick(['এদিকে দাও!', 'আমারে দাও!', 'আস্তে বাবা!', 'হায় আল্লাহ!']) : pick(['পাস দে!', 'এদিকে!', 'আমি ফাঁকা!']));
      game.bubbleCd = 2.6;
    }
  }
  // a defender closing down the human's carrier eggs his mates on
  if (game.state === 'play' && h && b.owner === h && game.bubbleCd <= 0 && !game.auto && !game.drill) {
    const opp = game.players.filter((q) => q.team !== h.team && q.role !== 'gk' && !q.benched && q.pos.distanceTo(h.pos) < 3)[0];
    if (opp && Math.random() < 0.5) { shout(opp, pick(['mar', 'kelbi'])); game.bubbleCd = 3; }
  }
  for (const el of [...ui.bubbles.children]) {
    const q = el._p; el._t -= dt;
    if (el._t <= 0 || (game.state !== 'play' && game.state !== 'kickoff')) { el.remove(); continue; }
    const [x, y, ok] = toScreen(q.obj.position, 2.05);
    el.style.left = x + 'px'; el.style.top = y + 'px'; el.style.opacity = ok ? 1 : 0;
  }
}
function drawP2(b, inPlay, dt) {
  const c2 = controllers[1]; if (!c2) return;
  useCtl(c2);
  const h = game.human, show = !!h && inPlay;
  const tNow = performance.now() / 1000;
  p2.ring.visible = show;
  if (show) {
    const hp = h.obj.position, hasBall = b.owner === h;
    p2.ring.position.set(hp.x, 0, hp.z); p2.ring.rotation.y = h.obj.rotation.y;
    p2Spin.rotation.z = Math.PI + tNow * (hasBall ? 2.4 : 1.1);
    const pul = 1 + Math.sin(tNow * 7) * (hasBall ? 0.05 : 0.025); p2Base.scale.setScalar(pul); p2Spin.scale.setScalar(pul);
    p2Chev.visible = h.vel.length() > 0.5 || hasBall;
  }
  const pv = show && b.owner === h && !h.pending && !game.charging ? pickReceiver(h, inputDir()) : null;
  p2.lock.visible = !!pv;
  if (pv) { p2.lock.position.set(pv.obj.position.x, 0.037, pv.obj.position.z); p2.lock.rotation.z = Math.PI + tNow * 1.1; }
  p2.aim.visible = show && !!game.charging;
  if (p2.aim.visible) {
    let y = 0.3 + game.charge * 0.95; if (game.charge > 0.9) y += (game.charge - 0.9) * 16;
    p2.aim.position.set(h.attack * (HL + 0.05), Math.min(y, 3), game.aimZ); p2.aim.rotation.y = Math.PI / 2;
    p2.aim.material.color.set(game.charge > 0.88 ? 0xff4a3a : game.charge >= 0.55 ? 0x6fe04a : 0xff6fd0);
  }
  useCtl(controllers[0]);
  controllers.forEach((c, i) => {
    const q = ctlHuman(c), el = ptags[i];
    if (!q || !inPlay) { el.style.display = 'none'; return; }
    const [x, y, ok] = toScreen(q.obj.position, 2.25);
    el.style.display = ok ? 'block' : 'none'; el.style.left = x + 'px'; el.style.top = y + 'px';
  });
}
// ---- shouted voice lines: two recorded voices (a: bold, b: young), each player keeps one
const LINES = { pass1: 'এই ব্যাটা, পাস দে!', here: 'এদিকে এদিকে!', pass2: 'বোকাচোকা, পাস দে!', left: 'বাঁ-আ-আন!',
  ash: 'আশরাফুউউল!', kelbi: 'আয় কেলবি!', mar: 'মার ওরে!', miss: 'বোকাচোদা আশরাফুল!',
  uf: 'উফ!', mago: 'মাগো!', ah: 'আহ্!',
  goal1: 'গোওওওল! কইছিলাম না!', goal2: 'জাল ছিঁড়া গেছে রে!', keeper: 'ধুর! কিপার কি ঘুমাইতাছে?' };
sfx.loadVoices(Object.keys(LINES).map((k) => 'a_' + k));
const voiceOf = () => 'a_';   // every line in one voice: Rakib (the b_ Huzaifa takes stay on disk, unused)
const ashraful = (team) => game.players.find((q) => q.team === team && q.role === 'fwd');   // the forward is "আশরাফুল"
function missShout(shooter) {
  if (shooter && shooter.role === 'gk') return;
  if ((game.missCd || 0) > performance.now()) return;
  game.missCd = performance.now() + 2500;
  if (!shooter || game.drill || game.practice && Math.random() < 0.5) return;
  const mates = game.players.filter((q) => q.team === shooter.team && q !== shooter && !q.benched && q.role !== 'gk');
  const q = mates[(Math.random() * mates.length) | 0];
  if (q) setTimeout(() => { if (game.state === 'play') shout(q, 'miss', 'pass'); }, 350);
}
function shout(p, line, kind = 'call') {
  if (!p || p.benched || game.auto) return false;
  const [sx] = toScreen(p.obj.position, 1.8);
  const played = sfx.voice(voiceOf(p) + line, (sx / innerWidth) * 2 - 1, p.team === game.humanTeam ? 1 : 0.8);
  if (played || line === 'miss') bubble(p, LINES[line], kind);
  return played;
}
function bubble(p, text, kind = 'call') {
  for (const el of ui.bubbles.children) if (el._p === p) el._t = 0;   // one bubble per head
  const el = document.createElement('div');
  el.className = 'bubble ' + kind; el.textContent = text; el._p = p; el._t = kind === 'call' ? 1.6 : 1.0;
  el.style.setProperty('--team', TEAMS[p.team].css);
  el.style.setProperty('--tilt', (Math.random() * 8 - 4).toFixed(1) + 'deg');
  ui.bubbles.appendChild(el);
}


// ---------------------------------------------------------------- modes: menu panels, practice, drills, 2-player, key remap
const KEYNAME = { Space: 'Space', ShiftLeft: 'বাঁ Shift', ShiftRight: 'ডান Shift', ControlLeft: 'বাঁ Ctrl', ControlRight: 'ডান Ctrl', AltLeft: 'বাঁ Alt', AltRight: 'ডান Alt',
  ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Enter: 'Enter', Backspace: '⌫', Tab: 'Tab', Comma: ',', Period: '.', Slash: '/', Semicolon: ';',
  Quote: "'", BracketLeft: '[', BracketRight: ']', Minus: '-', Equal: '=', Backslash: '\\', CapsLock: 'Caps' };
const keyLabel = (code) => (code ? KEYNAME[code] || code.replace(/^Key/, '').replace(/^Digit/, '').replace(/^Numpad/, 'Num ') : '—');
const isModeLite = () => game.mode === 'practice' || game.mode === 'drill';
function panel(name) {
  document.querySelectorAll('#menu .panel').forEach((el) => el.classList.toggle('on', el.dataset.panel === name));
  remapCapture = null;
  if (name === 'versus') renderKeyLists();
  if (name === 'keys') renderRemap();
  if (name === 'drills') renderBests();
}
document.querySelectorAll('[data-go]').forEach((b) => b.addEventListener('click', () => { if (b.dataset.go === 'match') game.wantKaka = false; panel(b.dataset.go); }));
document.querySelectorAll('[data-kaka]').forEach((b) => b.addEventListener('click', async () => {
  b.disabled = true; b.querySelector('small').textContent = 'কাকারা লুঙ্গি গুছিয়ে আসছেন…';
  try { await loadKaka(); } finally { b.disabled = false; b.querySelector('small').textContent = 'দাড়িওয়ালা মুরুব্বিরা, লুঙ্গিতে কাছা দিয়ে মাঠে নামলেন'; }
  game.wantKaka = true; panel('match');
}));
document.querySelectorAll('[data-mode]').forEach((b) => b.addEventListener('click', () => startMode(b.dataset.mode)));
document.querySelectorAll('[data-drill]').forEach((b) => b.addEventListener('click', () => startMode('drill', b.dataset.drill)));
function setControllers(mode) {
  activeCtl = null;
  controllers = mode === 'versus' ? [makeCtl(1, 0, 'p1'), makeCtl(2, 1, 'p2')] : [makeCtl(1, 0, 'solo')];
  useCtl(controllers[0]);
}
function restartCurrent() {
  if (game.mode === 'drill') startMode('drill', game.drillKind);
  else if (game.mode === 'practice') startMode('practice');
  else startMatch(game.diffKey, game.mode === 'versus' || game.mode === 'kaka' ? game.mode : 'match');
}
function bench(p) {
  p.benched = true; p.obj.visible = false; p.ring.visible = false;
  p.pos.set(p.home.x, 0, -HW - 30); p.prev.copy(p.pos); p.vel.set(0, 0, 0); p.pending = null; p.drillSpot = null;
}
function cleanupMode() {
  for (const p of game.players) { if (p.benched) { p.benched = false; p.obj.visible = true; } p.drillSpot = null; }
  if (game.drill) for (const o of game.drill.objs) scene.remove(o);
  game.drill = null; game.practice = null;
  document.body.classList.remove('mode-drill', 'mode-practice', 'mode-versus');
}
const humanOf = () => ctlHuman(controllers[0]);
function placeWithBall(p, x, z) {
  const b = game.ball;
  p.pos.set(x, 0, z); p.prev.copy(p.pos); p.vel.set(0, 0, 0); p.heading = p.prevHeading = Math.PI / 2;
  p.stun = 0; p.lock = 0; p.pending = null; p.slide = null;
  b.pos.set(x + 0.45, BALL_R, z); b.prev.copy(b.pos); b.vel.set(0, 0, 0); b.owner = p; b.intended = null; b.kind = null; b.inGoal = 0;
  game.rec = []; game.state = 'play'; game.timeScale = 1;
}
function startMode(mode, kind) {
  if (mode === 'versus') { startMatch('medium', 'versus'); return; }
  useRoster('normal');
  cleanupMode(); game.mode = mode; setControllers('solo'); renderHint();
  game.diffKey = 'medium'; game.diff = DIFF.medium;
  game.score = [0, 0]; game.stats = {}; game.shotLog = []; game.time = Infinity;
  ui.menu.classList.remove('show'); ui.end.classList.remove('show'); ui.letterbox.classList.remove('show');
  document.body.classList.remove('cine');
  document.body.classList.add(mode === 'drill' ? 'mode-drill' : 'mode-practice');
  resetPositions(0);
  const fwd = game.players.find((p) => p.team === 0 && p.role === 'fwd');
  game.human = fwd;
  if (mode === 'practice') {
    for (const p of game.players) if (p.team === 1 && p.role !== 'gk') bench(p);
    game.practice = { goals: 0 };
    placeWithBall(fwd, 2, 0);
    flash('যত খুশি খেলো!', 1.4);
  } else setupDrill(kind);
  updateDrillHud();
  sfx.whistle();
}

// --- goals and per-step logic for practice / drills
function modeGoal(team) {
  const d = game.drill;
  if (game.practice && team === 0) game.practice.goals++;
  if (d && d.kind === 'shoot' && team === 0) {
    const b = game.ball;
    const tg = d.targets.find((t) => Math.hypot(t.z - (b.crossZ ?? b.pos.z), t.y - (b.crossY ?? b.pos.y)) < 0.55);
    if (tg) { d.score += 3; tg.flash = 1; flash('টায়ারে লেগেছে! +৩', 1.2); } else { d.score += 1; flash('গোল! +১', 0.9); }
    d.shots++;
  }
  updateDrillHud();
}
function modeAfterGoal() {
  game.timeScale = 1; speedLines.stop(); ui.skip.classList.remove('show');
  ui.letterbox.classList.remove('show'); document.body.classList.remove('cine');
  if (game.practice) placeWithBall(humanOf(), 2, 0);
  else if (game.drill) game.drill.spawn();
}
function modeUpdate(dt) {
  const b = game.ball, h = humanOf();
  if (game.practice) {
    const k = b.owner;   // their keeper caught it: give the ball back instead of a throw to nobody
    if (k && k.team === 1 && k.role === 'gk' && k.hold > 0.8) { flash('কিপার ধরে ফেলেছে!', 1); placeWithBall(h, 2, 0); }
    return;
  }
  const d = game.drill; if (!d) return;
  d.step(dt, b, h);
  if (d.kind !== 'dribble') { d.t -= dt; if (d.t <= 0) { d.t = 0; drillEnd(); } }
  updateDrillHud();
}
const DRILL_NAME = { shoot: 'শট অনুশীলন', pass: 'পাস অনুশীলন', dribble: 'ড্রিবল অনুশীলন' };
function updateDrillHud() {
  const d = game.drill;
  if (game.practice) { $('dname').textContent = 'ফ্রি প্র্যাকটিস'; $('dscore').textContent = 'গোল ' + bn(game.practice.goals); $('dinfo').textContent = 'Esc — মেনু'; return; }
  if (!d) return;
  $('dname').textContent = DRILL_NAME[d.kind];
  if (d.kind === 'dribble') {
    $('dscore').textContent = bn((d.t + d.pen).toFixed(1)) + ' সে.';
    $('dinfo').textContent = `খুঁটি ${bn(Math.min(d.next, d.gates.length))}/${bn(d.gates.length)}` + (d.pen ? ` · জরিমানা +${bn(d.pen)}` : '');
  } else {
    $('dscore').textContent = bn(d.score) + ' পয়েন্ট';
    $('dinfo').textContent = '⏱ ' + bn(Math.ceil(d.t));
  }
}
function drillEnd() {
  const d = game.drill; if (!d || game.state === 'end') return;
  game.state = 'end';
  const key = 'best-' + d.kind, old = store.get(key, null);
  let txt, better;
  if (d.kind === 'dribble') {
    const tt = d.finished ? +(d.t + d.pen).toFixed(1) : null;
    better = tt != null && (old == null || tt < old);
    txt = tt == null ? 'সময় শেষ — শেষ খুঁটি পর্যন্ত যাওয়া হয়নি' : `সময়: ${bn(tt.toFixed(1))} সেকেন্ড`;
    if (better) store.set(key, tt);
  } else {
    better = old == null || d.score > old;
    txt = `${bn(d.score)} পয়েন্ট` + (d.kind === 'shoot' ? ` · ${bn(d.shots)}টা গোল` : ` · ${bn(d.passes)}টা ঠিক পাস`);
    if (better) store.set(key, d.score);
  }
  const best = store.get(key, null);
  $('endtitle').textContent = better ? 'নতুন রেকর্ড!' : DRILL_NAME[d.kind] + ' শেষ';
  $('endscore').innerHTML = txt + (best != null && !better ? `<br><small>সেরা: ${bn(d.kind === 'dribble' ? best.toFixed(1) + ' সে.' : best)}</small>` : '');
  ui.end.classList.add('show'); document.body.classList.add('cine');
  sfx.whistle(true);
  if (better) crowdReact('goal', 0);
}
function renderBests() {
  document.querySelectorAll('[data-best]').forEach((el) => {
    const k = el.dataset.best, v = store.get('best-' + k, null);
    el.textContent = v == null ? '' : 'সেরা: ' + bn(k === 'dribble' ? v.toFixed(1) + ' সে.' : v);
  });
}

// --- drill props
const bambooMat = new THREE.MeshToonMaterial({ color: 0xc9a25a, gradientMap: toonGradient(3) });
function pole(x, z, h = 1.6) {
  const g = new THREE.Group();
  const m = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, h, 8), bambooMat); m.position.y = h / 2; m.castShadow = true;
  const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.26), new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide }));
  flag.position.set(0.22, h - 0.15, 0);
  g.add(m, flag); g.position.set(x, 0, z); g.flag = flag;
  return g;
}
function setupDrill(kind) {
  game.drillKind = kind;
  const d = game.drill = { kind, t: 60, score: 0, objs: [], team: 0, lockHuman: true, shots: 0, passes: 0 };
  const h = game.human;
  const add = (o) => { scene.add(o); d.objs.push(o); return o; };
  if (kind === 'shoot') {
    for (const p of game.players) if (p !== h && !(p.team === 1 && p.role === 'gk')) bench(p);
    const tyreMat = new THREE.MeshToonMaterial({ color: 0x2a2622, gradientMap: toonGradient(3) });
    d.targets = [];
    for (const z of [-1, 1]) for (const top of [true, false]) {
      const t = { z: z * (GW - 0.48), y: top ? GH - 0.45 : 0.42, flash: 0 };
      const tyre = add(new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.09, 10, 24), tyreMat.clone()));
      tyre.position.set(HL + 0.08, t.y, t.z); tyre.rotation.y = Math.PI / 2;
      const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.035, 6, 24), new THREE.MeshBasicMaterial({ color: 0xffc21e }));
      stripe.position.x = 0.07; tyre.add(stripe);
      if (top) { const L = GH - t.y - 0.34; const rope = add(new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, L, 5), new THREE.MeshBasicMaterial({ color: 0x6b5030 }))); rope.position.set(HL + 0.08, t.y + 0.34 + L / 2, t.z); }
      t.mesh = tyre; d.targets.push(t);
    }
    d.since = 0;
    d.spawn = () => {
      const k = game.players.find((p) => p.team === 1 && p.role === 'gk');
      k.pos.copy(k.home); k.prev.copy(k.pos); k.vel.set(0, 0, 0); k.dive = null; k.lock = 0; k.pending = null; k.hold = 0;
      placeWithBall(h, HL - 8 - Math.random() * 8, (Math.random() * 2 - 1) * 7);
      d.since = 0; d.wait = 0;
    };
    d.step = (dt, b) => {
      for (const t of d.targets) { t.flash = Math.max(0, t.flash - dt * 1.5); t.mesh.scale.setScalar(1 + t.flash * 0.35); t.mesh.material.color.setRGB(0.16 + t.flash * 0.8, 0.15 + t.flash * 0.6, 0.13); }
      if (d.wait > 0) { d.wait -= dt; if (d.wait <= 0) d.spawn(); return; }
      if (b.owner === h) { d.since = 0; return; }
      d.since += dt;
      const k = b.owner;
      if (k && k.team === 1) { flash('সেভ!', 0.8); d.wait = 0.7; return; }
      const past = b.pos.x > HL + 0.3 && !b.inGoal;
      if (past || d.since > 3.5) { flash(past ? 'মিস!' : 'আবার', 0.7); d.wait = 0.5; }
    };
    d.spawn(); flash('কোণের টায়ারে লাগাও!', 1.4);
  } else if (kind === 'pass') {
    for (const p of game.players) if (p !== h && (p.team === 1 || p.role === 'gk')) bench(p);
    d.mates = game.players.filter((p) => p.team === 0 && !p.benched && p !== h);
    const ring = add(flatPlane(2.3, markMat(ringTex))); ring.material.color.set(0xffc21e);
    const arrow = add(new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.4, 4), new THREE.MeshBasicMaterial({ color: 0xffc21e }))); arrow.rotation.x = Math.PI;
    const spotNear = (from) => {
      for (let i = 0; i < 30; i++) {
        const a = Math.random() * Math.PI * 2, r = 8 + Math.random() * 9;
        const x = clamp(from.x + Math.cos(a) * r, -HL + 3, HL - 3), z = clamp(from.z + Math.sin(a) * r, -HW + 2, HW - 2);
        const v = new THREE.Vector3(x, 0, z);
        if (v.distanceTo(from) > 7 && d.mates.every((m) => !m.drillSpot || m.drillSpot.distanceTo(v) > 5)) return v;
      }
      return new THREE.Vector3(clamp(from.x + 9, -HL + 3, HL - 3), 0, 0);
    };
    d.pick = () => { const others = d.mates.filter((m) => m !== d.target); d.target = others[(Math.random() * others.length) | 0]; };
    d.spawn = () => {
      placeWithBall(h, -4, 0);
      for (const m of d.mates) { m.drillSpot = spotNear(h.pos); m.pos.copy(m.drillSpot); m.prev.copy(m.pos); m.vel.set(0, 0, 0); }
      d.target = null; d.pick(); d.ret = 0;
    };
    d.step = (dt, b) => {
      const tp = d.target.obj.position, tN = performance.now() / 1000;
      ring.position.set(tp.x, 0.04, tp.z); ring.rotation.z = Math.PI + tN; ring.scale.setScalar(1 + Math.sin(tN * 6) * 0.06);
      arrow.position.set(tp.x, 2.45 + Math.sin(tN * 5) * 0.12, tp.z);
      const o = b.owner;
      if (o && o.team === 0 && o !== h) {
        if (!d.ret) {
          if (o === d.target) {
            const far = h.pos.distanceTo(o.pos) > 12;
            d.score += far ? 2 : 1; d.passes++;
            flash(far ? 'লম্বা পাস! +২' : 'দারুণ! +১', 0.8); bubble(o, pick(['পেয়েছি!', 'দারুণ!', 'ঠিক আছে!']), 'call');
          } else flash('ভুল জনকে!', 0.8);
          d.ret = 0.55;
        } else {
          d.ret -= dt;
          if (d.ret <= 0) {   // pass it back, then run to a new spot
            const to = passTarget(b.pos, h, 'ground');
            launch(o, groundVel(b.pos, to), 'pass', { to: h });
            o.drillSpot = spotNear(h.pos);
            d.ret = 0; d.pick();
          }
        }
      }
    };
    d.spawn(); flash('আলো জ্বলা সাথীকে পাস দাও!', 1.4);
  } else {   // dribble: bamboo pole gates in a zig-zag, against the clock
    for (const p of game.players) if (p !== h) bench(p);
    d.t = 0; d.pen = 0; d.next = 0; d.finished = false;
    d.gates = [];
    const n = 7;
    for (let i = 0; i < n; i++) {
      const x = -14 + i * (28 / (n - 1)), z = (i % 2 ? 1 : -1) * 2.4;
      const a = add(pole(x, z - 1.35)), c = add(pole(x, z + 1.35));
      d.gates.push({ x, z, poles: [a, c], state: 0 });
    }
    const fin = add(new THREE.Group());
    for (const z of [-2.4, 2.4]) { const p = pole(0, z, 2.2); p.flag.visible = false; fin.add(p); }
    const banner = textBanner('শেষ'); banner.position.set(0, 2.05, 0); banner.rotation.y = -Math.PI / 2; fin.add(banner);
    fin.position.set(19, 0, 0);
    d.spawn = () => placeWithBall(h, -20, 0);
    d.colorGates = () => {
      const tN = performance.now() / 1000;
      d.gates.forEach((g, i) => {
        const col = g.state === 1 ? 0x4ccf5a : g.state === 2 ? 0xe8442e : i === d.next ? (Math.sin(tN * 8) > 0 ? 0xffd23a : 0xffaa1e) : 0xfff4dc;
        for (const p of g.poles) p.flag.material.color.set(col);
      });
    };
    d.step = (dt, b) => {
      d.t += dt;
      d.colorGates();
      const px = h.prev.x, nx = h.pos.x;
      const withBall = b.owner === h || b.pos.distanceTo(h.pos) < 1.6;
      const g = d.gates[d.next];
      if (g && px < g.x && nx >= g.x) {
        if (Math.abs(h.pos.z - g.z) < 1.35 && withBall) { g.state = 1; flash('ঠিক!', 0.5); sfx.kick(0.2); }
        else { g.state = 2; d.pen += 2; flash(withBall ? 'খুঁটির বাইরে! +২ সে.' : 'বল কই? +২ সে.', 0.9); }
        d.next++;
      }
      if (d.next >= d.gates.length && px < 19 && nx >= 19 && withBall) { d.finished = true; drillEnd(); }
      if (d.t > 120) drillEnd();
    };
    d.spawn(); flash('খুঁটির ফাঁক দিয়ে বল নিয়ে যাও!', 1.6);
  }
}
function textBanner(text) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 96;
  const ctx = c.getContext('2d');
  ctx.fillStyle = '#c8642a'; ctx.fillRect(0, 0, 256, 96); ctx.strokeStyle = '#2a1a10'; ctx.lineWidth = 8; ctx.strokeRect(4, 4, 248, 88);
  ctx.fillStyle = '#fff8e7'; ctx.font = 'bold 56px "Hind Siliguri", sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(text, 128, 52);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
  return new THREE.Mesh(new THREE.PlaneGeometry(4.8, 1.0), new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide }));
}

// --- key hints, 2-player legend, remap screen
const ACT_HINT = { s: 'পাস · বদল', d: 'শট · ড্যাশ/ট্যাকল', ' ': 'জোরে দৌড়' };
const kb = (code) => `<kbd class="k">${keyLabel(code)}</kbd>`;
const moveKeys = (m) => [m.ArrowUp, m.ArrowLeft, m.ArrowDown, m.ArrowRight].map(kb).join('');
function renderHint() {
  const el = $('hint'); if (!el) return;
  el.classList.remove('fade'); void el.offsetWidth; el.classList.add('fade');
  if (game.mode === 'versus') {
    el.innerHTML = ['p1', 'p2'].map((k, i) => { const m = keyMaps[k]; return `<span><b>${i ? '২' : '১'}:</b> ${moveKeys(m)} ${kb(m.s)} পাস ${kb(m.d)} শট</span>`; }).join('');
    return;
  }
  const m = keyMaps.solo;
  el.innerHTML = `<span>${moveKeys(m)} দৌড়</span>` + Object.entries(ACT_HINT).map(([a, t]) => `<span>${kb(m[a])} ${t}</span>`).join('');
}
function renderKeyLists() {
  document.querySelectorAll('.keylist').forEach((box) => {
    const m = keyMaps[box.dataset.map];
    box.innerHTML = `<span>${moveKeys(m)}</span><span>দৌড়</span>` + ['s', 'd', ' '].map((a) => `<span>${kb(m[a])}</span><span>${ACT_HINT[a]}</span>`).join('');
  });
}
let kmapSel = 'solo';
document.querySelectorAll('[data-kmap]').forEach((b) => b.addEventListener('click', () => {
  kmapSel = b.dataset.kmap; remapCapture = null;
  document.querySelectorAll('[data-kmap]').forEach((x) => x.classList.toggle('on', x === b));
  renderRemap();
}));
$('keysreset').addEventListener('click', () => { keyMaps[kmapSel] = { ...DEFAULT_MAPS[kmapSel] }; store.set('keys-' + kmapSel, keyMaps[kmapSel]); renderRemap(); renderHint(); });
function renderRemap() {
  const box = document.querySelector('.remap'); box.innerHTML = '';
  const map = keyMaps[kmapSel];
  const other = kmapSel === 'p1' ? keyMaps.p2 : kmapSel === 'p2' ? keyMaps.p1 : null;
  for (const [act, label] of ACTIONS) {
    const l = document.createElement('span'); l.textContent = label;
    const btn = document.createElement('button'); btn.textContent = keyLabel(map[act]);
    if (other && Object.values(other).includes(map[act])) { btn.classList.add('clash'); btn.title = 'অন্য খেলোয়াড়ও এই বোতাম ব্যবহার করে'; }
    btn.addEventListener('click', () => {
      renderRemap();
      const b2 = box.querySelectorAll('button')[ACTIONS.findIndex((x) => x[0] === act)];
      b2.classList.add('wait'); b2.textContent = 'চাপো…';
      remapCapture = (code) => {
        remapCapture = null;
        if (code !== 'Escape') {
          const clash = Object.keys(map).find((k) => k !== act && map[k] === code);
          if (clash) map[clash] = map[act];   // swap so no action is left without a key
          map[act] = code; store.set('keys-' + kmapSel, map);
        }
        renderRemap(); renderHint();
      };
    });
    box.append(l, btn);
  }
}
renderHint();

// ---------------------------------------------------------------- loop
let elapsed = 0, lastT = performance.now(), acc = 0, smokeT = 0, ambT = 0;
const perf = { frames: 0, t: 0, maxPR: pixelRatio };
function applyGfx(setting) {
  gfxSetting = setting; store.set('gfx', setting);
  gfxLevel = setting === 'auto' ? autoGfx() : setting;
  const g = GFX[gfxLevel];
  pixelRatio = Math.min(devicePixelRatio, g.pr); perf.maxPR = pixelRatio;
  renderer.setPixelRatio(pixelRatio);
  bloom.enabled = g.bloom;
  const soft = g.soft ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
  const sh = world.sun.shadow;
  if (renderer.shadowMap.enabled !== g.shadows || renderer.shadowMap.type !== soft || sh.mapSize.x !== g.shadow) {
    renderer.shadowMap.enabled = g.shadows; renderer.shadowMap.type = soft;
    sh.mapSize.set(g.shadow, g.shadow); if (sh.map) { sh.map.dispose(); sh.map = null; }
    scene.traverse((o) => { if (o.material) [].concat(o.material).forEach((m) => (m.needsUpdate = true)); });
  }
  if (world.grass) world.grass.count = Math.round(world.grass.userData.full * g.grass);
  (world.detail || []).forEach((o) => (o.visible = g.detail));
  resize();
  document.querySelectorAll('[data-gfx]').forEach((b) => b.classList.toggle('on', b.dataset.gfx === setting));
}
document.querySelectorAll('[data-gfx]').forEach((b) => b.addEventListener('click', () => applyGfx(b.dataset.gfx)));
applyGfx(store.get('gfx', 'auto'));
function loop() {
  requestAnimationFrame(loop);
  const now = performance.now();
  const raw = Math.min((now - lastT) / 1000, 0.1);
  lastT = now;
  tick(raw);
  grade.uniforms.sat.value = world.gradeSat ?? 1.05; setReplayLook(raw);
  composer.render();
  if (gfxSetting === 'auto') autoQuality(raw);   // a fixed choice stays as the player set it
}
function setReplayLook(dt) {
  const target = game.state === 'replay' ? 1 : 0;
  const u = grade.uniforms;
  u.rep.value += (target - u.rep.value) * Math.min(1, dt * 6);
  if (u.rep.value < 0.01) u.rep.value = 0;
  u.uT.value = (u.uT.value + dt) % 100;
  if (game.replay && ui.repBar) ui.repBar.style.width = (Math.min(1, game.replay.t) * 100).toFixed(1) + '%';
}
function autoQuality(raw) {   // keep the frame rate smooth: drop effects first, resolution only as the very last step
  if (game.state !== 'play') { perf.frames = 0; perf.t = 0; return; }
  perf.frames++; perf.t += raw;
  if (perf.t < 2.5) return;
  const fps = perf.frames / perf.t;
  perf.frames = 0; perf.t = 0;
  const minPR = Math.min(devicePixelRatio, isTouch ? 1.1 : 0.9);   // never below this: below it everything goes soft and muddy
  if (fps < 48) {
    if (bloom.enabled) bloom.enabled = false;
    else if (world.detail && world.detail[0].visible) world.detail.forEach((o) => (o.visible = false));   // grass tufts and flowers
    else if (world.grass && world.grass.count > world.grass.userData.full * 0.2) world.grass.count = Math.round(world.grass.userData.full * 0.2);
    else if (renderer.shadowMap.enabled) { renderer.shadowMap.enabled = false; scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; }); }
    else if (pixelRatio > minPR) { pixelRatio = Math.max(minPR, pixelRatio - 0.15); renderer.setPixelRatio(pixelRatio); resize(); }
  } else if (fps > 58 && pixelRatio < perf.maxPR) {
    pixelRatio = Math.min(perf.maxPR, pixelRatio + 0.1); renderer.setPixelRatio(pixelRatio); resize();
  }
}
function simStep(dt) {
  if (game.state === 'kickoff') { game.timer -= dt; if (game.timer <= 0) game.state = 'play'; }
  if (game.state === 'play' && !isModeLite()) { game.time -= dt; if (game.time <= 0) { game.time = 0; endMatch(); } }
  updatePlayers(dt);
  useCtl(controllers[0]);
  if (game.state !== 'menu' && game.state !== 'end') updateBall(dt);
  if (game.state === 'play' || game.state === 'goal') record();
  if (game.state === 'play' && isModeLite()) modeUpdate(dt);
}
function tick(raw) {
  elapsed += raw;
  pollPad();
  useCtl(controllers[0]);
  touch.update(game.state, !game.ball || !game.ball.owner || game.ball.owner.team === 0);
  if (hit('Escape') && game.state !== 'menu') showMenu();
  if (game.state === 'menu' && hit('Enter') && !remapCapture && document.querySelector('#menu .panel.on')?.dataset.panel === 'main') startMatch('medium');
  if (game.state === 'end' && hit('Enter')) restartCurrent();
  // goal sequence timers run in real time
  if (game.state === 'goal') {
    game.goalT += raw;
    // hit-stop for a beat, then deep slow motion while the net takes the ball, then back to normal speed
    game.timeScale = game.goalT < 0.16 ? 0.04 : Math.min(1, 0.16 + (game.goalT - 0.16) * (game.goalT - 0.16) * 0.42);
    if (game.goalT > 0.16 && game.goalT - raw <= 0.16) { fx.sparks(game.ball.pos.clone(), 30); game.shake = 0.3; }
    game.timer -= raw;
    if (game.timer <= 0) { if (isModeLite()) modeAfterGoal(); else startCelebration(); }
  } else if (game.state === 'celebrate') {
    game.timer -= raw;
    if (game.timer <= 0 || skipKey()) startReplay();
  }
  if (game.state === 'replay') {
    const r = game.replay;
    r.t += raw * r.speed / (r.frames.length * STEP);
    const i = Math.min(r.frames.length - 1, Math.floor(r.t * r.frames.length));
    r.ballPos = applyFrame(r.frames[i]).clone();
    if (r.t >= 1 || skipKey()) endReplay();
  } else {
    acc += raw * game.timeScale;
    let n = 0;
    while (acc >= STEP && n < 6) { simStep(STEP); acc -= STEP; n++; if (n === 1) clearHits(); }
    if (acc > STEP * 6) acc = 0;
  }
  if (game.state === 'replay' || game.state === 'celebrate' || game.state === 'menu' || game.state === 'end') clearHits();
  const m = Math.floor(game.time / 60), s = Math.floor(game.time % 60);
  ui.time.textContent = `${bn(m)}:${bn(String(s).padStart(2, '0'))}`;
  if (msgTimer > 0) { msgTimer -= raw; if (msgTimer <= 0) ui.msg.classList.remove('show'); }
  const sdt = raw * game.timeScale;
  if (game.ball) {
    if (game.state !== 'replay') for (const p of game.players) { p.mixer.update(sdt); bodyLean(p, sdt); }
    updateCrowd(raw);
    updateVisuals(game.state === 'replay' ? 1 : acc / STEP, raw);
  }
  // excitement drives the crowd roar
  const b = game.ball;
  if (b) {
    const nearGoal = clamp(1 - (HL - Math.abs(b.pos.x)) / 10, 0, 1);
    const target = game.state === 'goal' || game.state === 'celebrate' ? 1 : game.state === 'play' ? nearGoal * 0.6 + clamp(b.vel.length() / 25, 0, 0.3) : 0.1;
    game.excite += (target - game.excite) * Math.min(1, raw * 2);
    sfx.setCrowd(game.excite);
  }
  // ambient life: kettle steam, rickshaw / ice-cream bells
  smokeT -= raw;
  if (smokeT <= 0) { smokeT = 0.12; for (const s of world.smoke) fx.steam(s); }
  ambT -= raw;
  if (ambT <= 0 && game.state !== 'menu') { ambT = 7 + Math.random() * 9; Math.random() < 0.6 ? sfx.bell() : sfx.iceBell(); }
  fx.update(sdt);
  speedLines.draw(raw);
  world.timeScale = game.state === 'replay' ? (game.replay ? game.replay.speed : 1) : game.timeScale;
  world.ballPos = game.ball ? game.ball.mesh.position : null; world.ballR = BALL_R;
  for (const fn of world.animated) fn(elapsed, raw);
  if (game.ball) world.focusShadow(game.state === 'menu' ? new THREE.Vector3() : flat(camLook));
  updateCamera(raw, elapsed);
}
// test hooks: advance the game without requestAnimationFrame (works in a hidden tab)
window.__step = (sec, h = 1 / 60) => { for (let t = 0; t < sec; t += h) tick(h); lastT = performance.now(); grade.uniforms.sat.value = world.gradeSat ?? 1.05; setReplayLook(h); composer.render(); return game.state; };
window.__game = game; window.__sfx = sfx; window.__shout = (p, l) => shout(p, l); window.__world = world;
window.__keys = { keys, pressed };
init();
