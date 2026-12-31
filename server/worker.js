// Written by build.sh from server/zone.js, app/ and server/server.js. Change those, not this.
/* Cloudflare's clock runs in UTC, but days and hours must be yours. The shared logic below gets this Date instead of the usual one. */
let offset = 0;
const goodZone = z => { try { new Intl.DateTimeFormat('en', { timeZone: z }); return !!z; } catch (e) { return false; } };
const offsets = new Map(); // a zone's distance from UTC, looked up again every hour because of summer time
function setZone(z) {
  const hour = Math.floor(Date.now() / 36e5), had = offsets.get(z); if (had && had[0] === hour) { offset = had[1]; return; }
  const p = Object.fromEntries(new Intl.DateTimeFormat('en', { timeZone: z, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(new Date(hour * 36e5)).map(x => [x.type, +x.value]));
  offset = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - hour * 36e5; offsets.set(z, [hour, offset]);
}
class LocalDate extends Date {
  constructor(...a) { if (!a.length) super(); else if (a.length > 1) super(Date.UTC(...a) - offset); else super(typeof a[0] === 'string' ? LocalDate.parse(a[0]) : a[0]); }
  static parse(s) { return /T\d\d:\d\d(:\d\d(\.\d+)?)?$/.test(s) ? Date.parse(s + 'Z') - offset : Date.parse(s); }
  there() { return new Date(this.getTime() + offset); }
  move(f) { const d = this.there(); f(d); return this.setTime(d.getTime() - offset); }
  getFullYear() { return this.there().getUTCFullYear(); } getMonth() { return this.there().getUTCMonth(); } getDate() { return this.there().getUTCDate(); } getDay() { return this.there().getUTCDay(); } getHours() { return this.there().getUTCHours(); }
  setDate(n) { return this.move(d => d.setUTCDate(n)); } setHours(...a) { return this.move(d => d.setUTCHours(...a)); }
}
const lib = (Date => {
/* Reelmark core: pure logic with no screen or network code.
   The app loads it in the browser; build.sh also puts it at the top of the Google helper. */
const DAY = 864e5;
const STATUS = { watching: 'Watching', plan: 'Plan to watch', done: 'Completed', hold: 'On hold', dropped: 'Dropped' };
const KINDS = { anime: 'Anime', movie: 'Movies', tv: 'TV' }; // in the order they are shown

function newState() {
  return { v: 1, items: {}, lists: {}, friends: {}, skipped: {}, deleted: {}, malSnap: {}, sequels: { checked: {}, added: {} }, sweptAt: 0,
    settings: { name: '', titleLang: 'en', shareRatings: true, shareWatched: true, privateProfile: false, autoPaste: true, dailyEmail: true, animeEmail: true, spoiler: true, updated: 0 } };
}
const isMovie = it => it.kind === 'movie';
const epKey = e => e.s + 'x' + e.n;
const epTime = e => e.at ? Date.parse(e.at.length === 10 ? e.at + 'T12:00:00' : e.at) : Infinity;
const pad = n => String(n).padStart(2, '0');
const epLabel = e => 'S' + pad(e.s) + ' E' + pad(e.n);
const localDay = t => { const d = new Date(t); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const minutesOf = (it, e) => (e && e.rt) || it.runtime || (isMovie(it) ? 110 : it.kind === 'anime' ? 24 : 42);
// Names of episodes you have not watched can give the story away, so they stay hidden unless you turn that off.
const epName = (state, it, e) => !e || !e.name || (state.settings.spoiler !== false && !(epKey(e) in currentSeen(it)) && !(epKey(e) in (it.seen || {}))) ? '' : e.name;
const titleOf = (it, lang) => (it.titles && it.titles[lang]) || it.title;

/* ---------- progress ---------- */
const activeRewatch = it => (it.rewatches || []).find(r => !r.end);
const currentSeen = it => { const r = activeRewatch(it); return r ? r.seen : it.seen || {}; };
const airedEps = (it, now) => (it.eps || []).filter(e => epTime(e) <= now);
// Filler episodes you chose to skip do not count, unless you watched them anyway.
function dueEps(it, now) {
  const l = airedEps(it, now); if (!it.skipFill || !it.fill || !it.fill.k.length) return l;
  const skip = new Set(it.fill.k), seen = currentSeen(it); return l.filter(e => !skip.has(epKey(e)) || epKey(e) in seen);
}
function nextEp(it, now) {
  const seen = currentSeen(it), aired = dueEps(it, now);
  // Continue after the furthest episode seen, then fall back to gaps left behind.
  let last = -1;
  aired.forEach((e, i) => { if (epKey(e) in seen) last = i; });
  return aired.slice(last + 1)[0] || aired.find(e => !(epKey(e) in seen)) || null;
}
const upcomingEp = (it, now) => (it.eps || []).find(e => epTime(e) > now && epTime(e) < Infinity) || null;
function progress(it, now) {
  const seen = currentSeen(it);
  if (isMovie(it)) return { seen: 'm' in seen ? 1 : 0, aired: 1, total: 1 };
  const aired = dueEps(it, now);
  return { seen: aired.filter(e => epKey(e) in seen).length, aired: aired.length, total: (it.eps || []).length };
}
const isCaughtUp = (it, now) => { const p = progress(it, now); return p.aired > 0 && p.seen >= p.aired; };

function touch(it, now) { it.updated = Math.max(now || Date.now(), (it.updated || 0) + 1); return it; }
/* it.off remembers when a mark was taken away (the time) or put back (minus the time). Without it, combining two devices
   could not tell "never marked here" from "unmarked here". */
const offKey = (r, k) => (r ? r.start + ':' : '') + k;
const allMarks = it => { const m = {}; if (!it) return m; for (const k in it.seen || {}) m[k] = 1; (it.rewatches || []).forEach(r => { m['rw' + r.start] = 1; for (const k in r.seen) m[offKey(r, k)] = 1; }); return m; };
// `it` goes back to how it was: writes down which marks that takes away or puts back, compared with `cur`.
function putBack(it, cur, now) {
  const a = allMarks(it), b = allMarks(cur), off = Object.assign({}, cur && cur.off, it.off);
  for (const k in b) if (!(k in a)) off[k] = now;
  for (const k in a) if (!(k in b) || off[k] > 0) off[k] = -now;
  it.off = off; return it;
}
// Everything watched on either copy, minus what was unmarked later.
function joinMarks(win, lose) {
  const off = Object.assign({}, lose.off); for (const k in win.off || {}) if (Math.abs(win.off[k]) >= Math.abs(off[k] || 0)) off[k] = win.off[k];
  const join = (a, b, r) => { const o = Object.assign({}, a); for (const k in b || {}) if (!o[k]) o[k] = b[k]; for (const k in o) { const t = off[offKey(r, k)]; if (t > 0 && !(o[k] > t)) delete o[k]; } return o; };
  const seen = join(win.seen, lose.seen, null), rws = {};
  (win.rewatches || []).forEach(r => { rws[r.start] = r; });
  (lose.rewatches || []).forEach(r => { const w = rws[r.start]; rws[r.start] = w ? { start: r.start, end: w.end || r.end, seen: join(w.seen, r.seen, r) } : r; });
  const again = Object.values(rws).filter(r => !(off['rw' + r.start] > 0)).sort((a, b) => a.start - b.start), out = Object.assign({}, win, { seen });
  if (win.via || lose.via) { out.via = Object.assign({}, lose.via); for (const k in win.via) out.via[k] = Math.max(win.via[k], out.via[k] || 0); }
  if (again.length || win.rewatches) out.rewatches = again; if (Object.keys(off).length) out.off = off;
  if (Object.keys(seen).some(k => !(k in (win.seen || {}))) && !activeRewatch(out) && out.list !== 'dropped') { // the other copy had watched more
    if (isMovie(out) || (out.ended && isCaughtUp(out, out.updated || Date.now()))) out.list = 'done'; else if (!out.list || out.list === 'plan' || out.list === 'hold') out.list = 'watching';
  }
  return out;
}
function mark(it, keys, ts, now) {
  now = now || Date.now();
  const r = activeRewatch(it);
  it.seen = it.seen || {};
  const seen = r ? r.seen : it.seen;
  keys.forEach(k => { if (k in seen) return; seen[k] = ts; const o = offKey(r, k); if (it.off && it.off[o] > 0) it.off[o] = -now; });
  if (r) {
    if (isMovie(it) || isCaughtUp(it, now)) r.end = ts || now;
  } else if (isMovie(it) || (it.ended && isCaughtUp(it, now))) it.list = 'done';
  else if (!it.list || it.list === 'plan' || it.list === 'hold') it.list = 'watching';
  return touch(it, now);
}
function unmark(it, keys, now) {
  const r = activeRewatch(it), seen = r ? r.seen : it.seen || {};
  now = now || Date.now(); keys.forEach(k => { if (!(k in seen)) return; delete seen[k]; (it.off = it.off || {})[offKey(r, k)] = now; });
  if (!r && it.list === 'done') it.list = Object.keys(seen).length ? 'watching' : 'plan';
  return touch(it, now);
}
function startRewatch(it, now) {
  if (activeRewatch(it)) return it;
  (it.rewatches = it.rewatches || []).push({ start: now, end: 0, seen: {} });
  return touch(it, now);
}

/* ---------- history and stats ---------- */
function events(state) {
  const out = [];
  for (const it of Object.values(state.items)) {
    const eps = {}; (it.eps || []).forEach(e => { eps[epKey(e)] = e; });
    const add = (seen, again) => { for (const k in seen) out.push({ it, key: k, ep: eps[k], ts: seen[k] || 0, min: minutesOf(it, eps[k]), again }); };
    add(it.seen || {}, false);
    (it.rewatches || []).forEach(r => add(r.seen, true));
  }
  return out.sort((a, b) => b.ts - a.ts);
}
// Each title once, with the episode you watched last. Several marked in the same moment count as the furthest one.
function lastWatched(state, max) {
  const by = new Map(), later = (a, b) => a.ts - b.ts || (a.ep && b.ep ? a.ep.s - b.ep.s || a.ep.n - b.ep.n : 0);
  for (const e of events(state)) if (e.ts && (!by.has(e.it.id) || later(e, by.get(e.it.id)) > 0)) by.set(e.it.id, e);
  return [...by.values()].sort((a, b) => b.ts - a.ts).slice(0, max);
}
function tally(pairs) {
  const m = {}; pairs.forEach(([k, v]) => { if (k) m[k] = (m[k] || 0) + v; });
  return Object.entries(m).sort((a, b) => b[1] - a[1]);
}
function streaks(days, today) {
  const set = new Set(days), step = (d, n) => { const x = new Date(d + 'T12:00:00'); x.setDate(x.getDate() + n); return localDay(x); };
  let best = 0;
  set.forEach(d => { if (!set.has(step(d, -1))) { let n = 1, x = d; while (set.has(x = step(x, 1))) n++; best = Math.max(best, n); } });
  let cur = 0, x = set.has(today) ? today : step(today, -1);
  while (set.has(x)) { cur++; x = step(x, -1); }
  return { cur, best };
}
function archetype(ev, s) {
  if (ev.length < 10) return ['Just getting started', 'Mark ten things as watched to find out your type.'];
  const dated = ev.filter(e => e.ts), hrs = dated.map(e => new Date(e.ts).getHours()), wd = dated.map(e => new Date(e.ts).getDay());
  const share = (a, f) => a.length ? a.filter(f).length / a.length : 0, total = s.minutes || 1;
  if (ev.filter(e => e.again).length / ev.length > .25) return ['Comfort rewatcher', 'You go back to the ones you love.'];
  if (share(hrs, h => h >= 23 || h < 4) > .45) return ['Night owl', 'Most of your watching happens after 11 at night.'];
  if (share(wd, d => d === 0 || d === 6) > .55) return ['Weekend marathoner', 'You save it all for Saturday and Sunday.'];
  if (s.kinds.movie / total > .5) return ['Film buff', 'More than half your time goes to movies.'];
  if (s.kinds.anime / total > .5) return ['Anime devotee', 'More than half your time goes to anime.'];
  if (s.genres.length >= 10) return ['Explorer', 'You watch across ' + s.genres.length + ' genres.'];
  return ['Series loyalist', 'You pick a show and stay with it.'];
}
function stats(state, from, to, now) {
  now = now || Date.now();
  const ranged = from != null, ev = events(state).filter(e => !ranged || (e.ts >= from && e.ts < to));
  const s = { count: ev.length, minutes: 0, episodes: 0, movies: 0, again: 0, kinds: { tv: 0, anime: 0, movie: 0 }, days: {}, ev };
  ev.forEach(e => {
    s.minutes += e.min; s.kinds[e.it.kind] += e.min;
    if (isMovie(e.it)) s.movies++; else s.episodes++;
    if (e.again) s.again++;
    if (e.ts) { const d = localDay(e.ts); s.days[d] = (s.days[d] || 0) + e.min; }
  });
  const list = f => tally([].concat(...ev.map(e => (f(e.it) || []).map(k => [k, e.min]))));
  s.genres = list(i => i.genres); s.networks = list(i => i.network ? [i.network] : []);
  s.countries = list(i => i.country ? [i.country] : []); s.directors = list(i => i.directors);
  s.titles = tally(ev.map(e => [e.it.id, e.min]));
  s.streak = streaks(Object.keys(s.days), localDay(now));
  s.busiest = Object.entries(s.days).sort((a, b) => b[1] - a[1])[0] || null;
  const rated = Object.values(state.items).filter(i => i.rating && (!ranged || ev.some(e => e.it === i)));
  s.rated = rated.length; s.avgRating = rated.length ? rated.reduce((a, i) => a + i.rating, 0) / rated.length : 0;
  s.archetype = archetype(ev, s);
  return s;
}

/* ---------- lists ---------- */
function sortItems(items, by, lang, now) {
  const f = { title: i => titleOf(i, lang).toLowerCase(), rating: i => -(i.rating || 0), year: i => -(i.year || 0), added: i => -(i.added || 0),
    updated: i => -(i.updated || 0), left: i => { const p = progress(i, now); return p.aired - p.seen; } }[by] || (i => -(i.updated || 0));
  return items.slice().sort((a, b) => { const x = f(a), y = f(b); return x < y ? -1 : x > y ? 1 : 0; });
}
function matchesRules(it, r) {
  return (!r.kind || it.kind === r.kind) && (!r.status || it.list === r.status) && (!r.genre || (it.genres || []).includes(r.genre)) &&
    (!r.minRating || (it.rating || 0) >= +r.minRating) && (!r.from || (it.year || 0) >= +r.from) && (!r.to || (it.year || 9999) <= +r.to) && (!r.fav || !!it.fav);
}
function listItems(state, l) {
  return l.auto ? Object.values(state.items).filter(i => i.list && matchesRules(i, l.rules || {}))
    : (l.items || []).map(id => state.items[id] || (l.refs && l.refs[id])).filter(Boolean);
}

/* What someone sees when a list is shared: names and posters, nothing about what you watched or rated. */
const POSTERS = { m: 'https://image.tmdb.org/t/p/w342/', z: 'https://static.tvmaze.com/uploads/images/' };
const shortImg = u => { for (const k in POSTERS) if (String(u || '').indexOf(POSTERS[k]) === 0) return k + u.slice(POSTERS[k].length); return ''; };
const fullImg = c => /^[mz][\w\/.-]+$/.test(c || '') && c.indexOf('..') < 0 ? POSTERS[c[0]] + c.slice(1) : '';
// The profile page: whole watchlists. Only the ones ticked, and only names and posters.
const PROFILE = ['watching', 'done', 'plan'];
function sharedProfile(state) {
  const card = i => [i.id, titleOf(i, i.kind === 'anime' ? state.settings.titleLang : 'en'), i.kind, i.year || 0, shortImg(i.img)], last = i => Math.max(i.added || 0, ...Object.values(i.seen || {})), on = state.settings.profile || PROFILE, lists = {};
  Object.keys(STATUS).filter(k => on.includes(k)).forEach(k => { lists[k] = Object.values(state.items).filter(i => i.list === k).sort((a, b) => last(b) - last(a)).slice(0, 700).map(card); });
  if (on.includes('fav')) lists.fav = Object.values(state.items).filter(i => i.fav && i.list).slice(0, 300).map(card);
  return { v: 1, t: 'profile', name: state.settings.name || '', lists };
}
function sharedList(state, id) {
  if (id === 'profile') return state.settings.privateProfile ? null : sharedProfile(state);
  const l = id === 'favourites' ? { name: 'Favourites' } : state.lists[id]; if (!l) return null;
  const items = id === 'favourites' ? Object.values(state.items).filter(i => i.fav && i.list) : listItems(state, l);
  return { v: 1, t: 'list', name: l.name, note: l.note || '', by: state.settings.name || '', items: items.slice(0, 500).map(i => [i.id, titleOf(i, i.kind === 'anime' ? state.settings.titleLang : 'en'), i.kind, i.year || 0, shortImg(i.img)]) };
}

// Facts from the title services, as opposed to what you did with a title.
const CATALOGUE = ['title', 'year', 'premiered', 'genres', 'network', 'country', 'runtime', 'img', 'summary', 'siteRating', 'ended', 'eps', 'cast', 'directors', 'fetched'];
/* ---------- combining copies from two devices: the newest change to each title wins ---------- */
function mergeStates(a, b) {
  const out = newState(), dead = Object.assign({}, a.deleted);
  for (const k in b.deleted || {}) dead[k] = Math.max(dead[k] || 0, b.deleted[k]);
  for (const part of ['items', 'lists', 'friends']) {
    for (const src of [a[part] || {}, b[part] || {}]) for (const id in src) {
      const cur = out[part][id];
      let win = !cur || (src[id].updated || 0) > (cur.updated || 0) ? src[id] : cur;
      const lose = win === cur ? src[id] : cur;
      // Your marks come from the copy you changed last; episode dates and other facts from the copy that was refreshed last.
      if (lose && part === 'items' && (lose.fetched || 0) > (win.fetched || 0)) { win = Object.assign({}, win); CATALOGUE.forEach(k => { if (lose[k] !== undefined) win[k] = lose[k]; }); }
      out[part][id] = lose && part === 'items' ? joinMarks(win, lose) : win;
    }
    for (const id in out[part]) if (dead[id] >= (out[part][id].updated || 0)) delete out[part][id];
  }
  out.deleted = dead;
  out.skipped = Object.assign({}, a.skipped, b.skipped);
  const newer = ((b.settings || {}).updated || 0) > ((a.settings || {}).updated || 0) ? b : a;
  out.settings = Object.assign(out.settings, newer.settings);
  out.malSnap = Object.assign({}, a.malSnap, b.malSnap);
  out.sweptAt = Math.max(a.sweptAt || 0, b.sweptAt || 0);
  for (const k of ['checked', 'added']) for (const src of [a.sequels, b.sequels]) for (const id in (src && src[k]) || {}) out.sequels[k][id] = Math.max(out.sequels[k][id] || 0, src[k][id]);
  return out;
}

/* ---------- schedule ---------- */
function schedule(state, from, to, lists) {
  lists = lists || ['watching', 'plan', 'done', 'hold'];
  const out = [];
  for (const it of Object.values(state.items)) {
    if (!lists.includes(it.list)) continue;
    if (isMovie(it)) { if (it.premiered) { const t = epTime({ at: it.premiered }); if (t >= from && t < to) out.push({ it, t, allDay: true }); } }
    else (it.eps || []).forEach(e => { const t = epTime(e); if (t >= from && t < to) out.push({ it, ep: e, t, allDay: e.at.length === 10 }); });
  }
  return out.sort((x, y) => x.t - y.t);
}

/* ---------- exports ---------- */
const icsText = s => String(s).replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n').replace(/([,;])/g, '\\$1');
const icsFold = line => { // lines hold at most 75 bytes; 60 characters is safe for Latin text, 20 for the rest
  const max = /[^\x00-\x7f]/.test(line) ? 20 : 70, out = [], chars = Array.from(line);
  for (let i = 0; i < chars.length; i += max) out.push((i ? ' ' : '') + chars.slice(i, i + max).join(''));
  return out.join('\r\n');
};
const icsStamp = t => new Date(t).toISOString().replace(/[-:]|\.\d+/g, '');
function makeICS(state, now) {
  const L = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Reelmark//EN', 'CALSCALE:GREGORIAN', 'X-WR-CALNAME:Reelmark', 'REFRESH-INTERVAL;VALUE=DURATION:PT12H', 'X-PUBLISHED-TTL:PT12H'];
  const lang = state.settings.titleLang;
  schedule(state, now - 14 * DAY, now + 365 * DAY).forEach(x => {
    const name = titleOf(x.it, lang) + (x.ep ? ' ' + epLabel(x.ep) + (epName(state, x.it, x.ep) ? ': ' + x.ep.name : '') : ' (release)');
    L.push('BEGIN:VEVENT', 'UID:' + x.it.id + (x.ep ? '-' + epKey(x.ep) : '') + '@reelmark', 'DTSTAMP:' + icsStamp(now));
    if (x.allDay) { const d = (x.ep ? x.ep.at : x.it.premiered).slice(0, 10), n = new Date(Date.parse(d + 'T00:00:00Z') + DAY).toISOString().slice(0, 10);
      L.push('DTSTART;VALUE=DATE:' + d.replace(/-/g, ''), 'DTEND;VALUE=DATE:' + n.replace(/-/g, '')); }
    else L.push('DTSTART:' + icsStamp(x.t), 'DTEND:' + icsStamp(x.t + minutesOf(x.it, x.ep) * 6e4));
    L.push('SUMMARY:' + icsText(name));
    if (x.it.network) L.push('LOCATION:' + icsText(x.it.network));
    L.push('BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + icsText(name), 'TRIGGER:' + (x.allDay ? 'PT9H' : 'PT0M'), 'END:VALARM', 'END:VEVENT');
  });
  L.push('END:VCALENDAR');
  return L.map(icsFold).join('\r\n') + '\r\n';
}
// A leading = + - or @ would run as a formula when a spreadsheet opens the file, so those cells get a quote mark.
const csvCell = v => { let s = v == null ? '' : String(v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
const csvRows = rows => rows.map(r => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
const isoOr = t => t ? new Date(t).toISOString() : '';
function makeListCSV(items, now) {
  return csvRows([['Title', 'Type', 'Year', 'List', 'Rating', 'Episodes watched', 'Episodes aired', 'Times rewatched', 'Favourite', 'Memo', 'IMDB', 'TVDB', 'TMDB', 'MAL']].concat(items.map(i => {
    const p = progress(Object.assign({}, i, { rewatches: [] }), now), d = i.ids || {};
    return [i.title, i.kind, i.year, STATUS[i.list] || '', i.rating || '', p.seen, p.aired, (i.rewatches || []).filter(r => r.end).length, i.fav ? 'yes' : '', i.memo, d.imdb, d.tvdb, d.tmdb, (i.mal || {})[1]];
  })));
}
/* The columns Simkl's own CSV import reads (simkl.com/apps/import/csv). It keeps one last episode per title, so there is one line per title.
   Simkl lists every anime season separately, as MyAnimeList does, so an anime gets one line per season you have started. */
function makeSimklCSV(items, now) {
  const LIST = { watching: 'watching', plan: 'plan to watch', done: 'completed', hold: 'on hold', dropped: 'dropped' }, two = n => String(n).padStart(2, '0');
  const day = ts => { if (!ts) return ''; const d = new Date(ts); return two(d.getUTCDate()) + '-' + two(d.getUTCMonth() + 1) + '-' + d.getUTCFullYear(); }, rows = [];
  for (const i of items) {
    const ids = i.ids || {}, seen = i.seen || {}, film = isMovie(i), keys = Object.keys(seen).filter(k => /^[1-9]\d*x\d+$/.test(k)).map(k => k.split('x').map(Number)).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    const row = (o, list, last, ts) => rows.push([film ? 'movie' : i.kind === 'anime' ? 'anime' : 'tv', o.tvdb, o.tmdb, o.imdb, o.mal, o.title || i.title, o.title ? '' : i.year, last, LIST[list] || '', day(ts), i.rating || '', i.memo]);
    if (i.kind === 'anime') {
      const mal = i.mal || {}, seasons = [...new Set(keys.map(k => k[0]))]; if (!seasons.length) { row({ mal: mal[1] }, i.list, '', 0); continue; }
      for (const s of seasons) {
        const mine = keys.filter(k => k[0] === s), eps = (i.eps || []).filter(e => e.s === s), all = eps.length > 0 && eps.every(e => epKey(e) in seen);
        row({ mal: mal[s], title: s > 1 ? i.title + ' Season ' + s : '' }, all || i.list === 'done' ? 'done' : i.list, 'S01E' + two(mine[mine.length - 1][1]), Math.max(...mine.map(k => seen[k.join('x')] || 0)));
      }
    } else { const l = keys[keys.length - 1]; row({ tvdb: film ? '' : ids.tvdb, tmdb: ids.tmdb, imdb: ids.imdb }, i.list, l ? 'S' + two(l[0]) + 'E' + two(l[1]) : '', film ? seen.m : Math.max(0, ...keys.map(k => seen[k.join('x')] || 0))); }
  }
  return csvRows([['Type', 'TVDB_ID', 'TMDB_ID', 'IMDB_ID', 'MAL_ID', 'Title', 'Year', 'LastEpWatched', 'Watchlist', 'WatchedDate', 'Rating', 'Memo']].concat(rows));
}
function makeHistoryCSV(state) {
  return csvRows([['Watched at', 'Title', 'Type', 'Year', 'Season', 'Episode', 'Episode name', 'Minutes', 'Rewatch', 'Rating', 'IMDB', 'TVDB', 'TMDB']].concat(events(state).map(e => {
    const k = e.key.split('x'), d = e.it.ids || {}, m = isMovie(e.it);
    return [isoOr(e.ts), e.it.title, e.it.kind, e.it.year, m ? '' : k[0], m ? '' : k[1], e.ep ? e.ep.name : '', e.min, e.again ? 'yes' : '', e.it.rating || '', d.imdb, d.tvdb, d.tmdb];
  })));
}
const xml = s => String(s == null ? '' : s).replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '').replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
function makeRSS(state, now, link) {
  const lang = state.settings.titleLang;
  const items = events(state).filter(e => e.ts).slice(0, 50).map(e => '<item><title>' + xml(titleOf(e.it, lang) + (e.ep ? ' ' + epLabel(e.ep) : '')) + '</title><guid isPermaLink="false">' + xml(e.it.id + '-' + e.key + '-' + e.ts) +
    '</guid><pubDate>' + new Date(e.ts).toUTCString() + '</pubDate><description>' + xml((e.again ? 'Rewatched' : 'Watched') + (e.ep && e.ep.name ? ': ' + e.ep.name : '')) + '</description></item>');
  return '<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>Reelmark history</title><link>' + xml(link || 'https://www.tvmaze.com/') + '</link><description>Recently watched</description><lastBuildDate>' + new Date(now).toUTCString() + '</lastBuildDate>' + items.join('') + '</channel></rss>';
}

/* ---------- friends ---------- */
function shareProfile(state) {
  const s = state.settings;
  return { v: 1, t: 'profile', name: s.name || 'A friend', items: Object.values(state.items).filter(i => i.list && (s.shareWatched || i.list === 'plan')).map(i => [i.id, i.title, i.kind, i.year || 0, i.list, s.shareRatings ? i.rating || 0 : 0, i.fav ? 1 : 0]) };
}
function compareWith(state, friend) {
  const theirs = {}; friend.items.forEach(x => { theirs[x[0]] = x; });
  const r = { both: [], theySaw: [], youSaw: [], seenBoth: [] };
  friend.items.forEach(x => {
    const me = state.items[x[0]], ml = me && me.list, card = { id: x[0], title: x[1], kind: x[2], year: x[3], rating: x[5], mine: me && me.rating };
    if (ml === 'plan' && x[4] === 'plan') r.both.push(card);
    else if (ml === 'plan' && x[4] === 'done') r.theySaw.push(card);
    else if (ml === 'done' && x[4] === 'plan') r.youSaw.push(card);
    else if (ml === 'done' && x[4] === 'done') r.seenBoth.push(card);
  });
  const rated = r.seenBoth.filter(c => c.rating && c.mine);
  r.match = rated.length ? Math.round(100 - rated.reduce((a, c) => a + Math.abs(c.rating - c.mine), 0) / rated.length / 9 * 100) : null;
  return r;
}

/* ---------- recommendations: score candidates by the tastes in your own history ---------- */
const TASTE = ['done', 'plan', 'watching']; // only these lists say what you like
function tasteOf(state) {
  const g = {};
  Object.values(state.items).forEach(i => {
    if (!TASTE.includes(i.list)) return;
    const w = i.list === 'plan' ? .3 : (i.rating ? (i.rating - 5.5) / 2 : .5) + (i.fav ? 1.5 : 0);
    (i.genres || []).forEach(x => { g[x] = (g[x] || 0) + w; });
  });
  const max = Math.max(1, ...Object.values(g).map(Math.abs));
  for (const k in g) g[k] /= max;
  return g;
}
// Titles to look for more like: half your favourites and latest, half taken in turn from the rest, so the suggestions change from day to day.
function seedsOf(state, kind, day, max = 8) {
  const last = i => Math.max(0, ...Object.values(i.seen || {})), score = i => (i.fav ? 3 : 0) + (i.rating || 6) - (i.list === 'plan' ? 1 : 0);
  const l = Object.values(state.items).filter(i => i.kind === kind && !i.own && TASTE.includes(i.list) && (i.fav || !i.rating || i.rating >= 7)).sort((a, b) => score(b) - score(a) || last(b) - last(a) || (a.id < b.id ? -1 : 1));
  const top = l.slice(0, max / 2), rest = l.slice(max / 2), from = rest.length ? (day || 0) * (max / 2) % rest.length : 0; return [...top, ...rest.slice(from), ...rest.slice(0, from)].slice(0, max);
}
function rankRecs(state, cands) {
  const taste = tasteOf(state), m = {}, known = new Set();
  const names = {}, called = (film, t) => (film ? 'm:' : 's:') + plainTitle(t);
  Object.values(state.items).forEach(i => { [i.title, ...Object.values(i.titles || {})].forEach(t => { if (t) (names[called(isMovie(i), t)] = names[called(isMovie(i), t)] || []).push(i.year || 0); }); known.add(i.id); if (i.ids && i.ids.tmdb) known.add((isMovie(i) ? 'mv' : 'x') + i.ids.tmdb); });
  cands.forEach(c => {
    if (known.has(c.id) || state.skipped[c.id] || (names[called(isMovie(c), c.title)] || []).some(y => !y || !c.year || Math.abs(y - c.year) <= 1)) return; // shows have no shared number, so the name decides
    const r = m[c.id] = m[c.id] || Object.assign({ score: 0, why: [] }, c);
    r.score += c.because ? 1 : 0;
    if (c.because && !r.why.includes(c.because)) r.why.push(c.because);
  });
  return Object.values(m).map(r => {
    const g = r.genres || [];
    r.score += g.length ? 2 * g.reduce((a, x) => a + (taste[x] || 0), 0) / g.length : 0;
    r.score += ((r.siteRating || 6) - 6) / 4;
    return r;
  }).sort((a, b) => b.score - a.score);
}

/* ---------- MyAnimeList two-way sync ----------
   it.mal maps a season number to a MyAnimeList id. snap holds what both sides agreed on last time,
   which is how a change on either side is told apart from an old value. */
const MAL_LIST = { watching: 'watching', plan: 'plan_to_watch', done: 'completed', hold: 'on_hold', dropped: 'dropped' };
function malPlan(state, remote, now) {
  const push = [], pull = [], snap = {}, known = new Set();
  for (const it of Object.values(state.items)) for (const sn in it.mal || {}) {
    const id = it.mal[sn]; if (!id || !it.list) continue;
    known.add(+id);
    const season = airedEps(it, now).filter(e => e.s === +sn), whole = (it.eps || []).filter(e => e.s === +sn).length;
    const n = isMovie(it) ? ('m' in (it.seen || {}) ? 1 : 0) : season.filter(e => epKey(e) in (it.seen || {})).length;
    const total = isMovie(it) ? 1 : whole;
    const mine = { eps: n, score: it.rating || 0, status: total && n >= total ? 'completed' : n || it.list !== 'done' ? MAL_LIST[it.list === 'done' ? 'watching' : it.list] : 'plan_to_watch' };
    const r = remote[id], base = state.malSnap[id];
    if (!r) { if (n || (it.list === 'plan' && +sn === 1)) { push.push(Object.assign({ id: +id }, mine)); snap[id] = mine; } continue; }
    const out = {};
    if (!base) { out.eps = Math.max(mine.eps, r.eps); out.score = mine.score || r.score; out.status = r.eps > mine.eps ? r.status : mine.status; }
    else for (const f of ['eps', 'score', 'status']) out[f] = mine[f] !== base[f] ? mine[f] : r[f];
    if (['eps', 'score', 'status'].some(f => out[f] !== r[f])) push.push(Object.assign({ id: +id }, out));
    if (['eps', 'score', 'status'].some(f => out[f] !== mine[f])) pull.push(Object.assign({ item: it.id, season: +sn }, out));
    snap[id] = out;
  }
  const missing = Object.keys(remote).filter(id => !known.has(+id)).map(id => Object.assign({ id: +id }, remote[id]));
  return { push, pull, snap, missing };
}
function malApply(state, plan, now) {
  plan.pull.forEach(p => {
    const it = state.items[p.item]; if (!it) return;
    const keys = isMovie(it) ? ['m'] : (it.eps || []).filter(e => e.s === p.season).map(epKey), seen = it.seen = it.seen || {};
    keys.slice(0, p.eps).forEach(k => { if (!(k in seen)) seen[k] = now; });
    keys.slice(p.eps).forEach(k => { if (k in seen) { delete seen[k]; (it.off = it.off || {})[k] = now; } });
    if (p.score) it.rating = p.score;
    const back = { on_hold: 'hold', dropped: 'dropped', watching: 'watching', plan_to_watch: 'plan' }[p.status];
    if (back && Object.keys(it.mal).length === 1) it.list = back;
    if (p.status === 'completed') it.list = isMovie(it) || (it.ended && isCaughtUp(it, now)) ? 'done' : 'watching';
    touch(it, now);
  });
  state.malSnap = plan.snap;
}

/* ---------- automatic tracking: read what a media player or shortcut reports ---------- */
function readScrobble(b) {
  const num = v => v === '' || v == null || isNaN(v) ? null : +v;
  if (b.Metadata) { // Plex
    if (!/scrobble/.test(b.event || '')) return null;
    const m = b.Metadata, g = Object.assign({}, ...(m.Guid || []).map(x => { const p = String(x.id).split('://'); return { [p[0]]: p[1] }; }));
    return m.type === 'movie' ? { type: 'movie', title: m.title, year: num(m.year), ids: { imdb: g.imdb, tmdb: num(g.tmdb) } } : m.type === 'episode' ? { type: 'episode', title: m.grandparentTitle, s: num(m.parentIndex), e: num(m.index), ids: {} } : null;
  }
  if (b.ItemType || b.NotificationType) { // Jellyfin webhook plugin
    if (b.NotificationType && b.NotificationType !== 'PlaybackStop' && b.NotificationType !== 'UserDataSaved') return null;
    if (String(b.PlayedToCompletion !== undefined ? b.PlayedToCompletion : b.Played).toLowerCase() !== 'true') return null;
    return b.ItemType === 'Movie' ? { type: 'movie', title: b.Name, year: num(b.Year), ids: { imdb: b.Provider_imdb, tmdb: num(b.Provider_tmdb) } } : b.ItemType === 'Episode' ? { type: 'episode', title: b.SeriesName, s: num(b.SeasonNumber), e: num(b.EpisodeNumber), ids: {} } : null;
  }
  if (!b.title) return null; // plain form: {title, season, episode, year, imdb, tvdb}
  const s = num(b.season), e = num(b.episode);
  return { type: e != null ? 'episode' : b.type === 'episode' || b.type === 'show' ? 'episode' : 'movie', title: String(b.title), year: num(b.year), s: e != null && s == null ? 1 : s, e, ...(b.name ? { name: String(b.name).slice(0, 80) } : {}), ...(b.service ? { svc: String(b.service).slice(0, 30) } : {}), ids: { imdb: b.imdb, tvdb: num(b.tvdb), tmdb: num(b.tmdb) } };
}
// The anime seasons to choose from: the current one first, then the next, then the four before.
function animeSeasons(t) {
  const names = ['winter', 'spring', 'summer', 'fall'], d = new Date(t), at = d.getFullYear() * 4 + Math.floor(d.getMonth() / 3);
  return [0, 1, -1, -2, -3, -4].map(n => { const q = at + n, year = Math.floor(q / 4), name = names[q % 4]; return { key: year + '-' + name, year, name, label: name[0].toUpperCase() + name.slice(1) + ' ' + year }; });
}
const plainTitle = s => String(s || '').normalize('NFKD').toLowerCase().replace(/[\u0300-\u036f]/g, '').replace(/&/g, 'and').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
// Streaming services add notes to a title: "Night Film (Telugu)", "Night Film [4K UHD]", "Night Film (Hindi Dubbed)".
const bareTitle = t => { let s = String(t || ''), was; do { was = s; s = s.replace(/\s*[([][^()[\]]*\b(telugu|hindi|tamil|malayalam|kannada|bengali|marathi|english|japanese|korean|dubbed|dub|sub|subtitled|version|4k|uhd|hdr|hd|extended|uncut|director'?s cut)\b[^()[\]]*[)\]]\s*$/i, ''); } while (s !== was); return s.trim() || String(t || ''); };
function findItem(state, q) {
  const all = Object.values(state.items).filter(i => (q.type === 'movie') === isMovie(i)), ids = q.ids || {};
  return all.find(i => ['imdb', 'tvdb', 'tmdb'].some(k => ids[k] && i.ids && String(i.ids[k]) === String(ids[k]))) ||
    all.find(i => (!q.year || !i.year || Math.abs(i.year - q.year) <= 1) && [i.title, ...Object.values(i.titles || {})].some(t => t && plainTitle(t) === plainTitle(q.title))) || null;
}
/* Which episode a report means. Services count seasons differently, so a matching episode name decides first, then season and number, then the number counted from the very first episode. */
function reportedEp(it, q) {
  const l = it.eps || [], name = plainTitle(q.name), plain = /^(episode|ep|e|part|chapter)? ?\d*$/;
  if (name.length > 3 && !plain.test(name)) { const same = l.filter(e => plainTitle(e.name) === name); if (same.length === 1) return same[0]; }
  const exact = l.find(e => e.s === q.s && e.n === q.e); if (exact) return exact;
  const main = l.filter(e => e.s > 0); const far = main[q.e - 1]; return far && q.e > main.filter(e => e.s === q.s).length && (q.s === 1 || far.s === q.s) ? far : null;
}
// Earlier episodes that are out and not marked, in every season. Not those you unmarked yourself or skip as filler.
function gapKeys(it, seen, key, now, pre) {
  const all = it.eps || [], skip = new Set(it.skipFill && it.fill ? it.fill.k : []), off = it.off || {};
  return all.slice(0, Math.max(0, all.findIndex(e => epKey(e) === key))).map(e => [epKey(e), epTime(e)]).filter(([k, t]) => t <= now && !(k in seen) && !skip.has(k) && !(off[(pre || '') + k] > 0)).map(x => x[0]);
}
/* One report from a service. It marks the earlier episodes too, without a date, because nobody knows when those were watched. */
function markReported(it, key, ts, now) {
  const r = activeRewatch(it), seen = currentSeen(it);
  if (key in seen) { if (!seen[key] && ts) { seen[key] = ts; touch(it, now); } return it; } // now the day is known
  const before = gapKeys(it, seen, key, now, offKey(r, '')); if (before.length) mark(it, before, 0, now); return mark(it, [key], ts, now);
}
/* Fills what is missing before the furthest watched episode, in the whole library. The list and the order of your titles stay, except that a finished show becomes Completed. */
function fillGaps(state, now) {
  const out = []; for (const it of Object.values(state.items)) {
    const all = it.eps || [], seen = it.seen || {}; if (isMovie(it) || !it.list || !all.length) continue; let last = -1; all.forEach((e, i) => { if (epKey(e) in seen) last = i; }); if (last < 1) continue;
    const keys = gapKeys(it, seen, epKey(all[last]), now); if (!keys.length) continue; const was = it.list; keys.forEach(k => { seen[k] = 0; });
    if (was === 'watching' && it.ended && !activeRewatch(it) && isCaughtUp(it, now)) { it.list = 'done'; it.updated = (it.updated || 0) + 1; } out.push([it.id, keys, was]);
  } return out;
}
function undoGaps(state, done, now) {
  for (const [id, keys, was] of done) { const it = state.items[id]; if (!it) continue; keys.forEach(k => { if (it.seen[k] === 0) { delete it.seen[k]; (it.off = it.off || {})[k] = now; } }); if (it.list === 'done' && was === 'watching') it.list = was; it.updated = (it.updated || 0) + 1; }
}
function applyScrobble(state, q, ts) {
  const it = findItem(state, q), done = it && applyReport(it, q, ts); if (done) sawOn(it, q, ts); return done || null;
}
// Which service you watched it on, and when last: proof that it streams there.
function sawOn(it, q, ts) { if (q.svc && ts && !((it.via || {})[q.svc] >= ts)) it.via = Object.assign({}, it.via, { [q.svc]: ts }); }
function applyReport(it, q, ts) {
  if (isMovie(it)) return 'm' in currentSeen(it) ? it : mark(it, ['m'], ts, Date.now());
  const e = q.e == null ? nextEp(it, ts) : reportedEp(it, q);
  return !e ? null : markReported(it, epKey(e), ts, Date.now());
}

/* The background check: refreshes dates and finds sequels. The app and the Google helper both run it.
   sweep() only says which address to read next (yield) and gets the answer back, so it works with either one's network code.
   An answer is the parsed reply, null when the service says "not found", and undefined when the request failed. */
const FOLLOWED = ['watching', 'plan', 'done'];

/* ---------- turning service replies into titles ---------- */
const plainText = s => String(s || '').replace(/<[^>]*>/g, ' ').replace(/&(amp|lt|gt|quot|#39|apos|nbsp);/g, (m, k) => ({ amp: '&', lt: '<', gt: '>', quot: '"', '#39': "'", apos: "'", nbsp: ' ' }[k])).replace(/\s+/g, ' ').trim();
const TMDB_GENRES = { 28: 'Action', 12: 'Adventure', 16: 'Animation', 35: 'Comedy', 80: 'Crime', 99: 'Documentary', 18: 'Drama', 10751: 'Family', 14: 'Fantasy', 36: 'History', 27: 'Horror', 10402: 'Music', 9648: 'Mystery', 10749: 'Romance', 878: 'Science-Fiction', 10770: 'TV Movie', 53: 'Thriller', 10752: 'War', 37: 'Western', 10759: 'Action', 10762: 'Children', 10763: 'News', 10764: 'Reality', 10765: 'Science-Fiction', 10766: 'Soap', 10767: 'Talk', 10768: 'War' };
const TMDB_IMG = 'https://image.tmdb.org/t/p/w342';
function showToItem(s) {
  const net = s.network || s.webChannel || {}, anime = (s.genres || []).includes('Anime') || (s.type === 'Animation' && s.language === 'Japanese'), em = s._embedded || {};
  const it = { id: 'tv' + s.id, kind: anime ? 'anime' : 'tv', title: s.name, year: s.premiered ? +s.premiered.slice(0, 4) : 0, premiered: s.premiered || '', genres: (s.genres || []).filter(g => g !== 'Anime'),
    network: net.name || '', country: (net.country && net.country.name) || (anime ? 'Japan' : ''), runtime: s.averageRuntime || s.runtime || 0, img: s.image && s.image.medium ? String(s.image.medium).replace(/^http:/, 'https:') : '', summary: plainText(s.summary), siteRating: (s.rating && s.rating.average) || 0,
    ended: s.status === 'Ended', pop: s.weight || 0, ids: { tvmaze: s.id, imdb: (s.externals && s.externals.imdb) || '', tvdb: (s.externals && s.externals.thetvdb) || 0 } };
  if (em.episodes) { it.eps = em.episodes.filter(e => e.number).map(e => ({ s: e.season, n: e.number, name: e.name || '', at: e.airstamp || e.airdate || '', rt: e.runtime || 0 })); it.fetched = Date.now(); }
  if (em.cast) it.cast = em.cast.slice(0, 8).map(c => c.person.name);
  return it;
}
// The cinema date in your country when TMDB has one, otherwise the first date anywhere.
function movieDate(m, country) {
  const r = m.release_dates && (m.release_dates.results || []).find(x => x.iso_3166_1 === country);
  const d = r && r.release_dates.filter(x => x.type === 2 || x.type === 3).map(x => String(x.release_date).slice(0, 10)).sort()[0];
  return d || m.release_date || '';
}
function movieToItem(m, country) {
  const at = movieDate(m, country), it = { id: 'mv' + m.id, kind: 'movie', title: m.title, year: at ? +at.slice(0, 4) : 0, premiered: at, genres: m.genres ? m.genres.map(g => TMDB_GENRES[g.id] || g.name) : (m.genre_ids || []).map(g => TMDB_GENRES[g]).filter(Boolean),
    runtime: m.runtime || 0, img: m.poster_path ? TMDB_IMG + m.poster_path : '', summary: m.overview || '', siteRating: Math.round((m.vote_average || 0) * 10) / 10, ended: true, ids: { tmdb: m.id, imdb: m.imdb_id || '' }, eps: [] };
  if (m.credits) {
    it.directors = (m.credits.crew || []).filter(x => x.job === 'Director').map(x => x.name); it.cast = (m.credits.cast || []).slice(0, 8).map(x => x.name);
    it.country = (m.production_countries || [])[0] ? m.production_countries[0].name : ''; it.network = ''; it.fetched = Date.now();
    if (m.original_language === 'ja' && it.genres.includes('Animation')) it.titles = { ja: m.original_title };
  }
  return it;
}
// "Name Season 2" and "Name 2nd Season" both mean season 2 of "Name".
function seasonOf(t) {
  t = String(t || ''); const m = t.match(/^(.*?)[\s:,-]+(?:season\s+(\d+)|(\d+)(?:st|nd|rd|th)\s+season)\b.*$/i);
  return m ? { base: m[1].trim(), season: +(m[2] || m[3]) } : { base: t.trim(), season: 1 };
}
// "Name Final Season" is one more season of "Name", though MyAnimeList gives it no number.
const FINAL = /[\s:,-]+(?:the\s+)?(?:final|last)\s+season\b.*$/i, animeBase = t => plainTitle(seasonOf(t).base.replace(FINAL, '')), animeNames = a => [a.title_english, a.title, ...(a.title_synonyms || [])].filter(Boolean);
/* The newest entries on MyAnimeList, to hear of a new season within hours instead of when that title's turn comes. */
const NEWEST = page => ({ svc: 'Tenrai', path: '/anime?order_by=mal_id&sort=desc&limit=25&page=' + page });
// Which of your anime these entries may belong to. Only a hint: the links between seasons are read before anything is added.
function newsFor(state, list) {
  const out = [], told = (state.sequels || {}).added || {}, mine = Object.values(state.items).filter(i => i.kind === 'anime' && FOLLOWED.includes(i.list)).map(it => ({ it, own: [...new Set([it.title, ...Object.values(it.titles || {})].map(plainTitle).filter(Boolean))] }));
  for (const a of list || []) if (announced(a) && ['TV', 'ONA', 'OVA', 'TV Special', 'Movie'].includes(a.type) && !told['ma' + a.mal_id]) {
    const full = animeNames(a).map(plainTitle), base = animeNames(a).map(animeBase);
    for (const m of mine) if (!Object.values(m.it.mal || {}).includes(a.mal_id) && !told['s:' + m.it.id + ':' + a.mal_id] && m.own.some(o => base.includes(o) || (o.length > 7 && full.some(f => f.startsWith(o))))) out.push({ it: m.it, own: m.own, a });
  }
  return out;
}
function pickAnime(list, it) {
  const want = plainTitle(it.title), a = (list || []).find(x => [x.title, x.title_english, ...(x.title_synonyms || [])].some(t => plainTitle(t) === want));
  return a ? { titles: { en: a.title_english || it.title, romaji: a.title, ja: a.title_japanese || '' }, mal: a.mal_id } : null;
}

const TV_PATH = id => '/shows/' + id + '?embed%5B%5D=episodes&embed%5B%5D=cast';
const MOVIE_ASK = id => ({ svc: 'TMDB', path: '/movie/' + id, q: { append_to_response: 'credits,release_dates' } });

/* ---------- shows TVmaze does not have yet ----------
   They open with what TMDB (id x…) or MyAnimeList (id ma…) knows, and become the TVmaze title, with everything you marked, once it is there. */
// Is this TVmaze show the one meant? The same name, and not an old show that is being made again.
function sameShow(s, names, year, now) {
  if (!names.includes(plainTitle(s.name))) return false; const y = s.premiered ? +s.premiered.slice(0, 4) : 0;
  return y && year ? Math.abs(y - year) <= 1 : !y || y >= new Date(now).getFullYear();
}
function* tvmazeFull(id) { const s = yield { svc: 'TVmaze', path: TV_PATH(id) }; return s ? showToItem(s) : s; }
// undefined: a service failed. null: there is no such show.
function* earlyShow(id, now) {
  const d = yield { svc: 'TMDB', path: '/tv/' + id, q: { append_to_response: 'external_ids' } }; if (!d) return d;
  const x = d.external_ids || {}, names = [d.name, d.original_name].filter(Boolean).map(plainTitle).filter(Boolean), at = d.first_air_date || '', year = at ? +at.slice(0, 4) : 0; let hit = null;
  for (const [k, v] of [['thetvdb', x.tvdb_id], ['imdb', x.imdb_id]]) if (v && !hit) { hit = yield { svc: 'TVmaze', path: '/lookup/shows?' + k + '=' + encodeURIComponent(v) }; if (hit === undefined) return undefined; }
  if (!hit) { const r = yield { svc: 'TVmaze', path: '/search/shows?q=' + encodeURIComponent(d.name) }; if (r === undefined) return undefined; hit = (r || []).map(y => y.show).find(s => sameShow(s, names, year, now)); }
  if (hit) { const it = yield* tvmazeFull(hit.id); if (it) it.ids.tmdb = +id; if (it || it === undefined) return it; }
  const eps = [], jp = (d.origin_country || []).includes('JP') || d.original_language === 'ja', cartoon = (d.genres || []).some(g => g.id === 16);
  for (const n of (d.seasons || []).map(s => s.season_number).filter(n => n > 0).slice(-12)) { const r = yield { svc: 'TMDB', path: '/tv/' + id + '/season/' + n }; if (r === undefined) return undefined; ((r && r.episodes) || []).forEach(e => eps.push({ s: n, n: e.episode_number, name: e.name || '', at: e.air_date || '', rt: e.runtime || 0 })); }
  if (!eps.length && at) eps.push({ s: 1, n: 1, name: '', at, rt: 0 }); // only the first day is known, which is enough to tell you
  const it = { id: 'x' + id, kind: jp && cartoon ? 'anime' : 'tv', title: d.name, year, premiered: at, genres: [...new Set((d.genres || []).map(g => TMDB_GENRES[g.id] || g.name))], network: ((d.networks || [])[0] || {}).name || '', country: jp ? 'Japan' : '', runtime: (d.episode_run_time || [])[0] || 0,
    img: d.poster_path ? TMDB_IMG + d.poster_path : '', summary: d.overview || '', siteRating: d.vote_count ? Math.round((d.vote_average || 0) * 10) / 10 : 0, ended: /^(Ended|Canceled)$/.test(d.status || ''), ids: { tmdb: +id, imdb: x.imdb_id || '', tvdb: x.tvdb_id || 0 }, eps, cast: [], fetched: now };
  if (it.kind === 'anime' && d.original_name) it.titles = { en: d.name, romaji: '', ja: d.original_name }; if (!eps.length) it.coming = { name: d.name, when: '' }; return it;
}
function* earlyAnime(mal, tmdb, now) {
  const r = yield { svc: 'Tenrai', path: '/anime/' + mal }; if (r === undefined) return undefined; const a = r && r.data; if (!a) return null;
  const names = [...new Set(animeNames(a).map(animeBase).filter(Boolean))], first = !animeNames(a).some(n => seasonOf(n).season > 1), from = String((a.aired || {}).from || ''), year = first ? a.year || parseInt(from) || 0 : 0;
  for (const q of [...new Set([a.title_english, a.title].filter(Boolean).map(t => seasonOf(t).base))]) { const l = yield { svc: 'TVmaze', path: '/search/shows?q=' + encodeURIComponent(q) }; if (l === undefined) return undefined; const s = (l || []).map(y => y.show).find(s => first ? sameShow(s, names, year, now) : names.includes(plainTitle(s.name))); if (s) return yield* tvmazeFull(s.id); }
  if (tmdb) for (const q of [...new Set([a.title_english, a.title_japanese].filter(Boolean).map(t => seasonOf(t).base))]) {
    const l = yield { svc: 'TMDB', path: '/search/tv', q: { query: q } }; if (l === undefined) return undefined;
    const t = ((l && l.results) || []).find(t => (t.genre_ids || []).includes(16) && [t.name, t.original_name].some(n => names.includes(plainTitle(n)) || (a.title_japanese && n === a.title_japanese)) && (!first || !year || !t.first_air_date || Math.abs(+t.first_air_date.slice(0, 4) - year) <= 1)); if (t) { const it = yield* earlyShow(t.id, now); if (it && !(it.mal && it.mal[1]) && first) it.mal = { 1: a.mal_id }; return it; }
  }
  const it = comingTitle(a); if (/^\d{4}-\d\d-\d\d/.test(from)) { it.premiered = from.slice(0, 10); it.eps = [{ s: 1, n: 1, name: '', at: it.premiered, rt: 0 }]; } return it;
}
const EARLY = /^(x|ma)(\d+)$/, earlyTitle = (id, tmdb, now) => { const m = EARLY.exec(id); return m[1] === 'x' ? earlyShow(m[2], now) : earlyAnime(m[2], tmdb, now); };
// The early title becomes the real one, with everything you did to it. If you have the real one already, your marks are added to that.
function becomes(state, early, x, now) {
  const have = state.items[x.id]; delete state.items[early.id]; state.deleted[early.id] = now;
  Object.values(state.lists || {}).forEach(l => { const n = (l.items || []).indexOf(early.id); if (n >= 0) { if (l.items.includes(x.id)) l.items.splice(n, 1); else l.items[n] = x.id; l.updated = now; } });
  if (have) { have.seen = Object.assign({}, early.seen, have.seen); if (!have.list) have.list = early.list; have.updated = now; return have; }
  ['list', 'fav', 'rating', 'memo', 'review'].forEach(k => { if (early[k] !== undefined) x[k] = early[k]; });
  return state.items[x.id] = Object.assign(x, { seen: early.seen || {}, added: early.added, updated: now });
}

/* ---------- the check itself ----------
   opt: { tmdb: true when there is a key, country, more: () => false once time is up, news: newest entries already read; then only the titles they concern are checked } */
function* sweep(state, now, opt) {
  const res = { fresh: [], add: [], coming: [], moved: [], news: [], names: {}, checked: {}, updates: 0 }, items = Object.values(state.items).filter(i => i.list && i.list !== 'dropped');
  const seq = state.sequels || {}, log = seq.checked || {}, had = seq.added || {}, more = opt.more || (() => true);
  const known = new Set([...Object.keys(state.items), ...Object.keys(state.deleted || {}), ...Object.keys(state.skipped || {}), ...Object.keys(had)]);
  const released = x => (isMovie(x) ? epTime({ at: x.premiered }) : epTime((x.eps || [])[0] || { at: x.premiered })) <= now;
  // A follow-up that is already out is added only when you have started what came before it.
  const offer = (x, from) => { if (known.has(x.id) || (released(x) && from.list === 'plan')) return; known.add(x.id); res.add.push(Object.assign(x, { list: 'plan', from: from.id })); };

  // 1. TV and anime whose TVmaze page changed since they were last read
  const quick = !!opt.news, tv = quick ? [] : items.filter(i => /^tv/.test(i.id)), oldest = Math.min(now, ...tv.map(i => i.fetched || 0)), age = now - oldest;
  if (tv.length) {
    const u = yield { svc: 'TVmaze', path: '/updates/shows?since=' + (age < 0.9 * DAY ? 'day' : age < 6.5 * DAY ? 'week' : 'month') };
    const due = tv.filter(i => !i.fetched || i.fetched < now - 28 * DAY || (u && u[i.id.slice(2)] * 1000 > i.fetched)).sort((a, b) => (a.list === 'watching' ? 0 : 1) - (b.list === 'watching' ? 0 : 1) || (a.fetched || 0) - (b.fetched || 0));
    for (const i of due) { if (!more()) return res; const s = yield { svc: 'TVmaze', path: TV_PATH(i.id.slice(2)) }; if (s) res.fresh.push(showToItem(s)); }
    if (u) { const read = new Set(res.fresh.map(f => f.id)); tv.forEach(i => { if (!read.has(i.id) && !due.includes(i)) res.fresh.push({ id: i.id, fetched: now }); }); } // unchanged, so what we have is current
  }
  // Shows TVmaze did not have: is it there now, or is there a new date?
  if (!quick) for (const i of items.filter(i => EARLY.test(i.id) && (log['e:' + i.id] || 0) < now - DAY * .9)) {
    if (!more()) return res; if (i.id[0] === 'x' && !opt.tmdb) continue; const it = yield* earlyTitle(i.id, opt.tmdb, now); if (it === undefined) continue;
    res.checked['e:' + i.id] = now; if (it && it.id === i.id) res.fresh.push(it); else if (it) res.add.push(Object.assign(it, { was: i.id }));
  }
  // 2. Movies that are not out yet, or have only just come out
  const movieNow = {};
  if (opt.tmdb && !quick) for (const i of items.filter(i => isMovie(i) && (i.fetched || 0) < now - DAY && (!i.premiered || epTime({ at: i.premiered }) > now - 14 * DAY))) {
    if (!more()) return res; const m = yield MOVIE_ASK(i.id.slice(2)); if (m) { movieNow[i.id] = m; res.fresh.push(movieToItem(m, opt.country)); }
  }
  // 3. Sequels, longest-waiting titles first
  const every = i => i.kind === 'anime' && i.list === 'watching' ? DAY : 2 * DAY, sets = {};
  let fresh = opt.news || []; if (!quick && items.some(i => i.kind === 'anime')) { const r = yield NEWEST(1); fresh = (r && r.data) || []; }
  const hints = newsFor(state, fresh), first = new Set(hints.map(h => h.it.id));
  const queue = items.filter(i => FOLLOWED.includes(i.list) && (first.has(i.id) || (!quick && (log[i.id] || 0) < now - every(i)))).sort((a, b) => first.has(b.id) - first.has(a.id) || (log[a.id] || 0) - (log[b.id] || 0));
  const shows = queue.filter(i => i.kind === 'tv' && /^tt\d+$/.test((i.ids || {}).imdb || '')).slice(0, 150);
  if (shows.length) { // one question to Wikidata covers every TV show: what is it followed by?
    const r = yield { svc: 'Wikidata', q: 'SELECT ?a ?b WHERE { VALUES ?a { ' + shows.map(i => '"' + i.ids.imdb + '"').join(' ') + ' } ?x wdt:P345 ?a; wdt:P156 ?y. ?y wdt:P345 ?b. }' };
    const rows = r && r.results ? r.results.bindings : [];
    for (const i of shows) {
      let ok = !!r;
      for (const b of rows.filter(x => x.a.value === i.ids.imdb && /^tt\d+$/.test(x.b.value)).slice(0, 3)) {
        if (!more()) return res;
        if (Object.values(state.items).some(x => x.ids && x.ids.imdb === b.b.value)) continue;
        const s = yield { svc: 'TVmaze', path: '/lookup/shows?imdb=' + b.b.value }; if (s === undefined) ok = false; if (!s || known.has('tv' + s.id)) continue;
        const full = yield { svc: 'TVmaze', path: TV_PATH(s.id) }; if (full) offer(showToItem(full), i); else ok = false;
      }
      if (ok) res.checked[i.id] = now;
    }
  }
  for (const i of queue) {
    if (!more()) return res;
    if (isMovie(i)) {
      if (!opt.tmdb) continue;
      const m = movieNow[i.id] || (yield MOVIE_ASK(i.id.slice(2))); if (!m) continue;
      if (!movieNow[i.id]) res.fresh.push(movieToItem(m, opt.country));
      const set = m.belongs_to_collection && m.belongs_to_collection.id; if (!set) { res.checked[i.id] = now; continue; }
      const c = sets[set] = sets[set] || (yield { svc: 'TMDB', path: '/collection/' + set }); if (!c) continue;
      const mine = m.release_date || '9999', parts = (c.parts || []).filter(p => p.id !== m.id && (!p.media_type || p.media_type === 'movie') && (p.release_date || '9999') > mine).sort((a, b) => ((a.release_date || '9999') < (b.release_date || '9999') ? -1 : 1));
      const out = p => p.release_date && epTime({ at: p.release_date }) <= now;
      let ok = true;
      for (const p of parts.filter((p, n) => !out(p) || n === 0)) { // the next one, plus anything still to come
        if (known.has('mv' + p.id)) continue; const d = yield MOVIE_ASK(p.id); if (d) offer(movieToItem(d, opt.country), i); else ok = false;
      }
      if (ok) res.checked[i.id] = now;
    } else if (i.kind === 'anime') {
      const r = yield* animeSequels(i, state, opt, known, offer, more, res); if (r.name) res.names[i.id] = r.name; if (r.ok) res.checked[i.id] = now;
      // Its page may not be linked to the earlier season yet. A name that can only be a season of this title is enough then.
      if (r.ok) for (const h of hints) if (h.it.id === i.id && !res.coming.some(c => c.mal === h.a.mal_id) && !known.has('ma' + h.a.mal_id) && animeNames(h.a).some(n => (seasonOf(n).season > 1 || FINAL.test(n)) && h.own.includes(animeBase(n)))) res.coming.push(comingSeason(i, h.a));
    }
  }
  res.done = true; return res;
}
/* MyAnimeList gives each season its own entry and links them in order. TVmaze keeps seasons together, so a "sequel" is
   either another season of the same show or a separate title to add. Both are often announced there long before TVmaze has them. */
const comingSeason = (it, a, s) => ({ id: it.id, mal: a.mal_id, name: a.title_english || a.title, when: whenText(a), s: s || Math.max(0, ...animeNames(a).map(n => seasonOf(n).season).filter(n => n > 1)) });
const announced = a => a.status === 'Not yet aired', whenText = a => { const t = String((a.aired || {}).string || '').replace(/ to \?$/, ''); return /\d/.test(t) ? t : ''; };
function comingTitle(a) {
  const img = ((a.images || {}).jpg || {}).image_url || '', name = a.title_english || a.title;
  return { id: 'ma' + a.mal_id, own: true, kind: 'anime', title: name, titles: { en: name, romaji: a.title, ja: a.title_japanese || '' }, year: a.year || 0, premiered: '', genres: (a.genres || []).map(g => g.name), runtime: 0, img: /^https:\/\//.test(img) ? img : '', summary: plainText(a.synopsis), siteRating: 0, ended: false, ids: {}, mal: { 1: a.mal_id }, coming: { name, when: whenText(a) }, fetched: 4e12, eps: [] }; // the far-off date keeps TVmaze from being asked about it
}
function* animeSequels(it, state, opt, known, offer, more, res) {
  const tell = (a, s) => { if (announced(a)) res.coming.push(comingSeason(it, a, s)); };
  let mal = Object.assign({}, it.mal), name = null, last = Math.max(0, ...Object.keys(mal).filter(k => mal[k]).map(Number)), id = mal[last];
  if (!id) {
    const f = yield { svc: 'Tenrai', path: '/anime?limit=5&q=' + encodeURIComponent(it.title) }; if (f === undefined) return { ok: false };
    const p = pickAnime(f && f.data, it); if (!p) return { ok: true };
    id = p.mal; mal = { 1: id }; last = 1; name = { titles: p.titles, mal };
  }
  // A season noted earlier may still be only announced.
  if (last > 1 && !(it.eps || []).some(e => e.s === last)) { const d = yield { svc: 'Tenrai', path: '/anime/' + id }; if (d === undefined) return { ok: false, name }; if (d && d.data) tell(d.data, last); }
  const seen = new Set();
  for (let hop = 0; hop < 5 && id && !seen.has(id); hop++) {
    seen.add(id); if (!more()) return { ok: false, name };
    const r = yield { svc: 'Tenrai', path: '/anime/' + id + '/relations' }; if (r === undefined) return { ok: false, name };
    const next = [].concat(...((r && r.data) || []).filter(x => x.relation === 'Sequel').map(x => x.entry)).find(e => e.type === 'anime'); if (!next) break;
    id = next.mal_id;
    const d = yield { svc: 'Tenrai', path: '/anime/' + id }; if (d === undefined) return { ok: false, name }; const a = d && d.data; if (!a) break;
    const names = animeNames(a), last1 = names.some(n => FINAL.test(n)) && announced(a) && !names.some(n => /part/i.test(n)), z = names.map(seasonOf).find(x => x.season > 1) || (last1 ? { season: last + 1 } : null), bases = names.map(animeBase);
    if (a.type === 'Movie') {
      if (!opt.tmdb) continue;
      const f = yield { svc: 'TMDB', path: '/search/movie', q: { query: a.title_english || a.title } }; if (f === undefined) return { ok: false, name };
      const m = ((f && f.results) || []).find(x => bases.includes(plainTitle(x.title)) || (a.title_japanese && x.original_title === a.title_japanese));
      if (m && !known.has('mv' + m.id)) { const full = yield MOVIE_ASK(m.id); if (full) offer(movieToItem(full, opt.country), it); else return { ok: false, name }; }
      continue;
    }
    if (!['TV', 'ONA', 'OVA', 'TV Special'].includes(a.type)) continue;
    const own = [it.title, ...Object.values(it.titles || {})].map(plainTitle).filter(Boolean);
    if (bases.some(b => own.includes(b))) { tell(a, z && z.season); if (a.type === 'TV' && z && z.season > last && !mal[z.season]) { last = z.season; mal[last] = id; name = Object.assign(name || {}, { mal }); } continue; }
    const f = yield { svc: 'TVmaze', path: '/search/shows?q=' + encodeURIComponent(seasonOf(a.title_english || a.title).base) }; if (f === undefined) return { ok: false, name };
    const s = (f || []).map(x => x.show).find(x => bases.includes(plainTitle(x.name))); // no exact match: listed on MyAnimeList but not on TVmaze yet
    const early = 'ma' + id; if (known.has(early) && !state.items[early]) continue; // you removed it
    if (!s && announced(a)) offer(comingTitle(a), it);
    if (s && !known.has('tv' + s.id)) { const full = yield { svc: 'TVmaze', path: TV_PATH(s.id) }; if (full) offer(Object.assign(showToItem(full), state.items[early] ? { was: early } : {}), it); else return { ok: false, name }; }
  }
  return { ok: true, name };
}

/* Newer facts about a title never count as a change by you, so they cannot overwrite something you marked on another device. */
// Finished, or watched as far as it goes: a new season can move it to Plan to watch.
const resting = (it, now) => it.list === 'done' || (it.list === 'watching' && isCaughtUp(it, now) && !upcomingEp(it, now));
function applyFresh(old, f, now) {
  const was = old.list, wait = !isMovie(old) && resting(old, now);
  const before = new Set((old.eps || []).map(epKey)), first = !old.fetched;
  CATALOGUE.forEach(k => { if (f[k] !== undefined) old[k] = f[k]; });
  if (f.ids) old.ids = Object.assign({}, f.ids, Object.fromEntries(Object.entries(old.ids || {}).filter(e => e[1])));
  if (f.eps && !first && !isMovie(old)) {
    const fresh = f.eps.filter(e => !before.has(epKey(e)) && epTime(e) > now - 30 * DAY), had = new Set([...before].map(k => +k.split('x')[0])), season = fresh.map(e => e.s).find(s => s && !had.has(s));
    if (season) { delete old.coming; if (wait) old.list = 'plan'; } // a new season goes to Plan to watch
    else if (fresh.length && old.list === 'done') old.list = 'watching'; // more episodes of the season you finished
    if (old.list !== was) old.updated = (old.updated || 0) + 1;
  }
  return old;
}
/* A season that was already listed when the title came in (an import, say) is never "new", so look at what is coming as well.
   Finished, or caught up between two seasons: it goes to Plan to watch. Each season once, so one you move back stays where you put it. */
function planSeasons(state, now) {
  const out = [], had = (state.sequels = state.sequels || { checked: {}, added: {} }).added;
  for (const it of Object.values(state.items)) {
    if (isMovie(it) || !FOLLOWED.includes(it.list) || activeRewatch(it)) continue; const e = upcomingEp(it, now), aired = airedEps(it, now); if (!e || !(e.s > 1) || !aired.length || aired.some(x => x.s === e.s)) continue;
    const k = 'n:' + it.id + ':' + e.s; if (had[k] || (it.list === 'watching' && !isCaughtUp(it, now))) continue; had[k] = now; if (it.list === 'plan') continue;
    it.list = 'plan'; it.updated = (it.updated || 0) + 1; out.push({ it, name: 'Season ' + e.s, when: localDay(epTime(e)) });
  } return out;
}
function applySweep(state, res, now) {
  const added = []; state.sequels = state.sequels || { checked: {}, added: {} };
  const moved = (i, name, when) => res.moved.push({ it: i, name, when: when || '' });
  res.fresh.forEach(f => { const i = state.items[f.id]; if (!i || (f.fetched || 0) < (i.fetched || 0)) return; const was = i.list, old = JSON.stringify([i.eps, i.coming]); applyFresh(i, f, now); if (EARLY.test(i.id)) { if (f.coming) i.coming = f.coming; else if (i.eps.length) delete i.coming; if (JSON.stringify([i.eps, i.coming]) !== old) i.updated = (i.updated || 0) + 1; } if (i.list === 'plan' && was !== 'plan') { const e = upcomingEp(i, now) || i.eps[i.eps.length - 1]; moved(i, 'Season ' + e.s, e.at && epTime(e) > now ? localDay(epTime(e)) : ''); } });
  // Seasons that are announced but have no episodes listed yet. Each is told once, so one you move back stays where you put it.
  res.coming.forEach(c => {
    const i = state.items[c.id], k = 's:' + c.id + ':' + c.mal, w = 'w' + k, had = state.sequels.added; if (!i || !FOLLOWED.includes(i.list)) return;
    const up = upcomingEp(i, now); if (up && (c.s ? up.s >= c.s : !i.eps.some(e => e.s === up.s && epTime(e) <= now))) return; // that season has its episodes already
    if (!i.coming || i.coming.name !== c.name || i.coming.when !== c.when) { i.coming = { name: c.name, when: c.when }; i.updated = (i.updated || 0) + 1; }
    if (!had[k]) { had[k] = now; if (resting(i, now)) { had['d' + k] = now; i.list = 'plan'; i.updated = (i.updated || 0) + 1; moved(i, c.name, c.when); } else { had[w] = now; (res.news = res.news || []).push({ it: i, name: c.name, when: c.when || '' }); } } // still watching: told now, moved once you have caught up
  });
  for (const w of Object.keys(state.sequels.added).filter(k => /^ws:/.test(k))) { const k = 'd' + w.slice(1), i = state.items[w.split(':')[1]]; if (state.sequels.added[k] || !i || !i.coming || !FOLLOWED.includes(i.list) || !resting(i, now)) continue; state.sequels.added[k] = now; i.list = 'plan'; i.updated = (i.updated || 0) + 1; moved(i, i.coming.name, i.coming.when); }
  res.moved.push(...planSeasons(state, now));
  for (const id in res.names) { const i = state.items[id], n = res.names[id]; if (!i) continue; if (!i.titles && n.titles) i.titles = n.titles; i.mal = Object.assign({}, n.mal, i.mal); i.updated = (i.updated || 0) + 1; }
  Object.assign(state.sequels.checked, res.checked);
  res.add.forEach(x => {
    const early = x.was && state.items[x.was]; delete x.was;
    if (early) { becomes(state, early, x, now); state.sequels.added[x.id] = now; return; } // announced earlier, and TVmaze has it now: the same title with its episodes
    const from = state.items[x.from];
    if (state.items[x.id] || (state.deleted || {})[x.id] || (state.skipped || {})[x.id] || state.sequels.added[x.id] || !from || !FOLLOWED.includes(from.list)) return;
    state.items[x.id] = Object.assign(x, { seen: {}, added: now, updated: now }); state.sequels.added[x.id] = now; added.push(state.items[x.id]);
  });
  if (res.done) state.sweptAt = now;
  return added;
}

/* ---------- what to tell you about ---------- */
// Everything that came out after `from` and no later than `to`, one message per title. Dates without a time count from 9 in the morning.
const outAt = x => x.allDay ? x.t - 3 * 36e5 : x.t;
function newlyOut(state, from, to) {
  const by = {}, lang = state.settings.titleLang;
  schedule(state, from - DAY, to + DAY, FOLLOWED).forEach(x => { const t = outAt(x), k = x.ep ? epKey(x.ep) : 'm'; if (t > from && t <= to && !((x.it.added || 0) > t) && !(k in (x.it.seen || {}))) (by[x.it.id] = by[x.it.id] || []).push({ ...x, k: x.it.id + ':' + k }); });
  return Object.values(by).map(l => {
    const it = l[0].it, a = l[0].ep, z = l[l.length - 1].ep, name = titleOf(it, it.kind === 'anime' ? lang : 'en');
    return { id: it.id, keys: l.map(x => x.k), title: name, body: !a ? 'The movie is out today' : l.length > 1 ? l.length + ' new episodes are out: ' + epLabel(a) + ' to ' + epLabel(z) : (a.n === 1 ? 'Season ' + a.s + ' has started: ' : 'New episode: ') + epLabel(a) + (epName(state, it, a) && !/^episode \d+$/i.test(a.name) ? ', ' + a.name : '') };
  });
}
const nextOut = (state, from) => { const x = schedule(state, from - DAY, Date.now() + 60 * DAY, FOLLOWED).map(outAt).filter(t => t > from); return x.reduce((a, t) => Math.min(a, t), Infinity); };

/* Reelmark helpers: what to watch, by voice, by time and by plan. Pure logic, no screen or network code.
   The app and the Google helper both use it. */

/* ---------- what is next, in the order the app shows it: anime, movies, TV, then fewest left ---------- */
const kindOrder = i => Object.keys(KINDS).indexOf(i.kind);
const leftNow = (i, now) => { const p = progress(i, now); return p.aired - p.seen; };
function upNext(state, now) {
  const all = Object.values(state.items).filter(i => i.list), last = i => Math.max(i.added || 0, ...Object.values(currentSeen(i)));
  const up = all.filter(i => !isMovie(i) && (i.list === 'watching' || activeRewatch(i))).map(i => ({ i, e: nextEp(i, now) })).filter(x => x.e).sort((a, b) => last(b.i) - last(a.i));
  return [...up, ...all.filter(i => isMovie(i) && activeRewatch(i)).map(i => ({ i }))].sort((a, b) => leftNow(a.i, now) - leftNow(b.i, now)).sort((a, b) => kindOrder(a.i) - kindOrder(b.i));
}
// Earlier episodes that are out and not marked. Marking one marks these too.
function earlierKeys(it, keys, now) {
  const seen = currentSeen(it), all = it.eps || [], skip = new Set(it.skipFill && it.fill ? it.fill.k : []), last = Math.max(...keys.map(k => all.findIndex(e => epKey(e) === k)));
  return all.slice(0, Math.max(0, last)).filter(e => epTime(e) <= now && !(epKey(e) in seen) && !keys.includes(epKey(e)) && !skip.has(epKey(e))).map(epKey);
}
function markThrough(it, key, now) {
  const was = it.list, before = isMovie(it) ? [] : earlierKeys(it, [key], now), had = key in currentSeen(it);
  if (before.length) mark(it, before, 0, now); mark(it, [key], now, now);
  return { id: it.id, was, keys: had ? before : before.concat([key]) };
}
function unmarkAll(state, did, now) { const it = state.items[did.id]; if (!it) return null; unmark(it, did.keys, now); if (did.was) it.list = did.was; return touch(it, now); }
/* Rows for the Home Screen widget. */
function nextRows(state, now, max) {
  return upNext(state, now).slice(0, max || 8).map(x => ({ id: x.i.id, title: titleOf(x.i, x.i.kind === 'anime' ? state.settings.titleLang : 'en'), kind: x.i.kind, key: x.e ? epKey(x.e) : 'm', label: x.e ? epLabel(x.e) : 'Movie', name: epName(state, x.i, x.e), left: x.e ? leftNow(x.i, now) : 1, img: x.i.img || '' }));
}

/* ---------- by voice ---------- */
const NUMBER = { zero: 0, one: 1, first: 1, two: 2, second: 2, three: 3, third: 3, four: 4, fourth: 4, five: 5, fifth: 5, six: 6, sixth: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };
const NUM = '(\\d+|(?:(?:' + Object.keys(NUMBER).join('|') + '|hundred|and)\\b\\s*)+)';
function spokenNumber(t) {
  t = String(t || '').trim(); if (/^\d+$/.test(t)) return +t; let n = 0, ok = false;
  t.split(/\s+/).forEach(w => { if (w === 'hundred') { n = (n || 1) * 100; ok = true; } else if (w in NUMBER) { n += NUMBER[w]; ok = true; } }); return ok ? n : null;
}
const pairs = t => { const m = {}; t = ' ' + t + ' '; for (let i = 0; i < t.length - 1; i++) { const k = t.slice(i, i + 2); m[k] = (m[k] || 0) + 1; } return m; };
function alike(a, b) { const x = pairs(a), y = pairs(b); let same = 0, all = 0; for (const k in x) { same += Math.min(x[k], y[k] || 0); all += x[k]; } for (const k in y) all += y[k]; return all ? 2 * same / all : 0; }
// Which of your titles was meant, best first. Dictation misspells names, so close is good enough.
function heard(state, said) {
  const bare = t => plainTitle(t).replace(/^(the|a|an) /, ''), q = bare(said); if (!q) return [];
  const score = n => { n = bare(n); if (!n) return 0; if (n === q) return 100; if (q.length > 3 && n.startsWith(q + ' ')) return 88; if (n.length > 3 && q.startsWith(n + ' ')) return 80; if (q.length > 3 && (' ' + n + ' ').includes(' ' + q + ' ')) return 74; const s = alike(n, q); return s > .62 ? s * 80 : 0; };
  return Object.values(state.items).filter(i => i.list).map(i => ({ i, n: Math.max(0, ...[i.title, ...Object.values(i.titles || {})].map(t => score(t))) })).filter(x => x.n).map(x => ({ i: x.i, n: x.n + (x.i.list === 'watching' || activeRewatch(x.i) ? 6 : x.i.list === 'plan' ? 2 : 0) })).sort((a, b) => b.n - a.n);
}
const spoken = (e, it) => { const seasons = new Set((it.eps || []).map(x => x.s)); return (seasons.size > 1 ? 'season ' + e.s + ' ' : '') + 'episode ' + e.n; };
/* Answers one spoken line. Marks what it says was finished, and returns { say, did } where did lets it be undone. */
function answer(state, text, now) {
  const lang = state.settings.titleLang === 'ja' ? 'en' : state.settings.titleLang, T1 = i => titleOf(i, i.kind === 'anime' ? lang : 'en');
  let t = String(text || '').toLowerCase().replace(/[’‘]/g, "'").replace(/[.!?,]+(\s|$)/g, '$1').replace(/\s+/g, ' ').trim();
  if (!t || /^(what'?s|what is|what do i|what should i|show me|tell me)?\s*(watch\s*)?(on |up |coming )?(next|watch next)\b/.test(t)) {
    const l = upNext(state, now).slice(0, 3); if (!l.length) return { say: 'You are all caught up.' };
    const one = x => T1(x.i) + (x.e ? ', ' + spoken(x.e, x.i) : ''); return { say: 'Next is ' + one(l[0]) + '.' + (l[1] ? ' Then ' + l.slice(1).map(one).join(', and ') + '.' : '') };
  }
  if (/^(undo|cancel|take (that|it) back)\b/.test(t)) return { undo: true };
  t = t.replace(/^(hey |ok |okay )?(i |i've |i have |we |we've )?(just |already )?(finished|finish|watched|watch|completed|complete|seen|saw|done with|done|mark)\s+(watching )?/, '').replace(/\s+(as )?(watched|finished|done)$/, '');
  let s = null, e = null, next = false; const take = (re, f) => { const m = t.match(re); if (m) { const v = spokenNumber(m[1]); if (v != null) { f(v); t = (t.slice(0, m.index) + ' ' + t.slice(m.index + m[0].length)).replace(/\s+/g, ' ').trim(); return true; } } return false; };
  take(new RegExp('\\bs(\\d+)\\s*(?=e\\d)'), v => { s = v; }); take(new RegExp('\\bseason ' + NUM), v => { s = v; });
  take(new RegExp('\\b(?:episode|episodes|ep|e|number)\\s*' + NUM), v => { e = v; }) || take(/\be(\d+)\b/, v => { e = v; });
  if (e == null && /\b(the )?(next|latest|new) (episode|one)\b/.test(t)) { next = true; t = t.replace(/\b(the )?(next|latest|new) (episode|one)\b/, ' '); }
  t = t.replace(/\s+/g, ' ').trim(); let was; do { was = t; t = t.replace(/^(and|of|from|in|on|the show|the movie|the film|the anime) /, '').replace(/ (of|from|in|on|and)$/, ''); } while (t !== was);
  if (!t) return { say: 'Which title? Say, for example, episode 5 of One Piece.' };
  const found = heard(state, t); if (!found.length) return { say: 'I could not find ' + t + ' in your library. Add it in Reelmark first.' };
  const it = found[0].i; if (found[1] && found[0].n - found[1].n < 3 && found[0].n < 100) return { say: 'Did you mean ' + T1(it) + ', or ' + T1(found[1].i) + '? Say the full name.' };
  if (isMovie(it)) { if ('m' in currentSeen(it)) return { say: T1(it) + ' is already marked as watched.' }; return { say: 'Marked ' + T1(it) + ' as watched.', did: markThrough(it, 'm', now) }; }
  const out = airedEps(it, now), on = nextEp(it, now); let ep = null;
  if (e == null) { if (s != null) { ep = out.filter(x => x.s === s).pop(); } else ep = on; if (!ep) return { say: 'You are caught up on ' + T1(it) + '.' }; }
  else if (s != null) ep = out.find(x => x.s === s && x.n === e); else ep = (on && out.find(x => x.s === on.s && x.n === e)) || out.filter(x => x.n === e).pop() || out.filter(x => x.s > 0)[e - 1];
  if (!ep) return { say: 'I could not find ' + (s != null ? 'season ' + s + ' ' : '') + 'episode ' + e + ' of ' + T1(it) + '. It may not be out yet.' };
  if (epKey(ep) in currentSeen(it)) return { say: T1(it) + ', ' + spoken(ep, it) + ' is already marked.' };
  const did = markThrough(it, epKey(ep), now), more = did.keys.length - 1, after = nextEp(it, now);
  return { say: 'Marked ' + T1(it) + ', ' + spoken(ep, it) + (more ? ', and ' + more + ' earlier ' + (more === 1 ? 'episode' : 'episodes') : '') + '.' + (after ? ' Next is ' + spoken(after, it) + '.' : ' You are caught up.'), did };
}

/* ---------- tonight: one thing that fits the time and the mood ---------- */
const MOODS = { any: ['Anything', []], light: ['Something light', ['Comedy', 'Family', 'Children', 'Music', 'Slice of Life', 'Food', 'Sports']], thrill: ['Edge of my seat', ['Action', 'Thriller', 'Crime', 'Horror', 'War']], feel: ['Feel something', ['Drama', 'Romance']], wonder: ['Another world', ['Fantasy', 'Science-Fiction', 'Sci-Fi', 'Adventure', 'Supernatural', 'Mystery']] };
function tonight(state, minutes, mood, now, kind) {
  const want = (MOODS[mood] || MOODS.any)[1], taste = tasteOf(state), out = [], day = localDay(now);
  for (const i of Object.values(state.items)) {
    if (!['watching', 'plan'].includes(i.list) && !activeRewatch(i)) continue; if (kind && i.kind !== kind) continue;
    const e = isMovie(i) ? null : nextEp(i, now); if (isMovie(i) ? 'm' in currentSeen(i) || (i.premiered || '9') > day : !e) continue;
    const m = minutesOf(i, e); if (m > minutes + 5) continue; const g = i.genres || [], hit = want.filter(x => g.includes(x)).length; if (want.length && !hit) continue;
    const fits = e ? Math.max(1, Math.min(leftNow(i, now), Math.floor((minutes + 5) / m))) : 1, used = Math.min(1, m * fits / minutes), started = i.list === 'watching' && Object.keys(currentSeen(i)).length > 0, fresh = e && epTime(e) > now - 7 * DAY;
    const why = fresh ? 'A new episode came out this week' : started ? 'You are partway through it' : i.siteRating >= 8 ? 'Rated ' + i.siteRating.toFixed(1) + ' and waiting on your list' : 'It is waiting on your list';
    out.push({ i, e, m, fits, why, n: used * 3 + hit + (started ? 1.5 : 0) + (fresh ? 1 : 0) + ((i.siteRating || 6.5) - 6.5) * .8 + (i.fav ? 1 : 0) + (g.length ? g.reduce((a, x) => a + (taste[x] || 0), 0) / g.length : 0) });
  }
  return out.sort((a, b) => b.n - a.n || (a.i.id < b.i.id ? -1 : 1));
}

/* ---------- catching up in time for the next season or episode ---------- */
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
// Dates of announced seasons come as "Jan 10, 2027" or "Jan 2027". Without a day, the first of the month is the safe guess.
function whenDate(t) { const m = String(t || '').match(/\b([a-z]{3})[a-z]*\.?\s+(?:(\d{1,2}),?\s+)?(\d{4})\b/i), n = m ? MONTHS.indexOf(m[1].toLowerCase()) : -1; return n < 0 ? 0 : +new Date(+m[3], n, +(m[2] || 1), 12); }
function catchUp(it, now) {
  if (isMovie(it)) return null; const seen = currentSeen(it), l = dueEps(it, now).filter(e => !(epKey(e) in seen)); if (l.length < 3) return null;
  const minutes = l.reduce((a, e) => a + minutesOf(it, e), 0), up = upcomingEp(it, now), date = up ? epTime(up) : it.coming ? whenDate(it.coming.when) : 0, days = date > now ? Math.floor((date - now) / DAY) : 0;
  return { left: l.length, minutes, date: days >= 1 ? date : 0, what: up ? (up.n === 1 ? 'season ' + up.s + ' starts' : epLabel(up) + ' airs') : 'the new season is expected', perDay: days >= 1 ? Math.ceil(l.length / days) : 0 };
}
const finishBy = (left, perDay, now) => now + (Math.ceil(left / perDay) - 1) * DAY;

/* ---------- going back to an earlier copy ----------
   Every title is stamped as changed now, so the copy wins on all your devices. */
function rollBack(state, copy, now) {
  const s = Object.assign(newState(), JSON.parse(JSON.stringify(copy))); s.deleted = Object.assign({}, state.deleted, s.deleted);
  for (const id in s.items) { putBack(s.items[id], state.items[id], now); s.items[id].updated = Math.max(now, ((state.items[id] || {}).updated || 0) + 1); delete s.deleted[id]; }
  for (const part of ['lists', 'friends']) { for (const id in s[part]) { s[part][id].updated = Math.max(now, ((state[part][id] || {}).updated || 0) + 1); delete s.deleted[id]; } for (const id in state[part]) if (!s[part][id]) s.deleted[id] = Math.max(now, state[part][id].updated || 0); }
  for (const id in state.items) if (!s.items[id]) s.deleted[id] = Math.max(now, state.items[id].updated || 0);
  s.settings.updated = now; return s;
}

/* ---------- filler ----------
   MyAnimeList numbers episodes from 1 inside each of its entries. An entry covers its season, and the ones after it that have no entry of their own. */
function fillerKeys(it, entries) {
  const out = { k: [], r: [] }, starts = Object.keys(it.mal || {}).filter(s => it.mal[s]).map(Number).sort((a, b) => a - b);
  starts.forEach((s, n) => { const l = (it.eps || []).filter(e => e.s >= s && (starts[n + 1] === undefined || e.s < starts[n + 1])), rows = entries[it.mal[s]] || []; if (rows.length > l.length + 3) return; // numbered differently, so nothing can be said for sure
    rows.forEach(x => { const e = l[x.n - 1]; if (e && x.filler) out.k.push(epKey(e)); else if (e && x.recap) out.r.push(epKey(e)); }); });
  return out;
}

/* ---------- which subscription is worth it ----------
   where: { title id: [names of services that include it] } */
function worth(state, where, now) {
  const by = {}, get = n => by[n] = by[n] || { name: n, plan: 0, only: 0, watching: 0, minutes: 0, titles: [] }, mins = {};
  events(state).forEach(e => { if (e.ts > now - 90 * DAY) mins[e.it.id] = (mins[e.it.id] || 0) + e.min; });
  for (const id in where) { const i = state.items[id], l = where[id]; if (!i) continue; l.forEach(n => { const x = get(n); if (i.list === 'plan') { x.plan++; if (l.length === 1) x.only++; x.titles.push(id); } if (i.list === 'watching') x.watching++; x.minutes += mins[id] || 0; }); }
  return Object.values(by).sort((a, b) => (b.plan + b.watching * 2) - (a.plan + a.watching * 2) || b.minutes - a.minutes);
}

return { DAY, KINDS, xml, NEWEST, answer, applyScrobble, applySweep, currentSeen, findItem, isMovie, localDay, makeHistoryCSV, makeICS, makeRSS, markThrough, mergeStates, newState, newlyOut, newsFor, nextOut, nextRows, plainTitle, progress, readScrobble, sharedList, sweep, titleOf, unmarkAll };
})(LocalDate);
/* ============================================================
   REELMARK SERVER, for one free Cloudflare account.
   One Worker answers the web address. Everything is kept in one Durable Object ("House"): accounts, libraries, notifications.
   build.sh puts the logic shared with the app above this file and writes server/worker.js, which Cloudflare deploys.

   It took over from a Google script. The first time someone opens the app or logs in, this server asks the Google script whether
   the login is right and copies that person's library. After that both are kept in step until the owner switches Google off.
   ============================================================ */
const VERSION = 15, MAX_PEOPLE = 11, OWNER = 'owner', MIN = 6e4, HOUR = 36e5;
const GONE = 'This helper link is no longer valid.'; // the app logs a device out when it reads "no longer valid"
const LATER = 'Google did not answer just now, so nothing was changed. Try again in a few minutes.';
const WAIT_MAX = 400, WAIT_WARN = 300;
const ASKS = 30, ASKS_MAX = 42; // the free plan allows 50 outside requests in one run; the rest is left for sending notifications

/* ---------- small tools ---------- */
const enc = new TextEncoder(), utf8 = s => enc.encode(s);
const b64u = b => { let s = ''; for (const x of new Uint8Array(b)) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64u = s => Uint8Array.from(atob(String(s).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const join8 = (...l) => { const o = new Uint8Array(l.reduce((n, x) => n + x.length, 0)); let at = 0; for (const x of l) { o.set(x, at); at += x.length; } return o; };
const hex = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), x => x.toString(16).padStart(2, '0')).join('');
const sha = async s => b64u(await crypto.subtle.digest('SHA-256', utf8(s)));
const nap = ms => new Promise(r => setTimeout(r, ms));
const HEAD = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' };
const text = (t, type) => new Response(t, { headers: { ...HEAD, 'Content-Type': (type || 'text/plain') + '; charset=utf-8' } });
const json = o => text(JSON.stringify(o), 'application/json');
const page = (title, body) => text('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Reelmark server</title><body style="font:17px/1.5 system-ui;max-width:560px;margin:40px auto;padding:0 20px"><h2>' + lib.xml(title) + '</h2><p>' + body + '</p></body>', 'text/html');

/* ---------- notifications: Web Push (RFC 8291 and 8292) ---------- */
const hkdf = async (salt, key, info, n) => new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, await crypto.subtle.importKey('raw', key, 'HKDF', false, ['deriveBits']), n * 8));
async function sealed(sub, note) {
  const ua = unb64u(sub.keys.p256dh), EC = { name: 'ECDH', namedCurve: 'P-256' }, theirs = await crypto.subtle.importKey('raw', ua, EC, false, []);
  const mine = await crypto.subtle.generateKey(EC, true, ['deriveBits']), pub = new Uint8Array(await crypto.subtle.exportKey('raw', mine.publicKey));
  const secret = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: theirs }, mine.privateKey, 256)), salt = crypto.getRandomValues(new Uint8Array(16));
  const ikm = await hkdf(unb64u(sub.keys.auth), secret, join8(utf8('WebPush: info\0'), ua, pub), 32);
  const key = await hkdf(salt, ikm, utf8('Content-Encoding: aes128gcm\0'), 16), iv = await hkdf(salt, ikm, utf8('Content-Encoding: nonce\0'), 12);
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt']), join8(utf8(note), new Uint8Array([2]))));
  return join8(salt, new Uint8Array([0, 0, 16, 0, 65]), pub, body);
}
/* Several notes at once go as one message, because Apple keeps only one waiting for a phone that is offline. What does not fit, the phone asks for. */
function bundle(list) {
  const one = { ...list[0] }, also = list.slice(1); if (also.length) one.also = also;
  while (one.also && one.also.length && utf8(JSON.stringify(one)).length > 3000) { one.also = one.also.slice(0, -1); one.more = true; } return one;
}

export class House {
  constructor(ctx, env) {
    this.ctx = ctx; this.sql = ctx.storage.sql; this.google = env.GOOGLE || ''; this.asked = {}; this.pages = new Map(); this.asks = 0;
    this.sql.exec('CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT) WITHOUT ROWID');
    this.sql.exec('CREATE TABLE IF NOT EXISTS doc (k TEXT, n INTEGER, v TEXT, PRIMARY KEY (k, n)) WITHOUT ROWID');
  }

  /* ---------- storage: small values in kv, whole libraries in doc, cut into pieces ---------- */
  get(k, or) { const r = this.sql.exec('SELECT v FROM kv WHERE k = ?', k).toArray()[0]; return r ? JSON.parse(r.v) : or === undefined ? null : or; }
  set(k, v) { if (v === null || v === undefined) this.sql.exec('DELETE FROM kv WHERE k = ?', k); else this.sql.exec('INSERT INTO kv VALUES (?, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v', k, JSON.stringify(v)); }
  doc(k) { const l = this.sql.exec('SELECT v FROM doc WHERE k = ? ORDER BY n', k).toArray(); return l.length ? JSON.parse(l.map(x => x.v).join('')) : null; }
  setDoc(k, o) { const t = JSON.stringify(o); this.ctx.storage.transactionSync(() => { this.sql.exec('DELETE FROM doc WHERE k = ?', k); for (let n = 0; n * 5e5 < t.length; n++) this.sql.exec('INSERT INTO doc VALUES (?, ?, ?)', k, n, t.slice(n * 5e5, (n + 1) * 5e5)); }); }
  // Everything of one person starts with their id.
  my(id) { return { get: (k, or) => this.get(id + ':' + k, or), set: (k, v) => this.set(id + ':' + k, v) }; }
  library(id) { return this.doc(id + ':library'); }
  save(id, s) { const r = this.my(id).get('rev', 0) + 1; this.setDoc(id + ':library', s); this.my(id).set('rev', r); this.setNext(id, s); return r; }

  /* ---------- people ---------- */
  people() { return this.get('people', []); }
  person(id) { return this.people().find(p => p.id === id); }
  setPerson(id, o) { const l = this.people(); let p = l.find(x => x.id === id); if (!p) l.push(p = { id }); Object.assign(p, o); this.set('people', l); return p; }
  newToken(id) { const t = hex(32); this.my(id).set('token', t); return t; }
  who(k) { return typeof k === 'string' && k.length >= 32 ? (this.people().find(p => this.my(p.id).get('token') === k) || {}).id : undefined; }
  about(id) { const p = this.person(id) || {}; return { v: VERSION, name: p.name || '', owner: id === OWNER, email: '', cloud: true, google: !!this.my(id).get('google'), tracked: !!this.my(id).get('direct'), links: !!this.get('links key') }; }
  tmdb(id) { return this.my(id).get('tmdb') || this.my(OWNER).get('tmdb') || ''; }
  zone(id) { setZone(this.my(id).get('tz') || this.my(OWNER).get('tz') || 'Asia/Kolkata'); } // call before anything that works with days or hours
  async opened(id) { const m = this.my(id); return { token: m.get('token') || this.newToken(id), me: this.about(id), cfg: { tmdb: this.tmdb(id), country: m.get('country') || '' }, pushKey: (await this.keys()).pub }; }
  start(id) { const now = Date.now(), m = this.my(id); if (!m.get('since')) { m.set('since', now); m.set('toldUntil', now); m.set('nextSweep', now + 5 * MIN); } }

  cleanLogin(b, id) {
    const name = String(b.name || '').trim().toLowerCase(); if (!/^[a-z0-9][a-z0-9._-]{2,19}$/.test(name)) throw new Error('Choose a username of 3 to 20 letters or numbers.');
    if (!/^[\w-]{43}$/.test(b.pass || '')) throw new Error('That password could not be used.');
    if (this.people().some(p => p.id !== id && (p.name === name || p.gname === name))) throw new Error('That username is taken. Choose another one.'); return name;
  }
  // The app stretches the password before sending it, so this server never sees the password itself.
  async setPass(id, name, pass) { const salt = hex(16), check = await sha(salt + ':' + pass); this.setPerson(id, { name, salt, check }); this.set('fail ' + name, null); }
  async login(b) {
    const no = 'That username and password do not match. After 5 wrong tries, wait 15 minutes.', name = String(b.name || '').trim().toLowerCase(), pass = String(b.pass || ''), now = Date.now();
    if (!/^[a-z0-9][a-z0-9._-]{2,19}$/.test(name) || !/^[\w-]{43}$/.test(pass)) throw new Error(no);
    const f = this.get('fail ' + name) || { n: 0, t: 0 }; if (now - f.t > 15 * MIN) f.n = 0; if (f.n >= 5) throw new Error(no);
    // Counted before the check, so many tries at the same moment cannot slip past the limit.
    const p = this.people().find(p => p.name === name), here = p && p.check; if (here) this.set('fail ' + name, { n: f.n + 1, t: now });
    if (here) { if (await sha(p.salt + ':' + pass) !== p.check) throw new Error(no); this.set('fail ' + name, null); return this.opened(p.id); }
    // Not known here yet: the Google script may know them. It has the same limit on wrong tries.
    if (!this.google || !p && this.people().some(p => p.gname === name) || this.get('removed', []).includes(name)) throw new Error(no);
    const r = await this.askGoogle({ do: 'login', name, pass }); if (r.error || !r.token || !r.me) throw new Error(r.error || no);
    const id = await this.adopt(r.token); if (!(this.person(id) || {}).check) await this.setPass(id, name, pass); return this.opened(id);
  }
  async join(b) {
    const l = this.get('invites', []).filter(x => x.until > Date.now()), v = l.find(x => x.code === b.code); if (!v) throw new Error('This invite was already used or is too old. Ask for a new one.');
    if (v.id && !this.person(v.id)) throw new Error('This account was removed.'); if (!v.id && this.people().length >= MAX_PEOPLE) throw new Error('This library is full.');
    const id = v.id || 'p' + hex(4), name = this.cleanLogin(b, id); this.set('invites', l.filter(x => x !== v)); this.setPerson(id, { name });
    this.newToken(id); if (v.id) this.setPerson(id, { from: '' }); this.start(id); await this.setPass(id, name, b.pass); return this.opened(id);
  }
  /* A short code that connects the Scriptable file to an account: typed once, good for 10 minutes. 32^8 possibilities, so it cannot be guessed in that time. */
  pairCode(id) {
    const code = Array.from(crypto.getRandomValues(new Uint8Array(8)), x => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[x % 32]).join(''), now = Date.now();
    this.set('pairs', [...this.get('pairs', []).filter(x => x.until > now && x.id !== id), { code, id, until: now + 10 * MIN }]); return { code: code.slice(0, 4) + '-' + code.slice(4) };
  }
  pair(b) {
    const code = String(b.code || '').toUpperCase().replace(/[^A-Z0-9]/g, ''), l = this.get('pairs', []).filter(x => x.until > Date.now()), v = l.find(x => x.code === code);
    if (!v || !this.person(v.id)) throw new Error('That code is wrong or too old. Get a new one in Reelmark.'); this.set('pairs', l.filter(x => x !== v)); return { token: this.my(v.id).get('token') || this.newToken(v.id) };
  }
  ownerOnly(id) { if (id !== OWNER) throw new Error('Only the owner can do this.'); }
  async listPeople(id) {
    this.ownerOnly(id); const here = this.people(), out = here.filter(p => p.id !== OWNER).map(p => ({ id: p.id, name: p.name })), k = this.my(OWNER).get('google');
    if (k) try { const r = await this.askGoogle({ do: 'listPeople', k }), gone = this.get('removed', []); for (const p of r.people || []) if (p.name && !gone.includes(p.name) && !here.some(x => x.gname === p.name)) out.push({ id: '', name: p.name }); } catch (e) { }
    return { people: out, max: MAX_PEOPLE };
  }

  /* ---------- the Google script: taking over from it, and keeping it in step ---------- */
  async askGoogle(b) {
    if (!this.google) throw new Error('There is no Google script to copy from.'); let t;
    try { const r = await fetch(this.google, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(b), signal: AbortSignal.timeout(60000) }); t = await r.text(); } catch (e) { throw new Error('The Google script did not answer. Try again in a minute.'); }
    try { return JSON.parse(t); } catch (e) { throw new Error('The Google script gave an answer that could not be read. Try again in a minute.'); }
  }
  /* Like one more device of this person: reads what Google has, joins it with s, and saves the result there. */
  async meetGoogle(k, mine) {
    for (let n = 0; n < 4; n++) {
      const r = await this.askGoogle({ do: 'pull', k }); if (r.error) throw new Error(r.error);
      const s = mine(r.state), w = await this.askGoogle({ do: 'push', k, rev: r.rev, state: s, cfg: {} }); if (w.error) throw new Error(w.error); if (w.conflict) continue;
      return { me: w.me, inbox: w.inbox || [], beats: r.beats || {}, notes: (r.missed && r.missed.notes) || [], state: s };
    }
    throw new Error('Another device was saving at the same time. Try again.');
  }
  async adopt(k) {
    if (typeof k !== 'string' || k.length < 32 || k.length > 200) throw new Error(GONE);
    const from = await sha(k), had = this.people().find(p => p.from === from); if (had) return had.id;
    if (this.get('googleOff')) throw new Error(GONE);
    const r = await this.meetGoogle(k, s => s || lib.newState()), g = r.me; if (!g) throw new Error('The Google script is too old to copy from. Update it once more first.');
    // From here on nothing waits, so two devices that arrive together become one person.
    const l = this.people(), known = l.find(p => g.owner ? p.id === OWNER : g.name && p.gname === g.name); if (!g.owner && !g.name) throw new Error('Create your login first.');
    if (known && known.from === '' || !g.owner && this.get('removed', []).includes(g.name)) throw new Error(GONE);
    if (!known && l.length >= MAX_PEOPLE) throw new Error('This library is full.');
    const id = known ? known.id : g.owner ? OWNER : 'p' + hex(4), m = this.my(id), old = this.library(id);
    this.setPerson(id, known ? { from } : { from, name: g.name || '', gname: g.name || '' }); m.set('google', k); if (!m.get('token')) this.newToken(id); this.start(id);
    m.set('beats', { ...r.beats, ...m.get('beats', {}) }); this.zone(id); this.save(id, old ? lib.mergeStates(old, r.state) : r.state); m.set('googleNotes', Date.now()); this.collect(id, r.inbox); m.set('nextGoogle', Date.now() + 30 * MIN); return id;
  }
  // Viewings that wait on the Google side come here.
  collect(id, inbox) {
    const m = this.my(id), wait = m.get('inbox', []), have = new Set(wait.map(x => x.ts + '|' + x.title)); let s = null, n = 0;
    for (const q of inbox) { if (have.has(q.ts + '|' + q.title)) continue; s = s || this.library(id); if (lib.applyScrobble(s, q, q.ts)) n++; else wait.push(q); }
    m.set('inbox', wait.slice(-WAIT_MAX)); if (n) this.save(id, s);
  }
  async bridge(id) {
    const m = this.my(id), k = m.get('google'); m.set('nextGoogle', Date.now() + 30 * MIN); if (!k) return;
    try {
      const r = await this.meetGoogle(k, s => { this.zone(id); const mine = this.library(id) || lib.newState(); return s ? lib.mergeStates(mine, s) : mine; });
      this.zone(id); const mine = this.library(id) || lib.newState(), both = lib.mergeStates(mine, r.state); if (JSON.stringify(both) !== JSON.stringify(mine)) this.save(id, both);
      this.collect(id, r.inbox); if (r.inbox.length) await this.askGoogle({ do: 'clearInbox', k, ts: r.inbox.map(x => x.ts) });
      const b = m.get('beats', {}); for (const n in r.beats) if (!b[n] || (r.beats[n].at || 0) > (b[n].at || 0)) b[n] = r.beats[n]; m.set('beats', b); m.set('googleBad', null);
      // A new season that Google found first was told to nobody, because the phones listen to this server now.
      const last = m.get('googleNotes', 0), mineNotes = this.notes(id), news = r.notes.filter(n => n.t > last && /^(Added to Plan to watch|New season announced|\d+ new seasons and sequels)$/.test(n.title) && !mineNotes.some(x => x.title === n.title && x.body === n.body));
      if (r.notes.length) m.set('googleNotes', Math.max(last, ...r.notes.map(n => n.t))); if (news.length) await this.notify(id, news);
    } catch (e) {
      const bad = m.get('googleBad', 0) + 1; m.set('googleBad', bad); m.set('nextGoogle', Date.now() + Math.min(12, bad) * HOUR);
      if (/no longer valid/.test(e.message)) { m.set('google', null); m.set('googleBad', null); } // that login was renewed or the script reset: nothing left to follow
      console.warn('Google: ' + e.message);
    }
  }
  async leaveGoogle(id) { // one last look, then this server stands alone
    this.ownerOnly(id); const k = this.my(OWNER).get('google'), gone = this.get('removed', []);
    if (k) { // nobody's library may be only there
      const r = await this.askGoogle({ do: 'listPeople', k }).catch(e => ({ error: e.message })); if (r.error && !/no longer valid/.test(r.error)) throw new Error(LATER);
      const left = (r.people || []).map(p => p.name).filter(n => n && !gone.includes(n) && !this.people().some(p => p.gname === n)); if (left.length) throw new Error('Wait until ' + left.join(' and ') + ' opened Reelmark once. Their library is still only on Google.');
    }
    for (const p of this.people()) if (this.my(p.id).get('google')) await this.bridge(p.id);
    if (this.people().some(p => this.my(p.id).get('googleBad'))) throw new Error(LATER);
    this.set('googleOff', true); for (const p of this.people()) this.my(p.id).set('google', null); return { me: this.about(id) };
  }

  /* ---------- what the app asks for ---------- */
  actions() {
    return {
      ping: () => ({ ok: true }), pairCode: id => this.pairCode(id), linkKey: (id, b) => this.linkKey(id, b), links: (id, b) => this.links(b),
      pull: id => ({ rev: this.my(id).get('rev', 0), state: this.library(id), beats: this.my(id).get('beats', {}), missed: this.missed(id) }),
      push: async (id, b) => {
        const m = this.my(id), pub = (await this.keys()).pub; if (b.rev !== m.get('rev', 0)) return { conflict: true, rev: m.get('rev', 0), state: this.library(id) };
        if (!b.state || b.state.v !== 1 || !b.state.items) throw new Error('That library could not be read.');
        const c = b.cfg || {}; for (const k of ['tmdb', 'country', 'site', 'tz']) if (typeof c[k] === 'string' && c[k].length < 400 && c[k] !== m.get(k, '') && (k !== 'tz' || goodZone(c[k]))) m.set(k, c[k]);
        this.zone(id); return { rev: this.save(id, b.state), inbox: m.get('inbox', []), pushKey: pub, me: this.about(id) };
      },
      missed: id => this.missed(id), note: id => this.my(id).get('note', {}),
      clearInbox: (id, b) => { const m = this.my(id), ts = Array.isArray(b.ts) ? b.ts : []; m.set('inbox', m.get('inbox', []).filter(x => !ts.includes(x.ts))); return { ok: true }; },
      pushSave: (id, b) => {
        const s = b.sub || {}, k = s.keys || {}; if (!/^https:\/\/([\w-]+\.)*(push\.apple\.com|googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)\//.test(s.endpoint || '') || !k.p256dh || !k.auth) throw new Error('This browser gave an address for notifications that is not known.');
        const m = this.my(id); m.set('subs', [...m.get('subs', []).filter(x => x.endpoint !== s.endpoint), { endpoint: s.endpoint, keys: { p256dh: String(k.p256dh), auth: String(k.auth) } }].slice(-4)); return { ok: true };
      },
      pushDrop: (id, b) => { const m = this.my(id); m.set('subs', m.get('subs', []).filter(x => x.endpoint !== b.endpoint)); return { ok: true }; },
      pushTest: async id => { const r = await this.notify(id, { id: '', title: 'Notifications are on', body: 'Reelmark will tell you here when something on your lists is out.' }); if (!r.ok) throw new Error('The test was not delivered. ' + (r.why || 'Turn notifications off and on again.')); return { ok: true, why: r.why }; },
      account: async (id, b) => { await this.setPass(id, this.cleanLogin(b, id), b.pass); return { me: this.about(id) }; },
      setEmail: id => ({ me: this.about(id) }), // this server cannot send email
      logoutOthers: id => { this.setPerson(id, { from: '' }); return { token: this.newToken(id) }; },
      listPeople: id => this.listPeople(id),
      invite: (id, b) => {
        this.ownerOnly(id); if (b.id ? !this.person(b.id) : this.people().length >= MAX_PEOPLE) throw new Error(b.id ? 'This account was removed.' : 'You can have up to ' + (MAX_PEOPLE - 1) + ' other people.');
        const code = hex(16); this.set('invites', [...this.get('invites', []).filter(x => x.until > Date.now() && (!b.id || x.id !== b.id)).slice(-9), { code, id: b.id || '', until: Date.now() + 7 * lib.DAY }]); return { code };
      },
      removePerson: (id, b) => {
        this.ownerOnly(id); const p = this.person(b.id); if (!p || p.id === OWNER) throw new Error('This account was already removed.');
        this.ctx.storage.transactionSync(() => {
          for (const t of ['kv', 'doc']) this.sql.exec('DELETE FROM ' + t + ' WHERE substr(k, 1, ?) = ?', p.id.length + 1, p.id + ':'); this.set('fail ' + p.name, null);
          this.set('people', this.people().filter(x => x.id !== p.id)); this.set('invites', this.get('invites', []).filter(x => x.id !== p.id)); this.set('shares', this.get('shares', []).filter(x => x.who !== p.id)); if (p.gname) this.set('removed', [...this.get('removed', []), p.gname]);
        });
        this.pages.clear(); return this.listPeople(id);
      },
      share: async (id, b) => {
        const list = String(b.list || '').slice(0, 60), s = this.library(id); if (!s || !lib.sharedList(s, list)) throw new Error('This list is not in your account yet. Tap Sync now in Setup, then share it again.');
        const mine = x => x.who === id && x.list === list, had = this.get('shares', []).find(mine); if (had) return { id: had.id };
        // Links given out while Google kept the lists stay the same.
        let code = '', k = this.my(id).get('google'); if (k) try { code = (await this.askGoogle({ do: 'share', k, list })).id || ''; } catch (e) { }
        const l = this.get('shares', []), now = l.find(mine); if (now) return { id: now.id }; if (l.filter(x => x.who === id).length >= 60) throw new Error('You have 60 shared lists. Stop sharing one first.');
        if (!/^[0-9a-f]{20}$/.test(code) || l.some(x => x.id === code)) code = hex(10); this.set('shares', [...l, { id: code, who: id, list }]); return { id: code };
      },
      unshare: async (id, b) => {
        for (const x of this.get('shares', [])) if (x.who === id && x.list === b.list) this.pages.delete(x.id); this.set('shares', this.get('shares', []).filter(x => x.who !== id || x.list !== b.list));
        const k = this.my(id).get('google'); if (k) { const r = await this.askGoogle({ do: 'unshare', k, list: b.list }); if (r.error) throw new Error(r.error); } this.pages.clear(); return { ok: true };
      },
      widget: (id, b) => this.widget(id, b),
      shelf: (id, b) => /^[A-Z]{2}$/.test(b.c || '') ? this.get('shelf ' + b.c, { at: 0, titles: [] }) : { at: 0, titles: [] },
      forgetBeat: (id, b) => { const m = this.my(id), l = m.get('beats', {}); delete l[b.name]; m.set('beats', l); return { beats: l }; },
      dailies: id => ({ days: Object.entries(this.my(id).get('copies', {})).map(([slot, x]) => ({ slot, day: x.day, n: x.n })).sort((a, b) => (a.day < b.day ? 1 : -1)) }),
      daily: (id, b) => { const s = this.doc(id + ':copy' + String(b.slot)); if (!s) throw new Error('That copy is no longer there.'); return { state: s }; },
      together: (id, b) => this.together(id, b), leaveGoogle: id => this.leaveGoogle(id),
      malLogin: (id, b) => this.malLogin(id, b), malList: id => this.malList(id), malUpdate: (id, b) => this.malUpdate(id, b),
    };
  }
  async shared(b) { // anyone may ask this, without logging in
    const gone = 'This list is no longer shared.', code = String(b.id || ''); if (!/^[0-9a-f]{20}$/.test(code)) throw new Error(gone);
    const old = this.pages.get(code); if (old && old.until > Date.now()) return old.l; let l; const x = this.get('shares', []).find(x => x.id === code);
    if (x) { const s = this.library(x.who); l = s && lib.sharedList(s, x.list); }
    else if (this.my(OWNER).get('google')) { const r = await this.askGoogle({ do: 'shared', id: code }); if (r.error) throw new Error(r.error); l = r; } // shared before the move
    if (!l) throw new Error(gone); if (this.pages.size > 50) this.pages.clear(); this.pages.set(code, { l, until: Date.now() + 2 * MIN }); return l;
  }

  /* ---------- the web address ---------- */
  async fetch(req) {
    const u = new URL(req.url), q = Object.fromEntries(u.searchParams); if (this.get('home') !== u.origin + '/') this.set('home', u.origin + '/');
    try { return await (req.method === 'POST' ? this.post(req, q) : this.read(q)); }
    catch (e) { return json({ error: String(e.message || e) }); } finally { await this.arm(); }
  }
  async read(q) {
    if (q.state && (q.code || q.error)) return this.malReturn(q);
    if (!q.k) return page('Your Reelmark server is running', 'You can close this page and open Reelmark. Version ' + VERSION + '.');
    const id = this.who(q.k); if (!id) return json({ error: GONE }); this.zone(id);
    if (q.f === 'scrobble') return json(await this.scrobble(id, q)); if (q.f === 'say') return text(this.say(id, q.q));
    const s = this.library(id) || lib.newState(), now = Date.now();
    if (q.f === 'ical') return text(lib.makeICS(s, now), 'text/calendar'); if (q.f === 'rss') return text(lib.makeRSS(s, now), 'application/rss+xml'); if (q.f === 'csv') return text(lib.makeHistoryCSV(s), 'text/csv');
    if (q.f === 'json') return json({ items: Object.values(s.items).filter(i => i.list && (!q.list || i.list === q.list) && (!q.kind || i.kind === q.kind)).map(i => { const p = lib.progress(i, now); return { id: i.id, title: i.title, kind: i.kind, year: i.year, list: i.list, rating: i.rating || null, favourite: !!i.fav, watched: p.seen, aired: p.aired, ids: i.ids, watchedAt: i.seen }; }) });
    return page('Your Reelmark server is running', 'This link works.');
  }
  async post(req, q) {
    let t = await req.text();
    if (q.f === 'scrobble') {
      const id = this.who(q.k); if (!id) return json({ error: GONE }); this.zone(id);
      if (/name="payload"/.test(t)) t = t.split('name="payload"')[1].replace(/^[\s\S]*?\r?\n\r?\n/, '').split(/\r?\n--/)[0]; // Plex sends a form with a "payload" part
      else if (/^payload=/.test(t)) t = new URLSearchParams(t).get('payload'); return json(await this.scrobble(id, JSON.parse(t)));
    }
    const b = JSON.parse(t); if (b.do === 'login') return json(await this.login(b)); if (b.do === 'join') return json(await this.join(b)); if (b.do === 'shared') return json(await this.shared(b)); if (b.do === 'pair') return json(this.pair(b)); if (b.do === 'adopt') return json(await this.opened(await this.adopt(b.k)));
    const id = this.who(b.k); if (!id) return json({ error: GONE }); this.zone(id); const l = this.actions(); return json(Object.hasOwn(l, b.do) ? await l[b.do](id, b) : { error: 'Unknown request.' });
  }

  /* ---------- viewings that players and the iPhone script report ---------- */
  async scrobble(id, b) {
    if (b.shelf) return this.stock(b.shelf); if (b.beat) return this.beat(id, b.beat); if (b.items) return { items: await this.report(id, b.items.slice(0, 40)) };
    const q = lib.readScrobble(b); if (!q) return { ignored: true }; return (await this.report(id, [b]))[0] === 'waiting' ? { ok: true, waiting: q.title } : { ok: true, marked: q.title };
  }
  /* Marks what was waiting for an episode that is listed now. */
  settle(id, s) { const m = this.my(id), l = m.get('inbox', []), rest = l.filter(q => !lib.applyScrobble(s, q, q.ts)); if (rest.length < l.length) m.set('inbox', rest); return l.length - rest.length; }
  /* Says for each viewing: marked, known (marked before), waiting (the app looks it up next time it opens) or none. */
  async report(id, list) {
    const DAY = lib.DAY, s = this.library(id) || lib.newState(), now = Date.now(); let changed = this.settle(id, s) > 0; const wait = this.my(id).get('inbox', []), had = wait.length;
    if (had + list.length > WAIT_MAX) { if (changed) this.save(id, s); throw new Error('Too much is waiting to be added. Open Reelmark once, then run this again. Nothing is lost.'); }
    const out = list.map(b => {
      const q = lib.readScrobble(b); if (!q) return 'none';
      const at = +b.at > now - 400 * DAY && +b.at < now ? +b.at : now, it = lib.findItem(s, q), old = it && JSON.stringify([it.seen, it.rewatches]), via = it && JSON.stringify(it.via);
      if (it && lib.applyScrobble(s, q, at)) { if (JSON.stringify([it.seen, it.rewatches]) === old) { if (JSON.stringify(it.via) !== via) changed = true; return 'known'; } changed = true; return 'marked'; }
      if (it && (at < now - 14 * DAY || lib.isMovie(it)) && b.service) return 'none'; // too long ago to be an episode that is not listed yet
      q.ts = at; while (wait.some(x => x.ts === q.ts)) q.ts++; wait.push(q); return 'waiting';
    });
    if (changed) this.save(id, s); if (wait.length !== had) this.my(id).set('inbox', wait);
    if (had < WAIT_WARN && wait.length >= WAIT_WARN) await this.notify(id, { id: '', title: wait.length + ' viewings are waiting', body: 'Open Reelmark so it can add them.' });
    return out;
  }
  // Crunchyroll's catalogue as the iPhone script saw it from its own country: the names only, the same for everybody here.
  stock(x) {
    const titles = [...new Set((Array.isArray(x.titles) ? x.titles : []).slice(0, 8000).map(t => lib.plainTitle(String(t).slice(0, 200))).filter(Boolean))]; if (!/^[A-Z]{2}$/.test(x.country || '') || titles.length < 50) return { error: 'That catalogue was not complete.' };
    this.set('shelf ' + x.country, { at: Date.now(), titles }); return { ok: true, n: titles.length };
  }
  /* Direct links into the streaming services, from Movie of the Night (TMDB passes on none). Its free plan answers 1,000 questions a month and then stops,
     so an answer is kept for two weeks and shared by everyone here, and after a refusal nothing is asked for some hours. */
  async askLinks(path, k) {
    let r; try { r = await fetch('https://api.movieofthenight.com/v4/' + path, { headers: { 'X-API-Key': k, 'User-Agent': 'Reelmark' }, signal: AbortSignal.timeout(8000) }); } catch (e) { throw Object.assign(new Error('Movie of the Night could not be reached.'), { status: 0 }); }
    if (r.status === 404) return null; if (!r.ok) throw Object.assign(new Error('Movie of the Night answered with error ' + r.status + '.'), { status: r.status }); return r.json();
  }
  async linkKey(id, b) {
    this.ownerOnly(id); const k = String(b.key || '').trim(); if (k && !/^[\w.-]{16,200}$/.test(k)) throw new Error('That does not look like a key.');
    if (k) try { await this.askLinks('countries/in', k); } catch (e) { throw e.status === 401 || e.status === 403 ? new Error('Movie of the Night did not accept this key.') : e; }
    this.set('links key', k || null); this.set('links pause', null); return { me: this.about(id) };
  }
  async links(b) {
    const k = this.get('links key'), c = String(b.c || ''), what = (b.movie ? 'movie/' : 'tv/') + (+b.id || 0); if (!k || !+b.id || !/^[A-Z]{2}$/.test(c)) return { list: [] };
    const at = 'link ' + what + ' ' + c, old = this.get(at), now = Date.now(); if (old && old.at > now - 14 * lib.DAY || this.get('links pause', 0) > now) return { list: old ? old.list : [] };
    try {
      const r = await this.askLinks('shows/' + what + '?country=' + c.toLowerCase() + '&series_granularity=show', k), best = { subscription: 0, free: 1, addon: 2, rent: 3, buy: 4 }, list = [];
      ((r && r.streamingOptions && r.streamingOptions[c.toLowerCase()]) || []).filter(o => o.service && o.type in best && /^https:\/\/[^\s"<>]+$/.test(o.link || '')).sort((a, z) => best[a.type] - best[z.type]).forEach(o => { const name = String(o.type === 'addon' && o.addon ? o.addon.name : o.service.name).slice(0, 60); if (!list.some(x => x.name === name)) list.push({ name, on: String(o.service.name).slice(0, 60), type: o.type, url: o.link.slice(0, 600) }); });
      this.set(at, { at: now, list: list.slice(0, 20) }); return { list };
    } catch (e) { this.set('links pause', now + (e.status ? 6 * HOUR : 5 * MIN)); return { list: old ? old.list : [] }; }
  }
  // The iPhone script says how each service went, every time.
  beat(id, l) {
    const m = this.my(id), b = m.get('beats', {}), now = Date.now();
    (Array.isArray(l) ? l : []).slice(0, 5).forEach(x => { if (!/^(Crunchyroll|Netflix|Prime)$/.test(x.name)) return; const o = b[x.name] || { ok: 0 }; o.at = now; if (x.ok) { o.ok = now; o.why = ''; delete o.told; } else { if (!o.ok && !o.since) o.since = now; o.why = String(x.why || '').slice(0, 200); } b[x.name] = o; });
    m.set('beats', b); m.set('direct', now); return { ok: true }; // the script talks to this server, not to Google
  }

  /* ---------- the widget, Siri and watching together ---------- */
  widgetList(id, s) { const now = Date.now(), last = this.my(id).get('did'); return { rows: lib.nextRows(s, now, 8), undo: last && now - last.at < 6e5 ? last.say : '', site: this.my(id).get('site') || '' }; }
  remember(id, did, say) { did.keys = did.keys.slice(-600); this.my(id).set('did', { at: Date.now(), did, say }); }
  undo(id, s) { const l = this.my(id).get('did'); if (!l || Date.now() - l.at > HOUR) return ['There is nothing to undo.', false]; const it = lib.unmarkAll(s, l.did, Date.now()); this.my(id).set('did', null); return [it ? 'Undone. ' + it.title + ' is back to how it was.' : 'That title is no longer in your library.', true]; }
  widget(id, b) {
    const s = this.library(id) || lib.newState(), m = /^mark\|([\w-]+)\|(\d+x\d+|m)$/.exec(b.tap || ''), it = m && Object.hasOwn(s.items, m[1]) && s.items[m[1]];
    if (it && !(m[2] in lib.currentSeen(it))) { this.remember(id, lib.markThrough(it, m[2], Date.now()), it.title); this.save(id, s); }
    if (b.tap === 'undo' && this.undo(id, s)[1]) this.save(id, s); return this.widgetList(id, s);
  }
  say(id, t) {
    const s = this.library(id); if (!s) return 'Your library is empty.'; const r = lib.answer(s, t, Date.now());
    if (r.undo) { const [say, did] = this.undo(id, s); if (did) this.save(id, s); return say; } if (r.did) { this.remember(id, r.did, r.say); this.save(id, s); } return r.say;
  }
  // Everyone swipes on their own, and only titles that two or more people like are shown with names.
  together(my, b) {
    const r = this.doc('together') || {}, votes = (b.votes || []).slice(0, 60), names = Object.fromEntries(this.people().map(p => [p.id, p.name || (p.id === OWNER ? 'The owner' : 'Someone')])), active = Object.keys(names);
    const clean = c => ({ id: c.id, title: String(c.title || '').slice(0, 120), kind: Object.hasOwn(lib.KINDS, c.kind) ? c.kind : 'tv', year: +c.year || 0, img: /^https:\/\/(image\.tmdb\.org|static\.tvmaze\.com|cdn\.myanimelist\.net)\//.test(c.img || '') ? String(c.img).slice(0, 300) : '' });
    for (const v of votes) { if (!/^(tv|mv|x)\d+$/.test(v.id || '')) continue; const c = r[v.id] = r[v.id] || { c: clean(v), v: {}, t: 0 }; if (v.v === null) delete c.v[my]; else c.v[my] = v.v ? 1 : 0; c.t = Date.now(); if (!Object.keys(c.v).length) delete r[v.id]; }
    if (votes.length) { const ids = Object.keys(r); if (ids.length > 3000) ids.sort((a, b) => r[a].t - r[b].t).slice(0, ids.length - 3000).forEach(k => { delete r[k]; }); this.setDoc('together', r); }
    const out = { people: active.filter(p => p !== my).map(p => names[p]), deck: [], matches: [], voted: [] };
    for (const [id, x] of Object.entries(r)) { const l = active.filter(p => x.v[p] === 1), mine = x.v[my]; if (mine !== undefined) out.voted.push(id); if (mine === 1 && l.length > 1) out.matches.push({ who: l.filter(p => p !== my).map(p => names[p]), t: x.t, ...x.c }); if (mine === undefined && l.length) out.deck.push(x.c); }
    out.matches.sort((a, b) => b.t - a.t); out.deck = out.deck.slice(0, 40); return out;
  }

  /* ---------- sending notifications ---------- */
  async keys() {
    const k = this.get('push'); if (k) return k; const p = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const made = { priv: await crypto.subtle.exportKey('jwk', p.privateKey), pub: b64u(await crypto.subtle.exportKey('raw', p.publicKey)) }; if (!this.get('push')) this.set('push', made); return this.get('push');
  }
  async pass(origin) { // Apple asks for the same signed pass to be reused, not made anew each time
    const old = this.get('jwt ' + origin), t = Math.floor(Date.now() / 1000); if (old && old.exp - t > 3600) return old.h;
    const k = await this.keys(), exp = t + 12 * 3600, body = b64u(utf8('{"typ":"JWT","alg":"ES256"}')) + '.' + b64u(utf8(JSON.stringify({ aud: origin, exp, sub: this.my(OWNER).get('site') || this.get('home') || 'https://github.com' })));
    const key = await crypto.subtle.importKey('jwk', k.priv, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']), h = 'vapid t=' + body + '.' + b64u(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, utf8(body))) + ', k=' + k.pub; this.set('jwt ' + origin, { exp, h }); return h;
  }
  async send(sub, note, plain) {
    try {
      const headers = { Authorization: await this.pass(new URL(sub.endpoint).origin), TTL: '604800', Urgency: 'high' }, o = { method: 'POST', headers, signal: AbortSignal.timeout(20000) };
      if (!plain) { headers['Content-Encoding'] = 'aes128gcm'; headers['Content-Type'] = 'application/octet-stream'; o.body = await sealed(sub, JSON.stringify(note)); }
      const r = await fetch(sub.endpoint, o); return { code: r.status, text: (await r.text()).slice(0, 200) };
    } catch (e) { return { code: 0, text: String(e.message || e) }; }
  }
  /* What was sent in the last week, so a phone that was offline can ask for what it missed. */
  notes(id) { return this.my(id).get('notes', []).filter(n => n.t > Date.now() - 7 * lib.DAY); }
  missed(id) { return { now: Date.now(), notes: this.notes(id) }; }
  /* Sends one note, or a few that belong together, to every phone that asked. If the sealed form is refused, it sends an empty one and the phone asks this server for the text. */
  async notify(id, what) {
    let list = [].concat(what), ok = 0, why = ''; const m = this.my(id), gone = []; if (!list.length) return { ok, why };
    const l = this.notes(id), t = Math.max(Date.now(), l.length ? l[l.length - 1].t + 1 : 0); list = list.map((n, i) => ({ id: n.id || '', title: String(n.title).slice(0, 150), body: String(n.body || '').slice(0, 300), t: t + i }));
    m.set('notes', [...l, ...list].slice(-60)); m.set('note', list[0]); const note = bundle(list), good = c => c >= 200 && c < 300, dead = c => c === 404 || c === 410;
    await Promise.all(m.get('subs', []).map(async s => { let r = await this.send(s, note); if (!good(r.code) && !dead(r.code)) { why = r.code + ' ' + r.text; r = await this.send(s, note, true); } if (dead(r.code)) gone.push(s.endpoint); else if (good(r.code)) ok++; else why = r.code + ' ' + r.text; }));
    if (gone.length) m.set('subs', m.get('subs', []).filter(s => !gone.includes(s.endpoint))); if (why) console.warn('Notification problem: ' + why); return { ok, why };
  }

  /* ---------- the clock: one alarm, set to whatever comes first ---------- */
  // Counts from the last time you were told, so something that came out moments ago is not skipped when the app saves.
  // An episode that is listed only after it came out is due at once.
  setNext(id, s) {
    this.zone(id); const m = this.my(id), now = Date.now(), told = m.get('told', []); let n = lib.nextOut(s, m.get('toldUntil', now));
    if (lib.newlyOut(s, Math.max(m.get('since', now), now - lib.DAY), now).some(x => x.keys.some(k => !told.includes(k)))) n = Math.min(n, now); m.set('nextOut', n === Infinity ? 0 : n);
  }
  due(at) { return this.people().filter(p => { const t = this.my(p.id).get('nextOut', 0); return t && t <= at; }).map(p => p.id); }
  jobs() { // the slower work, one piece per alarm
    const l = []; for (const { id } of this.people()) { const m = this.my(id); if (m.get('google')) l.push([m.get('nextGoogle', 0), () => this.bridge(id)]); l.push([m.get('nextSweep', 0), () => this.check(id)]); l.push([m.get('nextDay', 0), () => this.newDay(id)]); }
    if (l.length) l.push([this.get('nextNews', 0), () => this.news()]); return l.sort((a, b) => a[0] - b[0]);
  }
  async arm() {
    const outs = this.people().map(p => this.my(p.id).get('nextOut', 0)).filter(Boolean).map(t => t + 1000), first = this.jobs()[0]; if (first) outs.push(first[0]); if (!outs.length) return;
    const at = Math.max(Date.now() + 1000, Math.min(...outs)), now = await this.ctx.storage.getAlarm(); if (now === null || Math.abs(now - at) > 500) await this.ctx.storage.setAlarm(at);
  }
  async alarm() {
    this.asks = 0;
    try {
      for (const id of this.due(Date.now())) try { await this.tellNew(id); } catch (e) { this.my(id).set('nextOut', Date.now() + 5 * MIN); console.warn('Problem: ' + e.message); }
      const j = this.jobs()[0]; if (j && j[0] <= Date.now()) await j[1]();
    } catch (e) { console.warn('Problem: ' + (e.message || e)); } finally { await this.arm(); } // whatever went wrong, the clock keeps running
  }
  async tellNew(id) {
    const s = this.library(id), m = this.my(id); if (!s) { m.set('nextOut', 0); return; } this.zone(id); // chosen and recorded without waiting, so nothing is told twice
    const now = Date.now(), told = m.get('told', []), l = lib.newlyOut(s, Math.max(m.get('since', now), now - lib.DAY), now).map(n => ({ ...n, keys: n.keys.filter(k => !told.includes(k)) })).filter(n => n.keys.length);
    m.set('told', told.concat(...l.map(n => n.keys)).slice(-2000)); m.set('toldUntil', now); this.setNext(id, s);
    let list = l; if (l.length > 6) { const rest = l.slice(5); list = [...l.slice(0, 5), { id: '', title: rest.length + ' more titles are out', body: rest.map(n => n.title).join(', ').slice(0, 300) }]; } await this.notify(id, list);
  }
  // At 8 in the morning: a copy for each of the last 7 days and the first of each month, and a look at whether tracking still works.
  async newDay(id) {
    this.zone(id); const m = this.my(id), DAY = lib.DAY, eight = new LocalDate(); eight.setHours(8, 0, 0, 0); m.set('nextDay', +eight > Date.now() ? +eight : +eight + DAY);
    const s = this.library(id), d = new LocalDate(), day = lib.localDay(Date.now()), l = m.get('copies', {});
    if (s) { const slots = [String(d.getDay())]; if (d.getDate() === 1) slots.push('m' + d.getMonth() % 6); for (const k of slots) { this.setDoc(id + ':copy' + k, s); l[k] = { day, n: Object.keys(s.items).length }; } m.set('copies', l); }
    const b = m.get('beats', {}), now = Date.now(), stale = Object.keys(b).filter(k => !b[k].told && now - (b[k].ok || b[k].since || now) > 2 * DAY); if (!stale.length) return;
    stale.forEach(k => { b[k].told = now; }); m.set('beats', b); await this.notify(id, { id: '', title: 'Tracking has stopped for ' + stale.join(' and '), body: 'Nothing has arrived for 2 days. Open Scriptable and run Reelmark.' });
  }

  /* ---------- new dates, seasons and sequels ---------- */
  more() { return this.asks < ASKS && !this.due(Date.now() + 5000).length; } // stops in time for a notification that is due
  async run(id, opt) { // the zone is set again after each wait, because someone else may have been served meanwhile
    const go = x => { this.zone(id); return g.next(x); }, g = lib.sweep(this.library(id), Date.now(), { tmdb: !!this.tmdb(id), country: this.my(id).get('country') || 'US', more: () => this.more(), ...opt });
    let r = go(); while (!r.done) r = go(await this.ask(r.value, id)); return r.value;
  }
  async check(id) {
    const m = this.my(id); m.set('nextSweep', Date.now() + 6 * HOUR); if (!this.library(id)) return; // set first, so a crash cannot make it run again and again
    const r = await this.run(id, {}); if (!r.done) m.set('nextSweep', Date.now() + 3 * MIN); await this.announce(id, r); // a big library is checked in many small pieces
  }
  /* Every hour: has MyAnimeList listed something new that belongs to an anime of yours? */
  async news() {
    this.set('nextNews', Date.now() + HOUR); let list = []; for (const p of [1, 2]) { const a = await this.ask(lib.NEWEST(p)); if (a && a.data) list = list.concat(a.data); }
    const had = this.get('newsSeen', []), fresh = list.filter(x => !had.includes(x.mal_id)); if (!fresh.length) return; let ok = true;
    for (const { id } of this.people()) try { this.zone(id); const s = this.library(id); if (!s || !lib.newsFor(s, fresh).length) continue; const r = await this.run(id, { news: fresh }); if (!r.done) ok = false; delete r.done; await this.announce(id, r); } catch (e) { ok = false; console.warn('Problem: ' + e.message); }
    if (ok) this.set('newsSeen', [...fresh.map(x => x.mal_id), ...had].slice(0, 300)); else this.set('nextNews', Date.now() + 3 * MIN);
  }
  /* Saves what a check found, and tells you. */
  async announce(id, found) {
    this.zone(id); const s = this.library(id); if (!s) return; const a = lib.applySweep(s, found, Date.now()); this.settle(id, s); this.save(id, s);
    const name = i => lib.titleOf(i, i.kind === 'anime' ? s.settings.titleLang : 'en'), when = (w, or) => (w ? ', expected ' + w : or || ''), row = (i, body, title) => ({ id: i.id, name: name(i), title: title || 'Added to Plan to watch', body });
    const l = [...a.map(i => row(i, name(i) + ', the sequel to ' + lib.titleOf(s.items[i.from], 'en') + when(i.coming && i.coming.when))), ...(found.news || []).map(m => row(m.it, m.name + when(m.when, ', no date yet') + '. It goes to Plan to watch when you have caught up.', 'New season announced')), ...found.moved.map(m => row(m.it, name(m.it) + ': ' + m.name + when(m.when, ', no date yet')))];
    await this.notify(id, l.length > 3 ? { id: '', title: l.length + ' new seasons and sequels', body: l.map(x => x.name).join(', ').slice(0, 300) } : l);
  }
  async ask(q, id) {
    const gap = { TVmaze: 600, Tenrai: 1100, TMDB: 100, Wikidata: 1000 }[q.svc], headers = { 'User-Agent': 'Reelmark' }; let url;
    if (q.svc === 'TVmaze') url = 'https://api.tvmaze.com' + q.path; if (q.svc === 'Tenrai') url = 'https://api.tenrai.org/v1' + q.path;
    if (q.svc === 'Wikidata') { url = 'https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(q.q); headers.Accept = 'application/sparql-results+json'; }
    if (q.svc === 'TMDB') { const k = this.tmdb(id), p = { ...q.q }; if (k.length > 40) headers.Authorization = 'Bearer ' + k; else p.api_key = k; url = 'https://api.themoviedb.org/3' + q.path + '?' + new URLSearchParams(p); }
    for (let n = 0; n < 2; n++) {
      if (this.asks >= ASKS_MAX) return undefined; this.asks++;
      const wait = (this.asked[q.svc] || 0) + gap - Date.now(); if (wait > 0) await nap(wait); this.asked[q.svc] = Date.now();
      try { const r = await fetch(url, { headers, signal: AbortSignal.timeout(25000) }); if (r.status === 200) return await r.json(); if (r.body) await r.body.cancel(); if (r.status === 404) return null; if (r.status !== 429 && r.status < 500) return undefined; } catch (e) { }
      if (!n) await nap(3000);
    }
    return undefined;
  }

  /* ---------- MyAnimeList, through its official API ---------- */
  malLogin(id, b) {
    if (id === OWNER && /^[\w-]{20,80}$/.test(b.client || '')) this.set('malClient', b.client); const c = this.get('malClient'); if (!c) return { need: true, back: this.get('home') };
    const m = this.my(id), v = hex(32), n = id + '.' + hex(16); m.set('malVerifier', v); m.set('malNonce', n);
    return { url: 'https://myanimelist.net/v1/oauth2/authorize?' + new URLSearchParams({ response_type: 'code', client_id: c, state: n, code_challenge: v, code_challenge_method: 'plain', redirect_uri: this.get('home') }) };
  }
  async malReturn(q) {
    const id = String(q.state).split('.')[0], m = this.my(id); if (!this.person(id) || q.state !== m.get('malNonce')) return page('That sign-in has expired', 'Go back to Reelmark and connect again.'); m.set('malNonce', null);
    if (q.error) return page('MyAnimeList was not connected', 'Access was not allowed.');
    try { await this.malToken(id, { grant_type: 'authorization_code', code: q.code, code_verifier: m.get('malVerifier'), redirect_uri: this.get('home') }); } catch (e) { return page('MyAnimeList was not connected', lib.xml(e.message)); }
    return page('MyAnimeList is connected', 'Go back to Reelmark and tap Sync MyAnimeList now.');
  }
  async malToken(id, p) {
    const r = await fetch('https://myanimelist.net/v1/oauth2/token', { method: 'POST', body: new URLSearchParams({ ...p, client_id: this.get('malClient') || '' }) }); if (!r.ok) throw new Error('MyAnimeList did not accept the sign-in. Connect it again.');
    const t = await r.json(); this.my(id).set('mal', { access: t.access_token, refresh: t.refresh_token, until: Date.now() + (t.expires_in - 300) * 1000 });
  }
  async malFetch(id, path, o) {
    const m = this.my(id); if (!m.get('mal')) throw new Error('Connect MyAnimeList first.'); if (Date.now() > m.get('mal').until) await this.malToken(id, { grant_type: 'refresh_token', refresh_token: m.get('mal').refresh });
    const r = await fetch('https://api.myanimelist.net/v2' + path, { ...o, headers: { Authorization: 'Bearer ' + m.get('mal').access } }); if (r.status === 401) throw new Error('MyAnimeList signed you out. Connect it again.'); if (!r.ok) throw new Error('MyAnimeList answered with error ' + r.status + '.'); return r.json();
  }
  async malList(id) {
    const list = {}; for (let at = 0; at < 20000; at += 1000) { const r = await this.malFetch(id, '/users/@me/animelist?fields=list_status,media_type&nsfw=true&limit=1000&offset=' + at); for (const x of r.data) { const l = x.list_status; list[x.node.id] = { title: x.node.title, movie: x.node.media_type === 'movie', eps: l.num_episodes_watched, score: l.score, status: l.status }; } if (!(r.paging && r.paging.next)) break; }
    return { list };
  }
  async malUpdate(id, b) { for (const x of b.items.slice(0, 40)) { await this.malFetch(id, '/anime/' + Number(x.id) + '/my_list_status', { method: 'PATCH', body: new URLSearchParams({ status: x.status, score: String(x.score), num_watched_episodes: String(x.eps) }) }); await nap(250); } return { ok: true }; }
}

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { headers: { ...HEAD, 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Content-Type' } });
    if (new URL(req.url).pathname !== '/') return new Response('Not found', { status: 404 });
    return env.HOUSE.get(env.HOUSE.idFromName('reelmark')).fetch(req);
  },
};
