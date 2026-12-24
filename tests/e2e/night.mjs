// Can the player see the road at night? Parks the car at a few spots of a night route, dry and in
// the rain, and measures how bright the asphalt ahead of it is on screen (0..255, median over the
// lane). Fails when the headlights leave the road dark, or burn it out.
//
//   CHROME=... [URL=http://localhost:5178/] node tests/e2e/night.mjs <route> [quality] [shot prefix]
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
let pw;
try { pw = require('playwright'); } catch { pw = require(process.env.HOME + '/.npm-global/lib/node_modules/playwright'); }

const [route = 'br319', quality = 'low', prefix] = process.argv.slice(2);
const NEAR = [8, 14, 22], FAR = [35];          // metres ahead of the car
const MIN_NEAR = 45, MIN_FAR = 24, MAX = 225;

const browser = await pw.chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await (await browser.newContext({ viewport: { width: 960, height: 540 } })).newPage();
page.setDefaultTimeout(300000);
const errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 300)); });
// the same road, weather and traffic on every run
await page.addInitScript(() => { let a = 0; window.__reseed = () => { a = 20260; }; Math.random = () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; });
await page.addInitScript(q => localStorage.setItem('edb.settings', JSON.stringify({ quality: q, lang: 'pt', music: 0 })), quality);
await page.goto(process.env.URL || 'http://localhost:5177/');
await page.waitForSelector('.main-menu');
await page.evaluate(r => { window.__reseed(); window.__app.startRace('gol', window.__app.routes.find(x => x.id === r)); }, route);
await page.waitForSelector('#hud.on');
await page.addStyleTag({ content: '#hud, #hud * { visibility: hidden !important; }' });

const rows = [];
let bad = 0;
for (const [at, rain] of [[0.27, 0], [0.55, 1]]) {
  await page.evaluate(async ([at, rain]) => {
    const r = window.__app.race, t = r.terrain, e = r.env, z = t.length * at, x = t.xAt(-1.8, z);
    r.state = 'racing';
    e.rainOn = !!rain; e.rainTarget = e.rainAmount = rain; e.wetness = rain || e.dryWet; e.eventT = 1e6; e.fogBank = 0;
    e.scene.fog.density = e.baseFog * (1 + rain * 0.8);
    r.player.phys.reset({ x, y: t.height(x, z), z }, t.heading(z));
    r.rig.first = true;
    for (let i = 0; i < 10; i++) await new Promise(requestAnimationFrame);
  }, [at, rain]);
  if (prefix) await page.screenshot({ path: `${prefix}_${rain ? 'rain' : 'dry'}.png` });
  // measured from above the nose, where the car hides none of the lane
  await page.evaluate(async () => {
    const r = window.__app.race, t = r.terrain, V = r.camera.position.constructor, z = r.player.model.root.position.z;
    const at = (d, up) => new V(t.xAt(-1, z + d), t.base(z + d) + up, z + d);
    r.freeCam = { pos: at(1, 5), look: at(17, 0), fov: 60 };
    for (let i = 0; i < 4; i++) await new Promise(requestAnimationFrame);
  });
  const shot = await page.screenshot();
  await page.evaluate(() => { window.__app.race.freeCam = null; });
  const lum = await page.evaluate(async ([b64, dists]) => {
    const r = window.__app.race, t = r.terrain, cam = r.camera, V = cam.position.constructor, W = innerWidth, H = innerHeight;
    const img = await createImageBitmap(await (await fetch('data:image/png;base64,' + b64)).blob());
    const c = new OffscreenCanvas(img.width, img.height), ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0);
    const pz = r.player.model.root.position.z;
    return dists.map(d => {
      const v = [];
      for (let u = -4; u <= 2; u += 0.25) for (let dz = -1.5; dz <= 1.5; dz += 0.5) {
        const z = pz + d + dz, p = new V(t.xAt(u, z), t.heightLocal(u, z), z).project(cam);
        const x = Math.round((p.x + 1) / 2 * W), y = Math.round((1 - p.y) / 2 * H);
        if (x < 0 || y < 0 || x >= W || y >= H) continue;
        const [R, G, B] = ctx.getImageData(x, y, 1, 1).data;
        v.push(0.2126 * R + 0.7152 * G + 0.0722 * B);
      }
      v.sort((a, b) => a - b);
      return v.length ? Math.round(v[v.length >> 1]) : null;
    });
  }, [shot.toString('base64'), [...NEAR, ...FAR]]);
  const ok = lum.every((l, i) => l !== null && l <= MAX && l >= (i < NEAR.length ? MIN_NEAR : MIN_FAR));
  if (!ok) bad++;
  rows.push({ at, rain: !!rain, metres: [...NEAR, ...FAR].join('/'), brightness: lum.join('/'), ok });
}
console.log(JSON.stringify({ route, quality, rows, errors }, null, 1));
await browser.close();
process.exit(bad || errors.length ? 1 : 0);
