
/* ---------- viewings that are waiting: stored in several pieces, because Google allows 9 KB in each ---------- */
var WAIT_MAX = 400, WAIT_WARN = 300;
function ascii(t) { return t.replace(/[\u0080-\uffff]/g, function (c) { return '\\u' + ('000' + c.charCodeAt(0).toString(16)).slice(-4); }); }
function inbox(v) {
  var p = props(), n = +(p.getProperty('inboxN') || 0), i;
  if (v) {
    var parts = [], part = '', o = {}; v.slice(-WAIT_MAX).forEach(function (x) { var t = ascii(JSON.stringify(x)); if (part && part.length + t.length > 8000) { parts.push(part); part = ''; } part += (part ? ',' : '') + t; }); if (part) parts.push(part);
    parts.forEach(function (t, k) { o['inbox' + k] = '[' + t + ']'; }); o.inboxN = String(parts.length); p.setProperties(o); for (i = parts.length; i < n; i++) p.deleteProperty('inbox' + i); p.deleteProperty('inbox'); return v;
  }
  var out = JSON.parse(p.getProperty('inbox') || '[]'); for (i = 0; i < n; i++) out = out.concat(JSON.parse(p.getProperty('inbox' + i) || '[]')); return out;
}
/* Marks what was waiting for an episode that is listed now. Call it inside the lock. */
function settle(s) {
  var l = inbox(), n = 0; if (!l.length) return 0;
  var rest = l.filter(function (q) { if (!applyScrobble(s, q, q.ts)) return true; n++; return false; }); if (n) inbox(rest); return n;
}

/* ---------- is tracking still working? The iPhone script says how each service went, every time ---------- */
function beats(v) { if (v) props().setProperty('beats', JSON.stringify(v)); return JSON.parse(props().getProperty('beats') || '{}'); }
function beat(l) {
  return locked(function () {
    var b = beats(), now = Date.now();
    (l || []).slice(0, 5).forEach(function (x) { if (!/^(Crunchyroll|Netflix|Prime)$/.test(x.name)) return; var o = b[x.name] || { ok: 0 }; o.at = now; if (x.ok) { o.ok = now; o.why = ''; delete o.told; } else { if (!o.ok && !o.since) o.since = now; o.why = String(x.why || '').slice(0, 200); } b[x.name] = o; });
    beats(b); return { ok: true };
  });
}
function forgetBeat(b) { return locked(function () { var l = beats(); delete l[b.name]; beats(l); return { beats: l }; }); }
// One notification for each time it stops, not one a day.
function watchBeats() {
  var stale = locked(function () { var b = beats(), now = Date.now(), l = Object.keys(b).filter(function (k) { var x = b[k]; return !x.told && now - (x.ok || x.since || now) > 2 * DAY; }); l.forEach(function (k) { b[k].told = now; }); if (l.length) beats(b); return l; });
  if (stale.length) notify({ id: '', title: 'Tracking has stopped for ' + stale.join(' and '), body: 'Nothing has arrived for 2 days. Open Scriptable and run Reelmark.' });
}

/* ---------- a copy for each of the last 7 days ---------- */
function dayCopies(v) { if (v) props().setProperty('dailies', JSON.stringify(v)); return JSON.parse(props().getProperty('dailies') || '{}'); }
function dayBackup() {
  var s = readLibrary(); if (!s) return; var d = localDay(Date.now()), slot = String(new Date().getDay()), l = dayCopies(), text = JSON.stringify(s), f = null;
  if (l[slot]) try { f = DriveApp.getFileById(l[slot].id); f.setContent(text); } catch (e) { f = null; }
  if (!f) f = folder().createFile('reelmark-daily-' + (who ? person().name + '-' : '') + (+slot + 1) + '.json', text, 'application/json');
  l[slot] = { id: f.getId(), day: d, n: Object.keys(s.items).length }; dayCopies(l);
}
function dailies() { var l = dayCopies(); return { days: Object.keys(l).map(function (k) { return { slot: k, day: l[k].day, n: l[k].n }; }).sort(function (a, b) { return a.day < b.day ? 1 : -1; }) }; }
function daily(b) { var x = dayCopies()[String(b.slot)]; if (!x) throw new Error('That copy is no longer there.'); return { state: JSON.parse(DriveApp.getFileById(x.id).getBlob().getDataAsString('UTF-8')) }; }

/* ---------- the widget and Siri ---------- */
function widgetList(s) { var now = Date.now(), last = lastDid(); return { rows: nextRows(s, now, 8), undo: last && now - last.at < 6e5 ? last.say : '', site: props().getProperty('site') || '' }; }
function lastDid(v) { if (v !== undefined) props().setProperty('did', JSON.stringify(v)); return JSON.parse(props().getProperty('did') || 'null'); }
function remember(did, say) { did.keys = did.keys.slice(-600); lastDid({ at: Date.now(), did: did, say: say }); }
function undoLast(s) { var l = lastDid(); if (!l || Date.now() - l.at > 36e5) return 'There is nothing to undo.'; var it = unmarkAll(s, l.did, Date.now()); lastDid(null); return it ? 'Undone. ' + it.title + ' is back to how it was.' : 'That title is no longer in your library.'; }
function widget(b) { // one tap on the widget: mark or undo, then the new list
  return locked(function () {
    var s = readLibrary() || newState(), m = /^mark\|([\w-]+)\|(\d+x\d+|m)$/.exec(b.tap || '');
    if (m && s.items[m[1]] && !(m[2] in currentSeen(s.items[m[1]]))) { var it = s.items[m[1]]; remember(markThrough(it, m[2], Date.now()), it.title); writeLibrary(s); setNext(s); }
    if (b.tap === 'undo') { undoLast(s); writeLibrary(s); setNext(s); }
    return widgetList(s);
  });
}
function say(text) {
  return locked(function () {
    var s = readLibrary(); if (!s) return 'Your library is empty.'; var r = answer(s, text, Date.now());
    if (r.undo) { var was = lastDid(); r.say = undoLast(s); if (was && !lastDid()) { writeLibrary(s); setNext(s); } } else if (r.did) { remember(r.did, r.say); writeLibrary(s); setNext(s); }
    return r.say;
  });
}

/* ---------- watch together: everyone swipes on their own, and only titles that two or more people like are shown with names ---------- */
function roomFile() { var id = as('', function () { return props().getProperty('roomFile'); }); if (id) try { return DriveApp.getFileById(id); } catch (e) { } var f = folder().createFile('reelmark-together.json', '{}', 'application/json'); as('', function () { props().setProperty('roomFile', f.getId()); }); return f; }
function cleanCard(c) { return { id: c.id, title: String(c.title || '').slice(0, 120), kind: KINDS[c.kind] ? c.kind : 'tv', year: +c.year || 0, img: /^https:\/\/(image\.tmdb\.org|static\.tvmaze\.com|cdn\.myanimelist\.net)\//.test(c.img || '') ? String(c.img).slice(0, 300) : '' }; }
function together(b) {
  return locked(function () {
    var f = roomFile(), r = JSON.parse(f.getBlob().getDataAsString('UTF-8') || '{}'), votes = (b.votes || []).slice(0, 60), here = everyone(), my = who || 'owner', key = function (id) { return id || 'owner'; };
    votes.forEach(function (v) { if (!/^(tv|mv|x)\d+$/.test(v.id || '')) return; var c = r[v.id] = r[v.id] || { c: cleanCard(v), v: {}, t: 0 }; if (v.v === null) delete c.v[my]; else c.v[my] = v.v ? 1 : 0; c.t = Date.now(); if (!Object.keys(c.v).length) delete r[v.id]; });
    if (votes.length) { var ids = Object.keys(r); if (ids.length > 3000) ids.sort(function (a, b) { return r[a].t - r[b].t; }).slice(0, ids.length - 3000).forEach(function (k) { delete r[k]; }); f.setContent(JSON.stringify(r)); }
    var names = {}; people().forEach(function (p) { names[key(p.id)] = p.name; }); if (!names.owner) names.owner = 'The owner';
    var active = here.map(key), likes = function (x) { return active.filter(function (p) { return x.v[p] === 1; }); }, out = { people: active.filter(function (p) { return p !== my; }).map(function (p) { return names[p] || 'Someone'; }), deck: [], matches: [], voted: [] };
    Object.keys(r).forEach(function (id) { var x = r[id], l = likes(x), mine = x.v[my]; if (mine !== undefined) out.voted.push(id); if (mine === 1 && l.length > 1) out.matches.push(Object.assign({ who: l.filter(function (p) { return p !== my; }).map(function (p) { return names[p] || 'Someone'; }), t: x.t }, x.c)); if (mine === undefined && l.length) out.deck.push(x.c); });
    out.matches.sort(function (a, b) { return b.t - a.t; }); out.deck = out.deck.slice(0, 40); return out;
  });
}
