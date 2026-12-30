/* The Cloudflare server (server/worker.js) next to the real Google script it takes over from. Run after build.sh. */
const assert = require('assert'), { test } = require('node:test'), crypto = require('crypto'), wc = crypto.webcrypto.subtle, google = require('./google.js'), house = require('./house.js'), core = require('../app/core.js');
const D = core.DAY, H1 = 36e5, iso = t => new Date(t).toISOString(), pass = s => crypto.createHash('sha256').update(s).digest('base64url');
const show = (id, title, list, eps, o) => ({ id, kind: 'anime', title, year: 2020, genres: [], ids: {}, seen: {}, list, added: 1, updated: 5, fetched: Date.now(), eps: eps.map((t, i) => ({ s: 1, n: i + 1, name: 'E' + (i + 1), at: typeof t === 'number' ? iso(t) : t, rt: 24 })), ...o });
const lib = (...l) => { const s = core.newState(); l.forEach(i => { s.items[i.id] = i; }); return s; };
const tenrai = u => /tenrai/.test(u) ? { data: [] } : /tvmaze.*updates/.test(u) ? {} : null;
function both(world) { // both servers, with one clock
  const g = google(), H = house((u, o) => { if (!/script\.google/.test(u)) return (world || tenrai)(u, o, H); if (H.down) throw new Error('no'); g.G.t = H.t; return new Response(g.g.doPost({ parameter: {}, postData: { contents: o.body } }).t); });
  g.G.world = { reply: () => null }; H.g = g; H.gk = g.P.token; return H;
}
async function phone(n) {
  const kp = await wc.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']), pub = Buffer.from(await wc.exportKey('raw', kp.publicKey)), auth = crypto.randomBytes(16);
  return { sub: { endpoint: 'https://web.push.apple.com/' + n, keys: { p256dh: pub.toString('base64url'), auth: auth.toString('base64url') } }, async open(b) { // RFC 8291, written apart from the server
    b = Buffer.from(b); const salt = b.subarray(0, 16), n = b[20], as = b.subarray(21, 21 + n), sec = Buffer.from(await wc.deriveBits({ name: 'ECDH', public: await wc.importKey('raw', as, { name: 'ECDH', namedCurve: 'P-256' }, true, []) }, kp.privateKey, 256));
    const mac = (k, ...d) => crypto.createHmac('sha256', k).update(Buffer.concat(d)).digest(), one = Buffer.from([1]), ikm = mac(mac(auth, sec), Buffer.from('WebPush: info\0'), pub, as, one), prk = mac(salt, ikm), key = mac(prk, Buffer.from('Content-Encoding: aes128gcm\0'), one).subarray(0, 16), iv = mac(prk, Buffer.from('Content-Encoding: nonce\0'), one).subarray(0, 12);
    const d = crypto.createDecipheriv('aes-128-gcm', key, iv); d.setAuthTag(b.subarray(-16)); const p = Buffer.concat([d.update(b.subarray(21 + n, -16)), d.final()]); assert.equal(p[p.length - 1], 2); return JSON.parse(p.subarray(0, -1)); } };
}
async function moved(s, world) { const H = both(world), n = Date.now(); H.g.post('push', { rev: 0, state: s, cfg: { tmdb: 'tmdbkey' } }); H.g.post('account', { name: 'vik', pass: pass('a') }); H.t = n; const r = await H.call(H.gk, 'adopt'); assert.ok(r.token, r.error); H.k = r.token; H.in = r; return H; }

test('the library moves by the login the device already has, and nobody else gets in', async () => {
  const s = lib(show('tv1', 'One', 'watching', [1e12], { seen: { '1x1': 5 }, rating: 9 }));
  const H = await moved(s); assert.equal(H.in.me.name, 'vik'); assert.ok(H.in.me.owner && H.in.me.cloud && H.in.me.google); assert.notEqual(H.k, H.gk);
  const p = await H.call(H.k, 'pull'); assert.equal(p.state.items.tv1.rating, 9); assert.deepEqual(p.state.items.tv1.seen, { '1x1': 5 });
  assert.equal((await H.call(H.gk, 'adopt')).token, H.k); // the second device arrives at the same account
  assert.match((await H.call('x'.repeat(64), 'adopt')).error, /no longer valid/); assert.match((await H.call('x'.repeat(64), 'pull')).error, /no longer valid/); assert.match((await H.call(H.gk, 'pull')).error, /no longer valid/); assert.match((await H.call(undefined, 'pull')).error, /no longer valid/);
  assert.match((await H.call(H.k, 'constructor')).error, /Unknown/);
});
test('a username and password from Google work at once, wrong ones do not, and tries are limited', async () => {
  const H = both(); H.g.post('push', { rev: 0, state: lib(show('tv1', 'One', 'plan', [])) }); H.g.post('account', { name: 'vik', pass: pass('a') });
  assert.match((await H.call(0, 'login', { name: 'vik', pass: pass('b') })).error, /do not match/); const r = await H.call(0, 'login', { name: 'Vik', pass: pass('a') }); assert.ok(r.token && r.me.owner, r.error); assert.ok((await H.call(r.token, 'pull')).state.items.tv1);
  H.down = true; assert.equal((await H.call(0, 'login', { name: 'vik', pass: pass('a') })).token, r.token); // Google is no longer needed for it
  const l = await Promise.all(Array.from({ length: 9 }, () => H.call(0, 'login', { name: 'vik', pass: pass('b') }))); assert.ok(l.every(x => /do not match/.test(x.error))); assert.match((await H.call(0, 'login', { name: 'vik', pass: pass('a') })).error, /do not match/);
  H.t += 16 * 6e4; assert.ok((await H.call(0, 'login', { name: 'vik', pass: pass('a') })).token);
});
test('someone invited on Google moves apart from the owner, whoever comes first', async () => {
  const H = both(), code = H.g.post('invite', { id: '' }).code, bro = JSON.parse(H.g.g.doPost({ parameter: {}, postData: { contents: JSON.stringify({ do: 'join', code, name: 'bro', pass: pass('c') }) } }).t); assert.ok(bro.token);
  H.g.post('push', { rev: 0, state: lib(show('tv1', 'Mine', 'plan', [])) }); H.g.post('account', { name: 'vik', pass: pass('a') });
  const b = await H.call(0, 'login', { name: 'bro', pass: pass('c') }); assert.equal(b.me.owner, false); assert.equal(Object.keys((await H.call(b.token, 'pull')).state.items).length, 0); assert.match((await H.call(b.token, 'invite')).error, /Only the owner/); assert.match((await H.call(b.token, 'leaveGoogle')).error, /Only the owner/);
  const a = await H.call(H.gk, 'adopt'); assert.ok(a.me.owner); assert.ok((await H.call(a.token, 'pull')).state.items.tv1); const l = await H.call(a.token, 'listPeople'); assert.deepEqual(l.people.map(p => p.name), ['bro']);
  await H.call(a.token, 'removePerson', { id: l.people[0].id }); assert.match((await H.call(b.token, 'pull')).error, /no longer valid/); assert.match((await H.call(0, 'login', { name: 'bro', pass: pass('c') })).error, /do not match/); assert.match((await H.call(bro.token, 'adopt')).error, /no longer valid/);
});
test('invites work here too, once, and new passwords log the old devices out', async () => {
  const H = await moved(lib()), { code } = await H.call(H.k, 'invite', { id: '' }); assert.match((await H.call(0, 'join', { code, name: 'vik', pass: pass('z') })).error, /taken/); const r = await H.call(0, 'join', { code, name: 'sis', pass: pass('z') }); assert.ok(r.token, r.error); assert.match((await H.call(0, 'join', { code, name: 'sis2', pass: pass('z') })).error, /already used/);
  const id = (await H.call(H.k, 'listPeople')).people[0].id, c2 = (await H.call(H.k, 'invite', { id })).code, r2 = await H.call(0, 'join', { code: c2, name: 'sis', pass: pass('y') }); assert.ok(r2.token !== r.token); assert.match((await H.call(r.token, 'pull')).error, /no longer/); assert.match((await H.call(0, 'login', { name: 'sis', pass: pass('z') })).error, /match/);
  const t = (await H.call(H.k, 'logoutOthers')).token; assert.match((await H.call(H.k, 'pull')).error, /no longer/); assert.match((await H.call(H.gk, 'adopt')).error, /no longer/); assert.ok((await H.call(t, 'pull')).state);
});
test('Google cannot be dropped while a library is only there', async () => {
  const H = await moved(lib()), code = H.g.post('invite', { id: '' }).code; H.g.g.doPost({ parameter: {}, postData: { contents: JSON.stringify({ do: 'join', code, name: 'late', pass: pass('l') }) } });
  assert.match((await H.call(H.k, 'leaveGoogle')).error, /Wait until late/); assert.deepEqual((await H.call(H.k, 'listPeople')).people, [{ id: '', name: 'late' }]); H.down = true; assert.match((await H.call(H.k, 'leaveGoogle')).error, /nothing was changed/); H.down = false;
  assert.ok((await H.call(0, 'login', { name: 'late', pass: pass('l') })).token); assert.equal((await H.call(H.k, 'leaveGoogle')).me.google, false);
});
test('Google stays a safety copy: changes go both ways until it is switched off', async () => {
  const H = await moved(lib(show('tv1', 'One', 'watching', [1e12, 1.1e12])));
  let p = await H.call(H.k, 'pull'); p.state.items.tv2 = show('tv2', 'Two', 'plan', [], { updated: H.t }); assert.ok((await H.call(H.k, 'push', { rev: p.rev, state: p.state })).rev); assert.ok((await H.call(H.k, 'push', { rev: p.rev, state: p.state })).conflict);
  H.g.G.t = H.t; assert.ok(JSON.parse(H.g.g.doPost({ parameter: { f: 'scrobble', k: H.gk }, postData: { contents: JSON.stringify({ title: 'One', season: 1, episode: 1, type: 'episode' }) } }).t).marked); H.g.g.doPost({ parameter: { f: 'scrobble', k: H.gk }, postData: { contents: JSON.stringify({ title: 'Unknown Film', type: 'movie' }) } }); // Scriptable still reports there
  await H.until(H.t + 31 * 6e4); p = await H.call(H.k, 'pull'); assert.ok('1x1' in p.state.items.tv1.seen); const gl = H.g.post('pull').state; assert.ok(gl.items.tv2 && '1x1' in gl.items.tv1.seen);
  assert.equal((await H.call(H.k, 'push', { rev: p.rev, state: p.state })).inbox.length, 1); assert.equal(H.g.post('push', { rev: H.g.post('pull').rev, state: gl }).inbox.length, 0);
  H.down = true; assert.match((await H.call(H.k, 'leaveGoogle')).error, /nothing was changed/); H.down = false; H.t += D; assert.equal((await H.call(H.k, 'leaveGoogle')).me.google, false); H.out = 0; await H.until(H.t + 2 * H1); assert.ok((await H.call(H.k, 'pull')).state.items.tv2); assert.equal((await H.call(H.gk, 'adopt')).token, H.k);
});
test('a season Google found first is still told here, once', async () => {
  const H = await moved(lib(show('tv1', 'One', 'done', [1e12], { seen: { '1x1': 1 } }))), ph = await phone('a'); await H.call(H.k, 'pushSave', { sub: ph.sub }); H.g.G.t = H.t + 6e4; H.g.g.notify([{ id: 'tv1', title: 'New season announced', body: 'One 2' }, { id: 'tv1', title: 'One', body: 'New episode: S01 E09' }]);
  await H.until(H.t + 3 * H1); assert.equal(H.sent.length, 1); assert.equal((await ph.open(H.sent[0].o.body)).body, 'One 2');
});
test('notifications go out on the minute, sealed and signed, and are kept for a phone that was offline', async () => {
  const at = Date.now() + 3 * H1 + 1234, H = await moved(lib(show('tv1', 'One', 'watching', [1e12, at, at + 5 * D]), show('tv3', 'No', 'dropped', [at]))), ph = await phone('a'); await H.call(H.k, 'push', { ...await H.call(H.k, 'pull'), cfg: { site: 'https://x.github.io/reelmark/', tz: 'Asia/Kolkata' } });
  assert.match((await H.call(H.k, 'pushSave', { sub: { endpoint: 'https://evil.example/push.apple.com/', keys: { p256dh: 'a', auth: 'b' } } })).error, /not known/); await H.call(H.k, 'pushSave', { sub: ph.sub }); assert.ok((await H.call(H.k, 'pushTest')).ok); assert.equal((await ph.open(H.sent[0].o.body)).title, 'Notifications are on');
  const [, t, k] = H.sent[0].o.headers.Authorization.match(/^vapid t=(.+), k=(.+)$/), [a, b, sg] = t.split('.'); assert.equal(k, H.in.pushKey); assert.equal(JSON.parse(Buffer.from(b, 'base64url')).aud, 'https://web.push.apple.com');
  assert.ok(await wc.verify({ name: 'ECDSA', hash: 'SHA-256' }, await wc.importKey('raw', Buffer.from(k, 'base64url'), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']), Buffer.from(sg, 'base64url'), Buffer.from(a + '.' + b)));
  await H.until(at + 6 * H1); assert.equal(H.sent.length, 2); assert.ok(H.sent[1].t >= at && H.sent[1].t < at + 5000, 'late by ' + (H.sent[1].t - at)); const n = await ph.open(H.sent[1].o.body); assert.match(n.body, /S01 E02/); assert.equal((await H.call(H.k, 'missed')).notes.pop().t, n.t);
  H.gone = true; await H.until(at + 5 * D + H1); assert.equal(H.sent.length, 3); H.gone = false; assert.match((await H.call(H.k, 'pushTest')).error, /not delivered/); // Apple said that phone is gone
});
test('dates without a time follow the clock where you live', async () => {
  const d = core.localDay(Date.now() + 3 * D), H = await moved(lib(show('tv1', 'One', 'plan', [d]))), ph = await phone('a'); await H.call(H.k, 'pushSave', { sub: ph.sub }); for (const [tz, utc] of [['Asia/Kolkata', 'T03:30:00Z'], ['America/New_York', '']]) { const p = await H.call(H.k, 'pull'); await H.call(H.k, 'push', { rev: p.rev, state: p.state, cfg: { tz } }); if (!utc) assert.ok(H.h.get('owner:nextOut') > Date.parse(d + 'T12:00:00Z')); else assert.equal(H.h.get('owner:nextOut'), Date.parse(d + utc)); }
  const p = await H.call(H.k, 'pull'); await H.call(H.k, 'push', { rev: p.rev, state: p.state, cfg: { tz: 'Asia/Kolkata' } }); await H.until(Date.parse(d + 'T03:31:00Z')); assert.equal(H.sent.length, 1);
  assert.ok((await H.call(H.k, 'dailies')).days.length >= 2); const x = (await H.call(H.k, 'dailies')).days[0]; assert.ok((await H.call(H.k, 'daily', { slot: x.slot })).state.items.tv1);
});
test('tracking: the iPhone script, waiting titles, Siri, the widget and undo', async () => {
  const n = Date.now(), H = await moved(lib(show('tv1', 'One Piece', 'watching', [n - 9 * D, n - 8 * D, n - 7 * D]))), post = async b => (await H.raw(b, '?f=scrobble&k=' + H.k)).json();
  assert.deepEqual((await post({ items: [{ title: 'One Piece', season: 1, episode: 1, type: 'episode', at: n - 1000, service: 'Crunchyroll' }, { title: 'One Piece', season: 1, episode: 1, type: 'episode', at: n - 1000, service: 'Crunchyroll' }, { title: 'New Thing', season: 1, episode: 1, type: 'episode', at: n - 1000, service: 'Crunchyroll' }] })).items, ['marked', 'known', 'waiting']);
  assert.ok((await post({ beat: [{ name: 'Netflix', ok: true }] })).ok); assert.ok((await H.call(H.k, 'pull')).beats.Netflix.ok);
  let w = await H.call(H.k, 'widget', {}); assert.equal(w.rows[0].key, '1x2'); w = await H.call(H.k, 'widget', { tap: 'mark|tv1|1x2' }); assert.equal(w.rows[0].key, '1x3'); assert.equal(w.undo, 'One Piece'); w = await H.call(H.k, 'widget', { tap: 'undo' }); assert.equal(w.rows[0].key, '1x2');
  assert.match(await (await H.raw(undefined, '?f=say&k=' + H.k + '&q=' + encodeURIComponent('I finished episode 3 of One Piece'))).text(), /One Piece/); assert.ok('1x3' in (await H.call(H.k, 'pull')).state.items.tv1.seen);
  for (const [f, re] of [['ical', /BEGIN:VCALENDAR/], ['rss', /<rss/], ['json', /"One Piece"/], ['csv', /One Piece/]]) assert.match(await (await H.raw(undefined, '?f=' + f + '&k=' + H.k)).text(), re); assert.match(await (await H.raw(undefined)).text(), /server is running/); assert.doesNotMatch(await (await H.raw(undefined)).text(), new RegExp(H.k));
  H.t += 3 * D; await H.until(H.t + D); assert.ok((await H.call(H.k, 'missed')).notes.some(x => /Tracking has stopped for Netflix/.test(x.title)));
});
test('shared lists keep their old links, and stop when you say so', async () => {
  const s = lib(show('tv1', 'One', 'watching', [])); s.lists.l1 = { id: 'l1', name: 'Best', items: ['tv1'], updated: 1 }; s.lists.l2 = { id: 'l2', name: 'Two', items: ['tv1'], updated: 1 }; const H = both(); H.g.post('push', { rev: 0, state: s }); H.g.post('account', { name: 'vik', pass: pass('a') }); const old = H.g.post('share', { list: 'l1' }).id, k = (await H.call(H.gk, 'adopt')).token;
  assert.equal((await H.call(0, 'shared', { id: old })).name, 'Best'); assert.equal((await H.call(k, 'share', { list: 'l1' })).id, old); H.down = true; H.t += H1; assert.equal((await H.call(0, 'shared', { id: old })).name, 'Best'); const two = (await H.call(k, 'share', { list: 'l2' })).id; assert.equal((await H.call(0, 'shared', { id: two })).name, 'Two');
  H.down = false; await H.call(k, 'unshare', { list: 'l1' }); assert.match((await H.call(0, 'shared', { id: old })).error, /no longer shared/); assert.match((await H.call(0, 'shared', { id: '../x' })).error, /no longer/);
});
test('a big library is checked in pieces that stay inside the free limits', async () => {
  const l = []; for (let i = 1; i <= 150; i++) l.push(show('tv' + i, 'Show ' + i, 'done', [1e12], { seen: { '1x1': 1 }, fetched: 1, mal: { 1: 1000 + i } }));
  const H = await moved(lib(...l), u => { let m; if (/updates/.test(u)) return {}; if (m = u.match(/tvmaze.com\/shows\/(\d+)/)) return { id: +m[1], name: 'Show ' + m[1], type: 'Animation', language: 'Japanese', genres: ['Anime'], status: 'Running', externals: {}, _embedded: { episodes: [{ season: 1, number: 1, name: 'E1', airstamp: iso(1e12) }] } };
    if (/anime\?order/.test(u)) return { data: [] }; if (/relations/.test(u)) return { data: /1007/.test(u) ? [{ relation: 'Sequel', entry: [{ mal_id: 2007, type: 'anime' }] }] : [] }; if (/anime\/2007/.test(u)) return { data: { mal_id: 2007, title: 'Show 7 Season 2', type: 'TV', status: 'Not yet aired', aired: { string: 'Apr 2027 to ?' } } }; return null; }), ph = await phone('a');
  await H.call(H.k, 'pushSave', { sub: ph.sub }); const t = H.t; await H.until(t + 6 * H1); assert.ok(H.most <= 50, 'asked ' + H.most + ' in one run'); const s = (await H.call(H.k, 'pull')).state; assert.ok(s.sweptAt > t, 'not finished'); assert.equal(s.items.tv7.list, 'plan'); assert.equal(H.sent.length, 1); assert.match((await ph.open(H.sent[0].o.body)).body, /Season 2, expected Apr 2027/); assert.deepEqual(H.warn, []);
});
test('one bad reply never stops the clock', async () => { const H = await moved(lib(show('tv1', 'One', 'watching', [Date.now() + 5 * H1]))), ph = await phone('a'); await H.call(H.k, 'pushSave', { sub: ph.sub }); H.down = true; const tell = H.h.newDay; H.h.newDay = () => { H.h.my('owner').set('nextDay', H.t + H1); throw new Error('x'); }; await H.until(H.t + 6 * H1); assert.equal(H.sent.length, 1); assert.ok(H.alarm); });
test('watching together, and MyAnimeList asks for its key once', async () => {
  const H = await moved(lib()), r = await H.call(0, 'join', { code: (await H.call(H.k, 'invite', { id: '' })).code, name: 'sis', pass: pass('z') }), v = [{ id: 'tv5', title: 'Five', kind: 'tv', v: 1 }]; await H.call(H.k, 'together', { votes: v }); assert.equal((await H.call(r.token, 'together', {})).deck.length, 1); assert.deepEqual((await H.call(r.token, 'together', { votes: v })).matches[0].who, ['vik']);
  assert.ok((await H.call(H.k, 'malLogin')).need); assert.match((await H.call(H.k, 'malLogin', { client: 'a'.repeat(32) })).url, /^https:\/\/myanimelist\.net\/.*client_id=a{32}/); assert.ok((await H.call(r.token, 'malLogin')).url);
});
test("Crunchyroll's catalogue is kept per country, names only, and only for people with a login", async () => {
  const H = await moved(lib(show('tv1', 'One', 'plan', []))), send = async (k, b) => (await H.raw(b, '?f=scrobble&k=' + k)).json(), r = await send(H.k, { shelf: { country: 'IN', titles: ['Black Clover', ...Array.from({ length: 60 }, (_, i) => 'Show: ' + i)] } });
  assert.equal(r.n, 61); assert.ok((await H.call(H.k, 'shelf', { c: 'IN' })).titles.includes('black clover')); assert.deepEqual((await H.call(H.k, 'shelf', { c: 'US' })).titles, []); assert.match((await send(H.k, { shelf: { country: 'IN', titles: ['a'] } })).error, /not complete/); assert.match((await H.call('x'.repeat(64), 'shelf', { c: 'IN' })).error, /no longer valid/);
});
test('direct links: the owner adds the key, answers are kept, and a refusal is not asked again at once', async () => {
  const asked = []; let status = 200; const opt = (name, type, link, addon) => ({ service: { id: name, name }, type, link, addon }), H = await moved(lib(show('tv1', 'One', 'plan', [])), (u, o) => { if (!/movieofthenight/.test(u)) return { data: [] }; asked.push([u, o.headers['X-API-Key']]); if (o.headers['X-API-Key'] === 'wrong-key-wrong-key') return new Response('{}', { status: 403 }); if (status !== 200) return new Response('{}', { status }); if (/countries/.test(u)) return {}; if (/404/.test(u)) return null; return { streamingOptions: { in: [opt('Apple TV', 'buy', 'https://tv.apple.com/x'), opt('JioHotstar', 'subscription', 'https://www.hotstar.com/in/movies/x/1'), opt('Prime Video', 'addon', 'https://www.primevideo.com/y', { id: 'l', name: 'Lionsgate Play' }), opt('Bad', 'free', 'javascript:alert(1)')] } }; });
  const sis = await H.call(0, 'join', { code: (await H.call(H.k, 'invite', { id: '' })).code, name: 'sis', pass: pass('z') }), ask = (k, id) => H.call(k, 'links', { id, movie: true, c: 'IN' });
  assert.deepEqual((await ask(H.k, 5)).list, []); assert.equal(asked.length, 0); assert.match((await H.call(sis.token, 'linkKey', { key: 'k'.repeat(32) })).error, /owner/); assert.match((await H.call(H.k, 'linkKey', { key: 'wrong-key-wrong-key' })).error, /did not accept/);
  assert.equal((await H.call(H.k, 'linkKey', { key: 'k'.repeat(32) })).me.links, true); const l = (await ask(H.k, 5)).list; assert.deepEqual(l.map(x => x.name), ['JioHotstar', 'Lionsgate Play', 'Apple TV']); assert.equal(l[0].url, 'https://www.hotstar.com/in/movies/x/1'); assert.match(asked.at(-1)[0], /\/v4\/shows\/movie\/5\?country=in&series_granularity=show$/);
  const n = asked.length; await ask(sis.token, 5); assert.equal(asked.length, n); await ask(H.k, 404); await ask(H.k, 404); assert.equal(asked.length, n + 1); H.t += 15 * D; status = 429; assert.equal((await ask(H.k, 5)).list.length, 3); await ask(H.k, 6); assert.equal(asked.length, n + 2); H.t += 7 * H1; status = 200; assert.equal((await ask(H.k, 6)).list.length, 3);
  assert.doesNotMatch(JSON.stringify(await H.call(H.k, 'pull')) + JSON.stringify(await H.call(sis.token, 'account', { name: 'sis', pass: pass('z') })), /k{32}/); assert.equal((await H.call(H.k, 'linkKey', { key: '' })).me.links, false);
});
