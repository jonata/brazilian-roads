// Starts every route once and drives it for a moment: no route may log an error or a warning.
//
//   CHROME=... [URL=http://localhost:5178/] node tests/e2e/routes.mjs [quality] [route,route...]
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
let pw;
try { pw = require('playwright'); } catch { pw = require(process.env.HOME + '/.npm-global/lib/node_modules/playwright'); }

const [quality = 'low', only] = process.argv.slice(2);
const browser = await pw.chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
let queue = only?.split(','), bad = 0;

// a few pages side by side, each taking the next route that is left
async function worker() {
  const page = await browser.newPage({ viewport: { width: 480, height: 270 } });
  page.setDefaultTimeout(300000);
  let errors = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (['error', 'warning'].includes(m.type())) errors.push(m.text().slice(0, 300)); });
  await page.addInitScript(q => localStorage.setItem('edb.settings', JSON.stringify({ quality: q, lang: 'pt', music: 0 })), quality);
  await page.goto(process.env.URL || 'http://localhost:5177/');
  await page.waitForSelector('.main-menu');
  const all = await page.evaluate(() => window.__app.routes.map(r => r.id));
  queue ||= all; // after the wait, so the pages share one list
  for (let id; (id = queue.shift());) {
    let z = null;
    try {
      await page.evaluate(id => { window.__app.startRace('gol', window.__app.routes.find(r => r.id === id)); }, id);
      await page.waitForFunction(id => window.__app.race?.route.id === id && window.__app.race.state && window.__app.race.state !== 'loading' && window.__app.race.rig, id);
      z = await page.evaluate(async () => {
        const r = window.__app.race, t = r.terrain;
        r.state = 'racing';
        for (const v of r.vehicles) v.phys.input.hold = false;
        for (const at of [0.3, 0.6, 0.9]) {
          const z = t.length * at, x = t.xAt(-1.8, z);
          r.player.phys.reset({ x, y: t.height(x, z), z }, t.heading(z));
          for (let i = 0; i < 6; i++) await new Promise(requestAnimationFrame);
        }
        return Math.round(r.player.z);
      });
    } catch (e) { errors.push(e.message.slice(0, 300)); }
    if (errors.length || !Number.isFinite(z)) bad++;
    console.log(`${errors.length || !Number.isFinite(z) ? 'FAIL' : 'ok  '} ${id} ${errors.join(' | ')}`);
    errors = [];
  }
}
await Promise.all([worker(), worker(), worker(), worker()]);
await browser.close();
console.log(bad ? `${bad} routes with errors` : 'every route starts clean');
process.exit(bad ? 1 : 0);
