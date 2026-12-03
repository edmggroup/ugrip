/* UG Research service worker — opens instantly from the device copy; data always comes live from the backend */
const CACHE = 'ugr-v1.2.0';
const SHELL = ['./', './index.html', './manifest.webmanifest', './icon-192.png', './icon-512.png'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
async function notifyUpdate() {
  const cs = await self.clients.matchAll({ type: 'window' });
  cs.forEach(c => c.postMessage({ type: 'ugr-updated' }));
}
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (/script\.google(usercontent)?\.com$/.test(url.hostname)) return;       // never cache the backend
  if (req.mode === 'navigate') {
    // stale-while-revalidate: answer from the device copy at once, fetch the latest in the background
    e.respondWith((async () => {
      const cache = await caches.open(CACHE);
      const cached = await cache.match('./index.html');
      const oldText = cached ? cached.clone().text() : Promise.resolve(null);   // read before the original is handed to the page
      const net = fetch(req).then(async r => {
        if (r && r.ok && r.type === 'basic') {
          const fresh = await r.clone().text();
          const old = await oldText;
          await cache.put('./index.html', new Response(fresh, { headers: { 'Content-Type': 'text/html; charset=utf-8' } }));
          if (old !== null && old !== fresh) { await cache.put('./__ugr_updated', new Response(String(Date.now()))); notifyUpdate(); }
        }
        return r;
      }).catch(() => null);
      if (cached) { e.waitUntil(net); return cached; }
      return (await net) || new Response('<h1>Offline</h1><p>Connect to the internet and reload.</p>', { headers: { 'Content-Type': 'text/html' } });
    })());
    return;
  }
  if (url.origin === location.origin || /cdn\.sheetjs\.com|cdn\.jsdelivr\.net|unpkg\.com/.test(url.hostname)) {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(r => {
      if (r.ok) { const c = r.clone(); caches.open(CACHE).then(x => x.put(req, c)); }
      return r;
    })));
  }
});
