// Screenshots of the menus and HUD art: main menu, loading, HUD at three damage levels.
// Usage: CHROME=... node tests/e2e/ui.mjs [tag] [mobile]
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
let pw;
try { pw = require('playwright'); } catch { pw = require(process.env.HOME + '/.npm-global/lib/node_modules/playwright'); }
const tag = process.argv[2] || 'now';
const mobile = process.argv[3] === 'mobile';
const out = process.env.SHOTS || 'tests/e2e/shots';
require('fs').mkdirSync(out, { recursive: true });
const browser = await pw.chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext(mobile ? { ...pw.devices['Pixel 7 landscape'] } : { viewport: { width: 1100, height: 620 } });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));
await page.addInitScript(() => localStorage.setItem('edb.settings', JSON.stringify({ quality: 'low', lang: 'pt', music: 0 })));
await page.goto(process.env.URL || 'http://localhost:5177/');
await page.waitForSelector('.main-menu', { timeout: 90000 });
await page.waitForTimeout(1500);
await page.screenshot({ path: `${out}/ui-${tag}-menu.png` });
await page.evaluate(async () => {
  const { ROUTES } = await import('/src/data/routes.js');
  window.__app.startRace('gol', ROUTES[0]);
});
await page.waitForSelector('.loading', { timeout: 20000 });
await page.screenshot({ path: `${out}/ui-${tag}-loading.png` });
await page.waitForSelector('#hud.on', { timeout: 120000 });
await page.evaluate(() => { const r = window.__app.race; r.state = 'racing'; for (const v of r.vehicles) v.phys.input.hold = false; });
await page.keyboard.down('ArrowUp');
for (const [i, dmg] of [[0, 3], [1, 28], [2, 72]]) {
  await page.waitForTimeout(2500);
  await page.evaluate(d => { const r = window.__app.race; r.player.damage = d; r.patience = d > 50 ? 0.2 : 0.8; r.app.hud.flashDamage(3); }, dmg);
  await page.waitForTimeout(2000);
  await page.screenshot({ path: `${out}/ui-${tag}-hud${i}.png` });
}
console.log('errors', errors);
await browser.close();
