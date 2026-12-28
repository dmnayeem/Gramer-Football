// Tiny synthesized sound effects (no audio files): kick thump, whistle, post clang, goal cheer.
export class Sfx {
  constructor() { this.ctx = null; }
  unlock() {
    if (this.ctx) return;
    try { this.ctx = new AudioContext(); this.master = this.ctx.createGain(); this.master.gain.value = 0.5; this.master.connect(this.ctx.destination); } catch { this.ctx = null; }
  }
  tone(freq, dur, type = 'sine', vol = 0.5, slide = 0) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, o = this.ctx.createOscillator(), g = this.ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(freq, t);
    if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), t + dur);
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + dur);
  }
  noise(dur, vol, f0, f1) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, n = this.ctx.sampleRate * dur;
    const buf = this.ctx.createBuffer(1, n, this.ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    const src = this.ctx.createBufferSource(); src.buffer = buf;
    const bp = this.ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 0.7;
    bp.frequency.setValueAtTime(f0, t); bp.frequency.linearRampToValueAtTime(f1, t + dur);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(vol, t + dur * 0.25); g.gain.linearRampToValueAtTime(0.001, t + dur);
    src.connect(bp).connect(g).connect(this.master); src.start(t);
  }
  kick(p = 0.5) { this.tone(140, 0.12, 'sine', 0.4 + p * 0.5, 0.4); this.noise(0.05, 0.15 + p * 0.2, 1800, 600); }
  post() { this.tone(900, 0.35, 'triangle', 0.25, 0.97); this.tone(1340, 0.25, 'triangle', 0.12); }
  whistle(long = false) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, o = this.ctx.createOscillator(), lfo = this.ctx.createOscillator(), lg = this.ctx.createGain(), g = this.ctx.createGain();
    o.frequency.value = 2900; lfo.frequency.value = 28; lg.gain.value = 140;
    lfo.connect(lg).connect(o.frequency);
    const d = long ? 1.1 : 0.45;
    g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(0.18, t + 0.03); g.gain.setValueAtTime(0.18, t + d - 0.05); g.gain.linearRampToValueAtTime(0.001, t + d);
    o.connect(g).connect(this.master); o.start(t); lfo.start(t); o.stop(t + d); lfo.stop(t + d);
  }
  // looping crowd murmur; level 0..1 raises the roar
  crowdStart() {
    if (!this.ctx || this.crowd) return;
    const n = this.ctx.sampleRate * 3, buf = this.ctx.createBuffer(1, n, this.ctx.sampleRate), d = buf.getChannelData(0);
    let b = 0;
    for (let i = 0; i < n; i++) { b = b * 0.97 + (Math.random() * 2 - 1) * 0.03; d[i] = b * 6 + (Math.random() * 2 - 1) * 0.05; }
    const src = this.ctx.createBufferSource(); src.buffer = buf; src.loop = true;
    const bp = this.ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 700; bp.Q.value = 0.6;
    const g = this.ctx.createGain(); g.gain.value = 0.05;
    src.connect(bp).connect(g).connect(this.master); src.start();
    this.crowd = { g, bp };
  }
  setCrowd(level) {
    if (!this.crowd) return;
    const t = this.ctx.currentTime;
    this.crowd.g.gain.setTargetAtTime(0.04 + level * 0.32, t, 0.25);
    this.crowd.bp.frequency.setTargetAtTime(600 + level * 700, t, 0.3);
  }
  ooh() { this.noise(1.1, 0.35, 400, 260); }
  tackle() { this.noise(0.18, 0.35, 900, 200); this.tone(90, 0.12, 'sine', 0.3, 0.6); }
  slide() { this.noise(0.45, 0.3, 1500, 400); }
  bell() { if (!this.ctx) return; [0, 0.13].forEach((d) => setTimeout(() => this.tone(2350, 0.3, 'triangle', 0.07, 0.99), d * 1000)); }
  iceBell() { if (!this.ctx) return; [0, 0.18, 0.36].forEach((d) => setTimeout(() => this.tone(1760, 0.18, 'square', 0.03), d * 1000)); }
  goal() { this.noise(2.6, 0.6, 500, 1400); this.tone(523, 0.25, 'square', 0.08); setTimeout(() => this.tone(659, 0.25, 'square', 0.08), 180); setTimeout(() => this.tone(784, 0.5, 'square', 0.08), 360); }
  // recorded voice lines (public/voice/*.mp3): fetched up front, decoded once audio is unlocked
  loadVoices(names) {
    this.vraw = {}; this.vbuf = {}; this.vbusy = 0;
    for (const n of names) fetch(`./voice/${n}.mp3`).then((r) => (r.ok ? r.arrayBuffer() : null)).then((a) => { if (a) this.vraw[n] = a; }).catch(() => {});
  }
  _decode(n) {
    if (this.vbuf[n] || !this.vraw?.[n] || !this.ctx) return;
    const a = this.vraw[n]; delete this.vraw[n];
    this.vbuf[n] = 'pending';
    this.ctx.decodeAudioData(a).then((b) => (this.vbuf[n] = b)).catch(() => delete this.vbuf[n]);
  }
  // one voice at a time; pan -1..1 (left..right on screen), vol 0..1; false if not ready / someone already shouting
  voice(n, pan = 0, vol = 1) {
    if (!this.ctx || !this.vbuf) return false;
    for (const k of Object.keys(this.vraw || {})) this._decode(k);
    const b = this.vbuf[n];
    if (!b || b === 'pending' || this.ctx.currentTime < this.vbusy) return false;
    const src = this.ctx.createBufferSource(); src.buffer = b;
    const g = this.ctx.createGain(); g.gain.value = 1.5 * vol;
    const pn = this.ctx.createStereoPanner ? this.ctx.createStereoPanner() : null;
    if (pn) { pn.pan.value = Math.max(-1, Math.min(1, pan)) * 0.6; src.connect(g).connect(pn).connect(this.master); } else src.connect(g).connect(this.master);
    src.start();
    this.vbusy = this.ctx.currentTime + b.duration + 0.25;
    return true;
  }
}
