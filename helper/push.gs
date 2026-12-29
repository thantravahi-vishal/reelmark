
/* ---------- iPhone notifications (Web Push: RFC 8291 and 8292). Apps Script has no built-in for this, so the maths is here. ---------- */
// Google's script editor cannot save BigInt literals, so the big numbers are made with BigInt().
var N0 = BigInt(0), N1 = BigInt(1), N2 = BigInt(2), N3 = BigInt(3), N4 = BigInt(4), N8 = BigInt(8), N120 = BigInt(120), N127 = BigInt(127), N225 = BigInt(225), N255 = BigInt(255);
var P = BigInt('0xffffffff00000001000000000000000000000000ffffffffffffffffffffffff'), Q = BigInt('0xffffffff00000000ffffffffffffffffbce6faada7179e84f3b9cac2fc632551');
var G = [BigInt('0x6b17d1f2e12c4247f8bce6e563a440f277037d812deb33a0f4a13945d898c296'), BigInt('0x4fe342e2fe1a7f9b8ee7eb4a7c0f9e162bce33576b315ececbb6406837bf51f5')];
function mod(a, m) { a %= m; return a < N0 ? a + m : a; }
function inv(a, m) { var r0 = m, r1 = mod(a, m), t0 = N0, t1 = N1; while (r1) { var q = r0 / r1, r = r0 - q * r1; r0 = r1; r1 = r; var t = t0 - q * t1; t0 = t1; t1 = t; } return mod(t0, m); }
function dbl(p) { if (!p[2]) return p; var X = p[0], Y = p[1], Z = p[2], d = mod(Z * Z, P), g = mod(Y * Y, P), b = mod(X * g, P), a = mod(N3 * (X - d) * (X + d), P), x = mod(a * a - N8 * b, P); return [x, mod(a * (N4 * b - x) - N8 * g * g, P), mod((Y + Z) * (Y + Z) - g - d, P)]; }
function add(p, q) {
  if (!p[2]) return q; if (!q[2]) return p;
  var a = mod(p[2] * p[2], P), b = mod(q[2] * q[2], P), u = mod(p[0] * b, P), v = mod(q[0] * a, P), s = mod(p[1] * q[2] * b, P), t = mod(q[1] * p[2] * a, P);
  if (u === v) return s === t ? dbl(p) : [N0, N1, N0];
  var h = mod(v - u, P), r = mod(t - s, P), h2 = mod(h * h, P), h3 = mod(h * h2, P), w = mod(u * h2, P), x = mod(r * r - h3 - N2 * w, P);
  return [x, mod(r * (w - x) - s * h3, P), mod(h * p[2] * q[2], P)];
}
function mul(k, pt) { var r = [N0, N1, N0], a = [pt[0], pt[1], N1]; for (; k; k >>= N1) { if (k & N1) r = add(r, a); a = dbl(a); } var z = inv(r[2], P), z2 = mod(z * z, P); return [mod(r[0] * z2, P), mod(r[1] * z2 * z, P)]; }
function onCurve(p) { return p[0] < P && p[1] < P && mod(p[1] * p[1] - p[0] * p[0] * p[0] + N3 * p[0], P) === BigInt('0x5ac635d8aa3a93e7b3ebbd55769886bc651d06b0cc53b0f63bce3c3e27d2604b'); }
function toBytes(n, len) { var o = []; for (var i = 0; i < len; i++) { o.unshift(Number(n & N255)); n >>= N8; } return o; }
function toNum(b) { return b.reduce(function (a, x) { return a << N8 | BigInt(x); }, N0); }
function unsign(b) { return Array.prototype.map.call(b, function (x) { return x & 255; }); }
function sign8(b) { return b.map(function (x) { return x > 127 ? x - 256 : x; }); }
function utf8(s) { return unsign(Utilities.newBlob(s).getBytes()); }
function b64u(b) { return Utilities.base64EncodeWebSafe(sign8(b)).replace(/=+$/, ''); }
function unb64u(s) { return unsign(Utilities.base64DecodeWebSafe(s + '==='.slice((s.length + 3) % 4))); }
function hmac(key, data) { return unsign(Utilities.computeHmacSha256Signature(sign8(data), sign8(key))); }
function sha(b) { return unsign(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, sign8(b))); }
function random32() { return sha(utf8(Utilities.getUuid() + Utilities.getUuid() + Utilities.getUuid())); }
function newKey() { var d = mod(toNum(random32()), Q - N1) + N1; return { d: d, pub: point(mul(d, G)) }; }
function point(p) { return [4].concat(toBytes(p[0], 32), toBytes(p[1], 32)); }

function pushKeys() {
  var d = props().getProperty('pushD'); if (d) return { d: BigInt('0x' + d), pub: unb64u(props().getProperty('pushPub')) };
  var k = newKey(); props().setProperties({ pushD: k.d.toString(16), pushPub: b64u(k.pub) }); return k;
}
function ecdsa(d, msg) {
  var e = toNum(sha(msg)), k, r, s;
  do { k = mod(toNum(hmac(toBytes(d, 32), msg.concat(random32()))), Q - N1) + N1; r = mod(mul(k, G)[0], Q); s = mod(inv(k, Q) * (e + r * d), Q); } while (!r || !s);
  return toBytes(r, 32).concat(toBytes(s, 32));
}
function vapid(origin) { // Apple asks for the same signed pass to be reused, not made anew each time
  var id = 'jwt ' + origin, old = JSON.parse(props().getProperty(id) || 'null'), t = Math.floor(Date.now() / 1000);
  if (old && old.exp - t > 3600) return old.h;
  var k = pushKeys(), exp = t + 12 * 3600, body = b64u(utf8('{"typ":"JWT","alg":"ES256"}')) + '.' + b64u(utf8(JSON.stringify({ aud: origin, exp: exp, sub: props().getProperty('site') || 'https://script.google.com/' })));
  var h = 'vapid t=' + body + '.' + b64u(ecdsa(k.d, utf8(body))) + ', k=' + b64u(k.pub); props().setProperty(id, JSON.stringify({ exp: exp, h: h })); return h;
}

/* AES-128-GCM */
var SBOX = (function () { var s = [], p = 1, q = 1; do { p = p ^ (p << 1) ^ (p & 128 ? 0x11b : 0); p &= 255; q ^= q << 1; q ^= q << 2; q ^= q << 4; q &= 255; if (q & 128) q ^= 9; var x = q ^ (q << 1 | q >> 7) ^ (q << 2 | q >> 6) ^ (q << 3 | q >> 5) ^ (q << 4 | q >> 4); s[p] = (x ^ 99) & 255; } while (p !== 1); s[0] = 99; return s; })();
function expand(key) { var w = key.slice(), r = 1; for (var i = 16; i < 176; i += 4) { var t = w.slice(i - 4, i); if (i % 16 === 0) { t = [SBOX[t[1]] ^ r, SBOX[t[2]], SBOX[t[3]], SBOX[t[0]]]; r = (r << 1) ^ (r & 128 ? 0x11b : 0); } for (var j = 0; j < 4; j++) w.push(w[i - 16 + j] ^ t[j]); } return w; }
function aes(w, b) {
  var s = b.map(function (x, i) { return x ^ w[i]; }), x2 = function (a) { return ((a << 1) ^ (a & 128 ? 0x11b : 0)) & 255; };
  for (var r = 1; r <= 10; r++) {
    var t = []; for (var i = 0; i < 16; i++) t[i] = SBOX[s[(i + 4 * (i % 4)) % 16]];
    if (r < 10) for (var c = 0; c < 16; c += 4) { var a = t.slice(c, c + 4), all = a[0] ^ a[1] ^ a[2] ^ a[3]; for (var j = 0; j < 4; j++) t[c + j] = a[j] ^ all ^ x2(a[j] ^ a[(j + 1) % 4]); }
    s = t.map(function (x, i) { return x ^ w[r * 16 + i]; });
  }
  return s;
}
function gcm(key, iv, data) {
  var w = expand(key), H = toNum(aes(w, toBytes(N0, 16))), ctr = function (n) { return aes(w, iv.concat(toBytes(BigInt(n), 4))); }, out = [];
  for (var i = 0; i < data.length; i += 16) { var k = ctr(2 + i / 16); data.slice(i, i + 16).forEach(function (x, j) { out.push(x ^ k[j]); }); }
  var y = N0, step = function (b) { while (b.length < 16) b.push(0); var x = y ^ toNum(b), v = H, z = N0; for (var i = N127; i >= N0; i--) { if (x >> i & N1) z ^= v; v = v & N1 ? v >> N1 ^ (N225 << N120) : v >> N1; } y = z; };
  for (i = 0; i < out.length; i += 16) step(out.slice(i, i + 16));
  step(toBytes(BigInt(out.length * 8), 16)); return out.concat(toBytes(y ^ toNum(ctr(1)), 16));
}
function sealed(sub, text) {
  var ua = unb64u(sub.keys.p256dh), pt = [toNum(ua.slice(1, 33)), toNum(ua.slice(33))]; if (ua[0] !== 4 || ua.length !== 65 || !onCurve(pt)) throw new Error('bad key');
  var me = newKey(), secret = toBytes(mul(me.d, pt)[0], 32), salt = random32().slice(0, 16);
  var ikm = hmac(hmac(unb64u(sub.keys.auth), secret), utf8('WebPush: info\0').concat(ua, me.pub, [1])), prk = hmac(salt, ikm);
  var key = hmac(prk, utf8('Content-Encoding: aes128gcm\0').concat([1])).slice(0, 16), iv = hmac(prk, utf8('Content-Encoding: nonce\0').concat([1])).slice(0, 12);
  return salt.concat([0, 0, 16, 0, 65], me.pub, gcm(key, iv, utf8(text).concat([2])));
}

function subs(v) { if (v) props().setProperty('subs', JSON.stringify(v)); return JSON.parse(props().getProperty('subs') || '[]'); }
function pushSave(b) {
  var s = b.sub || {}; if (!/^https:\/\/([\w-]+\.)*(push\.apple\.com|googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)\//.test(s.endpoint || '') || !s.keys) throw new Error('This browser gave an address for notifications that is not known.');
  return locked(function () { subs(subs().filter(function (x) { return x.endpoint !== s.endpoint; }).concat([{ endpoint: s.endpoint, keys: { p256dh: s.keys.p256dh, auth: s.keys.auth } }]).slice(-4)); return { ok: true }; });
}
function pushDrop(b) { return locked(function () { subs(subs().filter(function (x) { return x.endpoint !== b.endpoint; })); return { ok: true }; }); }
function post(sub, note, plain) {
  var o = { method: 'post', muteHttpExceptions: true, headers: { Authorization: vapid(sub.endpoint.match(/^https:\/\/[^\/]+/)[0]), TTL: '604800', Urgency: 'high' } };
  if (!plain) { o.headers['Content-Encoding'] = 'aes128gcm'; o.contentType = 'application/octet-stream'; o.payload = sign8(sealed(sub, JSON.stringify(note))); }
  var r = UrlFetchApp.fetch(sub.endpoint, o); return { code: r.getResponseCode(), text: String(r.getContentText()).slice(0, 200) };
}
/* What was sent in the last week, so a phone that was offline can ask for what it missed. */
function notes(v) { if (v) { while (utf8(JSON.stringify(v)).length > 8000) v.shift(); props().setProperty('notes', JSON.stringify(v)); } return JSON.parse(props().getProperty('notes') || '[]').filter(function (n) { return n.t > Date.now() - 7 * DAY; }); }
function missed() { return { now: Date.now(), notes: notes() }; }
/* Several notes at once go as one message, because Apple keeps only one waiting for a phone that is offline. What does not fit, the phone asks for. */
function bundle(list) {
  var one = Object.assign({}, list[0]), also = list.slice(1); if (also.length) one.also = also;
  while (one.also && one.also.length && utf8(JSON.stringify(one)).length > 3000) { one.also = one.also.slice(0, -1); one.more = true; } return one;
}
/* Sends one note, or a few that belong together, to every phone that asked. If the sealed form is refused, it sends an empty one and the phone asks this script for the text. */
function notify(what, test) {
  var list = [].concat(what), gone = [], ok = 0, why = ''; if (!list.length) return { ok: 0, why: '' };
  var keep = function () { var l = notes(), t = Math.max(Date.now(), l.length ? l[l.length - 1].t + 1 : 0); list = list.map(function (n, i) { return { id: n.id || '', title: String(n.title).slice(0, 150), body: String(n.body || '').slice(0, 300), t: t + i }; }); if (!test) notes(l.concat(list)); }; if (test) keep(); else locked(keep);
  var note = bundle(list); props().setProperty('note', JSON.stringify(list[0]));
  subs().forEach(function (s) {
    var r; try { r = post(s, note); } catch (e) { r = { code: 0, text: String(e.message || e) }; }
    if (r.code !== 404 && r.code !== 410 && (r.code < 200 || r.code > 299)) { why = r.code + ' ' + r.text; try { r = post(s, note, true); } catch (e) { r = { code: 0, text: String(e.message || e) }; } }
    if (r.code === 404 || r.code === 410) gone.push(s.endpoint); else if (r.code >= 200 && r.code < 300) ok++; else why = r.code + ' ' + r.text;
  });
  if (gone.length) locked(function () { subs(subs().filter(function (s) { return gone.indexOf(s.endpoint) < 0; })); });
  if (why) console.warn('Notification problem: ' + why);
  return { ok: ok, why: why };
}
function pushTest() { var r = notify({ id: '', title: 'Notifications are on', body: 'Reelmark will tell you here when something on your lists is out.' }, true); if (!r.ok) throw new Error('The test was not delivered. ' + (r.why || 'Turn notifications off and on again.')); return { ok: true, why: r.why }; }

/* ---------- the clock: runs every 5 minutes, and waits inside the run so a note goes out on the minute ---------- */
var FIVE = 3e5;
function tick() {
  var start = Date.now(), skip = [], at = function (k) { return +(props().getProperty(k) || 0); }, busy = false;
  for (var n = 0; n < 12; n++) { // whoever is next first, until nothing more is due in these five minutes
    var due = everyone().map(function (id) { return { id: id, t: as(id, function () { return at('nextOut'); }) }; }).filter(function (x) { return x.t && x.t - start < FIVE && skip.indexOf(x.id) < 0; }).sort(function (a, b) { return a.t - b.t; })[0];
    if (!due) break; busy = true;
    var ms = due.t - Date.now(); if (ms > 0) { if (!mayWait(ms)) break; Utilities.sleep(ms + 1000); }
    try { as(due.id, tellNew); } catch (e) { console.warn('Problem for ' + (due.id || 'the owner') + ': ' + (e.message || e)); skip.push(due.id); }
    if (as(due.id, function () { return at('nextOut'); }) <= due.t) skip.push(due.id);
  }
  if (busy) return; // the slower check waits for a quieter run
  var late = everyone().map(function (id) { return { id: id, t: as(id, function () { return at('nextSweep'); }) }; }).filter(function (x) { return x.t <= start; }).sort(function (a, b) { return a.t - b.t; })[0];
  if (late) as(late.id, backgroundCheck); else if (at('nextNews') <= start) newsCheck();
}
// Google allows 90 minutes of background running a day; waiting may use at most 45 of them.
function mayWait(ms) { var d = localDay(Date.now()), w = JSON.parse(props().getProperty('waited') || '{}'); if (w.d !== d) w = { d: d, ms: 0 }; if (w.ms + ms > 45 * 6e4) return false; w.ms += ms; props().setProperty('waited', JSON.stringify(w)); return true; }
// Counts from the last time you were told, so something that came out moments ago is not skipped when the app saves.
// An episode that is listed only after it came out is due at once.
function setNext(s) { var now = Date.now(), n = nextOut(s, +(props().getProperty('toldUntil') || now)), told = JSON.parse(props().getProperty('told') || '[]');
  if (newlyOut(s, Math.max(+(props().getProperty('since') || now), now - DAY), now).some(function (x) { return x.keys.some(function (k) { return told.indexOf(k) < 0; }); })) n = Math.min(n, now);
  props().setProperty('nextOut', n === Infinity ? '0' : String(n)); }
function tellNew() {
  var mail = [], list = locked(function () { // choose and record under the lock, so two runs never tell you twice
    var s = readLibrary(); if (!s) return [];
    var now = Date.now(), since = Math.max(+(props().getProperty('since') || now), now - DAY), told = JSON.parse(props().getProperty('told') || '[]');
    var l = newlyOut(s, since, now).map(function (n) { n.keys = n.keys.filter(function (k) { return told.indexOf(k) < 0; }); return n; }).filter(function (n) { return n.keys.length; });
    told = told.concat.apply(told, l.map(function (n) { return n.keys; })).slice(-450); props().setProperties({ told: JSON.stringify(told), toldUntil: String(now) }); setNext(s);
    var lang = s.settings.titleLang, anime = s.settings.animeEmail === false ? [] : l.filter(function (n) { return (s.items[n.id] || {}).kind === 'anime'; });
    mail = anime.map(function (n) { var i = s.items[n.id]; return { id: n.id, title: titleOf(i, lang), body: n.body, img: i.img, network: i.network }; });
    return l;
  });
  if (mail.length) try { animeMail(mail); } catch (e) { console.warn('Email problem: ' + (e.message || e)); } // an email that fails must not stop the notifications
  if (list.length > 6) { var rest = list.slice(5); list = list.slice(0, 5).concat([{ id: '', title: rest.length + ' more titles are out', body: rest.map(function (n) { return n.title; }).join(', ').slice(0, 300) }]); }
  notify(list);
}
/* One email for the anime episodes that came out together. */
function animeMail(list, subject) {
  var site = props().getProperty('site') || '';
  email({ name: 'Reelmark', subject: subject || (list.length === 1 ? list[0].title + ': ' + list[0].body : list.length + ' anime have new episodes: ' + list.map(function (n) { return n.title; }).join(', ').slice(0, 150)),
    body: list.map(function (n) { return n.title + '\n' + n.body; }).join('\n\n'),
    htmlBody: '<div style="font:16px/1.5 sans-serif;max-width:520px">' + list.map(function (n) {
      return '<table style="margin:0 0 16px"><tr>' + (/^https:/.test(n.img || '') ? '<td style="padding-right:14px;vertical-align:top"><img src="' + xml(n.img) + '" width="80" alt=""></td>' : '') + '<td style="vertical-align:top"><b style="font-size:18px">' + xml(n.title) + '</b><br>' + xml(n.body) + (n.network ? '<br><span style="color:#777">' + xml(n.network) + '</span>' : '') + (/^https:/.test(site) && n.id ? '<br><a href="' + xml(site + '#t-' + n.id) + '">Open in Reelmark</a>' : '') + '</td></tr></table>'; }).join('') + '<p style="color:#777;font-size:13px">You can turn these emails off in Reelmark, You, Setup, Preferences.</p></div>' });
}
/* Run this once from the editor after pasting a newer script: it restarts the timers on this code and sends a sample email. */
function startEmails() {
  who = '';
  startTimers();
  animeMail([{ id: '', title: 'Anime emails are on', body: 'You will get an email like this when an anime episode on your lists comes out.', img: '', network: '' }]);
  console.log('Done. The timers are running and a sample email is on its way to you.');
}
function backgroundCheck() {
  var share = everyone().length; // Google's daily running time is shared, so more people means longer gaps
  props().setProperty('nextSweep', String(Date.now() + 6 * 36e5)); // set first, so a crash cannot make it run again and again
  var s = readLibrary(); if (!s) return;
  var stop = Date.now() + 200e3, g = sweep(s, Date.now(), { tmdb: !!tmdbKey(), country: props().getProperty('country') || 'US', more: function () { return Date.now() < stop; } }), r = g.next();
  while (!r.done) r = g.next(ask(r.value));
  if (!r.value.done) props().setProperty('nextSweep', String(Date.now() + 36e5 * share)); // a big library carries on in an hour
  announce(r.value);
}
/* Every hour: has MyAnimeList listed something new that belongs to an anime of yours? Two short questions, and libraries are read only when there is something new. */
function newsCheck() {
  props().setProperty('nextNews', String(Date.now() + 36e5));
  var list = []; for (var p = 1; p <= 2; p++) { var a = ask(NEWEST(p)); if (a && a.data) list = list.concat(a.data); }
  var had = JSON.parse(props().getProperty('newsSeen') || '[]'), fresh = list.filter(function (x) { return had.indexOf(x.mal_id) < 0; }); if (!fresh.length) return;
  var stop = Date.now() + 150e3, ok = true;
  everyone().forEach(function (id) { try { as(id, function () {
    var s = readLibrary(); if (!s || !newsFor(s, fresh).length) return;
    var g = sweep(s, Date.now(), { news: fresh, tmdb: !!tmdbKey(), country: props().getProperty('country') || 'US', more: function () { return Date.now() < stop; } }), r = g.next();
    while (!r.done) r = g.next(ask(r.value)); if (!r.value.done) ok = false; delete r.value.done; announce(r.value);
  }); } catch (e) { ok = false; console.warn('Problem for ' + (id || 'the owner') + ': ' + (e.message || e)); } });
  if (ok) props().setProperty('newsSeen', JSON.stringify(fresh.map(function (x) { return x.mal_id; }).concat(had).slice(0, 300)));
}
/* Saves what a check found, and tells you. */
function announce(found) {
  var added = locked(function () { var now = readLibrary(), a = applySweep(now, found, Date.now()); settle(now); writeLibrary(now); setNext(now); 
    var name = function (i) { return titleOf(i, i.kind === 'anime' ? now.settings.titleLang : 'en'); };
    var row = function (i, body) { return { id: i.id, title: name(i), body: body, img: i.img, network: i.network, mail: i.kind === 'anime' && now.settings.animeEmail !== false }; };
    return a.map(function (i) { return row(i, name(i) + ', the sequel to ' + titleOf(now.items[i.from], 'en') + (i.coming && i.coming.when ? ', expected ' + i.coming.when : '')); })
      .concat((found.news || []).map(function (m) { var x = row(m.it, m.name + (m.when ? ', expected ' + m.when : ', no date yet') + '. It goes to Plan to watch when you have caught up.'); x.news = true; return x; }))
      .concat(found.moved.map(function (m) { return row(m.it, name(m.it) + ': ' + m.name + (m.when ? ', expected ' + m.when : ', no date yet')); })); });
  var mail = added.filter(function (a) { return a.mail; });
  if (mail.length) try { animeMail(mail, mail.length === 1 ? (mail[0].news ? 'New season announced: ' : 'Added to Plan to watch: ') + mail[0].title : mail.length + ' new anime seasons and sequels'); } catch (e) { console.warn('Email problem: ' + (e.message || e)); }
  if (added.length > 3) notify({ id: '', title: added.length + ' new seasons and sequels', body: added.map(function (a) { return a.title; }).join(', ').slice(0, 300) });
  else notify(added.map(function (a) { return { id: a.id, title: a.news ? 'New season announced' : 'Added to Plan to watch', body: a.body }; }));
}
var lastAsk = {};
function ask(q) {
  var gap = { TVmaze: 600, Tenrai: 1100, TMDB: 100, Wikidata: 1000 }[q.svc], url, o = { muteHttpExceptions: true, headers: {} };
  if (q.svc === 'TVmaze') url = 'https://api.tvmaze.com' + q.path;
  if (q.svc === 'Tenrai') url = 'https://api.tenrai.org/v1' + q.path;
  if (q.svc === 'Wikidata') { url = 'https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(q.q); o.headers.Accept = 'application/sparql-results+json'; }
  if (q.svc === 'TMDB') { var k = tmdbKey(), p = Object.assign({}, q.q); if (k.length > 40) o.headers.Authorization = 'Bearer ' + k; else p.api_key = k; url = 'https://api.themoviedb.org/3' + q.path + '?' + Object.keys(p).map(function (x) { return x + '=' + encodeURIComponent(p[x]); }).join('&'); }
  for (var n = 0; n < 2; n++) {
    var wait = (lastAsk[q.svc] || 0) + gap - Date.now(); if (wait > 0) Utilities.sleep(wait); lastAsk[q.svc] = Date.now();
    try { var r = UrlFetchApp.fetch(url, o), c = r.getResponseCode(); if (c === 404) return null; if (c === 200) return JSON.parse(r.getContentText()); if (c !== 429 && c < 500) return undefined; } catch (e) { }
    Utilities.sleep(3000);
  }
  return undefined;
}
