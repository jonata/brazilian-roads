// In-race HUD: damage + repair bill, timer, patience meter, speed, live ranking, floaters, touch controls.
import * as THREE from 'three';
import { admitFloater, placeFloater } from './floaters.js';
import { STRINGS } from '../data/text.js';
import { isMobile } from '../quality.js';
import carClean from './img/car_clean.webp';
import carDented from './img/car_dented.webp';
import carWrecked from './img/car_wrecked.webp';
import truckIcon from './img/truck.webp';
import dialFace from './img/dial.webp';

// speedometer: 0..160 km/h over a 270° sweep starting bottom-left
const DIAL_MAX = 160, DIAL_START = -135, DIAL_SWEEP = 270;
const dialAngle = kmh => DIAL_START + (Math.min(kmh, DIAL_MAX * 1.04) / DIAL_MAX) * DIAL_SWEEP;

const brl = v => 'R$ ' + v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtTime = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${(s % 60).toFixed(1).padStart(4, '0')}`;

export class HUD {
  constructor(root, app) {
    this.app = app;
    this.root = root;
    this.floaters = [];
    this.tmp = new THREE.Vector3();
  }

  get s() { return STRINGS[this.app.settings.lang]; }

  build(race) {
    const s = this.s;
    const mobile = isMobile() || this.app.settings.forceTouch;
    this.root.innerHTML = `
      <div class="hud-top">
        <div class="panel damage-panel">
          <div class="label">${s.damage}</div>
          <div class="dmg-row"><div class="dmg-value" id="h-dmg">0.0%</div>${carStates(race.player.def, race.player.model.glb ? carClean : null)}</div>
          <div class="bill"><span>${s.repair}:</span> <b id="h-bill">R$ 0,00</b></div>
          <div class="patience"><img class="truck" id="h-truck" src="${truckIcon}" alt=""><div><div class="label">${s.patience}</div><div class="bar"><i id="h-pat"></i></div></div></div>
        </div>
        <div class="panel timer-panel">
          <div class="time" id="h-time">00:00.0</div>
          <div class="pos-chip" id="h-pos"></div>
          <div class="limit">${s.limit} <span id="h-limit">${fmtTime(race.route.timeLimit)}</span></div>
          <div class="progress" id="h-prog"></div>
          <div class="gps" id="h-gps"></div>
        </div>
        <div class="panel rank-panel">
          <div class="label">${s.ranking}</div>
          <ol id="h-rank"></ol>
        </div>
      </div>
      <div class="hud-buttons">
        <button data-action="camera" title="${s.camera} (C)">🎥</button>
        <button data-action="radio" title="Rádio (R)">📻</button>
        <button data-action="pause" title="${s.pause} (Esc)">⏸</button>
      </div>
      <div class="speedo">${dial()}<div class="speedo-read"><b id="h-speed">0</b><span>km/h</span></div></div>
      <div class="banner" id="h-banner"></div>
      <div class="toast" id="h-toast"></div>
      <div class="countdown" id="h-count"></div>
      <div class="dmg-flash" id="h-flash"></div>
      <div class="floaters" id="h-floaters"></div>
      ${mobile ? `
      <div class="touch" id="h-touch">
        <div class="steer"><div data-touch="left">◀</div><div data-touch="right">▶</div></div>
        <div class="pedals"><div data-action="horn" class="horn">📯</div><div data-touch="brake" class="brake">FREIO</div><div data-touch="gas" class="gas">${this.app.settings.lang === 'en' ? 'GAS' : 'ACELERA'}</div></div>
      </div>` : `<div class="keys-help">${s.keysHelp}</div>`}
    `;
    this.el = id => this.root.querySelector('#' + id);
    this.dmg = this.el('h-dmg'); this.bill = this.el('h-bill'); this.pat = this.el('h-pat');
    this.timeEl = this.el('h-time'); this.speed = this.el('h-speed'); this.rank = this.el('h-rank');
    this.prog = this.el('h-prog'); this.floatRoot = this.el('h-floaters');
    this.needle = this.el('h-needle'); this.truck = this.el('h-truck'); this.carIcon = this.el('h-caricon');
    this.needleA = DIAL_START; this.carState = -1;
    // the icon is rendered from the player's model once its textures have loaded
    if (race.player.model.glb) setTimeout(() => {
      const url = vehicleIcon(race.player.model.root, race.player.def.id);
      const img = this.carIcon?.querySelector('img'), cracks = this.carIcon?.querySelector('.cracks');
      if (url && img) img.src = url;
      // the cracks only show on the car's own silhouette
      if (url && cracks) cracks.style.maskImage = cracks.style.webkitMaskImage = `url(${url})`;
    }, 1500);
    this.prog.innerHTML = race.vehicles.map((v, i) => `<i class="${v.isPlayer ? 'me' : ''}" data-i="${i}"></i>`).join('');
    this.progDots = [...this.prog.children];
    this.root.querySelectorAll('.hud-buttons [data-action]').forEach(b => b.addEventListener('click', () => this.app.input.emit('action', b.dataset.action)));
    if (mobile) this.app.input.bindTouch(this.el('h-touch'));
    this.root.classList.add('on');
    this.rankT = 0;
  }

  hide() { this.root.classList.remove('on'); this.root.innerHTML = ''; this.floaters = []; }

  update(race, dt) {
    const p = race.player;
    this.dmg.textContent = p.damage.toFixed(1) + '%';
    this.dmg.style.color = p.damage < 25 ? "#7CFC9A" : p.damage < 55 ? "#ffd166" : "#ff4d4d";
    this.bill.textContent = brl((p.damage / 100) * p.def.repairBase * 2);
    this.pat.style.width = (race.patience * 100).toFixed(0) + '%';
    this.pat.classList.toggle('low', race.patience < 0.35);
    this.truck.classList.toggle('angry', race.patience < 0.35);
    const state = p.damage < 15 ? 0 : p.damage < 45 ? 1 : 2;
    if (state !== this.carState) { this.carState = state; this.carIcon.dataset.state = state; }
    const t = race.raceTime;
    this.timeEl.textContent = fmtTime(t);
    this.timeEl.classList.toggle('over', t > race.route.timeLimit);
    const kmh = Math.abs(p.speed) * 3.6;
    this.speed.textContent = Math.round(kmh);
    // needle eases toward the speed with a little engine shake, like a cheap cable-driven gauge
    this.needleA += (dialAngle(kmh) - this.needleA) * Math.min(1, dt * 10);
    this.needle.style.transform = `rotate(${(this.needleA + (kmh > 3 ? Math.sin(t * 47) * 0.8 : 0)).toFixed(1)}deg)`;
    const L = race.terrain.length;
    race.vehicles.forEach((v, i) => (this.progDots[i].style.left = Math.min(100, Math.max(0, (v.z / L) * 100)) + '%'));
    this.rankT -= dt;
    // the player's own damage shows in the standings at once, the rest refreshes a few times a second
    if (this.rankT <= 0 || p.damage !== this.rankDmg) {
      this.rankDmg = p.damage;
      this.rankT = 0.3;
      const sorted = [...race.vehicles].sort((a, b) => a.damage - b.damage || b.z - a.z);
      // phones hide the standings panel: the timer carries a compact position chip instead
      const me = sorted.findIndex(v => v.isPlayer) + 1;
      if (this.posEl ||= this.el('h-pos')) this.posEl.textContent = `${me}º/${sorted.length}`;
      this.rank.innerHTML = sorted.map(v => `<li class="${v.isPlayer ? 'me' : ''}"><span>${v.isPlayer ? this.s.you : v.name}</span><b>${v.damage.toFixed(1)}%</b>${v.finished ? ' 🏁' : ''}</li>`).join('');
    }
    // floaters follow their world position, and stay clear of an event banner on screen
    const cam = race.camera;
    const bn = this.el('h-banner'), bannerBox = bn?.classList.contains('show') ? bn.getBoundingClientRect() : null;
    const placed = bannerBox ? [{ x: bannerBox.x + bannerBox.width / 2, y: bannerBox.y + bannerBox.height / 2, w: bannerBox.width, h: bannerBox.height }] : [];
    // notices first, in the strip above the player's car; people talking fit around them
    for (const f of [...this.floaters].reverse().sort((a, b) => a.bubble - b.bubble)) {
      f.t += dt;
      const k = f.t / f.life;
      if (k >= 1) { f.el.remove(); this.floaters.splice(this.floaters.indexOf(f), 1); continue; }
      this.tmp.copy(f.pos).y += k * 1.5;
      this.tmp.project(cam);
      if (f.bubble && this.tmp.z > 1) { f.el.style.opacity = 0; continue; }
      // whole on screen, below the corner panels, clear of the banner and of each other
      const w = window.innerWidth, h = window.innerHeight;
      // notices queue up right under the timer, off the stretch of road where the holes appear;
      // people far away talk in smaller bubbles
      const far = f.bubble ? Math.max(0.62, Math.min(1, 14 / cam.position.distanceTo(f.pos))) : 1;
      const at = f.bubble ? { x: (this.tmp.x * 0.5 + 0.5) * w, y: (-this.tmp.y * 0.5 + 0.5) * h } : { x: w / 2, y: 0 };
      const { x, y, free } = placeFloater({ ...at, w: f.w * far, h: f.h * far }, placed, { left: 8, right: w - 8, top: f.bubble ? h * 0.2 : this.noticeTop, bottom: h * (f.bubble ? 0.8 : 0.46) });
      f.el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${f.scale * far * (k < 0.1 ? 0.6 + k * 4 : 1)})`;
      f.el.style.opacity = !free ? 0 : k > 0.75 ? (1 - k) * 4 : 1;
    }
  }

  floater(text, pos, color = '#fff', scale = 1, { bubble = false } = {}) {
    if (!this.floatRoot || !text) return;
    // two notices and two people talking at most (one of them on a phone)
    const { same, drop } = admitFloater(this.floaters, text, bubble, bubble && window.innerHeight < 500 ? 1 : 2);
    if (same) {
      if (!bubble) same.el.textContent = `${text} ×${++same.n}`;
      Object.assign(same, { t: Math.min(same.t, same.life * 0.1), w: same.el.offsetWidth * same.scale });
      same.pos.copy(pos);
      return;
    }
    for (const old of drop) { old.el.remove(); this.floaters.splice(this.floaters.indexOf(old), 1); }
    const el = document.createElement('div');
    el.className = bubble ? 'floater bubble' : 'floater';
    el.textContent = text;
    el.style.color = color;
    this.floatRoot.appendChild(el);
    if (!bubble) { scale = 1; this.noticeTop = this.root.querySelector('.timer-panel').getBoundingClientRect().bottom + 8; }
    // measured once (a bubble's tail hangs below its box)
    this.floaters.push({ el, text, bubble, n: 1, pos: pos.clone(), t: 0, life: 2.2, scale, w: el.offsetWidth * scale, h: (el.offsetHeight + (bubble ? 14 : 0)) * scale });
  }

  banner(text, ms = 2600) {
    const b = this.el?.('h-banner');
    if (!b) return;
    b.textContent = text;
    b.classList.add('show');
    clearTimeout(this.bannerT);
    this.bannerT = setTimeout(() => b.classList.remove('show'), ms);
  }

  toast(text) {
    const b = this.el?.('h-toast');
    if (!b) return;
    b.textContent = text;
    b.classList.add('show');
    clearTimeout(this.toastT);
    this.toastT = setTimeout(() => b.classList.remove('show'), 1400);
  }

  gps(text) {
    const g = this.el?.('h-gps');
    if (!g) return;
    g.textContent = '🛰 ' + text;
    g.classList.add('show');
    clearTimeout(this.gpsT);
    this.gpsT = setTimeout(() => g.classList.remove('show'), 3500);
  }

  countdown(text) {
    const c = this.el?.('h-count');
    if (!c) return;
    if (!text) { c.classList.remove('show'); return; }
    c.textContent = text === 'GO' ? this.s.countdown[3] : text;
    c.classList.remove('show'); void c.offsetWidth; c.classList.add('show');
    if (text === 'GO') setTimeout(() => c.classList.remove('show'), 900);
  }

  flashDamage(pct) {
    const f = this.el?.('h-flash');
    if (!f) return;
    f.style.opacity = Math.min(0.6, pct / 8);
    if (this.carIcon && pct > 0.4) { this.carIcon.classList.remove('hit'); void this.carIcon.offsetWidth; this.carIcon.classList.add('hit'); }
    clearTimeout(this.flashT);
    this.flashT = setTimeout(() => (f.style.opacity = 0), 120);
    if (navigator.vibrate && pct > 1.5) navigator.vibrate(Math.min(200, pct * 25));
  }
}

function carIcon(def) {
  const moto = def.kind === 'moto';
  return moto
    ? '<svg viewBox="0 0 64 32"><circle cx="12" cy="24" r="7" fill="none" stroke="currentColor" stroke-width="3"/><circle cx="52" cy="24" r="7" fill="none" stroke="currentColor" stroke-width="3"/><path d="M12 24 L26 12 L40 12 L52 24 M30 12 L36 4 L44 6" fill="none" stroke="currentColor" stroke-width="3"/></svg>'
    : `<svg viewBox="0 0 64 32"><path d="M4 22 L6 14 L18 12 L26 4 L44 4 L52 12 L60 14 L60 22 Z" fill="currentColor"/>${def.legendary ? '<path d="M18 2 L50 2" stroke="#ccc" stroke-width="2"/>' : ''}<circle cx="16" cy="24" r="6" fill="#111" stroke="currentColor" stroke-width="2"/><circle cx="48" cy="24" r="6" fill="#111" stroke="currentColor" stroke-width="2"/></svg>`;
}

// The damage icon is the player's own vehicle, rendered side-on once at race start; its three
// damage stages are treatments of that picture (dents and cracks, then smoke and a sag). Falls
// back to the illustrated sticker car when the render is not possible.
function carStates(def, photo) {
  if (photo) {
    return `<div class="car-icon art photo" id="h-caricon" data-state="0"><img src="${photo}" alt=""><i class="cracks"></i><i class="smoke"></i></div>`;
  }
  if (def.kind === 'moto') return `<div class="car-icon" id="h-caricon">${carIcon(def)}</div>`;
  return `<div class="car-icon art" id="h-caricon" data-state="0">${[carClean, carDented, carWrecked].map((src, i) => `<img src="${src}" data-s="${i}" alt="">`).join('')}</div>`;
}

let iconCache = new Map();
function vehicleIcon(root, id) {
  const key = id;
  if (iconCache.has(key)) return iconCache.get(key);
  let url = null;
  try {
    const W = 256, H = 128;
    const r = new THREE.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
    r.setSize(W, H, false);
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    const scene = new THREE.Scene();
    scene.add(new THREE.HemisphereLight(0xdde8ff, 0x4a3a2a, 2.2));
    const key1 = new THREE.DirectionalLight(0xffffff, 2.5); key1.position.set(3, 4, 2); scene.add(key1);
    const car = root.clone(true);
    car.position.set(0, 0, 0); car.quaternion.identity();
    // only the car itself: no light cones, glows or shadow discs
    // and no rider: a copied skinned body loses its skeleton, so it would draw (and frame) wrong
    car.traverse(o => { if (o.userData.rider || o.isSkinnedMesh || (o.isMesh && (o.material.transparent || o.material.blending === THREE.AdditiveBlending))) o.visible = false; });
    scene.add(car);
    // frame what is drawn: hidden parts (the procedural body, the 11 m night beams) don't count
    car.updateMatrixWorld(true);
    const bb = new THREE.Box3();
    car.traverseVisible(o => { if (o.isMesh) bb.expandByObject(o); });
    const c = bb.getCenter(new THREE.Vector3()), sz = bb.getSize(new THREE.Vector3());
    const half = Math.max(sz.z / 2, sz.y) * 1.05;
    const cam = new THREE.OrthographicCamera(-half, half, half / 2, -half / 2, 0.1, 50);
    cam.position.set(c.x + 10, c.y + 0.6, c.z); cam.lookAt(c.x, c.y, c.z);
    r.render(scene, cam);
    url = r.domElement.toDataURL('image/png');
    r.dispose(); r.forceContextLoss();
  } catch { url = null; }
  iconCache.set(key, url);
  return url;
}

// Illustrated dial face with ticks, numbers, red zone and needle drawn on top so they are exact.
function dial() {
  const ticks = [];
  for (let v = 0; v <= DIAL_MAX; v += 10) {
    const a = (dialAngle(v) - 90) * Math.PI / 180, major = v % 20 === 0;
    const r1 = major ? 37 : 40, r2 = 44;
    ticks.push(`<line x1="${50 + Math.cos(a) * r1}" y1="${50 + Math.sin(a) * r1}" x2="${50 + Math.cos(a) * r2}" y2="${50 + Math.sin(a) * r2}" stroke="${v >= 120 ? '#ff4d4d' : '#f6f1e3'}" stroke-width="${major ? 2 : 1}"/>`);
    if (major) ticks.push(`<text x="${50 + Math.cos(a) * 29}" y="${50 + Math.sin(a) * 29 + 3}">${v}</text>`);
  }
  const arc = (from, to, r) => {
    const p = v => { const a = (dialAngle(v) - 90) * Math.PI / 180; return `${50 + Math.cos(a) * r} ${50 + Math.sin(a) * r}`; };
    return `M ${p(from)} A ${r} ${r} 0 0 1 ${p(to)}`;
  };
  return `<div class="dial" style="background-image:url(${dialFace})"><svg viewBox="0 0 100 100">
    <path d="${arc(120, DIAL_MAX, 45.5)}" stroke="#e63946" stroke-width="4" fill="none"/>
    ${ticks.join('')}
    <g id="h-needle" class="needle"><path d="M 48.6 52 L 50 12 L 51.4 52 Z" fill="#ff3b30" stroke="#111" stroke-width=".6"/></g>
    <circle cx="50" cy="50" r="5.5" fill="#ffd23f" stroke="#111" stroke-width="1.5"/>
  </svg></div>`;
}
