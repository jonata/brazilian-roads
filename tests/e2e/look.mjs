// Visual check of the rendering: drives a few seconds on a route and screenshots the chase cam.
// Usage: CHROME=... node tests/e2e/look.mjs <routeId> [quality] [tag]
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
let pw;
try { pw = require('playwright'); } catch { pw = require(process.env.HOME + '/.npm-global/lib/node_modules/playwright'); }
const routeId = process.argv[2] || 'br319';
const quality = process.argv[3] || 'ultra';
const tag = process.argv[4] || 'now';
const out = process.env.SHOTS || 'tests/e2e/shots';
require('fs').mkdirSync(out, { recursive: true });
const browser = await pw.chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 1100, height: 620 } })).newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.text()); });
await page.addInitScript(q => localStorage.setItem('edb.settings', JSON.stringify({ quality: q, lang: 'pt', music: 0 })), quality);
await page.goto(process.env.URL || 'http://localhost:5177/');
await page.waitForSelector('.main-menu', { timeout: 60000 });
await page.evaluate(async r => {
  const { ROUTES } = await import('/src/data/routes.js');
  await window.__app.startRace(process?.env?.V || 'gol', ROUTES.find(x => x.id === r));
}, routeId).catch(async () => page.evaluate(async r => {
  const { ROUTES } = await import('/src/data/routes.js');
  await window.__app.startRace('gol', ROUTES.find(x => x.id === r));
}, routeId));
await page.waitForSelector('#hud.on', { timeout: 120000 });
// skip the countdown and drive forward for a while
await page.evaluate(() => { const r = window.__app.race; r.state = 'racing'; for (const v of r.vehicles) v.phys.input.hold = false; });
if (process.env.WET) await page.evaluate(() => { const e = window.__app.race.env; e.rainOn = true; e.rainTarget = 1; e.rainAmount = 1; e.wetness = 1; });
await page.keyboard.down('ArrowUp');
await page.waitForTimeout(Number(process.env.DRIVE || 7000));
if (process.env.OFF) await page.evaluate(off => { const p = window.__app.race.post; for (const k of off.split(',')) if (p[k]) p[k].enabled = false; }, process.env.OFF);
if (process.env.OFF) await page.waitForTimeout(600);
await page.screenshot({ path: `${out}/look-${routeId}-${tag}-chase.png` });
await page.keyboard.press('c');
await page.waitForTimeout(800);
await page.screenshot({ path: `${out}/look-${routeId}-${tag}-far.png` });
await page.keyboard.up('ArrowUp');
const fps = await page.evaluate(() => window.__app.race?.fps ?? null);
console.log('fps', fps, 'errors', errors.slice(0, 8));
await browser.close();
