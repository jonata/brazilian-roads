// Screenshot tool for art reviews: any screen, route, vehicle, camera, viewport and zoom, plus
// errors and renderer stats. One shot per run.
//
//   CHROME=... [URL=http://localhost:5178/] node tests/e2e/critic.mjs <out.png> [options]
//     --screen menu|garage|routes|loading|race|results   (default race)
//     --route <id>  --vehicle <id>  --quality low|medium|high|ultra  --lang pt|en
//     --mobile              phone landscape (Pixel 7)      --portrait   phone upright
//     --drive <ms>          hold the throttle this long before the shot (default 4000)
//     --at <0..1>           teleport the player to this fraction of the route first
//     --cam chase|far|hood|cockpit|reaction|orbit
//     --free back,up,side,ahead   free camera relative to the player car (metres):
//                           e.g. 6,1.2,3,0 = low 3/4 view, 0,40,0,30 = aerial, 0,1.6,9,0 = side
//     --fov <deg>           field of view for --free
//     --rain  --night-lights   (rain on; night lights only exist on night routes)
//     --damage <0..100>     set the player's damage first
//     --zoom x,y,w,h        crop to this fraction of the frame (e.g. 0,0,0.3,0.3 = top-left HUD)
//     --feature <kind>      park the camera 6 m before the first road feature of that kind and look
//                           at it: pothole_s, pothole_m, cratera, pothole_fish, pothole_banana, bump
//     --nth <n>             with --feature: the n-th one (default 0)
//     --people              teleport near the first roadside person (seller, performer, drunk...)
//                           and frame them from 4 m (with --nth for the n-th)
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
let pw;
try { pw = require('playwright'); } catch { pw = require(process.env.HOME + '/.npm-global/lib/node_modules/playwright'); }

const argv = process.argv.slice(2);
const out = argv[0];
const opt = k => { const i = argv.indexOf('--' + k); return i < 0 ? null : (argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : true); };
const screen = opt('screen') || 'race';
const route = opt('route') || 'taubate';
const vehicle = opt('vehicle') || 'gol';
const quality = opt('quality') || 'high';
const lang = opt('lang') || 'pt';
const mobile = !!opt('mobile') || !!opt('portrait');

const browser = await pw.chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const ctx = await browser.newContext(mobile ? { ...pw.devices[opt('portrait') ? 'Pixel 7' : 'Pixel 7 landscape'] } : { viewport: { width: 1280, height: 720 } });
const page = await ctx.newPage();
page.setDefaultTimeout(300000); // software rendering on a busy machine is slow
const errors = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message + (process.env.STACK ? ' @ ' + (e.stack || '').split('\n').filter(l => !l.includes('wasm://')).slice(1, 8).join(' | ') : '')));
page.on('console', m => { if (m.type() === 'error' || m.type() === 'warning') errors.push(m.type() + ': ' + m.text().slice(0, 300)); });
// aborted requests are the browser dropping loads when the shot ends, not failures
page.on('requestfailed', r => { const why = r.failure()?.errorText || ''; if (!/ERR_ABORTED/.test(why)) errors.push('requestfailed: ' + r.url() + ' ' + why); });
if (process.env.STACK) await page.addInitScript(() => { Error.stackTraceLimit = 200; });
await page.addInitScript(([q, l]) => localStorage.setItem('edb.settings', JSON.stringify({ quality: q, lang: l, music: 0 })), [quality, lang]);
await page.goto(process.env.URL || 'http://localhost:5177/');
await page.waitForSelector('.main-menu', { timeout: 120000 });
await page.waitForTimeout(1500);

const startRace = async () => {
  await page.evaluate(([r, v]) => { window.__app.startRace(v, window.__app.routes.find(x => x.id === r)); }, [route, vehicle]);
};

if (screen === 'garage') { await page.evaluate(() => window.__app.menus.garage()); await page.waitForTimeout(2500); }
else if (screen === 'routes') { await page.evaluate(() => { window.__app.menus.garage(); window.__app.menus.routes(); }); await page.waitForTimeout(2000); }
else if (screen === 'loading') { await startRace(); await page.waitForSelector('.loading', { timeout: 30000 }); await page.waitForTimeout(300); }
else if (screen === 'race' || screen === 'results') {
  await startRace();
  await page.waitForSelector('#hud.on', { timeout: 180000 });
  await page.evaluate(([at, rain, dmg, cam]) => {
    const r = window.__app.race; r.state = 'racing'; for (const v of r.vehicles) v.phys.input.hold = false;
    if (at !== null) { const t = r.terrain, z = t.length * at, x = t.cx(z) + 1.8; r.player.phys.reset({ x, y: t.height(x, z), z }, t.heading(z)); }
    if (rain) { const e = r.env; e.rainOn = true; e.rainTarget = 1; e.rainAmount = 1; e.wetness = 1; }
    if (dmg !== null) r.player.damage = dmg;
    if (cam) { const { CAM_MODES } = { CAM_MODES: ['chase', 'far', 'hood', 'cockpit', 'reaction', 'orbit'] }; r.rig.set(CAM_MODES.indexOf(cam)); }
  }, [opt('at') !== null ? Number(opt('at')) : null, !!opt('rain'), opt('damage') !== null ? Number(opt('damage')) : null, opt('cam')]);
  await page.keyboard.down('ArrowUp');
  await page.waitForTimeout(Number(opt('drive') || 4000));
  await page.keyboard.up('ArrowUp');
  const free = opt('free');
  if (free) {
    await page.evaluate(([f, fov]) => {
      const r = window.__app.race, THREE = r.camera.position.constructor;
      const [back, up, side, ahead] = f.split(',').map(Number);
      const root = r.player.model.root, p = root.position;
      const fwd = new THREE(0, 0, 1).applyQuaternion(root.quaternion); fwd.y = 0; fwd.normalize();
      const right = new THREE(-fwd.z, 0, fwd.x);
      const pos = p.clone().addScaledVector(fwd, -back).addScaledVector(right, side); pos.y += up;
      const look = p.clone().addScaledVector(fwd, ahead || 0); look.y += 0.6;
      r.freeCam = { pos, look, fov };
    }, [free, Number(opt('fov') || 50)]);
    await page.waitForTimeout(1500);
  }
  if (opt('people')) {
    const z = await page.evaluate(nth => {
      const r = window.__app.race, list = r.obstacles.entities.filter(e => ['seller', 'performer', 'drunk'].includes(e.spawn?.type));
      const e = list[Math.min(nth, list.length - 1)];
      if (!e) return null;
      const t = r.terrain, z = e.z - 25, x = t.xAt(-1.8, z);
      r.player.phys.reset({ x, y: t.height(x, z), z }, t.heading(z));
      return e.z;
    }, Number(opt('nth') || 0));
    if (z === null) errors.push('tool: no people on this route');
    else {
      await page.waitForTimeout(6000);
      await page.evaluate(() => {
        const r = window.__app.race, V = r.camera.position.constructor;
        const e = r.obstacles.entities.find(x => x.person && x.person.c.root.parent);
        const c = e?.person?.c?.root;
        if (!c) return;
        const p = c.getWorldPosition(new V()), h = r.terrain.heading(p.z);
        r.freeCam = { pos: p.clone().add(new V(Math.cos(h) * 3.2, 1.6, -Math.sin(h) * 3.2 - 1.5)), look: p.clone().add(new V(0, 1.0, 0)), fov: 45 };
      });
      await page.waitForTimeout(1500);
    }
  }
  const feature = opt('feature');
  if (feature) {
    // bring the player within reach first: obstacles (the banana tree, the fish) spawn as you approach
    const near = await page.evaluate(([kind, nth]) => {
      const r = window.__app.race, t = r.terrain;
      const list = t.features.filter(f => f.kind === kind || f.type === kind);
      const f = list[Math.min(nth, list.length - 1)];
      if (!f) return false;
      const z = Math.max(5, f.z - 30), x = t.xAt(-1.8, z);
      r.player.phys.reset({ x, y: t.height(x, z), z }, t.heading(z));
      return true;
    }, [feature, Number(opt('nth') || 0)]);
    if (near) await page.waitForTimeout(3000);
    const ok = await page.evaluate(([kind, nth]) => {
      const r = window.__app.race, t = r.terrain, V = r.camera.position.constructor;
      const list = t.features.filter(f => f.kind === kind || f.type === kind);
      const f = list[Math.min(nth, list.length - 1)];
      if (!f) return false;
      const u = f.u ?? 0, look = new V(t.xAt(u, f.z), t.heightLocal(u, f.z), f.z);
      const pos = new V(t.xAt(u + 1.5, f.z - 6), t.heightLocal(u + 1.5, f.z - 6) + 2.6, f.z - 6);
      r.freeCam = { pos, look, fov: 50 };
      return true;
    }, [feature, Number(opt('nth') || 0)]);
    if (!ok) errors.push(`tool: no feature "${feature}" on this route`);
    await page.waitForTimeout(1500);
  }
  if (screen === 'results') {
    await page.evaluate(() => window.__app.showResults(window.__app.race.results()));
    await page.waitForSelector('.results', { timeout: 30000 });
    await page.waitForTimeout(800);
  }
}

const vp = page.viewportSize();
const zoom = opt('zoom');
let clip;
if (zoom) { const [x, y, w, h] = zoom.split(',').map(Number); clip = { x: x * vp.width, y: y * vp.height, width: w * vp.width, height: h * vp.height }; }
await page.screenshot({ path: out, clip });
// count one whole frame (post-processing passes reset the counters otherwise)
const stats = await page.evaluate(async () => {
  const i = window.__app.renderer.info;
  const frame = () => new Promise(r => requestAnimationFrame(r));
  await frame(); i.autoReset = false; i.reset();
  await frame(); await new Promise(r => setTimeout(r, 0));
  const s = { drawCalls: i.render.calls, triangles: i.render.triangles, geometries: i.memory.geometries, textures: i.memory.textures, programs: i.programs?.length };
  i.autoReset = true;
  return s;
});
console.log(JSON.stringify({ out, screen, route, vehicle, quality, mobile, stats, errors }, null, 1));
await browser.close();
