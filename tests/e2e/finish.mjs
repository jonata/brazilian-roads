// Drives into a pothole, warps near the finish line and checks the results + replay screens.
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
let pw;
try { pw = require('playwright'); } catch { pw = require(process.env.HOME + '/.npm-global/lib/node_modules/playwright'); }
const mobile = process.argv.includes('--mobile');
const lang = process.argv.includes('--en') ? 'en' : 'pt';
const out = process.env.SHOTS || 'tests/e2e/shots';
require('fs').mkdirSync(out, { recursive: true });
const browser = await pw.chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext(mobile ? { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, userAgent: 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Mobile Safari/537.36' } : { viewport: { width: 1280, height: 720 } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
await page.addInitScript(l => localStorage.setItem('edb.settings', JSON.stringify({ quality: 'low', lang: l, music: 0 })), lang);
await page.goto(process.env.URL || 'http://localhost:5177/');
await page.waitForSelector('.main-menu', { timeout: 150000 });
const sfx = mobile ? '-m' : '';
await page.evaluate(async () => {
  const { ROUTES } = await import('/src/data/routes.js');
  await window.__app.startRace('gol', ROUTES[0]);
});
await page.waitForSelector('#hud.on', { timeout: 120000 });
await page.waitForFunction(() => window.__app.race?.state === 'racing', null, { timeout: 150000 });
await page.screenshot({ path: `${out}/fin-01-hud${sfx}.png` });
// aim at the first medium-or-bigger pothole at speed
const target = await page.evaluate(() => {
  const r = window.__app.race;
  const f = r.terrain.features.find(f => f.type === 'pothole' && f.r > 0.9);
  const t = r.terrain, z = f.z - 30, x = t.cx(z) + f.u + 0.7;
  r.player.phys.reset({ x, y: t.height(x, z), z }, t.heading(z));
  return { z: f.z, u: f.u };
});
await page.keyboard.down('ArrowUp');
await page.waitForFunction(z => window.__app.race.player.z > z + 2, target.z, { timeout: 150000 });
await page.keyboard.up('ArrowUp');
const dmg = await page.evaluate(() => ({ dmg: window.__app.race.player.damage, inv: [...window.__app.race.player.invoice.values()] }));
console.log('after pothole', JSON.stringify(dmg), JSON.stringify(target));
await page.screenshot({ path: `${out}/fin-02-hit${sfx}.png` });
await page.evaluate(() => {
  const r = window.__app.race, t = r.terrain, z = t.length - 15;
  r.player.phys.reset({ x: t.cx(z) - 2.2, y: t.height(t.cx(z) - 2.2, z), z }, t.heading(z));
});
await page.keyboard.down('ArrowUp');
await page.waitForSelector('.results', { timeout: 150000 });
await page.keyboard.up('ArrowUp');
await page.waitForTimeout(500);
await page.screenshot({ path: `${out}/fin-03-results${sfx}.png`, fullPage: true });
if (await page.$('#r-replay')) {
  await page.click('#r-replay');
  await page.waitForTimeout(2500);
  await page.screenshot({ path: `${out}/fin-04-replay${sfx}.png` });
  await page.click('#r-exit');
}
await page.click('#r-menu');
await page.waitForSelector('.main-menu');
console.log('records', await page.evaluate(() => localStorage.getItem('edb.progress')));
console.log('errors', errors.slice(0, 8));
await browser.close();
