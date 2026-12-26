/* Keeps the app itself available offline. Your library is stored separately, in the phone's own database. */
const V = 'reelmark-55', FILES = ['./', 'index.html', 'app.css', 'config.js', 'core.js', 'list.html', 'list.js', 'sweep.js', 'smart.js', 'api.js', 'importers.js', 'intro.js', 'look.js', 'ui.js', 'extra.js', 'account.js', 'google-helper.txt', 'crunchyroll.js', 'simkl-export.txt', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== V && x !== 'pics').map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET') return;
  if (u.origin === location.origin) // newest version first, the saved copy when offline
    e.respondWith(fetch(e.request.url, { cache: 'no-cache' }).then(r => { if (r.ok) { const c = r.clone(); caches.open(V).then(x => x.put(e.request, c)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
  else if (/^fonts\./.test(u.hostname)) e.respondWith(caches.match(e.request).then(m => m || fetch(e.request).then(r => { const c = r.clone(); caches.open(V).then(x => x.put(e.request, c)); return r; })));
});

/* Notifications. Normally the message arrives sealed inside the push; if it is empty, ask the helper what it was about. */
const kv = key => new Promise(ok => { const r = indexedDB.open('reelmark', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onerror = () => ok(null); r.onsuccess = () => { const g = r.result.transaction('kv').objectStore('kv').get(key); g.onsuccess = () => ok(g.result); g.onerror = () => ok(null); }; });
async function message(e) {
  try { if (e.data) return e.data.json(); } catch (x) { }
  try { const l = await kv('link'), c = new AbortController(); setTimeout(() => c.abort(), 8000); const r = await fetch(l.url, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ k: l.k, do: 'note' }), signal: c.signal }), n = await r.json(); if (n.title) return n; } catch (x) { }
  return { id: '', title: 'Reelmark', body: 'Something on your lists is out.' };
}
self.addEventListener('push', e => e.waitUntil(message(e).then(n => self.registration.showNotification(String(n.title || 'Reelmark'), { body: String(n.body || ''), icon: 'icon-192.png', data: { id: /^(tv|mv)\d+$/.test(n.id) ? n.id : '' } }))));
self.addEventListener('notificationclick', e => {
  e.notification.close(); const id = e.notification.data && e.notification.data.id, url = new URL(id ? './#t-' + id : './', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(async w => { if (w[0]) { try { await w[0].navigate(url); } catch (x) { } return w[0].focus(); } return self.clients.openWindow(url); }));
});
