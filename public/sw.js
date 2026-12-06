// Offline cache: cache-first only for files whose name changes with their content (the hashed
// build output); everything else, models and textures included, is network-first so a new deploy
// shows up, with the cache as the offline fallback.
const CACHE = 'edb-v2';
self.addEventListener('install', e => self.skipWaiting());
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || !req.url.startsWith(self.location.origin)) return;
  const hashed = /\/assets\/[^/]+-[A-Za-z0-9_-]{8}\.(js|css|wasm|webp|png|svg|jpg|woff2)$/.test(req.url);
  if (hashed) {
    e.respondWith(caches.open(CACHE).then(c => c.match(req).then(hit => hit || fetch(req).then(r => { if (r.ok) c.put(req, r.clone()); return r; }))));
  } else {
    e.respondWith(fetch(req).then(r => { const copy = r.clone(); caches.open(CACHE).then(c => c.put(req, copy)); return r; }).catch(() => caches.match(req)));
  }
});
