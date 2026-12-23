// Menu screens: main, garage (vehicle select), route map, settings, credits, pause, results.
import { STRINGS, INVOICE_ITEMS, TIPS } from '../data/text.js';
import { VEHICLES } from '../data/vehicles.js';
import { ROUTES } from '../data/routes.js';
import { CREDITS } from '../data/credits.js';
import { loadManifest } from '../assets.js';
import logoArt from './img/logo.webp';
import mapArt from './img/map.webp';

const brl = v => 'R$ ' + v.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const fmtTime = s => `${String(Math.floor(s / 60)).padStart(2, '0')}:${(s % 60).toFixed(1).padStart(4, '0')}`;

// Simplified Brazil outline (lon, lat) for the stylized route map.
const BRAZIL = [[-51.6, 4.2], [-50, 1.8], [-49.9, 0], [-48.5, -1], [-44.8, -1.5], [-42, -2.8], [-39, -3], [-37.2, -4.8], [-35.2, -5.5], [-34.8, -7.2], [-35.1, -9], [-37, -11], [-38.5, -13], [-39, -15.5], [-39.3, -17.8], [-40.2, -20.3], [-41, -22], [-43.2, -23], [-45, -23.8], [-47.5, -25], [-48.5, -26.5], [-48.6, -28.5], [-50, -30.5], [-51, -31.5], [-52.5, -33.7], [-53.5, -33], [-55.5, -30.9], [-57.6, -30.2], [-55.8, -28], [-53.8, -27.1], [-54.6, -25.6], [-54.3, -24], [-55.6, -22.6], [-57.9, -22.1], [-58.2, -19.8], [-57.5, -17.5], [-60.2, -16.2], [-60.5, -13.8], [-62.2, -13.1], [-65, -11.8], [-65.4, -10], [-66.6, -9.9], [-68.6, -11], [-70.5, -11], [-70.6, -9.5], [-72.9, -9.4], [-73.8, -7.4], [-72.9, -5.2], [-70, -4.3], [-69.4, -1.2], [-70, 0.6], [-69.2, 1], [-67, 2], [-66.9, 1.2], [-64, 1.9], [-64.2, 4], [-62, 4.1], [-60.6, 5.2], [-59.8, 4], [-59.6, 1.8], [-58, 1.5], [-56, 1.9], [-54, 2.2], [-52.5, 2.5]];
const mapXY = (lon, lat) => [((lon + 75) / 41) * 400, ((6 - lat) / 41) * 400];

export class Menus {
  constructor(root, app) {
    this.root = root;
    this.app = app;
    this.vIndex = 0;
    this.rIndex = 0;
  }
  get s() { return STRINGS[this.app.settings.lang]; }
  get lang() { return this.app.settings.lang; }

  render(html, cls = '') {
    this.root.className = 'menu on ' + cls;
    this.root.innerHTML = html;
    this.root.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => { this.app.audio.init(); this.app.audio.click(); this[b.dataset.go](); }));
  }
  hide() { this.root.className = 'menu'; this.root.innerHTML = ''; }

  langToggle() {
    return `<div class="lang"><button data-lang="pt" class="${this.lang === 'pt' ? 'sel' : ''}">PT</button><button data-lang="en" class="${this.lang === 'en' ? 'sel' : ''}">EN</button></div>`;
  }
  bindLang(again) {
    this.root.querySelectorAll('[data-lang]').forEach(b => b.addEventListener('click', () => { this.app.setSetting('lang', b.dataset.lang); again(); }));
  }

  main() {
    this.app.setMode('menu');
    const s = this.s;
    const finished = this.app.progress().finished.length;
    this.render(`
      <div class="main-menu">
        <div class="logo">
          <img class="logo-art" src="${logoArt}" alt="${s.title}">
          <div class="tagline">${s.subtitle}</div>
        </div>
        <nav>
          <button class="big" data-go="garage">${s.play}</button>
          <button data-go="records">${s.records}</button>
          <button data-go="settings">${s.settings}</button>
          <button data-go="credits">${s.credits}</button>
        </nav>
        <div class="footer">${s.finished}: ${finished}/${ROUTES.length}</div>
        ${this.langToggle()}
      </div>`, 'menu-main');
    this.bindLang(() => this.main());
    this.app.showroom.show(VEHICLES[this.vIndex]);
  }

  garage() {
    const s = this.s;
    const done = this.app.progress().finished.length;
    const v = VEHICLES[this.vIndex];
    const same = VEHICLES.filter(x => x.kind === v.kind); // the arrows stay within cars or motorcycles
    const locked = v.unlock && done < v.unlock;
    const stat = (label, val, max = 10) => {
      const over = val > max;
      return `<div class="stat ${over ? 'legend' : ''}"><span>${label}</span><div class="sbar"><i style="width:${Math.min(100, (val / max) * 100)}%"></i></div><b>${over ? '∞' : val}</b></div>`;
    };
    this.render(`
      <div class="garage">
        <h2>${s.chooseVehicle}</h2>
        <div class="kinds">${['car', 'moto'].map(k => `<button data-kind="${k}" class="${k === v.kind ? 'sel' : ''}" aria-pressed="${k === v.kind}">${k === 'car' ? `🚗 ${s.cars}` : `🏍 ${s.motos}`}</button>`).join('')}</div>
        <div class="vcard ${v.legendary ? 'legendary' : ''}">
          <div class="vname">${v.name} ${v.legendary ? `<span class="legend-tag">★ ${s.legendary}</span>` : ''}</div>
          <div class="vkind">${v.kind === 'moto' ? '🏍' : '🚗'} ${v.tag[this.lang]}</div>
          ${stat(s.durability, v.durability)}${stat(s.suspension, v.suspension)}${stat(s.handling, v.handling)}${stat(s.topSpeed, v.speed)}${stat(s.clearance, v.clearance)}
          ${locked ? `<div class="locked">🔒 ${s.unlockHint.replace('{n}', v.unlock)}</div>` : ''}
        </div>
        <div class="carousel">
          <button class="arrow" id="vprev">◀</button>
          <div class="dots">${same.map(x => `<i class="${x === v ? 'sel' : ''}"></i>`).join('')}</div>
          <button class="arrow" id="vnext">▶</button>
        </div>
        <div class="row">
          <button data-go="main">${s.back}</button>
          <button class="big" id="vchoose" ${locked ? 'disabled' : ''}>${s.choose}</button>
        </div>
      </div>`, 'menu-garage');
    const pick = x => { this.vIndex = VEHICLES.indexOf(x); this.app.audio.click(); this.garage(); };
    const go = d => pick(same[(same.indexOf(v) + d + same.length) % same.length]);
    this.root.querySelectorAll('[data-kind]').forEach(b => { b.onclick = () => { if (b.dataset.kind !== v.kind) pick(VEHICLES.find(x => x.kind === b.dataset.kind)); }; });
    this.root.querySelector('#vprev').onclick = () => go(-1);
    this.root.querySelector('#vnext').onclick = () => go(1);
    this.root.querySelector('#vchoose').onclick = () => { this.app.audio.click(); this.routes(); };
    this.keyNav = e => { if (e === 'ArrowLeft') go(-1); if (e === 'ArrowRight') go(1); if (e === 'Enter' && !locked) this.routes(); };
    this.app.showroom.show(v);
  }

  routes() {
    const s = this.s;
    const prog = this.app.progress();
    const r = ROUTES[this.rIndex];
    const locked = r.unlock && prog.finished.length < r.unlock;
    const best = prog.records[r.id];
    this.render(`
      <div class="routes">
        <div class="rside">
          <h2>${s.chooseRoute}</h2>
          <div class="rlist">${ROUTES.map((rt, i) => {
            const lk = rt.unlock && prog.finished.length < rt.unlock;
            return `<button data-r="${i}" class="${i === this.rIndex ? 'sel' : ''} ${prog.finished.includes(rt.id) ? 'done' : ''}" aria-label="${rt.name}" title="${rt.name}">${lk ? '🔒' : i + 1}</button>`;
          }).join('')}</div>
        <div class="rcard">
          <div class="rname">${r.name} ${r.boss ? '<span class="boss">CHEFÃO</span>' : ''}</div>
          <div class="rroad">${r.road} · ${(r.length / 1000).toFixed(1)} km · ${'🕳'.repeat(r.difficulty)}</div>
          <p>${r.blurb[this.lang]}</p>
          <div class="rmeta">⏱ ${s.limit}: ${fmtTime(r.timeLimit)} · ${best ? `🏆 ${s.best}: ${best.damage.toFixed(1)}% (${best.vehicle})` : s.noRecord}</div>
          ${locked ? `<div class="locked">🔒 ${s.unlockHint.replace('{n}', r.unlock)}</div>` : ''}
        </div>
        <div class="row">
          <button data-go="garage">${s.back}</button>
          <button class="big" id="rstart" ${locked ? 'disabled' : ''}>${s.start}</button>
        </div>
        </div>
        <div class="map-wrap">
          <svg viewBox="4 -22 394 416" class="map">
            <image href="${mapArt}" x="12.8" y="0.8" width="376.4" height="388.4" preserveAspectRatio="none"/>
            ${ROUTES.map((rt, i) => ({ rt, i })).sort((a, b) => (a.i === this.rIndex) - (b.i === this.rIndex)).map(({ rt, i }) => {
              const [x0, y0] = mapXY(rt.lon, rt.lat);
              const [x, y] = [x0 + (rt.pin?.[0] || 0), y0 + (rt.pin?.[1] || 0)];
              const lk = rt.unlock && prog.finished.length < rt.unlock, sel = i === this.rIndex;
              const fill = lk ? '#7d8796' : rt.boss ? '#d62839' : rt.carnival ? '#b5179e' : prog.finished.includes(rt.id) ? '#6fcf7c' : '#ffd23f';
              // a map marker: its tip marks the spot, the number sits in the head; the chosen one is drawn last
              return `<g class="pin ${sel ? 'sel' : ''} ${lk ? 'lk' : ''}" data-r="${i}" transform="translate(${x},${y}) scale(${sel ? 1.35 : 1})">
                <ellipse cx="0" cy="0" rx="4" ry="1.6" fill="#0008"/>
                <path d="M0 0C-2-6-9-9-9-16A9 9 0 1 1 9-16C9-9 2-6 0 0Z" fill="${fill}" stroke="${sel ? '#fff' : '#10151c'}" stroke-width="1.6"/>
                <text y="-12.4" text-anchor="middle" pointer-events="none" font-size="10" font-weight="900" fill="${rt.boss && !lk ? '#fff' : '#10151c'}">${lk ? '🔒' : i + 1}</text></g>`;
            }).join('')}
          </svg>
        </div>
      </div>`, 'menu-routes');
    this.root.querySelectorAll('[data-r]').forEach(p => p.addEventListener('click', () => { this.rIndex = +p.dataset.r; this.app.audio.click(); this.routes(); }));
    const go = () => { if (!locked) this.app.startRace(VEHICLES[this.vIndex].id, r); };
    this.root.querySelector('#rstart').onclick = go;
    this.keyNav = e => {
      if (e === 'ArrowLeft' || e === 'ArrowUp') { this.rIndex = (this.rIndex + ROUTES.length - 1) % ROUTES.length; this.routes(); }
      if (e === 'ArrowRight' || e === 'ArrowDown') { this.rIndex = (this.rIndex + 1) % ROUTES.length; this.routes(); }
      if (e === 'Enter') go();
    };
  }

  records() {
    const s = this.s;
    const prog = this.app.progress();
    this.render(`
      <div class="panel-screen">
        <h2>🏆 ${s.records}</h2>
        <table class="table records">
          ${ROUTES.map(r => { const b = prog.records[r.id]; return `<tr><td>${r.name}</td><td>${b ? b.damage.toFixed(1) + '%' : '—'}</td><td>${b ? fmtTime(b.time) : ''}</td><td>${b ? b.vehicle : ''}</td></tr>`; }).join('')}
        </table>
        <div class="row"><button data-go="main">${s.back}</button></div>
      </div>`, 'menu-panel');
  }

  settings(fromPause = false) {
    const s = this.s, st = this.app.settings;
    const opt = (v, l, cur) => `<option value="${v}" ${cur === v ? 'selected' : ''}>${l}</option>`;
    this.render(`
      <div class="panel-screen">
        <h2>⚙ ${s.settings}</h2>
        <label>${s.graphics}<select id="s-q">${['auto', 'low', 'medium', 'high', 'ultra'].map(q => opt(q, s[q], st.quality)).join('')}</select></label>
        <label>${s.sound}<input type="range" id="s-master" min="0" max="1" step="0.05" value="${st.master}"></label>
        <label>${s.sfx}<input type="range" id="s-sfx" min="0" max="1" step="0.05" value="${st.sfx}"></label>
        <label>${s.music}<input type="range" id="s-music" min="0" max="1" step="0.05" value="${st.music}"></label>
        <label>${s.cameraDefault}<select id="s-cam">${s.camNames.map((n, i) => opt(String(i), n, String(st.camera))).join('')}</select></label>
        <label class="check"><input type="checkbox" id="s-tilt" ${st.tilt ? 'checked' : ''}> ${s.tilt}</label>
        <label>${s.language}<select id="s-lang">${opt('pt', 'Português (BR)', st.lang)}${opt('en', 'English', st.lang)}</select></label>
        <div class="row"><button id="s-back">${s.back}</button></div>
      </div>`, 'menu-panel');
    const $ = id => this.root.querySelector(id);
    $('#s-q').onchange = e => this.app.setSetting('quality', e.target.value);
    for (const k of ['master', 'sfx', 'music']) $('#s-' + k).oninput = e => this.app.setSetting(k, +e.target.value);
    $('#s-cam').onchange = e => this.app.setSetting('camera', +e.target.value);
    $('#s-tilt').onchange = async e => { const ok = await this.app.input.enableTilt(e.target.checked); this.app.setSetting('tilt', ok && e.target.checked); e.target.checked = ok && e.target.checked; };
    $('#s-lang').onchange = e => { this.app.setSetting('lang', e.target.value); this.settings(fromPause); };
    $('#s-back').onclick = () => (fromPause ? this.pause() : this.main());
  }

  async credits() {
    const s = this.s;
    const m = await loadManifest();
    const all = [...CREDITS, ...(m.credits || [])];
    this.render(`
      <div class="panel-screen wide">
        <h2>${s.credits}</h2>
        <div class="credit-list"><table class="table credits">
          <tr><th>Asset</th><th>Autor</th><th>Licença</th></tr>
          ${all.map(c => `<tr><td>${c.url?.startsWith('http') ? `<a href="${c.url}" target="_blank" rel="noopener">${c.asset}</a>` : c.asset}</td><td>${c.author}</td><td>${c.license}</td></tr>`).join('')}
        </table></div>
        <p class="small">${this.lang === 'en' ? 'A satire. No real brands, people or potholes were harmed.' : 'Uma sátira. Nenhuma marca, pessoa ou buraco real foi ferido.'}</p>
        <div class="row"><button data-go="main">${s.back}</button></div>
      </div>`, 'menu-panel');
  }

  pause() {
    const s = this.s;
    this.render(`
      <div class="panel-screen">
        <h2>⏸ ${s.pause}</h2>
        <nav>
          <button class="big" id="p-resume">${s.resume}</button>
          <button id="p-restart">${s.restart}</button>
          <button id="p-settings">${s.settings}</button>
          <button id="p-quit">${s.quit}</button>
        </nav>
      </div>`, 'menu-panel menu-pause');
    const $ = id => this.root.querySelector(id);
    $('#p-resume').onclick = () => this.app.resume();
    $('#p-restart').onclick = () => this.app.restart();
    $('#p-settings').onclick = () => this.settings(true);
    $('#p-quit').onclick = () => this.app.quitRace();
  }

  results(res, isRecord) {
    const s = this.s;
    const items = INVOICE_ITEMS[this.lang];
    const total = res.invoice.reduce((a, b) => a + b.cost, 0);
    const pos = res.position;
        this.render(`
      <div class="results">
        <div class="res-head">
          <div class="medal p${Math.min(pos, 4)}">${res.towed ? '✕' : pos + 'º'}</div>
          <div>
            <h2>${res.towed ? s.dnf : s.finish} ${pos}º</h2>
            <div class="res-sub">${res.route.name} · ${res.vehicle.name} · ${fmtTime(res.rows.find(r => r.isPlayer)?.time ?? res.time)} · ${s.damage} ${res.damage.toFixed(1)}%</div>
            ${isRecord ? `<div class="record">★ ${s.newRecord}</div>` : ''}
          </div>
        </div>
        <div class="res-cols">
          <div class="invoice">
            <div class="inv-title">${s.invoice}</div>
            <div class="inv-shop">${this.lang === 'en' ? "JOE'S GARAGE & TIRE SHOP — EST. 1987" : 'OFICINA E BORRACHARIA DO ZÉ — DESDE 1987'}</div>
            <table>
              ${res.invoice.map(i => `<tr><td>${i.count}×</td><td>${items[i.cat] || i.cat}</td><td>${i.pct.toFixed(1)}%</td><td>${brl(i.cost)}</td></tr>`).join('')}
              ${['pothole', 'cratera', 'bump', 'hard'].filter(c => !res.invoice.some(i => i.cat === c)).slice(0, Math.max(0, 4 - res.invoice.length)).map(c => `<tr class="zero"><td>0×</td><td>${items[c]}</td><td>0.0%</td><td>${brl(0)}</td></tr>`).join('')}
              <tr class="zero"><td>1×</td><td>${this.lang === 'en' ? 'Coffee for the mechanic' : 'Cafezinho pro mecânico'}</td><td>—</td><td>${brl(0)}</td></tr>
              <tr class="tot"><td></td><td>${s.total}</td><td>${res.damage.toFixed(1)}%</td><td>${brl(total)}</td></tr>
            </table>
            <div class="stamp">${this.lang === 'en' ? 'PAID' : 'PAGO'}</div>
            <div class="inv-foot">${res.vehicle.legendary ? (this.lang === 'en' ? '* Uno with ladder: 98% discount. It is immortal.' : '* Uno com escada: 98% de desconto. É imortal.') : (this.lang === 'en' ? '* Wheel alignment not included. Never is.' : '* Alinhamento não incluso. Nunca está.')}</div>
          </div>
          <div class="ranking">
            <div class="inv-title"><i class="flag"></i>${s.ranking}</div>
            <ol>${res.rows.map(r => `<li class="${r.isPlayer ? 'me' : ''}"><span>${r.isPlayer ? s.you : r.name}<small>${r.vehicle}</small></span><b>${r.damage.toFixed(1)}%${r.estimated ? '*' : ''}</b><em>${r.towed ? s.dnf : r.estimated && !r.isPlayer ? '—' : fmtTime(r.time)}</em></li>`).join('')}</ol>
            <div class="small">${this.lang === 'en' ? '* still on the road: estimated' : '* ainda na estrada: estimado'}</div>
          </div>
        </div>
        <div class="row">
          ${res.hasReplay ? `<button id="r-replay">🎬 ${s.replay}</button>` : ''}
          <button id="r-retry">${s.retry}</button>
          <button class="big" id="r-menu">${s.menu}</button>
        </div>
      </div>`, 'menu-results');
    const $ = id => this.root.querySelector(id);
    if ($('#r-replay')) $('#r-replay').onclick = () => this.app.playReplay();
    $('#r-retry').onclick = () => this.app.restart();
    $('#r-menu').onclick = () => this.app.quitRace();
  }

  replayOverlay() {
    this.render(`<div class="replay-ui"><div class="rec">● REPLAY</div><button id="r-exit">${this.s.back}</button></div>`, 'menu-replay');
    this.root.querySelector('#r-exit').onclick = () => this.app.endReplay();
  }

  loading(route) {
    const tips = TIPS[this.lang];
    const tip = tips[(Math.random() * tips.length) | 0];
    this.render(`
      <div class="loading">
        <img class="load-logo" src="${logoArt}" alt="">
        <div class="load-route">${route.name}</div>
        <div class="load-road">${route.road}</div>
        <div class="load-bar"><i id="l-bar"></i><span class="load-car">🚗</span></div>
        <div class="tip">${tip}</div>
      </div>`, 'menu-loading');
    return p => { const b = this.root.querySelector('#l-bar'); if (b) b.style.width = (p * 100).toFixed(0) + '%'; const c = this.root.querySelector('.load-car'); if (c) c.style.left = (p * 100).toFixed(0) + '%'; };
  }
}
