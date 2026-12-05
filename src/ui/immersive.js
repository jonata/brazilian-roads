// Mobile: go fullscreen and lock to landscape where the browser allows it (Android Chrome; both
// need a tap), and cover portrait mode with a "turn your phone" card everywhere else (iPhone
// Safari has neither API for web pages).
import { isMobile } from '../quality.js';

export function enterImmersive() {
  if (!isMobile()) return;
  const el = document.documentElement;
  const lock = () => screen.orientation?.lock?.('landscape').catch(() => {});
  if (document.fullscreenElement || !document.fullscreenEnabled || !el.requestFullscreen) { lock(); return; }
  el.requestFullscreen({ navigationUI: 'hide' }).then(lock, () => {});
}

export function setupImmersive(app) {
  if (!isMobile()) return;
  document.body.classList.add('mobile');
  const card = document.createElement('div');
  card.id = 'rotate';
  document.body.appendChild(card);
  const text = () => {
    card.innerHTML = `<div class="rotate-phone"></div><b>${app.settings.lang === 'en' ? 'Turn your phone sideways' : 'Gire o celular'}</b>`;
  };
  text();
  matchMedia('(orientation: portrait)').addEventListener('change', text);
  // the first tap anywhere asks for fullscreen; starting a race asks again (see App.startRace)
  const first = () => { enterImmersive(); window.removeEventListener('pointerup', first); };
  window.addEventListener('pointerup', first);
}
