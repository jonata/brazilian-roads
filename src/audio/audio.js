// Sound is synthesized with Web Audio, except the roadside voices (pre-rendered clips).
// Engine per vehicle, impacts, horns, and a radio with three original generative stations.
import VOICES from '../data/voices.json';

const ENGINE = {
  moto: { base: 62, harm: 'square', rattle: 0.15, gears: 5 },
  scooter: { base: 85, harm: 'sawtooth', rattle: 0.05, gears: 3 },
  beetle: { base: 38, harm: 'square', rattle: 0.45, gears: 4 },
  van: { base: 34, harm: 'square', rattle: 0.35, gears: 4 },
  pickup: { base: 30, harm: 'sawtooth', rattle: 0.2, gears: 5 },
  uno: { base: 46, harm: 'sawtooth', rattle: 0.25, gears: 5 },
  default: { base: 48, harm: 'sawtooth', rattle: 0.12, gears: 5 },
};

export class Audio {
  constructor() {
    this.ctx = null;
    this.vol = { master: 0.8, sfx: 0.9, music: 0.5 };
    this.station = 0;
  }

  init() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ctx = (this.ctx = new AC());
    this.master = ctx.createGain(); this.master.gain.value = this.vol.master;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14; comp.ratio.value = 4;
    this.master.connect(comp).connect(ctx.destination);
    this.sfx = ctx.createGain(); this.sfx.gain.value = this.vol.sfx; this.sfx.connect(this.master);
    this.music = ctx.createGain(); this.music.gain.value = this.vol.music; this.music.connect(this.master);
    const len = ctx.sampleRate * 2;
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  }

  setVolumes(v) {
    Object.assign(this.vol, v);
    if (!this.ctx) return;
    this.master.gain.value = this.vol.master;
    this.sfx.gain.value = this.vol.sfx;
    this.music.gain.value = this.vol.music;
  }

  noise(dur, { type = 'lowpass', f0 = 800, f1 = 200, q = 1, gain = 0.5, at = 0, dest } = {}) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime + at;
    const s = c.createBufferSource(); s.buffer = this.noiseBuf;
    s.loopStart = Math.random(); s.loop = true;
    const f = c.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = c.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f).connect(g).connect(dest || this.sfx);
    s.start(t, Math.random()); s.stop(t + dur + 0.05);
  }

  tone(freq, dur, { type = 'sine', gain = 0.3, f1 = null, at = 0, attack = 0.005, dest } = {}) {
    if (!this.ctx) return;
    const c = this.ctx, t = c.currentTime + at;
    const o = c.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(dest || this.sfx);
    o.start(t); o.stop(t + dur + 0.05);
  }

  // ---- engine ----
  startEngine(def) {
    if (!this.ctx) return;
    this.stopEngine();
    const c = this.ctx;
    const cfg = ENGINE[def.shape] || ENGINE[def.kind] || ENGINE.default;
    const e = (this.engine = { cfg, def });
    e.o1 = c.createOscillator(); e.o1.type = cfg.harm;
    e.o2 = c.createOscillator(); e.o2.type = 'square';
    e.lfo = c.createOscillator(); e.lfo.type = 'square';
    e.lfoG = c.createGain(); e.lfoG.gain.value = cfg.rattle;
    e.filter = c.createBiquadFilter(); e.filter.type = 'lowpass'; e.filter.Q.value = 3;
    e.am = c.createGain(); e.am.gain.value = 1 - cfg.rattle;
    e.out = c.createGain(); e.out.gain.value = 0;
    e.g2 = c.createGain(); e.g2.gain.value = 0.4;
    e.o1.connect(e.filter); e.o2.connect(e.g2).connect(e.filter);
    e.filter.connect(e.am).connect(e.out).connect(this.sfx);
    e.lfo.connect(e.lfoG).connect(e.am.gain);
    [e.o1, e.o2, e.lfo].forEach(o => o.start());
  }

  updateEngine(speed, top, throttle) {
    const e = this.engine;
    if (!e || !this.ctx) return;
    const gears = e.cfg.gears;
    const s = Math.max(0, Math.min(1, Math.abs(speed) / top));
    const gear = Math.min(gears - 1, Math.floor(s * gears));
    const within = s * gears - gear;
    const rpm = 0.25 + within * 0.75 * (1 - gear * 0.06) + throttle * 0.08;
    const f = e.cfg.base * (1 + rpm * 2.2);
    const t = this.ctx.currentTime;
    e.o1.frequency.setTargetAtTime(f, t, 0.05);
    e.o2.frequency.setTargetAtTime(f * 0.5 * 1.01, t, 0.05);
    e.lfo.frequency.setTargetAtTime(f / 4, t, 0.05);
    e.filter.frequency.setTargetAtTime(300 + rpm * 1400 + throttle * 600, t, 0.05);
    e.out.gain.setTargetAtTime(0.09 + throttle * 0.07 + rpm * 0.03, t, 0.08);
  }

  stopEngine() {
    const e = this.engine;
    if (!e) return;
    try { [e.o1, e.o2, e.lfo].forEach(o => o.stop()); } catch { /* already stopped */ }
    this.engine = null;
  }

  // ---- effects ----
  thump(k, player = true) {
    const g = (player ? 1 : 0.25) * (0.35 + k * 0.6);
    this.tone(95, 0.18, { gain: g, f1: 40 });
    this.tone(80, 0.2, { gain: g * 0.9, f1: 35, at: 0.11 }); // the "tum-tum"
    if (k > 0.5) this.noise(0.12, { f0: 2500, f1: 600, gain: g * 0.3, at: 0.02 });
  }

  crash(k, player = true, cat) {
    const g = (player ? 1 : 0.25) * (0.3 + k * 0.7);
    this.noise(0.35 + k * 0.3, { f0: 3000, f1: 300, gain: g * 0.8 });
    for (let i = 0; i < 3; i++) this.tone(300 + Math.random() * 900, 0.15 + Math.random() * 0.2, { type: 'square', gain: g * 0.08, at: Math.random() * 0.05 });
    if (cat === 'animal' && player) this.tone(170, 0.6, { type: 'sawtooth', gain: 0.12, f1: 120, at: 0.15, attack: 0.1 }); // moo
  }

  scrape(player) { this.noise(0.4, { type: 'bandpass', f0: 3500, f1: 1800, q: 4, gain: player ? 0.5 : 0.1 }); }
  hiss() { this.noise(1.4, { type: 'highpass', f0: 4000, f1: 3000, gain: 0.25 }); }
  splash(player) { this.noise(0.6, { f0: 1500, f1: 200, gain: player ? 0.5 : 0.12 }); }
  flash() { this.tone(1800, 0.08, { type: 'square', gain: 0.1 }); this.tone(1200, 0.4, { gain: 0.15, at: 0.08 }); }
  yelp() { this.tone(500, 0.25, { type: 'triangle', gain: 0.15, f1: 1100 }); }
  click() { this.tone(900, 0.05, { type: 'square', gain: 0.05 }); }
  countdown(go) { this.tone(go ? 880 : 440, go ? 0.5 : 0.2, { type: 'square', gain: 0.12 }); }

  honk(player = true, moto = false) {
    const g = player ? 0.12 : 0.05;
    const f = moto ? [520, 650] : [380, 475];
    for (const fr of f) this.tone(fr, 0.4, { type: 'square', gain: g, attack: 0.01 });
  }

  truckHorn(k = 1) {
    for (const fr of [155, 196, 233]) this.tone(fr, 0.9, { type: 'sawtooth', gain: 0.06 * k, attack: 0.03 });
  }

  // ---- voices ----
  // Lines from src/data/voices.json, pre-rendered with a neural voice (scripts/make-voices.py) into
  // public/assets/voice/<lang>_<id>.mp3. Each plays from the speaker's position through a panner,
  // so it swells as the car approaches, moves across the stereo field and fades as it drives past.
  preloadVoices(lang) {
    if (!this.ctx) return;
    this.clips ||= {};
    for (const l of VOICES) if (l.lang === lang) this.loadClip(`${l.lang}_${l.id}`);
  }

  loadClip(name) {
    this.clips ||= {};
    if (name in this.clips) return this.clips[name];
    this.clips[name] = fetch(import.meta.env.BASE_URL + `assets/voice/${name}.mp3`)
      .then(r => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(r.status))))
      .then(b => this.ctx.decodeAudioData(b))
      .then(buf => (this.clips[name] = buf))
      .catch(() => (this.clips[name] = null));
    return this.clips[name];
  }

  // Ids available for a line family in a language, e.g. voiceIds('dodge_', 'pt').
  voiceIds(prefix, lang) { return VOICES.filter(l => l.lang === lang && l.id.startsWith(prefix)).map(l => l.id); }

  // Text of a line (what the floater shows), or null when the line does not exist.
  voiceText(id, lang) { return VOICES.find(l => l.id === id && l.lang === lang)?.text ?? null; }

  voice(id, lang, pos) {
    if (!this.ctx) return;
    const name = `${lang}_${id}`;
    const clip = this.clips?.[name] ?? this.loadClip(name);
    const play = buf => {
      if (!buf) return;
      const c = this.ctx, src = c.createBufferSource();
      src.buffer = buf;
      const pan = c.createPanner();
      pan.panningModel = 'equalpower';
      pan.distanceModel = 'inverse';
      pan.refDistance = 6; pan.rolloffFactor = 1.6; pan.maxDistance = 120;
      pan.positionX.value = pos.x; pan.positionY.value = pos.y; pan.positionZ.value = pos.z;
      const g = c.createGain(); g.gain.value = 1.6;
      src.connect(pan).connect(g).connect(this.sfx);
      src.start();
    };
    if (clip instanceof Promise) clip.then(play); else play(clip);
  }

  // Called every frame with the camera: the ears for the positioned voices.
  setListener(camera) {
    const l = this.ctx?.listener;
    if (!l || !l.positionX) return;
    const p = camera.position, f = this.tmpF ||= camera.position.clone(), u = this.tmpU ||= camera.position.clone();
    camera.getWorldDirection(f);
    u.set(0, 1, 0).applyQuaternion(camera.quaternion);
    const t = this.ctx.currentTime + 0.05;
    l.positionX.linearRampToValueAtTime(p.x, t); l.positionY.linearRampToValueAtTime(p.y, t); l.positionZ.linearRampToValueAtTime(p.z, t);
    l.forwardX.value = f.x; l.forwardY.value = f.y; l.forwardZ.value = f.z;
    l.upX.value = u.x; l.upY.value = u.y; l.upZ.value = u.z;
  }

  // ---- radio ----
  setStation(i) {
    this.station = i;
    if (this.radioTimer) { clearInterval(this.radioTimer); this.radioTimer = null; }
    if (!this.ctx || i >= 3) return;
    const st = STATIONS[i];
    this.beat = 0;
    this.nextT = this.ctx.currentTime + 0.1;
    this.seed = 1 + Math.floor(Math.random() * 1000);
    const spb = 60 / st.bpm / 4; // 16th notes
    this.radioTimer = setInterval(() => {
      while (this.nextT < this.ctx.currentTime + 0.2) {
        st.play(this, this.beat, this.nextT, spb);
        this.beat++;
        this.nextT += spb * (this.beat % 2 ? 1 + (st.swing || 0) : 1 - (st.swing || 0));
      }
    }, 50);
  }

  // scheduled helpers for the radio (absolute time)
  sTone(t, f, dur, type, gain, f1, dest = this.music) {
    const c = this.ctx;
    const o = c.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f, t);
    if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur);
    const g = c.createGain();
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(dest); o.start(t); o.stop(t + dur + 0.02);
    return o;
  }
  sNoise(t, dur, type, f, gain, q = 1) {
    const c = this.ctx;
    const s = c.createBufferSource(); s.buffer = this.noiseBuf;
    const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q;
    const g = c.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(fl).connect(g).connect(this.music); s.start(t, Math.random()); s.stop(t + dur + 0.02);
  }
  // accordion-ish voice: two detuned saws with vibrato through a lowpass
  sReed(t, f, dur, gain) {
    const c = this.ctx;
    const fl = c.createBiquadFilter(); fl.type = 'lowpass'; fl.frequency.value = 1800; fl.Q.value = 2;
    const g = c.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.03); g.gain.setValueAtTime(gain, t + dur * 0.8); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    const vib = c.createOscillator(); vib.frequency.value = 5.5; const vg = c.createGain(); vg.gain.value = f * 0.006;
    vib.connect(vg);
    for (const det of [-6, 6]) {
      const o = c.createOscillator(); o.type = 'sawtooth'; o.frequency.value = f; o.detune.value = det;
      vg.connect(o.frequency); o.connect(fl); o.start(t); o.stop(t + dur + 0.02);
    }
    vib.start(t); vib.stop(t + dur + 0.02);
    fl.connect(g).connect(this.music);
  }
  rnd() { this.seed = (this.seed * 16807) % 2147483647; return this.seed / 2147483647; }
}

const midi = n => 440 * Math.pow(2, (n - 69) / 12);
// I–IV–V–I style progressions; scales are mixolydian/major for that nordestino flavor
const FORRO_PROG = [0, 5, 7, 0, 0, 5, 7, 7];
const MIXO = [0, 2, 4, 5, 7, 9, 10, 12];
const MAJOR = [0, 2, 4, 5, 7, 9, 11, 12];

const STATIONS = [
  { // Rádio Forró Bom: zabumba, triângulo, sanfona
    bpm: 128, swing: 0.08,
    play(a, b, t, spb) {
      const bar = Math.floor(b / 16), s = b % 16;
      const root = 55 + FORRO_PROG[bar % 8];
      if (s === 0 || s === 10) a.sTone(t, 70, 0.25, 'sine', 0.5, 40); // zabumba bass
      if (s === 6 || s === 14) a.sNoise(t, 0.06, 'highpass', 1800, 0.25); // bacalhau slap
      a.sTone(t, 4200, s % 4 === 2 ? 0.18 : 0.05, 'triangle', s % 4 === 2 ? 0.08 : 0.03); // triângulo
      if (s % 4 === 0) a.sTone(t, midi(root - 24), spb * 3, 'triangle', 0.18);
      if (s === 0 || s === 8) [0, 4, 7].forEach(i => a.sReed(t, midi(root + i), spb * 6, 0.025));
      if (s % 2 === 0 && a.rnd() < 0.62) {
        const deg = MIXO[Math.floor(a.rnd() * 8)];
        a.sReed(t, midi(root + 12 + deg), spb * (a.rnd() < 0.3 ? 3 : 1.6), 0.045);
      }
    },
  },
  { // Brega FM: órgão, baixo, guitarra "chorona"
    bpm: 100, swing: 0,
    play(a, b, t, spb) {
      const bar = Math.floor(b / 16), s = b % 16;
      const prog = [0, 9, 5, 7];
      const root = 57 + prog[bar % 4];
      const minor = prog[bar % 4] === 9;
      if (s === 0 || s === 8) a.sTone(t, 60, 0.3, 'sine', 0.45, 38);
      if (s === 4 || s === 12) a.sNoise(t, 0.18, 'bandpass', 1500, 0.3, 0.8);
      if (s % 2 === 0) a.sNoise(t, 0.04, 'highpass', 7000, 0.05);
      if (s % 4 === 2) [0, minor ? 3 : 4, 7].forEach(i => a.sTone(t, midi(root + i), spb * 1.5, 'square', 0.022));
      if (s % 4 === 0) a.sTone(t, midi(root - 24 + (s === 8 ? 7 : 0)), spb * 3.5, 'sawtooth', 0.08);
      if (s % 4 === 0 && a.rnd() < 0.7) {
        const sc = minor ? [0, 2, 3, 5, 7, 8, 10, 12] : MAJOR;
        const f = midi(root + 12 + sc[Math.floor(a.rnd() * 8)]);
        a.sTone(t, f * 0.97, spb * 4, 'sawtooth', 0.04, f); // bendy lead
      }
    },
  },
  { // Pancadão 150: tamborzão, palmas, 808
    bpm: 150, swing: 0,
    play(a, b, t, spb) {
      const s = b % 16, bar = Math.floor(b / 16);
      const kick = [1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 0];
      if (kick[s]) a.sTone(t, 120, 0.22, 'sine', 0.55, 45);
      if ([3, 6, 11, 14].includes(s)) a.sNoise(t, 0.1, 'bandpass', 2200, 0.35, 1.5); // tambor
      if (s === 4 || s === 12) { a.sNoise(t, 0.12, 'bandpass', 1200, 0.4, 0.7); a.sNoise(t + 0.012, 0.1, 'bandpass', 1400, 0.3, 0.7); }
      if (s % 2 === 1) a.sNoise(t, 0.03, 'highpass', 8000, 0.04);
      if (s === 0) a.sTone(t, midi(31 + (bar % 2 ? 3 : 0)), spb * 7, 'sine', 0.35, midi(29));
      if (s === 10 && a.rnd() < 0.5) a.sTone(t, midi(72 + (bar % 4)), spb * 2, 'square', 0.03, midi(60)); // "tchu" synth stab
    },
  },
];
