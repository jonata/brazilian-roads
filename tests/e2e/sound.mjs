// The engine is silent until the road is on screen: not behind the loading screen, nor while the
// first picture is being drawn. Also on a restart.
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
let pw;
try { pw = require('playwright'); } catch { pw = require(process.env.HOME + '/.npm-global/lib/node_modules/playwright'); }
const browser = await pw.chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--autoplay-policy=no-user-gesture-required'] });
const page = await browser.newPage({ viewport: { width: 480, height: 270 } }), errors = [];
page.on('pageerror', e => errors.push(e.message));
page.setDefaultTimeout(100000);
await page.addInitScript(q => localStorage.setItem('edb.settings', JSON.stringify({ quality: q, lang: 'pt' })), process.argv[2] || 'medium');
await page.goto(process.env.URL || 'http://localhost:5177/');
await page.waitForSelector('.main-menu');
let ok = true;
for (const run of ['start', 'restart']) {
  const r = await page.evaluate(async run => {
    const app = window.__app, start = app.audio.startEngine, t0 = performance.now(), at = () => Math.round(performance.now() - t0);
    let heard = null, seen = null, load = null;
    app.audio.startEngine = function (def) { heard ??= { at: at(), loading: !!document.querySelector('.loading'), frames: app.race?.drawn || 0 }; return start.call(this, def); };
    const going = run === 'start' ? app.startRace('gol', app.routes[0]) : app.restart();
    const early = !!app.audio.engine;
    await going; load = at();
    while (!heard && at() < 60000) { await new Promise(f => requestAnimationFrame(f)); if (app.race?.drawn) seen ??= at(); }
    app.audio.startEngine = start;
    return { early, load, seen, heard, engine: !!app.audio.engine };
  }, run);
  console.log(run, JSON.stringify(r));
  if (r.early || !r.heard || r.heard.loading || r.heard.frames < 2 || r.heard.at < r.load || !r.engine) ok = false;
}
console.log('errors', errors);
await browser.close();
if (!ok || errors.length) { console.log('FAIL'); process.exit(1); }
console.log('sound ok');
