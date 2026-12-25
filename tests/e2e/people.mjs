// Line-up of characters in neutral light, for judging clothes and poses up close.
//   CHROME=... node tests/e2e/people.mjs <out.png> <role[:clip][:seed],...> [--back] [--side] [--close]
import { createRequire } from 'module';
const require = createRequire(import.meta.url);
let pw;
try { pw = require('playwright'); } catch { pw = require(process.env.HOME + '/.npm-global/lib/node_modules/playwright'); }
const [out, spec, ...flags] = process.argv.slice(2);
const browser = await pw.chromium.launch({ executablePath: process.env.CHROME || undefined, args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
page.setDefaultTimeout(180000);
const errors = [];
page.on('pageerror', e => errors.push(e.message));
page.on('console', m => { if (m.type() === 'error') errors.push(m.text().slice(0, 400)); });
await page.goto(process.env.URL || 'http://localhost:5177/');
await page.waitForSelector('.main-menu');
const info = await page.evaluate(async ([spec, flags]) => {
  // the exact module instances the page runs (the dev server versions the addresses after an edit)
  const loaded = re => performance.getEntriesByType('resource').map(e => e.name).find(n => re.test(n));
  const THREE = await import(loaded(/deps\/three\.js/));
  const { createCharacter } = await import(loaded(/world\/characters\.js/));
  const { mulberry32 } = await import(loaded(/world\/terrain\.js/));
  const T = window.__lab = THREE;
  const scene = new T.Scene(); scene.background = new T.Color(0x8fa3ad);
  scene.add(new T.HemisphereLight(0xdfeaf5, 0x7a6a50, 1.5));
  const sun = new T.DirectionalLight(0xfff1dc, 3); sun.position.set(3, 5, 4); scene.add(sun);
  const list = spec.split(','), stats = [];
  list.forEach((s, i) => {
    const [role, clip, seed, product] = s.split(':');
    const c = createCharacter(role, mulberry32(Number(seed || i + 1)), product ? { product } : {});
    c.play(clip || 'idle'); c.update(0.6);
    c.root.position.x = (i - (list.length - 1) / 2) * 1.0;
    c.root.rotation.y = flags.includes('--back') ? Math.PI : flags.includes('--side') ? Math.PI / 2 : 0.25;
    scene.add(c.root);
    let tris = 0, meshes = 0;
    c.root.traverse(o => { if (o.isMesh && o.visible) { meshes++; tris += (o.geometry.index?.count || o.geometry.attributes.position.count) / 3; } });
    stats.push({ role, meshes, tris });
  });
  const cam = new T.PerspectiveCamera(30, 1280 / 720, 0.1, 50);
  const close = flags.includes('--close');
  const w = Math.max(1.9, list.length * 1.0 / (1280 / 720));
  cam.position.set(0, close ? 1.5 : 1.2, (close ? 0.75 : w) / 2 / Math.tan(15 * Math.PI / 180) + 0.3); cam.lookAt(0, close ? 1.45 : 0.9, 0);
  const canvas = document.createElement('canvas'); canvas.width = 1280; canvas.height = 720;
  canvas.style.cssText = 'position:fixed;inset:0;z-index:99999'; document.body.append(canvas);
  const r = new T.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true }); r.setSize(1280, 720, false);
  r.toneMapping = T.ACESFilmicToneMapping; r.render(scene, cam); r.render(scene, cam);
  return stats;
}, [spec, flags]);
await page.screenshot({ path: out });
console.log(JSON.stringify({ info, errors }));
await browser.close();
