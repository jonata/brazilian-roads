// Browser smoke test: boots the game, drives a route with the keyboard and screenshots it.
// Usage: node tests/e2e/smoke.mjs [url] [route] [vehicleIndex] [--mobile]
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
let pw;
try { pw = require('playwright'); } catch { pw = require(process.env.HOME + '/.npm-global/lib/node_modules/playwright'); }
const url = process.argv[2] || 'http://localhost:5177/';
const routeIdx = +(process.argv[3] || 0);
const vIdx = +(process.argv[4] || 0);
const mobile = process.argv.includes('--mobile');
const out = process.env.SHOTS || 'tests/e2e/shots';
const fs = require('fs'); fs.mkdirSync(out, { recursive: true });

const browser = await pw.chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext(mobile
  ? { viewport: { width: 844, height: 390 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Mobile Safari/537.36' }
  : { viewport: { width: 1280, height: 720 } });
const page = await ctx.newPage();
const errors = [];
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
page.on('pageerror', e => errors.push('PAGEERROR ' + e.message));
await page.addInitScript(() => localStorage.setItem('edb.settings', JSON.stringify({ quality: 'low', lang: 'pt' })));
await page.goto(url);
await page.waitForSelector('.main-menu', { timeout: 60000 });
await page.waitForTimeout(800);
await page.screenshot({ path: `${out}/01-menu${mobile ? '-m' : ''}.png` });
await page.click('[data-go=garage]');
for (let i = 0; i < vIdx; i++) await page.click('#vnext');
await page.waitForTimeout(800);
await page.screenshot({ path: `${out}/02-garage${mobile ? '-m' : ''}.png` });
await page.click('#vchoose');
await page.waitForSelector('.routes');
await page.dispatchEvent(`.pin[data-r="${routeIdx}"]`, 'click');
await page.waitForTimeout(300);
await page.screenshot({ path: `${out}/03-routes${mobile ? '-m' : ''}.png` });
await page.click('#rstart');
await page.waitForSelector('#hud.on', { timeout: 90000 });
await page.waitForTimeout(4500);
const drive = async (ms, keys) => { for (const k of keys) await page.keyboard.down(k); await page.waitForTimeout(ms); for (const k of keys) await page.keyboard.up(k); };
await page.screenshot({ path: `${out}/04-race-start${mobile ? '-m' : ''}.png` });
const state = () => page.evaluate(() => { const r = window.__app.race; const p = r.player; return { z: p.z.toFixed(1), u: p.u.toFixed(2), speed: (p.speed * 3.6).toFixed(0), dmg: p.damage.toFixed(2), state: r.state, t: r.raceTime.toFixed(1), ai: r.vehicles.filter(v => !v.isPlayer).map(v => `${v.name.split(' ')[0]}:${v.z.toFixed(0)}/${v.damage.toFixed(1)}`).join(' ') }; });
const N = +(process.env.STEPS || 6);
for (let i = 0; i < N; i++) {
  // simple lane keeping: steer toward u = -2.2
  const s = await state();
  const keys = ['ArrowUp'];
  if (+s.u > -1.5) keys.push('ArrowRight'); else if (+s.u < -3) keys.push('ArrowLeft');
  await drive(1500, keys);
  console.log(JSON.stringify(await state()));
  if (i % 4 === 2) await page.screenshot({ path: `${out}/05-race-${i}${mobile ? '-m' : ''}.png` });
  if (i === 3) { await page.keyboard.press('KeyC'); await page.keyboard.press('KeyC'); }
}
await page.screenshot({ path: `${out}/06-race-cam${mobile ? '-m' : ''}.png` });
const fps = await page.evaluate(() => new Promise(r => { let n = 0; const t0 = performance.now(); const f = () => { n++; if (performance.now() - t0 < 2000) requestAnimationFrame(f); else r(n / 2); }; requestAnimationFrame(f); }));
console.log('fps (swiftshader)', fps);
console.log('errors', errors.slice(0, 10));
await browser.close();
