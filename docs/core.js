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

if (typeof module !== 'undefined') module.exports = { sawOn, fillGaps, undoGaps, markReported, lastWatched, makeSimklCSV, sharedProfile, PROFILE, STATUS, epName, putBack, joinMarks, allMarks, dueEps, airedEps, activeRewatch, currentSeen, minutesOf, bareTitle, reportedEp, sharedList, shortImg, fullImg, CATALOGUE, epLabel, schedule, progress, newState, nextEp, upcomingEp, progress, mark, unmark, startRewatch, events, stats, mergeStates, schedule, makeICS, makeListCSV, makeHistoryCSV, makeRSS, shareProfile, compareWith, rankRecs, malPlan, malApply, readScrobble, findItem, applyScrobble, matchesRules, listItems, sortItems, animeSeasons, plainTitle, epKey, epTime, isMovie, titleOf, localDay, touch, seedsOf, isCaughtUp, streaks, DAY };
