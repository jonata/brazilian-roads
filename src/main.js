import * as THREE from 'three';
import R from '@dimforge/rapier3d-compat';
import './styles.css';
import { Audio } from './audio/audio.js';
import { Input } from './input.js';
import { PRESETS, detectQuality, FpsGovernor, isMobile } from './quality.js';
import { HUD } from './ui/hud.js';
import { Menus } from './ui/menus.js';
import { Showroom } from './ui/showroom.js';
import { setupImmersive, enterImmersive } from './ui/immersive.js';
import { Race } from './game/race.js';
import { STRINGS } from './data/text.js';
import { ROUTES } from './data/routes.js';
import { initCharacters } from './assets.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const store = {
  get(k, d) { try { const v = localStorage.getItem('edb.' + k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set(k, v) { try { localStorage.setItem('edb.' + k, JSON.stringify(v)); } catch { /* private mode */ } },
};

class App {
  constructor() {
    const navLang = (navigator.language || 'pt').startsWith('pt') ? 'pt' : 'pt'; // pt-BR is the default either way
    this.settings = Object.assign({ lang: navLang, quality: 'auto', master: 0.8, sfx: 0.9, music: 0.45, camera: 0, tilt: false }, store.get('settings', {}));
    this.resolveQuality();
    const canvas = document.getElementById('game');
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: this.quality.antialias, powerPreference: 'high-performance' });
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.shadowMap.enabled = this.quality.shadows > 0;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.applyPixelRatio();
    this.audio = new Audio();
    this.audio.setVolumes({ master: this.settings.master, sfx: this.settings.sfx, music: this.settings.music });
    this.input = new Input();
    this.hud = new HUD(document.getElementById('hud'), this);
    this.menus = new Menus(document.getElementById('menu'), this);
    this.showroom = new Showroom(this.renderer);
    this.showroom.scene.environment = this.envMap('day');
    this.mode = 'menu';
    this.clock = new THREE.Clock();
    window.addEventListener('resize', () => this.resize());
    this.resize();
    this.input.on('key', code => this.onKey(code));
    this.input.on('action', a => this.onAction(a));
    document.addEventListener('visibilitychange', () => { if (document.hidden && this.mode === 'race' && this.race?.state === 'racing') this.pause(); });
    document.documentElement.lang = this.settings.lang === 'en' ? 'en' : 'pt-BR';
    if (this.settings.tilt) this.input.enableTilt(true);
  }

  // Image-based lighting so paint and glass have something to reflect.
  envMap(time = 'day') {
    this.envMaps ||= {};
    if (!this.envMaps[time]) {
      const pm = new THREE.PMREMGenerator(this.renderer);
      const room = new RoomEnvironment();
      this.envMaps[time] = pm.fromScene(room, 0.04).texture;
      pm.dispose();
    }
    return this.envMaps[time];
  }

  resolveQuality() {
    const q = this.settings.quality === 'auto' ? detectQuality() : this.settings.quality;
    this.quality = { ...PRESETS[q] };
    // phones: skip the extra full-screen grading pass on Medium, it costs more than it shows
    if (isMobile() && q === 'medium') this.quality.grade = false;
  }

  applyPixelRatio() {
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.quality.pixelRatio));
  }

  setSetting(k, v) {
    this.settings[k] = v;
    store.set('settings', this.settings);
    if (k === 'quality') { this.resolveQuality(); this.applyPixelRatio(); this.renderer.shadowMap.enabled = this.quality.shadows > 0; this.resize(); }
    if (['master', 'sfx', 'music'].includes(k)) this.audio.setVolumes({ [k]: v });
    if (k === 'lang') document.documentElement.lang = v === 'en' ? 'en' : 'pt-BR';
  }

  progress() { return store.get('progress', { finished: [], records: {} }); }

  resize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h);
    this.showroom.resize(w, h);
    this.race?.resize();
  }

  setMode(m) { this.mode = m; }

  async startRace(vehicleId, route) {
    enterImmersive();
    this.audio.init();
    this.lastRace = { vehicleId, route };
    this.disposeRace();
    const progress = this.menus.loading(route);
    this.setMode('loading');
    const race = new Race(this, { vehicleId, route });
    try {
      await race.load(progress);
    } catch (e) {
      console.error(e);
      this.menus.main();
      return;
    }
    this.race = race;
    this.menus.hide();
    this.hud.build(race);
    this.hud.banner(`${route.name} — ${route.road}`, 3000);
    this.setMode('race');
    this.governor = new FpsGovernor(() => {
      if (this.settings.quality !== 'auto') return;
      const order = ['ultra', 'high', 'medium', 'low'];
      const i = order.indexOf(this.quality.name);
      if (i < order.length - 1) {
        this.quality = { ...PRESETS[order[i + 1]] };
        this.applyPixelRatio();
        this.resize();
        this.hud.toast(`${STRINGS[this.settings.lang].graphics}: ${STRINGS[this.settings.lang][this.quality.name]}`);
      }
    });
    if (this.audio.station === undefined || this.audio.station < 3) this.audio.setStation(this.audio.station ?? 0);
  }

  disposeRace() {
    if (this.race) { this.race.dispose(); this.race = null; }
    this.hud.hide();
  }

  pause() {
    if (!this.race || this.race.state === 'results') return;
    this.prevState = this.race.state;
    this.race.state = 'paused';
    this.menus.pause();
  }
  resume() {
    if (!this.race) return;
    this.race.state = this.prevState || 'racing';
    this.menus.hide();
    this.clock.getDelta();
  }
  restart() { if (this.lastRace) this.startRace(this.lastRace.vehicleId, this.lastRace.route); }
  quitRace() { this.disposeRace(); this.audio.setStation(3); this.menus.main(); }

  showResults(res) {
    if (!this.race) return;
    this.race.state = 'results';
    const prog = this.progress();
    let isRecord = false;
    if (res.finished && !res.towed) {
      if (!prog.finished.includes(res.route.id)) prog.finished.push(res.route.id);
      const best = prog.records[res.route.id];
      if (!best || res.damage < best.damage || (res.damage === best.damage && res.time < best.time)) {
        prog.records[res.route.id] = { damage: res.damage, time: res.time, vehicle: res.vehicle.name };
        isRecord = true;
      }
      store.set('progress', prog);
    }
    this.lastResults = { res, isRecord };
    this.hud.hide();
    this.menus.results(res, isRecord);
  }

  playReplay() {
    if (this.race?.startReplay()) this.menus.replayOverlay();
  }
  endReplay() {
    this.race.state = 'results';
    this.menus.results(this.lastResults.res, this.lastResults.isRecord);
  }

  onKey(code) {
    if (code === 'Escape' || code === 'KeyP') {
      if (this.mode === 'race' && this.race?.state === 'paused') this.resume();
      else if (this.mode === 'race' && ['racing', 'countdown'].includes(this.race?.state)) this.pause();
      return;
    }
    if (this.mode === 'menu' && this.menus.keyNav) this.menus.keyNav(code);
    if (this.mode !== 'race' || !this.race) return;
    if (code === 'KeyC') this.onAction('camera');
    if (code === 'KeyH') this.onAction('horn');
    if (code === 'KeyR') this.onAction('radio');
    if (/^Digit[1-6]$/.test(code)) { this.race.rig.set(+code.slice(5) - 1); this.hud.toast(STRINGS[this.settings.lang].camNames[this.race.rig.mode]); }
  }

  onAction(a) {
    const s = STRINGS[this.settings.lang];
    if (a === 'pause') return this.race?.state === 'paused' ? this.resume() : this.pause();
    if (!this.race) return;
    if (a === 'camera') { const m = this.race.rig.next(this.race.player.model.glb ? ['cockpit'] : []); this.hud.toast(`🎥 ${s.camNames[m]}`); }
    if (a === 'horn') this.audio.honk(true, this.race.player.def.kind === 'moto');
    if (a === 'radio') { const st = ((this.audio.station ?? 0) + 1) % 4; this.audio.setStation(st); this.hud.toast(`📻 ${s.radioStations[st]}`); }
  }

  loop() {
    const dt = Math.min(0.1, this.clock.getDelta());
    if (this.mode === 'race' && this.race) {
      if (this.race.state === 'replay') this.race.updateReplay(dt);
      else if (this.race.state !== 'results' || true) this.race.update(dt);
      // behind the results and pause screens the scene barely changes: redraw twice a second
      const overlay = this.race.state === 'results' || this.race.state === 'paused';
      this.idleT = overlay ? (this.idleT || 0) + dt : 0;
      if (!overlay || this.idleT > 0.5) { this.idleT = 0; this.race.render(dt); }
    } else if (this.mode === 'menu') {
      this.showroom.render(dt);
    }
    requestAnimationFrame(() => this.loop());
  }
}

async function boot() {
  const bar = document.querySelector('#boot i');
  if (bar) bar.style.width = '30%';
  await R.init();
  if (bar) bar.style.width = '60%';
  let app;
  try {
    app = new App();
  } catch (e) {
    console.error(e);
    const tip = document.querySelector('.boot-tip');
    if (tip) tip.textContent = 'Seu navegador não conseguiu iniciar o WebGL. Ative a aceleração por hardware ou tente outro navegador. / WebGL is unavailable: enable hardware acceleration or try another browser.';
    return;
  }
  window.__app = app;
  app.routes = ROUTES; // for tests and screenshot tools (production builds have no /src to import)
  await initCharacters(app.renderer);
  if (bar) bar.style.width = '100%';
  document.getElementById('boot')?.remove();
  app.menus.main();
  setupImmersive(app);
  app.loop();
  const unlock = () => { app.audio.init(); window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', unlock); };
  window.addEventListener('pointerdown', unlock);
  window.addEventListener('keydown', unlock);
  if ('serviceWorker' in navigator && import.meta.env.PROD) navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js').catch(() => {});
}

boot();
