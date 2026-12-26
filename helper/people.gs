
/* ---------- people: each one has their own login, library, notifications and emails. The owner of this script is '' ---------- */
var who = '', MAX_PEOPLE = 6;
var SHARED = /^(folder|roomFile|pushD|pushPub|waited|people|invites|shares|resetUntil|jwt .*|fail .*)$/; // everything else is kept apart for each person
function props() {
  var p = PropertiesService.getScriptProperties(), n = function (k) { return !who || SHARED.test(k) ? k : who + ':' + k; };
  return { getProperty: function (k) { return p.getProperty(n(k)); }, setProperty: function (k, v) { p.setProperty(n(k), v); }, deleteProperty: function (k) { p.deleteProperty(n(k)); },
    setProperties: function (o) { var x = {}; Object.keys(o).forEach(function (k) { x[n(k)] = o[k]; }); p.setProperties(x); } };
}
function as(id, f) { var was = who; who = id; try { return f(); } finally { who = was; } }
function people(v) { if (v) props().setProperty('people', JSON.stringify(v)); return JSON.parse(props().getProperty('people') || '[]'); }
function invites(v) { var now = Date.now(); if (v) props().setProperty('invites', JSON.stringify(v)); return JSON.parse(props().getProperty('invites') || '[]').filter(function (x) { return x.until > now; }); }
function everyone() { return [''].concat(people().map(function (x) { return x.id; }).filter(String)); }
function person() { return people().filter(function (x) { return x.id === who; })[0] || { id: who, name: '' }; }
function me() { return who ? person().email || '' : Session.getEffectiveUser().getEmail(); }
// Google always sends from the address of whoever runs this script; only the name can be chosen.
function email(m) { m.name = 'Reelmark'; m.to = me(); if (m.to) MailApp.sendEmail(m); }
// One person's trouble must not stop the others.
function each(f) { everyone().forEach(function (id) { try { as(id, f); } catch (e) { console.warn('Problem for ' + (id || 'the owner') + ': ' + (e.message || e)); } }); }
function newToken() { var t = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''); props().setProperty('token', t); return t; }
/* Finds whose link this is, and works for that person from here on. */
function allowed(k) {
  who = ''; if (typeof k !== 'string' || k.length < 32) return false;
  var l = everyone(); for (var i = 0; i < l.length; i++) { who = l[i]; if (props().getProperty('token') === k) return true; }
  who = ''; return false;
}
function tmdbKey() { return props().getProperty('tmdb') || as('', function () { return props().getProperty('tmdb'); }) || ''; }
var VERSION = 3; // the app asks for the newest script when this is lower than it needs
function about() { var p = person(); return { v: VERSION, name: p.name, owner: !who, email: who ? p.email || '' : '' }; }

/* The app stretches the password before sending it, so this script never sees the password itself. */
function sealPass(salt, pass) { return b64u(sha(utf8(salt + ':' + pass))); }
function cleanLogin(b) {
  var name = String(b.name || '').trim().toLowerCase(); if (!/^[a-z0-9][a-z0-9._-]{2,19}$/.test(name)) throw new Error('Choose a username of 3 to 20 letters or numbers.');
  if (!/^[\w-]{43}$/.test(b.pass || '')) throw new Error('That password could not be used.');
  if (people().some(function (x) { return x.name === name && x.id !== who; })) throw new Error('That username is taken. Choose another one.');
  return name;
}
function cleanEmail(e) { e = String(e || '').trim(); if (e && !/^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]+$/.test(e)) throw new Error('That email address does not look right.'); return e.slice(0, 120); }
function setPerson(o) { var l = people(), p = l.filter(function (x) { return x.id === who; })[0]; if (!p) l.push(p = { id: who }); Object.assign(p, o); people(l); }
function setPass(name, pass) { var salt = Utilities.getUuid(); setPerson({ name: name, salt: salt, check: sealPass(salt, pass) }); props().deleteProperty('fail ' + name); }
function opened() { return { token: props().getProperty('token'), me: about(), cfg: { tmdb: tmdbKey(), country: props().getProperty('country') || '' }, pushKey: b64u(pushKeys().pub) }; }

function login(b) {
  return locked(function () {
    var no = 'That username and password do not match. After 5 wrong tries, wait 15 minutes.', name = String(b.name || '').trim().toLowerCase(), p = people().filter(function (x) { return x.name && x.name === name; })[0], now = Date.now();
    if (!p) throw new Error(no);
    var f = JSON.parse(props().getProperty('fail ' + name) || '{"n":0,"t":0}'); if (now - f.t > 9e5) f.n = 0; if (f.n >= 5) throw new Error(no);
    if (sealPass(p.salt, b.pass) !== p.check) { props().setProperty('fail ' + name, JSON.stringify({ n: f.n + 1, t: now })); throw new Error(no); }
    props().deleteProperty('fail ' + name); who = p.id; return opened();
  });
}
function join(b) {
  return locked(function () {
    var l = invites(), v = l.filter(function (x) { return x.code === b.code; })[0]; if (!v) throw new Error('This invite was already used or is too old. Ask for a new one.');
    if (v.id && everyone().indexOf(v.id) < 0) throw new Error('This account was removed.');
    if (!v.id && everyone().length >= MAX_PEOPLE) throw new Error('This library is full.');
    who = v.id || 'p' + Utilities.getUuid().replace(/-/g, '').slice(0, 8);
    var name = cleanLogin(b), mail = cleanEmail(b.email), t = String(Date.now()); setPass(name, b.pass); if (mail) setPerson({ email: mail }); newToken();
    if (!v.id) { props().setProperties({ since: t, toldUntil: t }); file(); }
    invites(l.filter(function (x) { return x !== v; })); return opened();
  });
}
/* Things a logged-in person can do with accounts. */
function account(b) { return locked(function () { setPass(cleanLogin(b), b.pass); return { me: about() }; }); }
function setEmail(b) { return locked(function () { if (who) setPerson({ email: cleanEmail(b.email) }); return { me: about() }; }); }
function logoutOthers() { return locked(function () { return { token: newToken() }; }); }
function ownerOnly() { if (who) throw new Error('Only the owner can do this.'); }
function listPeople() { ownerOnly(); return { people: people().filter(function (x) { return x.id; }).map(function (x) { return { id: x.id, name: x.name }; }), max: MAX_PEOPLE }; }
function invite(b) {
  ownerOnly();
  return locked(function () {
    if (b.id ? everyone().indexOf(b.id) < 0 : everyone().length >= MAX_PEOPLE) throw new Error(b.id ? 'This account was removed.' : 'You can have up to ' + (MAX_PEOPLE - 1) + ' other people.');
    var code = Utilities.getUuid().replace(/-/g, ''); invites(invites().filter(function (x) { return !b.id || x.id !== b.id; }).slice(-9).concat([{ code: code, id: b.id || '', until: Date.now() + 7 * DAY }])); return { code: code };
  });
}
/* Takes away the login. Their library file stays in the Reelmark folder in Google Drive. */
function removePerson(b) {
  ownerOnly();
  return locked(function () {
    var p = people().filter(function (x) { return x.id && x.id === b.id; })[0]; if (!p) throw new Error('This account was already removed.');
    var s = PropertiesService.getScriptProperties(); s.getKeys().forEach(function (k) { if (k.indexOf(p.id + ':') === 0 || k === 'fail ' + p.name) s.deleteProperty(k); });
    people(people().filter(function (x) { return x.id !== p.id; })); invites(invites().filter(function (x) { return x.id !== p.id; })); shares(shares().filter(function (x) { return x.who !== p.id; })); return listPeople();
  });
}

/* Shared lists. Each has a code that cannot be guessed; the page shows the list as it is now, never the rest of the library. */
function shares(v) { if (v) props().setProperty('shares', JSON.stringify(v)); return JSON.parse(props().getProperty('shares') || '[]'); }
function share(b) {
  return locked(function () {
    var s = readLibrary(), id = String(b.list || '').slice(0, 60); if (!s || !sharedList(s, id)) throw new Error('This list is not in your account yet. Tap Sync now in Setup, then share it again.');
    var l = shares(), x = l.filter(function (x) { return x.who === who && x.list === id; })[0];
    if (!x) { if (l.length >= 60) throw new Error('You have 60 shared lists. Stop sharing one first.'); x = { id: Utilities.getUuid().replace(/-/g, '').slice(0, 20), who: who, list: id }; shares(l.concat([x])); }
    return { id: x.id };
  });
}
function unshare(b) { return locked(function () { shares(shares().filter(function (x) { if (x.who !== who || x.list !== b.list) return true; CacheService.getScriptCache().remove('list ' + x.id); return false; })); return { ok: true }; }); }
function shared(b) { // anyone may ask this, without logging in
  who = ''; var gone = 'This list is no longer shared.', id = String(b.id || ''), x = /^[0-9a-f]{20}$/.test(id) && shares().filter(function (x) { return x.id === id; })[0]; if (!x) throw new Error(gone);
  var c = CacheService.getScriptCache(), old = c.get('list ' + id); if (old) return JSON.parse(old);
  var l = as(x.who, function () { var s = readLibrary(); return s && sharedList(s, x.list); }); if (!l) throw new Error(gone);
  var t = JSON.stringify(l); if (t.length < 30000) c.put('list ' + id, t, 180); return l; // saves opening the library again for every visitor
}
