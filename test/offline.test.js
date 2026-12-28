/* A phone that was offline: Apple hands over one message only, and the rest must still appear. Runs the real app/sw.js. */
const assert = require('assert'), { test } = require('node:test'), fs = require('fs'), vm = require('vm'), google = require('./google.js');
function phone(ask) { // a stand-in for the part of the iPhone that receives messages
  const kv = { link: { url: 'https://h/', k: 'k' } }, on = {}, shown = [], P = { t: 1e12, net: true };
  const req = f => { const r = {}; setImmediate(() => { r.result = f(); r.onsuccess && r.onsuccess(); }); return r; };
  class Clock extends Date { static now() { return P.t; } }
  const g = { console, setTimeout, clearTimeout, setImmediate, URL, AbortController, Date: Clock, caches: {}, location: {}, clients: {}, indexedDB: { open: () => req(() => ({ close() { }, transaction: () => ({ objectStore: () => ({ get: k => req(() => kv[k] && JSON.parse(JSON.stringify(kv[k]))), put: (v, k) => req(() => { kv[k] = JSON.parse(JSON.stringify(v)); }) }) }) })) },
    fetch: async (u, o) => { if (!P.net) throw new Error('offline'); return { json: async () => JSON.parse(JSON.stringify(ask(JSON.parse(o.body)))) }; } };
  g.self = { addEventListener: (n, f) => { on[n] = f; }, registration: { scope: 'https://x/', showNotification: async (title, o) => { const old = shown.findIndex(s => o.tag && s.tag === o.tag); if (old >= 0) shown.splice(old, 1); shown.push({ title, ...o }); } }, clients: {} };
  vm.createContext(g); vm.runInContext(fs.readFileSync(__dirname + '/../app/sw.js', 'utf8'), g);
  const fire = (n, e) => { let p; on[n]({ ...e, waitUntil: x => { p = x; } }); return p; };
  return Object.assign(P, { shown, kv, titles: () => shown.map(s => s.title), push: d => fire('push', { data: d ? { json: () => JSON.parse(JSON.stringify(d)) } : null }), open: d => fire('message', { data: d }) });
}
const helper = () => { const x = google(), out = []; x.g.post = (s, note) => { out.push(note); return { code: 201, text: '' }; }; x.post('pushSave', { sub: { endpoint: 'https://web.push.apple.com/a', keys: { p256dh: 'a', auth: 'b' } } }); const p = phone(b => b.do === 'missed' ? x.post('missed') : {}); return { x, out, p, at: t => { x.G.t = p.t = t; } }; };
const T = 1.8e12, H = 36e5, note = n => ({ id: 'tv' + n, title: 'Show ' + n, body: 'New episode: S01 E0' + n });

test('online: every note is shown once', async () => {
  const { x, out, p, at } = helper(); for (let n = 1; n <= 3; n++) { at(T + n * H); x.g.notify(note(n)); await p.push(out.pop()); } assert.deepEqual(p.titles(), ['Show 1', 'Show 2', 'Show 3']);
});
test('offline: whichever message Apple kept, all the missed ones appear, once', async () => {
  for (const kept of [0, 1, 2]) {
    const { x, out, p, at } = helper(); at(T); x.g.notify(note(1)); await p.push(out.pop()); for (let n = 2; n <= 4; n++) { at(T + n * H); x.g.notify(note(n)); }
    at(T + 9 * H); await p.push(out[kept]); assert.deepEqual(p.titles().sort(), ['Show 1', 'Show 2', 'Show 3', 'Show 4']);
    await p.open(x.post('missed')); at(T + 10 * H); x.g.notify(note(5)); await p.push(out.pop()); assert.equal(p.shown.length, 5);
  }
});
test('nothing arrived at all: opening the app shows them', async () => {
  const { x, out, p, at } = helper(); at(T); x.g.notify(note(1)); await p.push(out.pop()); at(T + H); x.g.notify(note(2)); at(T + 2 * H); await p.open(x.post('pull').missed || x.post('missed')); assert.deepEqual(p.titles(), ['Show 1', 'Show 2']); await p.open(x.post('missed')); assert.equal(p.shown.length, 2);
});
test('several at the same minute go as one message', async () => {
  const { x, out, p, at } = helper(); at(T); x.g.notify([1, 2, 3].map(note)); assert.equal(out.length, 1); await p.push(out[0]); assert.deepEqual(p.titles(), ['Show 1', 'Show 2', 'Show 3']);
  at(T + H); x.g.notify([1, 2, 3, 4, 5, 6].map(n => ({ id: 'tv' + n, title: 'నమస్తే ' + n, body: 'అ'.repeat(290) }))); const m = out.pop(); assert.ok(Buffer.byteLength(JSON.stringify(m)) <= 3100 && m.more); await p.push(m); assert.equal(p.shown.length, 9); // what did not fit is asked for
});
test('many missed are summed up, tests are not repeated, and old ones are left', async () => {
  const { x, out, p, at } = helper(); at(T); x.post('pushTest'); await p.push(out.pop()); for (let n = 1; n <= 9; n++) { at(T + n * H); x.g.notify(note(n)); } at(T + 20 * H); await p.push(out.pop());
  assert.equal(p.shown.length, 1 + 1 + 1 + 5); assert.ok(p.titles().includes('3 more while you were offline')); assert.equal(p.titles().filter(t => t === 'Notifications are on').length, 1); at(T + 9 * 24 * H); assert.equal(x.post('missed').notes.length, 0);
});
test('a phone that asks for the first time gets no old notes, and no answer from the helper still shows the message', async () => {
  const { x, out, p, at } = helper(); for (let n = 1; n <= 3; n++) { at(T + n * H); x.g.notify(note(n)); } at(T + 9 * H); await p.open(x.post('missed')); assert.equal(p.shown.length, 0); x.g.notify(note(4)); p.net = false; await p.push(out.pop()); assert.deepEqual(p.titles(), ['Show 4']); await p.push(null); assert.equal(p.titles()[1], 'Reelmark');
});
