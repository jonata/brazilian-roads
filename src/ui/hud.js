// In-race HUD: damage + repair bill, timer, patience meter, speed, live ranking, floaters, touch controls.
import * as THREE from 'three';
import { STRINGS } from '../data/text.js';
import { isMobile } from '../quality.js';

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
          <div class="dmg-row"><div class="dmg-value" id="h-dmg">0.0%</div><div class="car-icon" id="h-caricon">${carIcon(race.player.def)}</div></div>
          <div class="bill"><span>${s.repair}:</span> <b id="h-bill">R$ 0,00</b></div>
          <div class="patience"><div class="label">🚛 ${s.patience}</div><div class="bar"><i id="h-pat"></i></div></div>
        </div>
        <div class="panel timer-panel">
          <div class="time" id="h-time">00:00.0</div>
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
      <div class="speedo"><b id="h-speed">0</b><span>km/h</span></div>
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
    this.dmg.style.color = p.damage < 20 ? '#7CFC9A' : p.damage < 50 ? '#ffd166' : '#ff4d4d';
    this.bill.textContent = brl((p.damage / 100) * p.def.repairBase * 2);
    this.pat.style.width = (race.patience * 100).toFixed(0) + '%';
    this.pat.classList.toggle('low', race.patience < 0.35);
    const t = race.raceTime;
    this.timeEl.textContent = fmtTime(t);
    this.timeEl.classList.toggle('over', t > race.route.timeLimit);
    this.speed.textContent = Math.round(Math.abs(p.speed) * 3.6);
    const L = race.terrain.length;
    race.vehicles.forEach((v, i) => (this.progDots[i].style.left = Math.min(100, Math.max(0, (v.z / L) * 100)) + '%'));
    this.rankT -= dt;
    if (this.rankT <= 0) {
      this.rankT = 0.3;
      const sorted = [...race.vehicles].sort((a, b) => a.damage - b.damage || b.z - a.z);
      this.rank.innerHTML = sorted.map(v => `<li class="${v.isPlayer ? 'me' : ''}"><span>${v.isPlayer ? this.s.you : v.name}</span><b>${v.damage.toFixed(1)}%</b>${v.finished ? ' 🏁' : ''}</li>`).join('');
    }
    // floaters follow their world position
    const cam = race.camera;
    for (let i = this.floaters.length - 1; i >= 0; i--) {
      const f = this.floaters[i];
      f.t += dt;
      const k = f.t / f.life;
      if (k >= 1) { f.el.remove(); this.floaters.splice(i, 1); continue; }
      this.tmp.copy(f.pos).y += k * 1.5;
      this.tmp.project(cam);
      if (this.tmp.z > 1) { f.el.style.opacity = 0; continue; }
      const x = (this.tmp.x * 0.5 + 0.5) * window.innerWidth;
      const y = (-this.tmp.y * 0.5 + 0.5) * window.innerHeight;
      f.el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${f.scale * (k < 0.1 ? 0.6 + k * 4 : 1)})`;
      f.el.style.opacity = k > 0.75 ? (1 - k) * 4 : 1;
    }
  }

  floater(text, pos, color = '#fff', scale = 1) {
    if (!this.floatRoot) return;
    if (this.floaters.length > 7) { const old = this.floaters.shift(); old.el.remove(); }
    const el = document.createElement('div');
    el.className = 'floater';
    el.textContent = text;
    el.style.color = color;
    this.floatRoot.appendChild(el);
    // stack messages that pop at the same time instead of drawing them on top of each other
    const recent = this.floaters.filter(f => f.t < 0.8).length;
    this.floaters.push({ el, pos: pos.clone().add(new THREE.Vector3(0, recent * 0.55, 0)), t: 0, life: 2.2, scale });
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
