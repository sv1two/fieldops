/* Keeps the page's own files for use without internet: newest copy when online, the stored one when not. */
const NAME = 'fieldops-1', FILES = ['./', 'index.html', 'app.js', 'data.js', 'icons.js', 'manifest.json', 'icon.svg'];
self.addEventListener('install', e => e.waitUntil(caches.open(NAME).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(n => n.startsWith('fieldops-') && n !== NAME).map(n => caches.delete(n)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => { if (r.ok) { const c = r.clone(); caches.open(NAME).then(s => s.put(e.request, c)); } return r; }).catch(() => caches.match(e.request).then(r => r || Response.error())));
});
