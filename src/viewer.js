import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { loadModel, makePerson, PLAYER_MODELS, CROWD_MODELS } from './people.js';

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(devicePixelRatio);
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
document.body.appendChild(renderer.domElement);
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9fd3f0);
const camera = new THREE.PerspectiveCamera(35, innerWidth / innerHeight, 0.05, 100);
camera.position.set(0, 1.4, 9);
const ctl = new OrbitControls(camera, renderer.domElement);
ctl.target.set(0, 0.9, 0);
scene.add(new THREE.HemisphereLight(0xdff2ff, 0x6a8a4a, 1.2));
const sun = new THREE.DirectionalLight(0xfff1d6, 2.4);
sun.position.set(-4, 8, 8); sun.castShadow = true; scene.add(sun);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(40, 40), new THREE.MeshToonMaterial({ color: 0x77b844 }));
ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);

const EXTRA = (new URLSearchParams(location.search).get('extra') || '').split(',').filter(Boolean);
const names = [...PLAYER_MODELS, ...CROWD_MODELS, ...EXTRA];
const people = [];
const kits = [{ shirt: 0xd83a3f, shorts: 0xf4f1ea, trim: 0xffffff }, { shirt: 0x2f9e4f, shorts: 0x23314f, trim: 0xf2d24a }];
const srcs = await Promise.all(names.map(loadModel));
srcs.forEach((src, i) => {
  const crowd = i >= PLAYER_MODELS.length && i < PLAYER_MODELS.length + CROWD_MODELS.length;
  const p = makePerson(src, crowd ? { shirt: [0xf0f0e8, 0x3a7ac8, 0xe8d8a0, 0x8a3060, 0xe07a30, 0xd8c0e0][i % 6], shorts: [0x2a6a5a, 0x3a4a8a, 0xb02a4a, 0xd04a8a, 0x2a2a30, 0x6a3a8a][i % 6] } : kits[i % 2]);
  p.obj.position.set((i - (names.length - 1) / 2) * 1.0, 0, 0);
  scene.add(p.obj);
  people.push(p);
});
const sel = document.getElementById('anim');
for (const c of srcs[0].animations) sel.add(new Option(c.name, c.name));
sel.value = 'Idle';
function play() { for (const p of people) { p.mixer.stopAllAction(); p.actions[sel.value].reset().play(); } }
sel.onchange = play; play();
document.getElementById('face').onchange = (e) => {
  if (e.target.checked) { camera.position.set(-2.5, 1.45, 1.6); ctl.target.set(-2.5, 1.38, 0); }
  else { camera.position.set(0, 1.4, 9); ctl.target.set(0, 0.9, 0); }
};
window.__view = (x, y, z, tx, ty, tz) => { camera.position.set(x, y, z); ctl.target.set(tx, ty, tz); };
const clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = clock.getDelta();
  if (!window.__freeze) for (const p of people) p.mixer.update(dt);
  ctl.update();
  renderer.render(scene, camera);
});
// test hook: pose everyone at a time in a clip and render now (works when the tab is in the background)
window.__pose = (name, t, view) => {
  window.__freeze = true;
  for (const p of people) { p.mixer.stopAllAction(); p.actions[name].reset().play(); p.mixer.setTime(t); }
  if (view) { camera.position.set(...view.slice(0, 3)); ctl.target.set(...view.slice(3)); }
  ctl.update(); renderer.render(scene, camera); return 'ok';
};
// side-view filmstrip: line up copies of one model posed through a clip
window.__strip = (model, name, n = 6, frac0 = 0, kitI = 0) => {
  window.__freeze = true;
  for (const p of people) p.obj.visible = false;
  for (const q of window.__stripObjs || []) scene.remove(q.obj);
  const src = srcs[names.indexOf(model)];
  window.__stripObjs = [];
  for (let i = 0; i < n; i++) {
    const q = makePerson(src, kits[(kitI + i) % 2]);
    const a = q.actions[name]; a.play();
    q.mixer.setTime(a.getClip().duration * (frac0 + i / n));
    q.obj.position.set((i - (n - 1) / 2) * 0.95, 0, 0);
    q.obj.rotation.y = Math.PI / 2;
    scene.add(q.obj); window.__stripObjs.push(q);
  }
  camera.position.set(0, 0.85, 6.2); ctl.target.set(0, 0.75, 0); ctl.update();
  renderer.render(scene, camera); return 'ok';
};
// close camera for inspections: __cam(px, py, pz, tx, ty, tz)
window.__cam = (px, py, pz, tx, ty, tz) => { camera.position.set(px, py, pz); ctl.target.set(tx, ty, tz); ctl.update(); renderer.render(scene, camera); return 'ok'; };
