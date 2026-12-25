// Phone screens must fit without scrolling: every menu screen, the pause panel and the results
// screen on common landscape phone sizes (fullscreen, so no browser bars). Only the credits list
// scrolls, inside its panel. Exits non-zero if anything overflows.
//   CHROME=... [URL=http://localhost:5177/] node tests/e2e/fit.mjs [out-dir for screenshots]
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch { pw = require(process.env.HOME + '/.npm-global/lib/node_modules/playwright'); }
const browser = await pw.chromium.launch({ executablePath: process.env.CHROME, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const out = process.argv[2];
let bad = 0;
// landscape phones in fullscreen (no browser bars): small, common and large
const only = process.env.SIZE; // e.g. 740x360, to run the sizes side by side
for (const [w, h] of [[667, 375], [740, 360], [844, 390], [863, 360], [915, 412]].filter(s => !only || s.join('x') === only)) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true, deviceScaleFactor: 2, userAgent: 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Mobile Safari/537.36' });
  const page = await ctx.newPage();
  await page.addInitScript(() => localStorage.setItem('edb.settings', JSON.stringify({ quality: 'low', lang: 'pt', music: 0 })));
  await page.goto(process.env.URL || 'http://localhost:5177/');
  await page.waitForSelector('.main-menu', { timeout: 120000 });
  await page.waitForTimeout(800);
  const check = name => page.evaluate(n => {
    const over = [];
    for (const el of document.querySelectorAll('body *')) {
      const cs = getComputedStyle(el);
      if (el.offsetParent === null && cs.position !== 'fixed') continue;
      if ((cs.overflowY === 'auto' || cs.overflowY === 'scroll') && !el.classList.contains('credit-list') && el.scrollHeight > el.clientHeight + 2) over.push(`${el.className || el.tagName} ${el.scrollHeight}>${el.clientHeight}`);
      const r = el.getBoundingClientRect();
      if (r.height && (r.top < -1 || r.left < -1 || r.right > innerWidth + 1) && ['BUTTON', 'H2'].includes(el.tagName)) over.push(`"${el.textContent.trim().slice(0, 16)}" cut off at ${Math.round(r.left)},${Math.round(r.top)}`);
      if (r.height && r.bottom > innerHeight + 2 && ['BUTTON'].includes(el.tagName)) over.push(`button "${el.textContent.trim().slice(0, 16)}" bottom ${Math.round(r.bottom)}>${innerHeight}`);
    }
    const de = document.documentElement;
    if (de.scrollHeight > innerHeight + 2) over.push(`page ${de.scrollHeight}>${innerHeight}`);
    return n + ': ' + (over.length ? over.slice(0, 5).join(' ; ') : 'fits');
  }, name);
  const res = [];
  res.push(await check('menu'));
  await page.evaluate(() => window.__app.menus.garage()); await page.waitForTimeout(1200); res.push(await check('garage'));
  // the tallest card: a locked vehicle
  await page.evaluate(() => { const c = document.querySelector('.garage .vcard'); if (!c.querySelector('.locked')) c.insertAdjacentHTML('beforeend', '<div class="locked">🔒 x</div>'); }); res.push(await check('garage locked'));
  await page.evaluate(() => document.querySelector('.garage [data-kind=moto]').click()); await page.waitForTimeout(600); res.push(await check('motos'));
  if (out) await page.screenshot({ path: `${out}/fit-garage-${w}.png` });
  await page.evaluate(() => window.__app.menus.routes()); await page.waitForTimeout(800); res.push(await check('routes'));
  if (out) await page.screenshot({ path: `${out}/fit-routes-${w}.png` });
  await page.evaluate(() => window.__app.menus.settings?.()); await page.waitForTimeout(500); res.push(await check('settings'));
  await page.evaluate(() => window.__app.menus.records?.()); await page.waitForTimeout(500); res.push(await check('records'));
  await page.evaluate(() => window.__app.menus.credits?.()); await page.waitForTimeout(500); res.push(await check('credits'));
  await page.evaluate(() => window.__app.main?.() ?? window.__app.menus.main()); await page.waitForTimeout(400);
  await page.evaluate(() => window.__app.startRace('gol', window.__app.routes[0]));
  await page.waitForSelector('#hud.on', { timeout: 180000 });
  await page.waitForTimeout(1000);
  await page.evaluate(() => window.__app.pause?.()); await page.waitForTimeout(400); res.push(await check('pause'));
  await page.evaluate(() => window.__app.showResults(window.__app.race.results())); await page.waitForTimeout(1000); res.push(await check('results'));
  bad += res.filter(r => !r.endsWith('fits')).length;
  console.log(`${w}x${h}  ` + res.join('  |  '));
  await ctx.close();
}
await browser.close();
if (bad) { console.log(bad + ' screens overflow'); process.exit(1); }
console.log('all screens fit');
