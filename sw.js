// Hors ligne : on garde l'app et l'audio en cache après la première visite.
const V = 'zeri-v1';
const CORE = ['./', 'index.html', 'app.js', 'lesson1.js', 'manifest.webmanifest', 'icon.svg', 'icon-192.png', 'audio/index.json', 'silence.mp3'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(CORE)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  if (u.pathname.includes('/audio/') && u.pathname.endsWith('.mp3')) // audio : cache d'abord
    e.respondWith(caches.match(e.request).then(r => r || fetch(e.request).then(res => { const c = res.clone(); caches.open(V).then(x => x.put(e.request, c)); return res; })));
  else // reste : réseau d'abord, cache si hors ligne
    e.respondWith(fetch(e.request).then(res => { const c = res.clone(); caches.open(V).then(x => x.put(e.request, c)); return res; }).catch(() => caches.match(e.request)));
});
