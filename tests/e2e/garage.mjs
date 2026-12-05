// Screenshots the showroom turntable for a few vehicles. Usage: [ANGLE=radians] node tests/e2e/garage.mjs [tag] [ids...]
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
let pw;
try { pw = require('playwright'); } catch { pw = require(process.env.HOME + '/.npm-global/lib/node_modules/playwright'); }
const tag = process.argv[2] || 'now';
const ids = process.argv.slice(3).length ? process.argv.slice(3) : ['uno', 'gol', 'fusca', 'kombi'];
const out = process.env.SHOTS || 'tests/e2e/shots';
require('fs').mkdirSync(out, { recursive: true });
const browser = await pw.chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 1100, height: 620 } })).newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));
await page.addInitScript(() => localStorage.setItem('edb.settings', JSON.stringify({ quality: 'ultra', lang: 'pt', music: 0 })));
await page.goto(process.env.URL || 'http://localhost:5177/');
await page.waitForSelector('.main-menu', { timeout: 60000 });
for (const id of ids) {
  await page.evaluate(async ([id, t]) => { const { VEHICLES } = await import('/src/data/vehicles.js'); await window.__app.showroom.show(VEHICLES.find(v => v.id === id)); window.__app.showroom.t = t; }, [id, Number(process.env.ANGLE || 0.9)]);
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${out}/garage-${tag}-${id}.png` });
}
console.log('errors', errors);
await browser.close();
