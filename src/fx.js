// Lightweight particle system (one draw call): kick dust, slide turf, tea-kettle steam, goal petals and confetti.
import * as THREE from 'three';

export class Particles {
  constructor(scene, max = 900) {
    this.max = max;
    this.n = 0;
    this.p = [];
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.shape = new Float32Array(max);
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('shape', new THREE.BufferAttribute(this.shape, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo = g;
    this.mat = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false,
      uniforms: { scale: { value: 600 } },
      vertexShader: `attribute float size; attribute float alpha; attribute float shape; attribute vec3 color;
        varying vec3 vC; varying float vA; varying float vS; uniform float scale;
        void main(){ vC = color; vA = alpha; vS = shape;
          vec4 mv = modelViewMatrix * vec4(position,1.0);
          gl_PointSize = size * scale / max(0.5, -mv.z); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec3 vC; varying float vA; varying float vS;
        void main(){ vec2 d = gl_PointCoord - 0.5; float a;
          if (vS > 0.5) { a = step(abs(d.x), 0.42) * step(abs(d.y), 0.22); }       // paper confetti
          else { a = smoothstep(0.5, 0.15, length(d)); }                           // soft puff
          if (a * vA < 0.01) discard; gl_FragColor = vec4(vC, a * vA); }`,
    });
    this.points = new THREE.Points(g, this.mat);
    this.points.frustumCulled = false;
    scene.add(this.points);
  }
  setScale(h) { this.mat.uniforms.scale.value = h * 0.62; }
  spawn(o) {
    if (this.p.length >= this.max) this.p.shift();
    this.p.push({
      x: o.pos.x, y: o.pos.y, z: o.pos.z, vx: o.vel?.x || 0, vy: o.vel?.y || 0, vz: o.vel?.z || 0,
      c: new THREE.Color(o.color ?? 0xffffff), s0: o.size ?? 0.2, s1: o.grow ?? o.size ?? 0.2, life: o.life ?? 1, t: 0,
      g: o.gravity ?? 0, drag: o.drag ?? 1, a0: o.alpha ?? 1, shape: o.shape ?? 0, flutter: o.flutter ?? 0, ph: Math.random() * 6,
    });
  }
  dust(at, dir, n = 8, color = 0xcbb58a, strength = 1) {
    for (let i = 0; i < n; i++) {
      this.spawn({
        pos: { x: at.x + (Math.random() - 0.5) * 0.3, y: 0.05, z: at.z + (Math.random() - 0.5) * 0.3 },
        vel: { x: (dir?.x || 0) * 1.5 * strength + (Math.random() - 0.5) * 1.6, y: Math.random() * 1.2 * strength, z: (dir?.z || 0) * 1.5 * strength + (Math.random() - 0.5) * 1.6 },
        color, size: 0.18, grow: 0.55 * strength, life: 0.55 + Math.random() * 0.4, drag: 3, alpha: 0.55, gravity: -0.4,
      });
    }
  }
  turf(at, dir, n = 10) {
    for (let i = 0; i < n; i++) {
      this.spawn({
        pos: { x: at.x, y: 0.08, z: at.z },
        vel: { x: dir.x * 3 + (Math.random() - 0.5) * 2, y: 1.5 + Math.random() * 2, z: dir.z * 3 + (Math.random() - 0.5) * 2 },
        color: Math.random() < 0.5 ? 0x5d9f31 : 0x7a5a36, size: 0.07, life: 0.8, gravity: 9, drag: 0.5, shape: 1,
      });
    }
  }
  steam(at) {
    this.spawn({
      pos: { x: at.x + (Math.random() - 0.5) * 0.05, y: at.y, z: at.z }, vel: { x: 0.08 + Math.random() * 0.1, y: 0.45 + Math.random() * 0.2, z: (Math.random() - 0.5) * 0.1 },
      color: 0xf4f4f0, size: 0.1, grow: 0.5, life: 2.2, alpha: 0.32, drag: 0.4,
    });
  }
  sparks(at, n = 30) {   // golden burst where the ball hits the net
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, e = (Math.random() - 0.3) * 1.6, sp = 3 + Math.random() * 6;
      const sz = 0.06 + Math.random() * 0.07;
      this.spawn({ pos: { x: at.x, y: at.y, z: at.z }, vel: { x: Math.cos(a) * sp * 0.6, y: Math.abs(e) * sp * 0.7 + 1, z: Math.sin(a) * sp },
        color: [0xfff2a0, 0xffd23a, 0xffffff, 0xff9a3a][(Math.random() * 4) | 0], size: sz, grow: sz * 0.3, life: 0.5 + Math.random() * 0.5, gravity: 6, drag: 2.5 });
    }
  }
  confetti(at, n = 60, spread = 3, colors = [0xff8a1e, 0xffc21e, 0xe8342e, 0xffffff, 0x2fb04f, 0xd8428a]) {
    for (let i = 0; i < n; i++) {
      this.spawn({
        pos: { x: at.x + (Math.random() - 0.5) * spread, y: at.y + Math.random() * 1.5, z: at.z + (Math.random() - 0.5) * spread },
        vel: { x: (Math.random() - 0.5) * 3, y: 2 + Math.random() * 4, z: (Math.random() - 0.5) * 3 },
        color: colors[(Math.random() * colors.length) | 0], size: 0.1 + Math.random() * 0.06, life: 3 + Math.random() * 1.5,
        gravity: 2.2, drag: 1.4, shape: Math.random() < 0.6 ? 1 : 0, flutter: 1.2,
      });
    }
  }
  update(dt) {
    let k = 0;
    for (let i = this.p.length - 1; i >= 0; i--) {
      const q = this.p[i];
      q.t += dt;
      if (q.t >= q.life) { this.p.splice(i, 1); continue; }
      const f = Math.exp(-q.drag * dt);
      q.vx *= f; q.vz *= f; q.vy = q.vy * f - q.g * dt;
      if (q.flutter) { q.vx += Math.sin(q.t * 7 + q.ph) * q.flutter * dt * 3; q.vz += Math.cos(q.t * 5 + q.ph) * q.flutter * dt * 3; }
      q.x += q.vx * dt; q.y += q.vy * dt; q.z += q.vz * dt;
      if (q.y < 0.02) { q.y = 0.02; q.vy = 0; q.vx *= 0.8; q.vz *= 0.8; }
    }
    for (const q of this.p) {
      const u = q.t / q.life;
      this.pos[k * 3] = q.x; this.pos[k * 3 + 1] = q.y; this.pos[k * 3 + 2] = q.z;
      this.col[k * 3] = q.c.r; this.col[k * 3 + 1] = q.c.g; this.col[k * 3 + 2] = q.c.b;
      this.size[k] = q.s0 + (q.s1 - q.s0) * u;
      this.alpha[k] = q.a0 * Math.min(1, (1 - u) * 3) * Math.min(1, q.t * 12);
      this.shape[k] = q.shape;
      k++;
    }
    this.geo.setDrawRange(0, k);
    for (const n of ['position', 'color', 'size', 'alpha', 'shape']) this.geo.attributes[n].needsUpdate = true;
  }
}
