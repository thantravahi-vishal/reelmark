/* Keeps the app itself available offline. Your library is stored separately, in the phone's own database. */
const V = 'reelmark-85', FILES = ['./', 'index.html', 'app.css', 'config.js', 'core.js', 'list.html', 'list.js', 'sweep.js', 'smart.js', 'api.js', 'importers.js', 'intro.js', 'look.js', 'ui.js', 'extra.js', 'account.js', 'google-helper.txt', 'crunchyroll.js', 'simkl-export.txt', 'manifest.webmanifest', 'icon-180.png', 'icon-192.png', 'icon-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(V).then(c => c.addAll(FILES.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(k => Promise.all(k.filter(x => x !== V && x !== 'pics').map(x => caches.delete(x)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url); if (e.request.method !== 'GET') return;
  if (u.origin === location.origin) // newest version first, the saved copy when offline
    e.respondWith(fetch(e.request.url, { cache: 'no-cache' }).then(r => { if (r.ok) { const c = r.clone(); caches.open(V).then(x => x.put(e.request, c)); } return r; }).catch(() => caches.match(e.request, { ignoreSearch: true })));
  else if (/^fonts\./.test(u.hostname)) e.respondWith(caches.match(e.request).then(m => m || fetch(e.request).then(r => { const c = r.clone(); caches.open(V).then(x => x.put(e.request, c)); return r; })));
});

/* Notifications. Apple keeps only one waiting message per app while a phone is offline, and does not promise which one.
   So the helper keeps the last days' notes, and whatever arrives makes this ask for the others. Each note has its time as its number;
   this device remembers which numbers it has shown. */
const db = () => new Promise((ok, no) => { const r = indexedDB.open('reelmark', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onerror = () => no(r.error); r.onsuccess = () => ok(r.result); });
const kv = async (key, value) => { try { const d = await db(); return await new Promise(ok => { const st = d.transaction('kv', value === undefined ? 'readonly' : 'readwrite').objectStore('kv'), q = value === undefined ? st.get(key) : st.put(value, key); q.onsuccess = () => { ok(q.result); d.close(); }; q.onerror = () => { ok(null); d.close(); }; }); } catch (e) { return null; } };
async function helper(what) {
  const l = await kv('link'); if (!l) return null; const c = new AbortController(), t = setTimeout(() => c.abort(), 12000);
  try { const r = await fetch(l.url, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ k: l.k, do: what }), signal: c.signal }); return await r.json(); } catch (e) { return null; } finally { clearTimeout(t); }
}
const FRESH = 12e4, show = n => self.registration.showNotification(String(n.title || 'Reelmark'), { body: String(n.body || ''), icon: 'icon-192.png', ...(n.t ? { tag: 'n' + n.t, timestamp: n.t } : {}), data: { id: /^(tv|mv|ma|ow|x)\d+$/.test(n.id) ? n.id : '' } });
let line = Promise.resolve(); // one at a time, so two messages that arrive together do not both show the same note
const inLine = f => line = line.then(f, f).catch(() => { });
const seen = async () => (await kv('shown')) || null;
async function remember(m, list) { const ids = new Set([...m.ids, ...list.map(n => n.t).filter(Boolean)]); m.ids = [...ids].sort((a, b) => a - b).slice(-120); await kv('shown', m); }
// Shows what this device has not shown yet. `all` also takes notes so new that their own message may still be on its way.
async function catchUp(r, all) {
  const l = r && Array.isArray(r.notes) ? r.notes : null; if (!l) return 0; const now = r.now || Date.now(); let m = await seen();
  if (!m) { m = { from: now - FRESH, ids: [] }; await kv('shown', m); } // the first time: nothing from before counts as missed
  const miss = l.filter(n => n.t > m.from && !m.ids.includes(n.t) && (all || n.t < now - FRESH)).sort((a, b) => a.t - b.t); if (!miss.length) return 0;
  await remember(m, miss); const one = miss.length > 6 ? miss.slice(-5) : miss, rest = miss.slice(0, miss.length - one.length);
  if (rest.length) await show({ title: rest.length + ' more while you were offline', body: rest.map(n => n.title).join(', ').slice(0, 300) });
  for (const n of one) await show(n); return miss.length;
}
async function pushed(data) {
  let n = null; try { n = data && data.json(); } catch (e) { }
  if (n && n.title) {
    const l = [n, ...(n.also || [])]; let m = await seen(); if (!m) m = { from: (n.t || Date.now()) - 1, ids: [] };
    for (const x of l) await show(x); await remember(m, l); await catchUp(await helper('missed'), !!n.more); return;
  }
  const r = await helper('missed'); if (await catchUp(r, true)) return; // it came empty: the helper knows what it was about
  const last = r && r.notes && r.notes[r.notes.length - 1]; await show(last || { title: 'Reelmark', body: 'Something on your lists is out.' });
}
self.addEventListener('push', e => e.waitUntil(inLine(() => pushed(e.data))));
self.addEventListener('message', e => { const d = e.data || {}; if (d.notes) e.waitUntil(inLine(() => catchUp(d, false))); }); // the app was opened and read the notes itself
self.addEventListener('notificationclick', e => {
  e.notification.close(); const id = e.notification.data && e.notification.data.id, url = new URL(id ? './#t-' + id : './', self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: 'window' }).then(async w => { if (w[0]) { try { await w[0].navigate(url); } catch (x) { } return w[0].focus(); } return self.clients.openWindow(url); }));
});
