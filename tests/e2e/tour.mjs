// Visual tour: loads a route and teleports the player in front of each obstacle type for a screenshot.
// Usage: CHROME=... node tests/e2e/tour.mjs <routeId> [vehicleId] [quality]
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
let pw;
try { pw = require('playwright'); } catch { pw = require(process.env.HOME + '/.npm-global/lib/node_modules/playwright'); }
const routeId = process.argv[2] || 'taubate';
const vehicleId = process.argv[3] || 'uno';
const quality = process.argv[4] || 'medium';
const out = process.env.SHOTS || 'tests/e2e/shots';
require('fs').mkdirSync(out, { recursive: true });
const browser = await pw.chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 1100, height: 620 } })).newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
await page.addInitScript(q => localStorage.setItem('edb.settings', JSON.stringify({ quality: q, lang: 'pt', music: 0 })), quality);
await page.goto(process.env.URL || 'http://localhost:5177/');
await page.waitForSelector('.main-menu', { timeout: 60000 });
await page.evaluate(async ([r, v]) => {
  const { ROUTES } = await import('/src/data/routes.js');
  await window.__app.startRace(v, ROUTES.find(x => x.id === r));
}, [routeId, vehicleId]);
await page.waitForSelector('#hud.on', { timeout: 120000 });
await page.waitForTimeout(4000);
const types = await page.evaluate(() => {
  const seen = new Map();
  for (const e of window.__app.race.obstacles.entities) if (!seen.has(e.spawn.type)) seen.set(e.spawn.type, e.z);
  return [...seen.entries()];
});
console.log('types', JSON.stringify(types));
const only = process.env.ONLY ? process.env.ONLY.split(',') : null;
for (const [type, z] of types) {
  if (only && !only.includes(type)) continue;
  await page.evaluate(z => {
    const r = window.__app.race;
    const t = r.terrain, zz = Math.max(5, z - 14);
    r.player.phys.reset({ x: t.cx(zz) - 2.2, y: t.height(t.cx(zz) - 2.2, zz), z: zz }, t.heading(zz));
    r.state = 'racing';
  }, z);
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${out}/tour-${routeId}-${type}.png` });
}
console.log('errors', errors.slice(0, 8));
await browser.close();
