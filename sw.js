const CACHE_VERSION = 'culto-v15';
const ASSETS = ['./offline.html', './style.css', './icon-192.png', './icon-512.png'];
self.addEventListener('install', ev => ev.waitUntil(caches.open(CACHE_VERSION).then(c => c.addAll(ASSETS)).then(() => self.skipWaiting())));
self.addEventListener('activate', ev => ev.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE_VERSION).map(k => caches.delete(k)))).then(() => self.clients.claim())));
const guardar = (req, res) => { if (res.ok || res.type === 'opaque') { const copia = res.clone(); caches.open(CACHE_VERSION).then(c => c.put(req, copia)); } return res; };
self.addEventListener('fetch', ev => {
  const req = ev.request, url = new URL(req.url);
  if (req.method !== 'GET' || url.hostname.endsWith('.supabase.co')) return;
  if (req.mode === 'navigate' || /\.(html|css|js)$/.test(url.pathname) && url.origin === location.origin) {
    ev.respondWith(fetch(req).then(res => guardar(req, res)).catch(async () => (await caches.match(req)) || (req.mode === 'navigate' ? caches.match('./offline.html') : Response.error())));
  } else {
    ev.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => guardar(req, res))));
  }
});
