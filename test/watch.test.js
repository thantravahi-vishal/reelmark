const assert = require('assert'), { test } = require('node:test'), fs = require('fs'), vm = require('vm'), crypto = require('crypto'), wc = crypto.webcrypto.subtle;
const core = require('../app/core.js'); Object.assign(global, core, { airedEps: (i, n) => i.eps.filter(e => core.epTime(e) <= n) }); const sw = require('../app/sweep.js');
const NOW = Date.now(), D = core.DAY, iso = t => new Date(t).toISOString(), day = t => core.localDay(t);
const S = (id, name, eps, o) => ({ id, name, type: 'Scripted', genres: ['Drama'], status: 'Running', premiered: '2020-01-01', externals: { imdb: 'tt' + (1000000 + id) }, _embedded: { episodes: eps.map((t, i) => ({ season: 1, number: i + 1, name: 'E' + (i + 1), airstamp: iso(t) })), cast: [] }, ...o });
const M = (id, title, date, set, o) => ({ id, title, release_date: date, genres: [], credits: { crew: [], cast: [] }, belongs_to_collection: set ? { id: set } : null, ...o });
function world(o) { // a small stand-in for all four services
  const w = { shows: {}, movies: {}, sets: {}, mal: {}, rel: {}, updates: {}, follows: [], asked: [], ...o };
  w.reply = q => { w.asked.push(q.svc + ' ' + (q.path || 'q')); const p = q.path || ''; let m; if (w.down === q.svc) return undefined;
    if (q.svc === 'Wikidata') return { results: { bindings: w.follows.map(([a, b]) => ({ a: { value: a }, b: { value: b } })) } };
    if (p.startsWith('/updates')) return w.updates; if (m = p.match(/^\/shows\/(\d+)/)) return w.shows[m[1]] || null; if (m = p.match(/imdb=(tt\d+)/)) return Object.values(w.shows).find(s => s.externals.imdb === m[1]) || null;
    if (p.startsWith('/search/shows')) return Object.values(w.shows).filter(s => decodeURIComponent(p).toLowerCase().includes(s.name.toLowerCase())).map(show => ({ show }));
    if (p === '/search/movie') return { results: Object.values(w.movies).filter(x => x.title.includes(q.q.query)) }; if (m = p.match(/^\/movie\/(\d+)/)) return w.movies[m[1]] || null; if (m = p.match(/^\/collection\/(\d+)/)) return { parts: w.sets[m[1]] };
    if (m = p.match(/^\/anime\/(\d+)\/relations/)) return { data: (w.rel[m[1]] || []).map(id => ({ relation: 'Sequel', entry: [{ mal_id: id, type: 'anime' }] })) }; if (m = p.match(/^\/anime\/(\d+)/)) return { data: w.mal[m[1]] }; if (p.startsWith('/anime?')) return { data: Object.values(w.mal) }; return null; };
  return w;
}
const run = (st, w, o) => { const g = sw.sweep(st, NOW, { tmdb: true, country: 'IN', ...o }); let r = g.next(); while (!r.done) r = g.next(w.reply(r.value)); return { res: r.value, added: sw.applySweep(st, r.value, NOW) }; };
const lib = (...x) => { const s = core.newState(); x.forEach(([it, list, o]) => { s.items[it.id] = Object.assign(it, { list, seen: {}, updated: 5, fetched: NOW - 2 * D }, o); }); return s; };
const tv = (...a) => sw.showToItem(S(...a)), mv = (...a) => sw.movieToItem(M(...a), 'IN');

test('movie sequels: the next one and everything still to come, never for dropped, never twice', () => {
  const parts = [M(1, 'A', '2010-01-01', 9), M(2, 'A2', '2012-01-01', 9), M(3, 'A3', '2014-01-01', 9), M(4, 'A4', day(NOW + 90 * D), 9), M(5, 'A5', '', 9)], w = world({ movies: Object.fromEntries(parts.map(p => [p.id, p])), sets: { 9: parts } });
  let s = lib([mv(1, 'A', '2010-01-01', 9), 'done']); let r = run(s, w); assert.deepEqual(r.added.map(i => i.id).sort(), ['mv2', 'mv4', 'mv5']); assert.ok(r.added.every(i => i.list === 'plan' && i.from === 'mv1'));
  delete s.items.mv4; s.deleted.mv4 = NOW; s.sequels.checked = {}; r = run(s, w); assert.ok(!s.items.mv4 && !s.items.mv3); // planned A2 does not pull in A3
  s = lib([mv(1, 'A', '2010-01-01', 9), 'dropped']); assert.equal(run(s, w).added.length, 0);
  s = lib([mv(1, 'A', '2010-01-01', 9), 'plan']); assert.deepEqual(run(s, w).added.map(i => i.id).sort(), ['mv4', 'mv5']);
});
test('a movie date in your country wins, and new dates arrive', () => {
  const rd = { release_dates: { results: [{ iso_3166_1: 'IN', release_dates: [{ type: 3, release_date: day(NOW + 5 * D) + 'T00:00:00.000Z' }] }] } }; const s = lib([mv(1, 'A', ''), 'plan']); run(s, world({ movies: { 1: M(1, 'A', day(NOW + 2 * D), 0, rd) } })); assert.equal(s.items.mv1.premiered, day(NOW + 5 * D));
});
test('TV sequels from Wikidata', () => { const w = world({ shows: { 2: S(2, 'Next', [NOW + D]) }, follows: [['tt1000001', 'tt1000002']] }), s = lib([tv(1, 'First', [NOW - 9 * D]), 'done']); assert.deepEqual(run(s, w).added.map(i => i.title), ['Next']); });
test('anime: a season of the same show is not added again, a separate sequel and a movie are', () => {
  const an = { type: 'Animation', language: 'Japanese', genres: ['Anime'] }, w = world({ shows: { 1: S(1, 'Kumo', [NOW - 900 * D], an), 2: S(2, 'Kumo Final', [NOW + 9 * D], an) }, movies: { 7: M(7, 'Kumo Movie', '2021-01-01') }, mal: { 10: { mal_id: 10, title: 'Kumo', type: 'TV' }, 11: { mal_id: 11, title: 'Kumo 2nd Season', type: 'TV' }, 12: { mal_id: 12, title: 'Kumo Movie', type: 'Movie' }, 13: { mal_id: 13, title: 'Kumo Final', type: 'TV' } }, rel: { 10: [11], 11: [12], 12: [13] } });
  const s = lib([tv(1, 'Kumo', [NOW - 900 * D], an), 'done']), r = run(s, w); assert.deepEqual(r.added.map(i => i.id).sort(), ['mv7', 'tv2']); assert.deepEqual(s.items.tv1.mal, { 1: 10, 2: 11 });
});
test('a failed service is tried again and changes nothing', () => { const w = world({ down: 'TMDB' }), s = lib([mv(1, 'A', '2010-01-01', 9), 'done']), b = JSON.stringify(s.items); run(s, w); assert.equal(JSON.stringify(s.items), b); assert.ok(!s.sequels.checked.mv1); });
test('running out of time stops cleanly', () => { let n = 0; const s = lib([tv(1, 'A', [NOW - D]), 'watching'], [tv(2, 'B', [NOW - D]), 'watching']); const { res } = run(s, world({ shows: { 1: S(1, 'A', [NOW]), 2: S(2, 'B', [NOW]) }, updates: { 1: NOW / 1000, 2: NOW / 1000 } }), { more: () => n++ < 1 }); assert.ok(!res.done); assert.equal(res.fresh.length, 1); assert.ok(!s.sweptAt); });
test('a completed show with a new season goes back to Watching, but your newer change wins', () => {
  const w = world({ shows: { 1: S(1, 'A', [NOW - 900 * D, NOW + 3 * D]) }, updates: { 1: NOW / 1000 } }), s = lib([tv(1, 'A', [NOW - 900 * D]), 'done', { seen: { '1x1': 1 } }]), phone = JSON.parse(JSON.stringify(s)); run(s, w); assert.equal(s.items.tv1.list, 'watching');
  phone.items.tv1.rating = 9; phone.items.tv1.list = 'hold'; phone.items.tv1.updated = 500; for (const m of [core.mergeStates(phone, s), core.mergeStates(s, phone)]) { assert.equal(m.items.tv1.rating, 9); assert.equal(m.items.tv1.list, 'hold'); assert.equal(m.items.tv1.eps.length, 2); }
});
test('a library saved by the first version still works', () => { const old = lib([tv(1, 'A', [NOW - 9 * D]), 'watching', { seen: { '1x1': 7 }, rating: 8 }]); delete old.sequels; delete old.sweptAt; const s = Object.assign(core.newState(), old); run(s, world()); assert.equal(s.items.tv1.seen['1x1'], 7); const m = core.mergeStates(old, core.newState()); assert.equal(m.items.tv1.rating, 8); });
test('what counts as newly out', () => {
  const s = lib([tv(1, 'W', [NOW - 9 * D, NOW - 1000]), 'watching'], [tv(2, 'P', [NOW - 2000, NOW - 2000, NOW - 2000]), 'plan'], [tv(3, 'Dr', [NOW - 1000]), 'dropped'], [tv(4, 'H', [NOW - 1000]), 'hold'], [tv(5, 'C', [NOW - 1000]), 'done'], [tv(6, 'Seen', [NOW - 1000]), 'watching', { seen: { '1x1': 1 } }], [tv(7, 'Just added', [NOW - 5000]), 'plan', { added: NOW - 100 }]);
  const l = sw.newlyOut(s, NOW - 6e4, NOW); assert.deepEqual(l.map(x => x.title).sort(), ['C', 'P', 'W']); assert.match(l.find(x => x.title === 'P').body, /^3 new episodes are out: S01 E01 to S01 E03/); assert.equal(sw.nextOut(lib([tv(1, 'W', [NOW + 5000]), 'watching']), NOW), Date.parse(iso(NOW + 5000)));
});

/* the helper, run as Google would run it, with a clock that can be moved */
const google = require('./google.js');
async function phone() { const kp = await wc.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']), pub = Buffer.from(await wc.exportKey('raw', kp.publicKey)), auth = crypto.randomBytes(16);
  return { sub: { endpoint: 'https://web.push.apple.com/abc', keys: { p256dh: pub.toString('base64url'), auth: auth.toString('base64url') } }, async open(bytes) { // RFC 8291, written separately with the platform's own crypto
    const b = Buffer.from(bytes.map(x => x & 255)), salt = b.subarray(0, 16), n = b[20], as = b.subarray(21, 21 + n), peer = await wc.importKey('raw', as, { name: 'ECDH', namedCurve: 'P-256' }, true, []), sec = Buffer.from(await wc.deriveBits({ name: 'ECDH', public: peer }, kp.privateKey, 256)); assert.equal(b.readUInt32BE(16), 4096);
    const hk = async (ikm, salt, info, len) => Buffer.from(await wc.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, await wc.importKey('raw', ikm, 'HKDF', false, ['deriveBits']), len * 8)), ikm = await hk(sec, auth, Buffer.concat([Buffer.from('WebPush: info\0'), pub, as]), 32), key = await hk(ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16), iv = await hk(ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12);
    const p = Buffer.from(await wc.decrypt({ name: 'AES-GCM', iv }, await wc.importKey('raw', key, 'AES-GCM', false, ['decrypt']), b.subarray(21 + n))); assert.equal(p[p.length - 1], 2); return JSON.parse(p.subarray(0, -1)); } }; }

test('notifications: sealed so only the phone can read them, signed as Apple requires', async () => {
  const { post, sent, P, G } = google(), ph = await phone(); assert.equal(G.every, 5); const key = post('push', { rev: 0, state: core.newState(), cfg: { site: 'https://x.github.io/reelmark/' } }).pushKey;
  assert.match(post('pushSave', { sub: { endpoint: 'https://evil.example/push.apple.com/', keys: {} } }).error, /not known/); assert.ok(post('pushSave', { sub: ph.sub }).ok); assert.ok(post('pushTest').ok);
  for (const len of [1, 15, 16, 17, 900]) { P.note = ''; } assert.equal((await ph.open(sent[0].o.payload)).title, 'Notifications are on');
  const [, t, k] = sent[0].o.headers.Authorization.match(/^vapid t=(.+), k=(.+)$/), [a, b, sg] = t.split('.'); assert.equal(k, key); const c = JSON.parse(Buffer.from(b, 'base64url')); assert.equal(c.aud, 'https://web.push.apple.com'); assert.equal(c.sub, 'https://x.github.io/reelmark/'); assert.ok(c.exp - G.t / 1000 < 86400);
  assert.ok(await wc.verify({ name: 'ECDSA', hash: 'SHA-256' }, await wc.importKey('raw', Buffer.from(k, 'base64url'), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']), Buffer.from(sg, 'base64url'), Buffer.from(a + '.' + b)));
  post('pushTest'); assert.equal(sent[1].o.headers.Authorization, sent[0].o.headers.Authorization); G.refuse = true; const r = post('pushTest'); assert.ok(r.ok); assert.ok(!sent[sent.length - 1].o.payload); assert.equal(post('note').title, 'Notifications are on'); G.gone = true; assert.match(post('pushTest').error, /not delivered/); assert.equal(P.subs, '[]');
});
test('sealing works for every length and many keys', async () => { const { g } = google(); for (let i = 0; i < 40; i++) { const ph = await phone(), x = { a: 'é提'.repeat(i) }; assert.deepEqual(await ph.open([...g.sign8(g.sealed(ph.sub, JSON.stringify(x)))]), x); } });
test('told on the minute, once, and not again after the app saves', async () => {
  const x = google(), ph = await phone(), T = x.G.t, s = lib([tv(1, 'Show', [T + 7 * 6e4]), 'watching'], [tv(3, 'Dropped', [T + 7 * 6e4]), 'dropped']); x.G.world = world({}); let rev = x.post('push', { rev: 0, state: s, cfg: { tmdb: 'tmdbkey' } }).rev; x.post('pushSave', { sub: ph.sub }); x.P.nextSweep = String(T + D);
  x.g.tick(); assert.equal(x.sent.length, 0); x.G.t = T + 5 * 6e4; x.g.tick(); assert.equal(x.sent.length, 1); assert.ok(x.sent[0].t - (T + 7 * 6e4) < 3000); const n = await ph.open(x.sent[0].o.payload); assert.equal(n.title, 'Show'); assert.match(n.body, /Season 1 has started: S01 E01$/); assert.equal(n.id, 'tv1');
  const r = x.post('pull'); r.state.items.tv1.eps.push({ s: 1, n: 2, name: 'E2', at: iso(x.G.t + 3 * 6e4) }); r.state.items.tv1.updated++; rev = x.post('push', { rev: r.rev, state: r.state }).rev; x.g.tick(); assert.equal(x.sent.length, 2);
  // saving in the gap between an episode coming out and the clock running must not lose it
  const q = x.post('pull'); q.state.items.tv1.eps.push({ s: 1, n: 3, name: 'E3', at: iso(x.G.t + 6 * 6e4) }); let z = x.post('push', { rev: q.rev, state: q.state }); x.G.t += 7 * 6e4; z = x.post('push', { rev: z.rev, state: q.state }); x.g.tick(); assert.equal(x.sent.length, 3); x.G.t += 3e5; x.g.tick(); assert.equal(x.sent.length, 3);
});
test('anime episodes are emailed on the minute, once, and only anime', async () => {
  const start = () => { const x = google(), T = x.G.t, an = (id, name, o) => ({ ...tv(id, name, [T + 2 * 6e4]), kind: 'anime', ...o }); x.G.world = world({}); x.P.nextSweep = String(T + D); return { x, T, an }; };
  const go = (x, s) => { x.post('push', { rev: 0, state: s, cfg: { site: 'https://me.github.io/app/' } }); x.P.nextSweep = String(x.G.t + D); x.g.tick(); };
  let { x, T, an } = start(); go(x, lib([an(1, 'One & <Two>'), 'watching'], [an(2, 'Planned'), 'plan'], [an(3, 'Dropped'), 'dropped'], [tv(4, 'Series', [T + 2 * 6e4]), 'watching']));
  assert.equal(x.G.mail.length, 1); const m = x.G.mail[0]; assert.ok(m.t - (T + 2 * 6e4) < 3000); assert.equal(m.to, 'me'); assert.equal(m.name, 'Reelmark'); assert.match(m.subject, /^2 anime have new episodes: /); assert.ok(m.htmlBody.includes('One &#38; &#60;Two&#62;') && m.htmlBody.includes('https://me.github.io/app/#t-tv1') && !/Dropped|Series/.test(m.htmlBody)); x.G.t += 3e5; x.g.tick(); assert.equal(x.G.mail.length, 1);
  ({ x, T, an } = start()); let s = lib([an(1, 'Solo'), 'done']); go(x, s); assert.match(x.G.mail[0].subject, /^Solo: Season 1 has started: S01 E01/);
  ({ x, T, an } = start()); s = lib([an(1, 'Quiet'), 'watching']); s.settings.animeEmail = false; go(x, s); assert.equal(x.G.mail.length, 0);
  ({ x, T, an } = start()); const ph = await phone(); x.post('pushSave', { sub: ph.sub }); x.G.noMail = true; go(x, lib([an(1, 'Still told'), 'watching'])); assert.equal(x.sent.length, 1); assert.match(x.G.warn, /Email problem: quota/);
  ({ x } = start()); x.G.timers = 0; x.g.startEmails(); assert.equal(x.G.timers, 3); assert.match(x.G.mail[0].subject, /Anime emails are on/);
});
test('sequels are found and announced with the app closed', async () => {
  const x = google(), ph = await phone(), parts = [M(1, 'A', '2010-01-01', 9), M(4, 'A4', day(NOW + 90 * D), 9)]; x.G.world = world({ movies: { 1: parts[0], 4: parts[1] }, sets: { 9: parts } }); x.post('push', { rev: 0, state: lib([mv(1, 'A', '2010-01-01', 9), 'done']), cfg: { tmdb: 'tmdbkey', country: 'IN' } }); x.post('pushSave', { sub: ph.sub }); x.g.tick();
  assert.equal(x.post('pull').state.items.mv4.list, 'plan'); assert.equal((await ph.open(x.sent[0].o.payload)).body, 'A4, the sequel to A'); assert.ok(!x.files.f.includes('tmdbkey')); x.G.t += 3e5; x.g.tick(); const asked = x.G.world.asked.length; x.G.t += 3e5; x.g.tick(); assert.equal(x.G.world.asked.length, asked); assert.ok(x.G.sleeps < 6e4);
});

test('the helper avoids syntax that Google cannot save', () => { const s = fs.readFileSync(__dirname + '/../dist/google-helper.txt', 'utf8'); assert.doesNotMatch(s, /\b(0x[0-9a-f]+|\d+)n\b/i); });

/* ---------- accounts ---------- */
const PW = c => c.repeat(43), as = (x, k) => (d, o) => JSON.parse(x.g.doPost({ parameter: {}, postData: { contents: JSON.stringify({ k, do: d, ...o }) } }).t);
const two = () => { const x = google(), any = as(x); x.post('account', { name: 'Owner', pass: PW('a') }); const code = x.post('invite').code, r = any('join', { code, name: 'sam', pass: PW('b'), email: 'sam@example.com' }); return { x, any, code, r, sam: as(x, r.token) }; };
test('an old one-person helper keeps its link and library after the update', () => {
  const x = google(); x.post('push', { rev: 0, state: lib([tv(1, 'Mine', []), 'watching']) }); assert.deepEqual(Object.keys(x.P).filter(k => /:/.test(k)), []); const r = x.post('pull'); assert.ok(r.state.items.tv1); assert.deepEqual(x.post('push', r).me, { v: 5, name: '', owner: true, email: '' });
  x.post('account', { name: 'Owner', pass: PW('a') }); const l = as(x)('login', { name: ' OWNER ', pass: PW('a') }); assert.ok(as(x, l.token)('pull').state.items.tv1); assert.ok(!JSON.stringify(x.P).includes(PW('a')));
});
test('people cannot see or change each other\'s library', async () => {
  const { x, any, code, r, sam } = two(); assert.deepEqual(r.me, { v: 5, name: 'sam', owner: false, email: 'sam@example.com' }); assert.match(any('join', { code, name: 'eve', pass: PW('c') }).error, /already used/);
  x.post('push', { rev: 0, state: lib([tv(1, 'Mine', []), 'watching']), cfg: { tmdb: 'tmdbkey' } }); assert.equal(sam('pull').state, null); sam('push', { rev: 0, state: lib([tv(2, 'Theirs', []), 'watching']) });
  assert.deepEqual(Object.keys(x.post('pull').state.items), ['tv1']); assert.deepEqual(Object.keys(sam('pull').state.items), ['tv2']); assert.equal(any('login', { name: 'sam', pass: PW('b') }).cfg.tmdb, 'tmdbkey');
  for (const c of ['invite', 'listPeople', 'removePerson']) assert.match(sam(c, { id: '' }).error, /Only the owner/); for (const k of [undefined, '', 'x', null, r.token.slice(1)]) assert.match(as(x, k)('pull').error, /no longer valid/);
  assert.match(x.g.doGet({ parameter: { k: r.token, f: 'json' } }).t, /Theirs/); assert.doesNotMatch(x.g.doGet({ parameter: { k: r.token, f: 'json' } }).t, /Mine/); assert.match(sam('account', { name: 'owner', pass: PW('b') }).error, /taken/);
  const ph = await phone(); sam('pushSave', { sub: ph.sub }); assert.match(x.post('pushTest').error, /not delivered/); assert.ok(sam('pushTest').ok);
  x.post('removePerson', { id: x.post('listPeople').people[0].id }); assert.match(sam('pull').error, /no longer valid/); assert.match(any('login', { name: 'sam', pass: PW('b') }).error, /do not match/); assert.ok(Object.values(x.files).some(f => /Theirs/.test(f))); assert.ok(!Object.keys(x.P).some(k => /^p.*:/.test(k))); assert.ok(x.post('pull').state.items.tv1);
});
test('wrong passwords lock that name for 15 minutes, and nothing tells whether a name exists', () => {
  const { x, any } = two(), a = any('login', { name: 'nobody', pass: PW('z') }).error; for (let i = 0; i < 5; i++) assert.equal(any('login', { name: 'sam', pass: PW('z') }).error, a);
  assert.equal(any('login', { name: 'sam', pass: PW('b') }).error, a); assert.ok(any('login', { name: 'owner', pass: PW('a') }).token); assert.equal(any('login', { name: 'sam' }).error, a); x.G.t += 9e5 + 1; assert.ok(any('login', { name: 'sam', pass: PW('b') }).token);
});
test('a new password by invite logs out old devices; logging out others keeps this one', () => {
  const { x, any, sam } = two(), id = x.post('listPeople').people[0].id, code = x.post('invite', { id }).code, r = any('join', { code, name: 'sam', pass: PW('n') }); assert.match(sam('pull').error, /no longer valid/); assert.equal(r.me.email, 'sam@example.com'); assert.equal(x.post('listPeople').people.length, 1);
  const s2 = as(x, r.token), t = s2('logoutOthers').token; assert.match(s2('pull').error, /no longer valid/); assert.ok(!as(x, t)('pull').error); const old = x.post('invite').code; x.G.t += 8 * D; assert.match(any('join', { code: old, name: 'late', pass: PW('l') }).error, /too old/);
});
test('the owner\'s link is given out once, and again only right after resetLink', () => {
  const x = google(), open = () => x.g.doGet({ parameter: {} }).t; assert.match(open(), /already connected/); delete x.P.token; assert.match(open(), /already connected/); x.g.resetLink(); x.G.t += 16 * 6e4; assert.match(open(), /already connected/); x.g.resetLink(); assert.match(open(), /k=\w{64}/); assert.match(open(), /already connected/);
});
test('each person is told and emailed about their own titles, on the minute', async () => {
  const { x, sam } = two(), T = x.G.t, a = await phone(), b = await phone(); b.sub.endpoint += 'b'; x.G.world = world({}); const an = (i, n, m) => ({ ...tv(i, n, [T + m * 6e4]), kind: 'anime' });
  x.post('push', { rev: 0, state: lib([an(1, 'Mine', 3), 'watching']) }); sam('push', { rev: 0, state: lib([an(2, 'Theirs', 2), 'watching'], [an(3, 'Later', 4), 'watching']) }); x.post('pushSave', { sub: a.sub }); sam('pushSave', { sub: b.sub });
  x.g.tick(); assert.deepEqual(x.sent.map(s => [s.u.slice(-1), Math.round((s.t - T) / 6e4)]), [['b', 2], ['c', 3], ['b', 4]]); assert.deepEqual(x.G.mail.map(m => [m.to, m.subject.split(':')[0]]), [['sam@example.com', 'Theirs'], ['me', 'Mine'], ['sam@example.com', 'Later']]);
  sam('setEmail', { email: '' }); x.G.mail.length = 0; const y = sam('pull'); y.state.items.tv3.eps.push({ s: 1, n: 2, name: '', at: iso(x.G.t + 6e4) }); sam('push', y); x.g.tick(); assert.equal(x.sent.length, 4); assert.equal(x.G.mail.length, 0); assert.match(sam('setEmail', { email: 'a@b.c,d@e.f' }).error, /does not look right/);
});
test('one broken library does not stop the others', async () => {
  const { x, sam } = two(), T = x.G.t, a = await phone(); x.G.world = world({}); x.post('push', { rev: 0, state: lib([tv(1, 'Mine', [T + 2 * 6e4]), 'watching']) }); sam('push', { rev: 0, state: lib([tv(2, 'Theirs', [T + 6e4]), 'watching']) }); x.post('pushSave', { sub: a.sub });
  x.files[Object.keys(x.files).find(k => k !== 'f')] = '{broken'; x.g.tick(); assert.equal(x.sent.length, 1); assert.match(x.G.warn, /^Problem for p/); assert.ok(!x.G.lock);
});

test('a shared list shows only its own titles, follows changes, and closes', () => {
  const { x, any, sam } = two(), s = lib([tv(1, 'On list', []), 'watching'], [tv(2, 'Private', []), 'watching']); s.items.tv1.rating = 9; s.items.tv1.img = 'https://image.tmdb.org/t/p/w342/a.jpg'; s.lists.la = { id: 'la', name: 'Best', items: ['tv1'], updated: 1 }; x.post('push', { rev: 0, state: s });
  const id = x.post('share', { list: 'la' }).id, l = any('shared', { id }); assert.equal(x.post('share', { list: 'la' }).id, id); assert.deepEqual(l.items, [['tv1', 'On list', 'tv', s.items.tv1.year || 0, 'ma.jpg']]); assert.equal(core.fullImg('ma.jpg'), s.items.tv1.img); assert.equal(core.fullImg('m../../x'), ''); assert.doesNotMatch(JSON.stringify(l), /Private|rating/);
  const r = x.post('pull'); r.state.lists.la.items.push('tv2'); r.state.lists.la.updated = 2; x.post('push', r); x.G.t += 181e3; assert.equal(any('shared', { id }).items.length, 2);
  assert.match(sam('share', { list: 'la' }).error, /not in your account/); sam('unshare', { list: 'la' }); assert.ok(any('shared', { id }).name); assert.match(any('share', { list: 'la' }).error, /no longer valid/); for (const bad of ['', 'x', null, '0'.repeat(20)]) assert.match(any('shared', { id: bad }).error, /no longer shared/);
  x.post('unshare', { list: 'la' }); assert.match(any('shared', { id }).error, /no longer shared/);
});

/* ---------- automatic tracking ---------- */
test('reports find the right episode when services count seasons differently', () => {
  const it = { eps: [[1, 1, 'Cruelty'], [1, 2, 'Trainer'], [1, 3, 'Episode 3'], [2, 1, 'Flame'], [2, 2, 'Deep Sleep']].map(([s, n, name]) => ({ s, n, name })) }, f = (s, e, name) => { const r = core.reportedEp(it, { s, e, name }); return r && r.s + 'x' + r.n; };
  assert.equal(f(3, 9, 'Deep Sleep'), '2x2'); assert.equal(f(2, 1, 'Other name'), '2x1'); assert.equal(f(1, 5, ''), '2x2'); assert.equal(f(1, 9, ''), null); assert.equal(f(3, 1, 'Episode 1'), null); assert.equal(f(1, 3, 'Episode 3'), '1x3');
});
test('the tracker\'s reports are marked with their own dates, once, for the right person', () => {
  const { x, r, sam } = two(), T = x.G.t, send = (k, items) => JSON.parse(x.g.doPost({ parameter: { f: 'scrobble', k }, postData: { contents: JSON.stringify({ items }) } }).t); sam('push', { rev: 0, state: lib([tv(1, 'Show', [T - 9 * D, T - 8 * D]), 'plan'], [mv(2, 'Film', '2020-01-01'), 'plan']) }); x.post('push', { rev: 0, state: lib([tv(1, 'Show', [T - 9 * D]), 'plan']) });
  const ep = { service: 'Netflix', type: 'episode', title: 'Show', season: 1, episode: 2, at: T - 2 * D }, l = [ep, { service: 'Netflix', type: 'movie', title: 'Film', at: T - D }, { ...ep, episode: 40 }, { ...ep, title: 'Brand New' }, { ...ep, title: 'Brand New', episode: 1 }, {}];
  assert.deepEqual(send(r.token, l).items, ['marked', 'marked', 'waiting', 'waiting', 'waiting', 'none']); const p = sam('pull'); assert.equal(p.state.items.tv1.seen['1x2'], T - 2 * D); assert.equal(p.state.items.tv1.list, 'watching'); assert.equal(p.state.items.mv2.list, 'done'); assert.deepEqual(send(r.token, [ep]).items, ['known']); assert.equal(sam('pull').rev, p.rev);
  assert.deepEqual(x.post('pull').state.items.tv1.seen, {}); assert.match(send('x'.repeat(64), [ep]).error, /no longer valid/); const box = sam('push', p).inbox; assert.equal(new Set(box.map(q => q.ts)).size, 3);
  assert.deepEqual(send(r.token, [{ ...ep, episode: 41, at: T - 20 * D }]).items, ['none']); // too old to be an episode that is not listed yet
});
test('an episode watched before it is listed is kept, then marked by itself', () => {
  const x = google(), T = x.G.t, send = items => JSON.parse(x.g.doPost({ parameter: { f: 'scrobble', k: x.P.token }, postData: { contents: JSON.stringify({ items }) } }).t).items, s = lib([tv(1, 'Show', [T - 9 * D]), 'watching']); x.post('push', { rev: 0, state: s }); const at = T - 36e5;
  assert.deepEqual(send([{ service: 'Netflix', type: 'episode', title: 'Show', season: 1, episode: 2, at }]), ['waiting']); const p = x.post('pull'); p.state.items.tv1.eps.push({ s: 1, n: 2, name: 'New', at: iso(T - 2 * D) }); p.state.items.tv1.updated++; assert.equal(x.post('push', p).inbox.length, 1);
  assert.deepEqual(send([{ service: 'Netflix', type: 'episode', title: 'Other', season: 1, episode: 1, at }]), ['waiting']); const q = x.post('pull'); assert.equal(q.state.items.tv1.seen['1x2'], at); assert.equal(x.post('push', q).inbox.length, 1);
});
test('hundreds can wait, in any language, and nothing is dropped when it is full', () => {
  const x = google(), T = x.G.t, send = l => JSON.parse(x.g.doPost({ parameter: { f: 'scrobble', k: x.P.token }, postData: { contents: JSON.stringify({ items: l }) } }).t); x.post('push', { rev: 0, state: lib() });
  for (let n = 0; n < 10; n++) send(Array.from({ length: 40 }, (_, i) => ({ service: 'Netflix', type: 'episode', title: '提灯急行 నమస్తే ' + n + ' ' + i, season: 1, episode: i, name: '第' + i + '話', at: T - (n * 40 + i + 1) * 6e4 }))); const all = x.post('push', x.post('pull')).inbox;
  assert.equal(all.length, 400); assert.ok(all.every(q => /提灯急行 నమస్తే/.test(q.title))); assert.match(send([{ type: 'movie', title: 'One more', at: T }]).error, /Nothing is lost/); x.post('clearInbox', { ts: all.slice(1).map(q => q.ts) }); assert.equal(x.post('push', x.post('pull')).inbox.length, 1); assert.ok(Object.keys(x.P).filter(k => /^inbox\d/.test(k)).length === 1);
});
test('a service that goes quiet is reported once, and again only after it worked', async () => {
  const x = google(), ph = await phone(), beat = l => x.g.doPost({ parameter: { f: 'scrobble', k: x.P.token }, postData: { contents: JSON.stringify({ beat: l }) } }); x.post('push', { rev: 0, state: lib() }); x.post('pushSave', { sub: ph.sub }); const n0 = x.sent.length, told = () => x.sent.length - n0;
  beat([{ name: 'Netflix', ok: true }, { name: 'Crunchyroll', ok: true }, { name: 'Bad', ok: true }]); x.G.t += 3 * D; beat([{ name: 'Crunchyroll', ok: true }, { name: 'Netflix', ok: false, why: 'Log in' }]); x.g.dailyEmail(); assert.equal(told(), 1); assert.match((await ph.open(x.sent[n0].o.payload)).title, /for Netflix$/); x.g.dailyEmail(); assert.equal(told(), 1);
  assert.deepEqual(Object.keys(x.post('pull').beats), ['Netflix', 'Crunchyroll']); beat([{ name: 'Netflix', ok: true }]); x.G.t += 3 * D; x.g.dailyEmail(); assert.equal(told(), 2); x.post('forgetBeat', { name: 'Netflix' }); assert.deepEqual(Object.keys(x.post('pull').beats), ['Crunchyroll']);
});
test('one copy for each of the last 7 days, for each person', () => {
  const { x, sam } = two(); x.post('push', { rev: 0, state: lib([tv(1, 'Mine', []), 'watching']) }); sam('push', { rev: 0, state: lib([tv(2, 'Theirs', []), 'watching']) });
  for (let i = 0; i < 9; i++) { x.g.dailyEmail(); x.G.t += D; } const l = x.post('dailies').days; assert.equal(l.length, 7); assert.ok(l[0].day > l[6].day); assert.ok(x.post('daily', { slot: l[0].slot }).state.items.tv1); assert.ok(sam('daily', { slot: sam('dailies').days[0].slot }).state.items.tv2); assert.match(x.post('daily', { slot: '9' }).error, /no longer/);
});
test('Siri and the widget mark, undo and answer', () => {
  const x = google(), T = x.G.t, say = q => x.g.doGet({ parameter: { f: 'say', k: x.P.token, q } }).t; x.post('push', { rev: 0, state: lib([tv(1, 'One Piece', [T - 9 * D, T - 8 * D, T - 7 * D]), 'watching']) });
  assert.equal(say(''), 'Next is One Piece, episode 1.'); assert.match(say('I finished episode 2 of One Piece'), /^Marked One Piece, episode 2, and 1 earlier episode\. Next is episode 3\.$/); assert.deepEqual(Object.keys(x.post('pull').state.items.tv1.seen).sort(), ['1x1', '1x2']); assert.match(say('undo'), /Undone/); assert.deepEqual(x.post('pull').state.items.tv1.seen, {}); assert.match(say('undo'), /nothing to undo/);
  let w = x.post('widget'); assert.equal(w.rows[0].key, '1x1'); w = x.post('widget', { tap: 'mark|tv1|1x1' }); assert.equal(w.rows[0].key, '1x2'); assert.equal(w.undo, 'One Piece'); w = x.post('widget', { tap: 'undo' }); assert.equal(w.rows[0].key, '1x1'); assert.equal(w.undo, ''); assert.equal(x.g.doGet({ parameter: { f: 'say', k: 'x', q: 'undo' } }).t.includes('One Piece'), false);
});
test('watch together shows only what both like', () => {
  const { x, sam } = two(), c = { id: 'tv5', title: 'Kumo', kind: 'anime', img: 'https://evil.example/x.jpg' }, vote = v => ({ votes: [{ ...c, v }] }); x.post('push', { rev: 0, state: lib() }); sam('push', { rev: 0, state: lib() });
  let r = x.post('together', vote(1)); assert.deepEqual([r.people, r.deck, r.matches], [['sam'], [], []]); r = sam('together'); assert.equal(r.deck.length, 1); assert.equal(r.deck[0].img, ''); assert.ok(!JSON.stringify(r).includes('Owner":')); r = sam('together', vote(1)); assert.equal(r.matches[0].who[0], 'owner'); assert.equal(x.post('together').matches.length, 1);
  sam('together', vote(null)); assert.equal(x.post('together').matches.length, 0); sam('together', vote(0)); r = x.post('together'); assert.ok(!JSON.stringify(r).includes('sam"]}')); assert.equal(r.matches.length + r.deck.length, 0); assert.deepEqual(x.post('together', { votes: [{ id: '__proto__', v: 1 }] }).voted, ['tv5']);
});
test('a shared profile shows the chosen lists only, never ratings or dates', () => {
  const x = google(), any = as(x), s = lib([tv(1, 'Seen it', [1]), 'done'], [tv(2, 'Now', [1]), 'watching'], [tv(3, 'Secret', [1]), 'dropped']); s.items.tv1.rating = 9; s.items.tv1.seen = { '1x1': 5 }; x.post('push', { rev: 0, state: s }); const id = x.post('share', { list: 'profile' }).id, p = any('shared', { id });
  assert.equal(p.t, 'profile'); assert.deepEqual(Object.keys(p.lists), ['watching', 'plan', 'done']); assert.equal(p.lists.done[0].length, 5); assert.ok(!JSON.stringify(p).includes('Secret')); const r = x.post('pull'); r.state.settings.profile = ['dropped']; r.state.settings.updated = 9; x.post('push', r); x.G.t += 2e5; assert.deepEqual(Object.keys(any('shared', { id }).lists), ['dropped']);
  const q = x.post('pull'); q.state.settings.privateProfile = true; q.state.settings.updated = 10; x.post('push', q); x.G.t += 2e5; assert.match(any('shared', { id }).error, /no longer shared/);
});

/* ---------- new seasons ---------- */
const an = { type: 'Animation', language: 'Japanese', genres: ['Anime'] }, soon = (id, title, when = 'Apr 2027 to ?') => ({ mal_id: id, title, type: 'TV', status: 'Not yet aired', aired: { string: when }, images: { jpg: { image_url: 'https://cdn.myanimelist.net/x.jpg' } } });
const kumo = o => world({ shows: { 1: S(1, 'Kumo', [NOW - 900 * D], an) }, mal: { 10: { mal_id: 10, title: 'Kumo', type: 'TV' }, 11: soon(11, 'Kumo 2nd Season') }, rel: { 10: [11] }, ...o }), later = s => { s.sequels.checked = {}; };
test('an announced season moves a finished anime to Plan to watch, once', () => {
  for (const list of ['done', 'watching']) {
    const w = kumo(), s = lib([tv(1, 'Kumo', [NOW - 900 * D], an), list, { seen: { '1x1': 1 } }]); let r = run(s, w); assert.equal(s.items.tv1.list, 'plan'); assert.deepEqual(s.items.tv1.coming, { name: 'Kumo 2nd Season', when: 'Apr 2027' }); assert.equal(r.res.moved.length, 1); assert.equal(Object.keys(s.items).length, 1);
    s.items.tv1.list = 'done'; later(s); r = run(s, w); assert.equal(s.items.tv1.list, 'done'); assert.equal(r.res.moved.length, 0);
  }
  for (const [list, seen] of [['dropped', 1], ['hold', 1], ['watching', 0]]) { const s = lib([tv(1, 'Kumo', [NOW - 900 * D], an), list, { seen: seen ? { '1x1': 1 } : {} }]); assert.equal(run(s, kumo()).res.moved.length, 0); assert.equal(s.items.tv1.list, list); }
  const s = lib([tv(1, 'Kumo', [NOW - 900 * D], an), 'done', { seen: { '1x1': 1 }, mal: { 1: 10, 2: 11 } }]); run(s, kumo()); assert.equal(s.items.tv1.list, 'plan'); // noted by an earlier version
});
test('a new season with episodes goes to Plan to watch, more of the same season to Watching', () => {
  const two = S(1, 'A', [NOW - 900 * D]); two._embedded.episodes.push({ season: 2, number: 1, name: '', airstamp: iso(NOW + 9 * D) }); const w = world({ shows: { 1: two }, updates: { 1: NOW / 1000 } });
  let s = lib([tv(1, 'A', [NOW - 900 * D]), 'done', { seen: { '1x1': 1 }, coming: { name: 'x', when: '' } }]), r = run(s, w); assert.equal(s.items.tv1.list, 'plan'); assert.ok(!s.items.tv1.coming); assert.equal(r.res.moved[0].name, 'Season 2'); assert.equal(r.res.moved[0].when, day(NOW + 9 * D));
  s = lib([tv(1, 'A', [NOW - 900 * D]), 'watching']); run(s, w); assert.equal(s.items.tv1.list, 'watching'); // still catching up
});
test('an announced sequel with its own name is added early, then becomes the real title', () => {
  const w = kumo({ mal: { 10: { mal_id: 10, title: 'Kumo', type: 'TV' }, 11: soon(11, 'Kumo Final', 'Not available') } }), s = lib([tv(1, 'Kumo', [NOW - 900 * D], an), 'done', { seen: { '1x1': 1 } }]); let r = run(s, w);
  assert.deepEqual(r.added.map(i => [i.id, i.list, i.from, i.coming.when]), [['ma11', 'plan', 'tv1', '']]); assert.equal(s.items.tv1.list, 'done'); s.items.ma11.fav = true; s.lists.l = { items: ['ma11'] };
  const gone = JSON.parse(JSON.stringify(s)); later(s); assert.equal(run(s, w).added.length, 0); assert.ok(!w.asked.some(a => /shows\/11\?/.test(a)));
  w.shows[2] = S(2, 'Kumo Final', [NOW + 9 * D], an); later(s); r = run(s, w); assert.equal(r.added.length, 0); assert.ok(!s.items.ma11 && s.items.tv2.fav && s.items.tv2.list === 'plan' && s.items.tv2.eps.length); assert.deepEqual(s.lists.l.items, ['tv2']);
  delete gone.items.ma11; gone.deleted.ma11 = NOW; later(gone); run(gone, w); assert.deepEqual(Object.keys(gone.items), ['tv1']); // removed by you, so it stays away
});
test('the helper tells you about a new season by notification and email', async () => {
  const x = google(), ph = await phone(); x.G.world = kumo(); x.post('push', { rev: 0, state: lib([tv(1, 'Kumo', [NOW - 900 * D], an), 'done', { seen: { '1x1': 1 } }]), cfg: {} }); x.post('pushSave', { sub: ph.sub }); x.G.mail.length = 0; x.g.tick();
  assert.equal(x.post('pull').state.items.tv1.list, 'plan'); const n = await ph.open(x.sent[0].o.payload); assert.equal(n.title, 'Added to Plan to watch'); assert.equal(n.body, 'Kumo: Kumo 2nd Season, expected Apr 2027'); assert.equal(x.G.mail.length, 1); assert.equal(x.G.mail[0].subject, 'Added to Plan to watch: Kumo');
});

/* Black Clover, 26 December 2026: the final season was announced the moment the second one ended. */
const clover = o => world({ shows: { 1: S(1, 'Black Clover', [], an) }, mal: { 10: { mal_id: 10, title: 'Black Clover', type: 'TV' }, 11: { mal_id: 11, title: 'Black Clover 2nd Season', type: 'TV' }, 90: soon(90, 'Black Clover Final Season', 'Not available') }, rel: { 10: [11], 11: [90] }, ...o });
const cloverTv = () => { const i = tv(1, 'Black Clover', [NOW - 900 * D], an); i.eps.push({ s: 2, n: 1, name: 'Final Declaration', at: iso(NOW - D), rt: 25 }); i.mal = { 1: 10, 2: 11 }; return i; };
test('a final season is told within the hour, even while you are still watching, and moves once you have caught up', async () => {
  for (const linked of [true, false]) { // also when its page is not linked to the season before it yet
    const w = clover(linked ? {} : { rel: { 10: [11] } }), x = google(), ph = await phone(), s = lib([cloverTv(), 'watching', { seen: { '1x1': 1 } }], [tv(5, 'Other', [NOW - D]), 'watching']); s.sequels.checked = { tv1: NOW, tv5: NOW }; const last = w.mal[90]; delete w.mal[90]; w.rel[11] = []; x.G.world = w;
    x.post('push', { rev: 0, state: s, cfg: {} }); x.post('pushSave', { sub: ph.sub }); for (let n = 0; n < 4; n++) { x.G.t += 3e5; x.g.tick(); } x.sent.length = 0; x.G.mail.length = 0;
    w.mal[90] = last; if (linked) w.rel[11] = [90]; for (let n = 0; n < 13; n++) { x.G.t += 3e5; x.g.tick(); }
    assert.equal(x.sent.length, 1); const n = await ph.open(x.sent[0].o.payload); assert.equal(n.title, 'New season announced'); assert.equal(n.body, 'Black Clover Final Season, no date yet. It goes to Plan to watch when you have caught up.'); assert.equal(x.G.mail[0].subject, 'New season announced: Black Clover');
    const st = x.post('pull'); assert.equal(st.state.items.tv1.list, 'watching'); assert.equal(Object.keys(st.state.items).length, 2); assert.equal(st.state.items.tv1.coming.name, 'Black Clover Final Season');
    st.state.items.tv1.seen['2x1'] = NOW; st.state.items.tv1.updated = NOW * 2; st.state.sequels.checked = {}; x.post('push', st); x.sent.length = 0; for (let n = 0; n < 12 * 31; n++) { x.G.t += 3e5; x.g.tick(); }
    const end = x.post('pull').state; assert.equal(end.items.tv1.list, 'plan'); assert.equal(x.sent.length, 1);
  }
});
test('unrelated new entries touch nothing', () => {
  const w = clover(), s = lib([cloverTv(), 'watching', { seen: {} }]); assert.equal(sw.newsFor(s, [soon(91, 'Black Cat Diary'), soon(92, 'Clover Final Season'), { ...soon(93, 'Black Clover Final Season'), type: 'Music' }]).length, 0);
  assert.equal(sw.newsFor(s, [soon(94, 'Black Clover: The Movie')]).length, 1); const r = run(s, w, { news: [soon(94, 'Black Clover: The Movie')] }); assert.equal(r.added.length, 0); // named alike but not linked: not added
});
test('an episode listed only after it came out is still told', async () => {
  const x = google(), ph = await phone(); x.G.world = world(); const s = lib([tv(1, 'A', [NOW - 9 * D]), 'watching']); x.post('push', { rev: 0, state: s, cfg: {} }); x.post('pushSave', { sub: ph.sub }); x.g.tick(); x.G.t += 5 * 36e5; x.P.toldUntil = String(x.G.t); x.sent.length = 0;
  const p = x.post('pull'); p.state.items.tv1.eps.push({ s: 1, n: 2, name: 'Late', at: iso(NOW + 36e5), rt: 24 }); p.state.items.tv1.fetched = NOW * 2; p.state.items.tv1.updated = NOW * 2; x.post('push', p); x.g.tick(); assert.equal(x.sent.length, 1); assert.match((await ph.open(x.sent[0].o.payload)).body, /S01 E02/); x.G.t += 3e5; x.g.tick(); assert.equal(x.sent.length, 1);
});
test('a finished show whose next season was listed from the start goes to Plan to watch, once', () => {
  const e = (s, n, at) => ({ s, n, name: '', at: iso(at) }), mk = (id, list, seen, eps) => ({ id, kind: 'anime', title: id, list, ids: {}, seen, updated: 1, eps: eps || [e(1, 1, NOW - 400 * D), e(1, 2, NOW - 90 * D), e(2, 1, NOW + 20 * D)] }), all = { '1x1': 1, '1x2': 1 };
  const s = core.newState(); [mk('tv1', 'done', all), mk('tv2', 'watching', all), mk('tv3', 'watching', { '1x1': 1 }), mk('tv4', 'dropped', all), mk('tv5', 'done', all, [e(1, 1, NOW - 9 * D), e(1, 2, NOW + 9 * D)]), mk('tv6', 'done', all, [e(1, 1, NOW - 99 * D), e(2, 1, NOW - 9 * D), e(2, 2, NOW + 9 * D)])].forEach(i => { s.items[i.id] = i; });
  const l = sw.planSeasons(s, NOW); assert.deepEqual(l.map(m => [m.it.id, m.name]), [['tv1', 'Season 2'], ['tv2', 'Season 2']]); assert.equal(s.items.tv1.list, 'plan'); assert.equal(s.items.tv3.list, 'watching');
  s.items.tv1.list = 'done'; assert.equal(sw.planSeasons(s, NOW).length, 0); assert.equal(s.items.tv1.list, 'done');
});

test('a show TVmaze does not have yet: opens from TMDB, is told on its day, and turns into the real one with your marks', () => {
  const T = (o) => ({ id: 900, name: 'New Dawn', original_name: '新しい夜明け', original_language: 'ja', origin_country: ['JP'], genres: [{ id: 16 }], first_air_date: day(NOW + 20 * D), status: 'In Production', external_ids: {}, seasons: [], ...o });
  const td = { '/tv/900': T(), '/tv/901': T({ id: 901, name: 'No Date', original_name: 'x', first_air_date: '' }) }, w = world({ mal: { 77: { mal_id: 77, title: 'Yoake', title_english: 'Quiet Dawn', type: 'TV', status: 'Not yet aired', aired: { from: null, string: 'Not available' } } } }), base = w.reply;
  w.reply = q => q.svc === 'TMDB' && td[q.path] !== undefined ? td[q.path] : q.path === '/search/tv' ? { results: [] } : base(q); const ask = (id, x) => { const g = sw.earlyTitle(id, true, NOW); let r = g.next(); while (!r.done) r = g.next((x || w).reply(r.value)); return r.value; };
  w.shows[5] = S(5, 'New Dawn', [NOW - 9000 * D], { premiered: '2001-01-01' }); let it = ask('x900'); assert.equal(it.id, 'x900'); assert.equal(it.kind, 'anime'); assert.deepEqual(it.eps.map(e => [e.s, e.n, e.at]), [[1, 1, day(NOW + 20 * D)]]); // the old show of that name is another one
  assert.deepEqual(ask('x901').coming, { name: 'No Date', when: '' }); assert.equal(ask('ma77').id, 'ma77'); assert.equal(ask('x900', { reply: q => q.svc === 'TVmaze' ? undefined : w.reply(q) }), undefined); assert.equal(ask('x999'), null);
  const s = lib([it, 'plan', { fav: true, fetched: NOW }], [ask('ma77'), 'plan', { fetched: 4e12 }]); s.lists.l = { items: ['x900'] }; run(s, w); assert.ok(s.items.x900 && s.items.ma77); assert.equal(sw.newlyOut(s, NOW + 19 * D, NOW + 21.5 * D)[0].id, 'x900');
  const again = () => { for (const k in s.sequels.checked) s.sequels.checked[k] = NOW - 2 * D; }; again(); td['/tv/900'] = T({ first_air_date: day(NOW - 8 * D), seasons: [{ season_number: 0 }, { season_number: 1 }] }); td['/tv/900/season/1'] = { episodes: [{ episode_number: 1, name: 'One', air_date: day(NOW - 8 * D) }, { episode_number: 2, name: 'Two', air_date: day(NOW - D) }] };
  run(s, w); assert.equal(s.items.x900.eps.length, 2); s.items.x900.seen['1x1'] = 5; s.items.x900.list = 'watching'; again(); w.shows[6] = S(6, 'New Dawn', [NOW - 8 * D, NOW - D], { premiered: day(NOW - 8 * D) }); w.shows[7] = S(7, 'Quiet Dawn', [NOW + 9 * D], { premiered: day(NOW + 9 * D) });
  const r = run(s, w); assert.ok(!s.items.x900 && !s.items.ma77 && s.deleted.x900); assert.equal(s.items.tv6.list, 'watching'); assert.deepEqual(s.items.tv6.seen, { '1x1': 5 }); assert.ok(s.items.tv6.fav); assert.equal(s.items.tv6.ids.tmdb, 900); assert.deepEqual(s.lists.l.items, ['tv6']); assert.equal(s.items.tv7.list, 'plan'); assert.equal(r.added.length, 0);
  const d = lib([ask('ma77'), 'plan'], [tv(8, 'Other', [NOW - D]), 'watching', { seen: { '1x1': 1 } }]); sw.becomes(d, Object.assign(d.items.ma77 || d.items.tv7, {}), tv(8, 'Other', [NOW - D]), NOW); assert.equal(d.items.tv8.list, 'watching');
});
