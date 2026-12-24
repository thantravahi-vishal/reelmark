/* Reads history files from other services into one plain shape:
   {type:'movie'|'show'|'anime', title, year, ids, s, e, epName, count, at, rating, list, fav, rewatch} */
function parseCSV(t) {
  t = t.replace(/^\ufeff/, ''); const rows = []; let row = [], cell = '', q = false;
  const head = t.slice(0, t.indexOf('\n') + 1 || undefined), sep = [',', ';', '\t'].sort((a, b) => head.split(b).length - head.split(a).length)[0];
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++; } else q = false; } else cell += c; }
    else if (c === '"') q = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = ''; }
    else cell += c;
  }
  if (cell || row.length) { row.push(cell.replace(/\r$/, '')); rows.push(row); }
  const h = (rows.shift() || []).map(x => x.trim().toLowerCase());
  return { h, rows: rows.filter(r => r.some(Boolean)).map(r => Object.fromEntries(h.map((k, i) => [k, (r[i] || '').trim()]))) };
}
function parseWhen(s, dayFirst) {
  if (!s) return 0; if (/^\d{10}$/.test(s)) return s * 1000; if (/^\d{13}$/.test(s)) return +s;
  let m = String(s).match(/^(\d{1,2})[\/.](\d{1,2})[\/.](\d{2,4})$/);
  if (m) { let [, a, b, y] = m.map(Number); if (y < 100) y += 2000; if (dayFirst || a > 12) [a, b] = [b, a]; return new Date(y, a - 1, b, 12).getTime(); }
  if (/^\d{4}-\d\d-\d\d$/.test(s)) s += 'T12:00:00';
  if (/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(s)) s = s.replace(' ', 'T') + 'Z';
  m = Date.parse(s); return isNaN(m) ? 0 : m;
}
const LIST_WORDS = [[/plan|watchlist|to.?watch|want/i, 'plan'], [/complet|watched|finished|^2$/i, 'done'], [/hold|pause/i, 'hold'], [/drop|not.?interest|abandon/i, 'dropped'], [/watching|current/i, 'watching']];
const listWord = s => { const x = LIST_WORDS.find(([r]) => s && r.test(s)); return x ? x[1] : ''; };
const n0 = v => { const x = parseFloat(v); return isNaN(x) ? 0 : x; };

function readCSV(text, name) {
  const { h, rows } = parseCSV(text), has = k => h.includes(k), file = name.toLowerCase();
  if (has('letterboxd uri')) return { from: 'Letterboxd', recs: rows.map(r => ({ type: 'movie', title: r.name, year: n0(r.year), at: /watchlist/.test(file) ? 0 : parseWhen(r['watched date'] || (/ratings/.test(file) ? '' : r.date)), rating: Math.round(n0(r.rating) * 2), list: /watchlist/.test(file) ? 'plan' : 'done', rewatch: /yes/i.test(r.rewatch || ''), fav: /likes/.test(file) })) };
  if (has('const')) return { from: 'IMDb', recs: rows.filter(r => !/episode|game/i.test(r['title type'])).map(r => { const rating = n0(r['your rating']); return { type: /series/i.test(r['title type']) ? 'show' : 'movie', title: r.title, year: n0(r.year), ids: { imdb: r.const }, rating, at: rating && !/series/i.test(r['title type']) ? parseWhen(r['date rated']) : 0, list: rating ? 'done' : 'plan' }; }) };
  if (h.length === 2 && has('title') && has('date')) {
    const dayFirst = rows.some(r => n0(r.date.split(/[\/.]/)[0]) > 12);
    return { from: 'Netflix', recs: rows.map(r => {
      const p = r.title.split(/: /), i = p.findIndex(x => /^(season|series|part|volume|chapter|book|limited series|staffel|temporada|saison)\b/i.test(x)), at = parseWhen(r.date, dayFirst);
      return i > 0 && p.length > i + 1 ? { type: 'show', title: p.slice(0, i).join(': '), s: n0((p[i].match(/\d+/) || [1])[0]), epName: p.slice(i + 1).join(': '), at } : { type: 'movie', title: r.title, at, list: 'done' };
    }) };
  }
  // Everything else, TV Time included: find columns by their usual names.
  const col = (...names) => h.find(k => names.includes(k)) || h.find(k => names.some(n => n.length > 5 && k.includes(n)));
  const show = col('tv_show_name', 'series_name', 'show_name', 'show title', 'show', 'series'), film = col('movie_name', 'movie title', 'movie'), title = col('title', 'name', 'primary title');
  const s = col('season_number', 'episode_season_number', 'season'), e = col('episode_number', 'episode'), at = col('watched_at', 'watched at', 'watched date', 'date watched', 'last watched', 'created_at', 'date'), yr = col('year', 'release year');
  const rt = col('rating', 'your rating', 'score', 'my rating'), st = col('list', 'status', 'watchlist'), ty = col('type', 'title type', 'media type'), im = col('imdb', 'imdb_id', 'imdb id'), tv = col('tvdb', 'tvdb_id', 'tvdb id'), tm = col('tmdb', 'tmdb_id', 'tmdb id'), cnt = col('episodes watched', 'watched episodes'), rw = col('rewatch'), fv = col('favourite', 'favorite'), en = col('episode name', 'episode title');
  if (!show && !film && !title) throw new Error('No title column was found in ' + name + '.');
  const five = rt && rows.length && Math.max(...rows.map(r => n0(r[rt]))) <= 5 && rows.some(r => /\.5/.test(r[rt]));
  return { from: /tracking-prod|followed_tv|seen_ep|tv.?time/.test(file) ? 'TV Time' : 'CSV', recs: rows.map(r => {
    const isShow = !!(show && r[show]) || (e && r[e]) || /show|series|tv|anime|episode/i.test(ty ? r[ty] : ''), t = (show && r[show]) || (film && r[film]) || (title && r[title]); if (!t) return null;
    return { type: /anime/i.test(ty ? r[ty] : '') ? 'anime' : isShow ? 'show' : 'movie', title: t, year: yr ? n0(r[yr]) : 0, ids: { imdb: im && r[im] || '', tvdb: tv ? n0(r[tv]) : 0, tmdb: tm ? n0(r[tm]) : 0 }, s: e && r[e] ? (s ? n0(r[s]) : 1) : undefined, e: e && r[e] ? n0(r[e]) : undefined, epName: en && !r[e] ? r[en] : undefined,
      at: at ? parseWhen(r[at]) : 0, rating: rt ? Math.round(n0(r[rt]) * (five ? 2 : 1)) : 0, count: cnt ? n0(r[cnt]) : 0, list: listWord(st && r[st]) || (/followed/.test(file) ? 'watching' : isShow ? '' : 'done'), rewatch: rw ? /^(yes|true|1)$/i.test(r[rw]) : false, fav: fv ? /^(yes|true|1)$/i.test(r[fv]) : false };
  }).filter(Boolean) };
}
/* One title of a Simkl backup. Every anime season is a title of its own there; runImport puts them back together. */
function simklEntry(x, type, out) {
  const o = x.show || x.movie || x.anime || x, d = o.ids || {}, film = type === 'movie' || x.anime_type === 'movie' || (!!d.tmdbm && !/^(tv|ona)$/.test(x.anime_type || '') && n0(x.total_episodes_count) < 2), list = { watching: 'watching', plantowatch: 'plan', hold: 'hold', completed: 'done', dropped: 'dropped', notinteresting: 'dropped' }[x.status] || '';
  const count = n0(x.watched_episodes_count), total = n0(x.total_episodes_count), last = parseWhen(x.last_watched_at), eps = [].concat(...(x.seasons || []).map(s => (s.episodes || []).map(e => ({ ...e, s: s.number }))));
  const b = { simkl: n0(d.simkl) || 1, type: film ? 'movie' : type, title: o.title, year: n0(o.year), ids: { imdb: d.imdb || '', tvdb: film ? 0 : n0(d.tvdb), tmdb: n0((film && d.tmdbm) || (type === 'anime' && !film ? 0 : d.tmdb)), mal: n0(d.mal) } };
  if (type === 'anime') {
    const z = seasonOf(o.title), pt = String(o.title).match(/\b(?:part|cour)\s*(\d)\b|\b(\d)(?:st|nd|rd|th)\s+(?:part|cour)\b/i);
    b.part = { name: o.title, simkl: n0(d.simkl), anidb: n0(d.anidb), hint: z.season, year: n0(o.year), total: Math.max(total, count), out: Math.max(count, total - n0(x.not_aired_episodes_count)), map: (x.mapped_tvdb_seasons || []).map(Number), half: pt ? +(pt[1] || pt[2]) : 1, extra: /ova|special|music/i.test(x.anime_type || '') };
    if (!film) b.title = z.base;
  }
  if (type === 'show') b.keep = { name: o.title, simkl: n0(d.simkl), kind: 'tv', year: n0(o.year), out: Math.max(count, total - n0(x.not_aired_episodes_count)), saw: eps.map(e => [e.s, e.number]) };
  const saw = list === 'done' || (film && count > 0);
  out.push({ ...b, list: film && saw ? 'done' : list, rating: n0(x.user_rating), at: film && saw ? last : 0, count: film ? 0 : count, last, whole: !film && list === 'done' && (!count || count >= total - n0(x.not_aired_episodes_count)), listed: count > 0 && eps.length >= count, memo: x.memo && x.memo.text });
  if (!film) eps.forEach(e => out.push({ ...b, s: e.s, e: e.number, tv: e.tvdb, at: parseWhen(e.watched_at) }));
}
function readJSON(text, name) {
  const j = JSON.parse(text);
  if (j.v === 1 && j.items && j.settings) return { from: 'Reelmark', state: j };
  const ids = x => ({ imdb: x.imdb || '', tvdb: n0(x.tvdb), tmdb: n0(x.tmdb), mal: n0(x.mal) }), out = [];
  const seasons = (base, list) => (list || []).forEach(s => (s.episodes || []).forEach(e => out.push({ ...base, s: s.number, e: e.number, at: parseWhen(e.watched_at || e.last_watched_at) })));
  if ((j.crunchyroll || j.reelmark) && Array.isArray(j.items)) return { from: j.from || 'Crunchyroll', recs: j.items.filter(x => Array.isArray(x) && x[0]).map(x => x[1] ? { type: /netflix|prime/i.test(j.from) ? 'show' : 'anime', cr: true, title: String(x[0]), ids: {}, s: +x[1], e: +x[2], name: String(x[3] || ''), at: +x[4] || 0 } : { type: 'movie', cr: true, title: String(x[0]), ids: {}, list: 'done', at: +x[4] || 0 }) };
  if (!Array.isArray(j) && (j.shows || j.movies || j.anime)) { // Simkl backup
    for (const [part, type] of [['shows', 'show'], ['anime', 'anime'], ['movies', 'movie']]) (j[part] || []).forEach(x => simklEntry(x, type, out));
    return { from: 'Simkl', recs: out };
  }
  if (Array.isArray(j.items) && j.media_type && j.name) { // one of your own lists in a Simkl backup
    const type = /anime/.test(j.media_type) ? 'anime' : /movie/.test(j.media_type) ? 'movie' : 'show', fav = j.type === 'favorite';
    j.items.forEach(x => { const l = []; simklEntry({ show: x, anime_type: x.anime_type }, type, l); l.forEach(b => out.push({ ...b, whole: false, fav, inList: fav ? '' : j.name, note: (j.description && j.description.short) || '' })); });
    return { from: 'Simkl', recs: out };
  }
  if (Array.isArray(j)) { // Trakt
    const f = name.toLowerCase();
    j.forEach(x => {
      const o = x.show || x.movie; if (!o) return;
      const b = { type: x.show ? 'show' : 'movie', title: o.title, year: o.year, ids: ids(o.ids || {}) };
      if (x.rating) { if (!x.episode && !x.season) out.push({ ...b, rating: x.rating }); }
      else if (x.seasons) seasons(b, x.seasons);
      else if (x.episode && (x.watched_at || x.last_watched_at)) out.push({ ...b, s: x.episode.season, e: x.episode.number, at: parseWhen(x.watched_at || x.last_watched_at) });
      else if (/watchlist/.test(f) || x.listed_at) { if (!x.episode) out.push({ ...b, list: 'plan' }); }
      else if (x.movie) out.push({ ...b, list: 'done', at: parseWhen(x.watched_at || x.last_watched_at) });
    });
    return { from: 'Trakt', recs: out };
  }
  throw new Error(name + ' is not a backup this app knows.');
}
function readXML(text) { // MyAnimeList; AniList and Kitsu export tools write the same format
  const tag = (b, t) => { const m = b.match(new RegExp('<' + t + '>(?:<!\\[CDATA\\[)?([\\s\\S]*?)(?:\\]\\]>)?</' + t + '>')); return m ? m[1].trim() : ''; };
  const blocks = text.match(/<anime>[\s\S]*?<\/anime>/g); if (!blocks) throw new Error('No anime was found in that file.');
  return { from: 'MyAnimeList', recs: blocks.map(b => { const z = seasonOf(tag(b, 'series_title')), d = tag(b, 'my_finish_date'); return { type: tag(b, 'series_type') === 'Movie' ? 'movie' : 'anime', title: z.base, season: z.season, ids: { mal: n0(tag(b, 'series_animedb_id')) }, count: n0(tag(b, 'my_watched_episodes')), rating: n0(tag(b, 'my_score')), list: listWord(tag(b, 'my_status')), at: d.startsWith('0000') ? 0 : parseWhen(d) }; }) };
}
async function inflate(bytes, how) { return new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream(how))).arrayBuffer()); }
async function unzip(buf) {
  const v = new DataView(buf), u8 = new Uint8Array(buf), out = []; let p = buf.byteLength - 22;
  while (p >= 0 && v.getUint32(p, true) !== 0x06054b50) p--;
  if (p < 0) throw new Error('That zip file could not be read.');
  let c = v.getUint32(p + 16, true);
  for (let i = v.getUint16(p + 10, true); i--;) {
    const how = v.getUint16(c + 10, true), size = v.getUint32(c + 20, true), nl = v.getUint16(c + 28, true), at = v.getUint32(c + 42, true), name = new TextDecoder().decode(u8.subarray(c + 46, c + 46 + nl));
    c += 46 + nl + v.getUint16(c + 30, true) + v.getUint16(c + 32, true);
    if (!/\.(csv|json|xml)$/i.test(name) || /__MACOSX/.test(name)) continue;
    const start = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true), raw = u8.subarray(start, start + size);
    out.push([name.split('/').pop(), new TextDecoder().decode(how === 8 ? await inflate(raw, 'deflate-raw') : raw)]);
  }
  return out;
}
async function readFile(file) {
  const n = file.name, buf = await file.arrayBuffer(); let parts;
  if (/\.zip$/i.test(n)) parts = await unzip(buf);
  else if (/\.gz$/i.test(n)) parts = [[n.replace(/\.gz$/i, ''), new TextDecoder().decode(await inflate(buf, 'gzip'))]];
  else parts = [[n, new TextDecoder().decode(buf)]];
  const many = parts.length > 1, out = { from: '', recs: [], state: null };
  if (many) { // An archive repeats the same watches in several files; keep the most detailed one.
    const names = parts.map(p => p[0].toLowerCase());
    if (names.includes('diary.csv')) parts = parts.filter(p => /^(diary|watched|ratings|watchlist)\.csv$/i.test(p[0]));
    if (names.some(x => /tracking-prod-records/.test(x))) parts = parts.filter(p => /tracking-prod-records|followed_tv_show/i.test(p[0]));
    if (names.some(x => /watched-shows/.test(x))) parts = parts.filter(p => !/history/i.test(p[0]));
  }
  for (const [name, text] of parts) {
    try {
      const t = text.trim(); if (!t) continue;
      const r = /^[\[{]/.test(t) ? readJSON(t, name) : t.startsWith('<') ? readXML(t) : readCSV(text, name);
      out.from = out.from || r.from; if (r.state) out.state = r.state; else for (const x of r.recs) out.recs.push(x);
    } catch (e) { if (!many) throw e; }
  }
  if (!out.recs.length && !out.state) throw new Error('Nothing to import was found in ' + n + '.');
  return out;
}

/* Reads the public Anime-Lists file: which TheTVDB show, season and episode each AniDB entry is. */
function animeLink(xml, anidb) {
  const at = anidb && xml ? xml.indexOf('<anime anidbid="' + anidb + '"') : -1; if (at < 0) return null;
  const close = xml.indexOf('</anime>', at), b = xml.slice(at, close < 0 ? undefined : close), at1 = (t, k) => (t.match(new RegExp('\\b' + k + '="([^"]*)"')) || [])[1] || '', head = b.slice(0, b.indexOf('>')), tvdb = n0(at1(head, 'tvdbid')); if (!tvdb) return null;
  const def = at1(head, 'defaulttvdbseason'), off = n0(at1(head, 'episodeoffset')), rules = (b.match(/<mapping [^>]*?(?:\/>|>[^<]*)/g) || []).filter(m => at1(m, 'anidbseason') === '1' && at1(m, 'tvdbseason'));
  const pair = {}, runs = [];
  rules.forEach(m => { const s = n0(at1(m, 'tvdbseason')), text = m.split('>')[1] || ''; (text.match(/\d+-\d+/g) || []).forEach(p => { const [a, e] = p.split('-').map(Number); if (e) pair[a] = [s, e]; }); if (at1(m, 'start')) runs.push({ s, from: n0(at1(m, 'start')), to: n0(at1(m, 'end')) || 1e6, off: n0(at1(m, 'offset')) }); });
  const place = n => { if (pair[n]) return pair[n]; const r = runs.find(r => n >= r.from && n <= r.to); return r ? [r.s, n + r.off] : def === 'a' ? null : [n0(def), n + off]; };
  return { tvdb, long: def === 'a', off, special: def === '0', place };
}
// The name the show had in its first season, which finds it when a later season has a name of its own.
function firstName(xml, tvdb) { const m = xml && xml.match(new RegExp('<anime [^>]*tvdbid="' + tvdb + '" defaulttvdbseason="(?:1|a)" episodeoffset="0?"[^>]*>\\s*<name>([^<]*)')); return m ? m[1].replace(/&amp;/g, '&').replace(/&#39;|&apos;/g, "'").replace(/\s*\(\d{4}\)$/, '') : ''; }

/* The episodes one Simkl anime entry stands for, in its own order, or null when that cannot be told safely. */
function animeSpan(it, p, alone, start) {
  const nums = [...new Set(it.eps.map(e => e.s))], of = n => it.eps.filter(e => e.s === n), yr = e => e && e.at ? new Date(e.at).getUTCFullYear() : 0; let l = [], near = null;
  if (!nums.length) return null;
  const fits = (e, by) => e && (!p.year || !yr(e) || Math.abs(yr(e) - p.year) <= by);
  if (p.link) {
    const n = Math.max(p.total, 1), run = from => { const c = it.eps.slice(from, from + n); return c.length >= p.out * 0.9 ? c : []; }; // TVmaze and TheTVDB can split the same run into different seasons
    const direct = Array.from({ length: n }, (_, i) => { const t = p.link.place(i + 1); return t && it.eps.find(e => e.s === t[0] && e.n === t[1]); }), whole = direct.filter(Boolean).length >= Math.min(n, p.out || n) * 0.9;
    for (const c of [p.link.long ? run(p.link.off) : [], start === undefined ? [] : run(start), whole ? direct : []]) { if (fits(c[0], 0)) return c; if (!near && fits(c[0], 1)) near = c; }
  }
  const mapped = p.map.filter(n => nums.includes(n));
  if (mapped.length) l = it.eps.filter(e => mapped.includes(e.s));
  else if (p.hint > 1) l = fits(of(p.hint)[0], 1) || p.half > 1 ? of(p.hint) : [];
  else if (alone && p.total > of(nums[0]).length && p.year <= yr(it.eps[0])) return it.eps; // one long run, numbered straight through
  else if (p.year && p.year > yr(it.eps[0])) {
    const c = nums.filter(n => yr(of(n)[0]) === p.year), fit = c.filter(n => of(n).length === p.total); l = c.length === 1 ? of(c[0]) : fit.length === 1 ? of(fit[0]) : [];
  } else l = of(nums[0]);
  if (!l.length) return near;
  if (p.total && p.total < l.length) {
    const from = p.half > 1 ? l.length - p.total : p.year > yr(l[0]) ? l.findIndex(e => yr(e) >= p.year) : 0;
    if (from < 0) return near; l = l.slice(from, from + p.total);
  }
  return l;
}
/* A title no catalogue has, or that cannot be placed inside one, is kept under its own name so nothing you watched is lost.
   Its far-off "fetched" keeps the background check from looking it up. */
function ownTitle(p, now) {
  const y = p.year && p.year <= new Date(now).getFullYear() ? p.year : 0, n = p.out && !y ? new Date(now).getFullYear() - 1 : y;
  const at = n + '-01-01', eps = n ? Array.from({ length: p.out }, (_, i) => ({ s: 1, n: i + 1, name: '', at, rt: 0 })) : [];
  if (n) (p.saw || []).forEach(([s, e]) => { if (s > 1 && !eps.some(x => x.s === s && x.n === e)) { eps.push({ s, n: e, name: '', at, rt: 0 }); const i = eps.findIndex(x => x.s === 1 && x.n === eps.filter(x => x.s === 1).length); if (i >= 0 && eps.length > p.out) eps.splice(i, 1); } });
  eps.sort((a, b) => a.s - b.s || a.n - b.n);
  return { id: 'ow' + p.simkl, own: true, kind: p.kind || 'anime', title: p.name, year: p.year, premiered: '', genres: [], runtime: 0, img: '', summary: '', siteRating: 0, ended: true, ids: {}, fetched: 4e12, seen: {}, added: now, eps };
}

/* Finds each title once, then writes its watches. tell(done, total, title) reports progress. */
async function runImport(state, recs, api, tell) {
  const groups = new Map(), res = { titles: 0, watches: 0, missed: [], failed: [], own: [] }, now = Date.now(), touched = {};
  if (recs.some(r => r.part && r.part.anidb)) {
    tell(0, 0, 'Reading which season each anime entry is'); let xml = ''; try { xml = await api.animeMap() || ''; } catch (e) { res.noMap = true; }
    const links = new Map();
    recs.forEach(r => { if (!r.part || r.type === 'movie') return; const k = r.part.simkl + '|' + r.part.anidb; if (!links.has(k)) links.set(k, animeLink(xml, r.part.anidb)); const l = r.part.link = links.get(k); if (!l) return; r.part.extra = l.special; r.ids = { ...r.ids, tvdb: l.tvdb }; });
    recs.forEach(r => { if (r.part && r.part.link && !r.part.extra) { const k = 'n' + r.ids.tvdb; if (!links.has(k)) links.set(k, firstName(xml, r.ids.tvdb)); r.part.first = links.get(k); } });
  }
  recs.forEach(r => { const k = r.part && r.part.extra && r.type !== 'movie' ? 'x|' + r.part.simkl : r.part && r.ids.tvdb ? 't|' + r.ids.tvdb : (r.type === 'movie' ? 'm' : 's') + '|' + plainTitle(r.title) + (r.type === 'movie' ? '|' + (r.year || '') : ''); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); });
  const put = (it, k, t) => { if (!(k in it.seen)) { it.seen[k] = t || 0; res.watches++; } else if (!it.seen[k] && t) it.seen[k] = t; };
  const facts = (it, x) => {
    if (x.rating) it.rating = Math.max(1, Math.min(10, x.rating)); if (x.fav) it.fav = true; if (x.memo) it.memo = String(x.memo).slice(0, 140);
    if (x.inList) { let l = Object.values(state.lists).find(l => !l.auto && l.name === x.inList); if (!l) { l = { id: 'l' + now.toString(36) + Object.keys(state.lists).length, name: x.inList, note: x.note, items: [], refs: {} }; state.lists[l.id] = l; } if (!l.items.includes(it.id)) l.items.push(it.id); l.updated = now; }
  };
  const same = (a, b) => plainTitle(a) === plainTitle(b);
  async function find(r, film, list) {
    const ids = r.ids || {}, p = r.part, right = x => x && isMovie(x) === film; let hit = null;
    if (film && ids.tmdb) return { id: 'mv' + ids.tmdb };
    if (p && p.extra) return (await api.search(p.name, '')).find(x => right(x) && same(x.title, p.name)) || null;
    if (p && !film && ids.tvdb) hit = await api.fromUrl('https://thetvdb.com/?id=' + ids.tvdb);
    if (!right(hit) && ids.imdb && !(p && !film && p.year !== r.year)) hit = await api.fromUrl(ids.imdb);
    if (!right(hit) && !film && !p && ids.tvdb) hit = await api.fromUrl('https://thetvdb.com/?id=' + ids.tvdb);
    if (right(hit)) return hit;
    const found = (await api.search(r.title, film ? 'movie' : '')).filter(right);
    hit = found.find(x => same(x.title, r.title) && (!r.year || Math.abs(x.year - r.year) <= 1 || (p && !film && x.year < r.year)));
    if (r.cr) { // These histories give no year, so take only a clear match: the same title, or a show that has these episode names.
      if (hit || film) return hit || null; const names = list.filter(x => plainTitle(x.name).length > 5 && !/^(episode|chapter|part) ?\w+$/.test(plainTitle(x.name)));
      if (r.type === 'anime') return found.find(x => x.kind === 'anime') || null;
      for (const f of names.length ? found.slice(0, 3) : []) { const t = await api.get(f.id); if (names.some(x => (t.eps || []).some(e => same(e.name, x.name)))) return f; } return null;
    }
    if (hit || !p) return hit || found.find(x => r.year && x.year === r.year) || (r.year ? null : found[0]);
    if (film) return null;
    if (p.first && !same(p.first, r.title)) { const f = (await api.search(p.first, '')).filter(right); hit = f.find(x => x.kind === 'anime' && (!r.year || x.year <= r.year + 1)); if (hit) return hit; }
    if (ids.mal) { const m = await api.fromUrl('https://myanimelist.net/anime/' + ids.mal); if (right(m) && (m.kind === 'anime' || same(m.title, r.title)) && (!r.year || m.year <= r.year + 1)) return m; }
    return found.find(x => x.kind === 'anime' && r.year && x.year === r.year) || null;
  }
  // Keeps an entry under its own name.
  const keep = l => { const p = l[0].part || l[0].keep, id = 'ow' + p.simkl; let it = state.items[id]; if (!it) { it = state.items[id] = ownTitle(p, now); res.titles++; } delete state.deleted[id]; res.own.push(p.name);
    l.forEach(x => { facts(it, x); if (x.e != null) { const k = x.part ? '1x' + x.e : x.s + 'x' + x.e; if (it.eps.some(e => epKey(e) === k)) put(it, k, x.at); } else { const n = x.whole || x.type === 'movie' && x.list === 'done' ? it.eps.length : x.listed ? 0 : x.count; it.eps.slice(0, n).forEach((e, i) => put(it, epKey(e), i === n - 1 && !x.listed ? x.last : 0)); if (x.list) it.list = x.list; } });
    it.list = it.list || 'plan'; touch(it, now); };
  // Some later seasons are a show of their own on TVmaze. If not, the entry keeps its own name.
  async function alone(l, p) {
    let it = null;
    try { const hit = (await api.search(p.name, '')).find(x => !isMovie(x) && same(x.title, p.name)); if (hit) it = state.items[hit.id] || Object.assign(await api.get(hit.id), { added: now, seen: {} }); } catch (e) { if (!e.notFound) { res.failed.push(p.name); return; } }
    const span = it && animeSpan(it, { ...p, link: null, hint: 1 }, true); if (!span) return keep(l);
    if (!state.items[it.id]) { state.items[it.id] = it; res.titles++; } delete state.deleted[it.id];
    l.forEach(x => { if (x.e != null) { if (span[x.e - 1]) put(it, epKey(span[x.e - 1]), x.at); return; } facts(it, x); (x.whole ? span : x.listed ? [] : span.slice(0, x.count)).filter(e => epTime(e) <= now).forEach(e => put(it, epKey(e), 0)); if (x.list) it.list = x.list; });
    it.list = it.list || 'plan'; touch(it, now);
  }
  // A film listed without a year in one file and with it in another is one film.
  let i = 0;
  for (const list of groups.values()) {
    const r = list[0].part ? list.reduce((a, b) => (b.year || 9999) < (a.year || 9999) ? b : a) : list[0], film = r.type === 'movie', extra = !film && r.part && r.part.extra; tell(i++, groups.size, r.title);
    const q = { type: film ? 'movie' : 'episode', title: extra ? r.part.name : r.title, year: r.year, ids: extra ? {} : film || r.part ? r.ids : (list.find(x => x.ids && (x.ids.imdb || x.ids.tvdb || x.ids.tmdb)) || r).ids };
    let it = findItem(state, q); if (it && it.own) it = null;
    try {
      if (!it) {
        const hit = await find({ ...r, ids: q.ids }, film, list);
        if (hit) { it = await api.get(hit.id); const old = state.items[it.id]; if (old) it = old; else { it.added = now; it.seen = {}; } }
      }
    } catch (e) { if (e.needKey) { res.needKey = true; res.missed.push(r.title); continue; } if (!e.notFound) { res.failed.push(r.title); continue; } it = null; }
    const parts = new Map(); if (r.part) list.forEach(x => { if (!parts.has(x.part.simkl)) parts.set(x.part.simkl, []); parts.get(x.part.simkl).push(x); });
    if (!it) { if (r.part) parts.forEach(keep); else if (r.keep) keep(list); else res.missed.push(r.title); continue; }
    if (!state.items[it.id]) { state.items[it.id] = it; res.titles++; } else if (!touched[it.id]) res.titles++;
    delete state.deleted[it.id]; it.seen = it.seen || {}; const lists = touched[it.id] = touched[it.id] || new Set();
    let want = '';
    if (r.part && !film) {
      // Entries that follow each other without a gap also tell where each one starts.
      const parted = [...parts.values()].map(l => ({ l, p: l.reduce((a, x) => x.part.total > a.total ? x.part : a, l[0].part) })), starts = new Map(); let sum = 0;
      const at1 = p => { const t = p.link && p.link.place(1); return t ? t[0] * 1e5 + t[1] : 0; };
      if (!extra) parted.sort((a, b) => at1(a.p) - at1(b.p)).every((x, n) => { if (!at1(x.p) || x.p.link.long || (!n && at1(x.p) !== 100001)) return false; starts.set(x.p.simkl, sum); sum += x.p.total; return x.p.total > 0; });
      for (const { l, p } of parted) {
        const main = l.filter(x => x.e == null), span = extra ? it.eps : animeSpan(it, p, parts.size === 1, starts.get(p.simkl));
        if (!span) { // a season still to come belongs to the show; one you have started is kept by itself
          if (l.some(x => x.count || x.e != null || x.list === 'done')) { await alone(l, p); continue; } main.forEach(x => { facts(it, x); if (x.list) lists.add(x.list); }); continue;
        }
        const s = (span.find(Boolean) || {}).s; if (l[0].ids.mal && s && !extra) { it.mal = it.mal || {}; if (!it.mal[s]) it.mal[s] = l[0].ids.mal; }
        let lost = 0;
        l.forEach(x => {
          if (x.e != null) { const e = (x.tv && it.eps.find(e => e.s === x.tv.season && e.n === x.tv.episode)) || span[x.e - 1]; if (e) put(it, epKey(e), x.at); else lost++; return; }
          facts(it, x); if (x.list) lists.add(x.list);
          const got = (x.whole ? span : x.listed ? [] : span.slice(0, x.count)).filter(e => e && (epTime(e) <= now)); got.forEach((e, n) => put(it, epKey(e), n === got.length - 1 && !x.listed ? x.last : 0));
        });
        if (lost && !main.some(x => x.whole)) res.missed.push(p.name + ': ' + lost + ' episode' + (lost > 1 ? 's' : ''));
      }
      if (!lists.size) { if (!Object.keys(it.seen).length && !it.list && !list.some(x => x.fav || x.inList)) { delete state.items[it.id]; res.titles--; } if (it.list || !state.items[it.id]) continue; } // everything went elsewhere
      want = ['watching', 'hold', ...(lists.has('plan') ? [] : ['dropped']), 'done', 'plan', 'dropped'].find(l => lists.has(l)) || '';
      if (want === 'done' && lists.has('plan') && !isCaughtUp(it, now)) want = 'watching'; // finished one season and planned the next, which is out
    } else {
      // Simkl and TVmaze can split a show into seasons differently. Watched straight from the start, the count is what matters.
      const seen = list.filter(x => x.simkl && x.e != null).sort((a, b) => a.s - b.s || a.e - b.e), gone = seen.filter(x => !it.eps.some(e => e.s === x.s && e.n === x.e)).length, aired = airedEps(it, now);
      if (gone && seen.length <= aired.length && seen.every((x, n) => n ? (x.s === seen[n - 1].s && x.e === seen[n - 1].e + 1) || (x.s === seen[n - 1].s + 1 && x.e === 1) : x.s === 1 && x.e === 1)) seen.forEach((x, n) => { x.s = aired[n].s; x.e = aired[n].n; });
      for (const x of list) {
      facts(it, x); if (x.list) want = x.list;
      if (x.ids && x.ids.mal && !film) (it.mal = it.mal || {})[x.season || 1] = x.ids.mal;
      if (film) { if (x.list === 'done' || (x.at && x.list !== 'plan')) { if (x.rewatch && 'm' in it.seen && x.at && it.seen.m !== x.at) (it.rewatches = it.rewatches || []).push({ start: x.at, end: x.at, seen: { m: x.at } }); else put(it, 'm', x.at); } continue; }
      if (x.cr && !film) { const e = reportedEp(it, x); if (e) put(it, epKey(e), x.at); else x.lost = true; continue; }
      if (x.epName) { const e = it.eps.find(e => plainTitle(e.name) === plainTitle(x.epName)) || it.eps.find(e => e.s === x.s && +((x.epName.match(/^(?:episode|chapter)\s+(\d+)$/i) || [])[1]) === e.n); if (e) put(it, epKey(e), x.at); else res.missed.push(r.title + ': ' + x.epName); }
      else if (x.e != null) { if (it.eps.some(e => e.s === x.s && e.n === x.e)) put(it, x.s + 'x' + x.e, x.at); else if (x.simkl) x.lost = true; }
      else if (x.whole) { const l = airedEps(it, now); l.forEach((e, n) => put(it, epKey(e), n === l.length - 1 && !x.listed ? x.last : 0)); }
      else if (x.listed) continue;
      else if (x.count) { const from = it.eps.filter(e => !x.season || x.season === 1 && x.count > it.eps.filter(e => e.s === 1).length ? true : e.s === x.season); from.slice(0, x.count).forEach(e => put(it, epKey(e), x.at)); }
      else if (x.list === 'done') airedEps(it, now).forEach(e => put(it, epKey(e), 0));
    } }
    const lost = list.filter(x => x.lost).length; if (lost && !list.some(x => x.whole)) res.missed.push(r.title + ': ' + lost + ' episode' + (lost > 1 ? 's' : ''));
    const any = Object.keys(it.seen).length;
    it.list = r.cr && it.list && (['hold', 'dropped'].includes(it.list) || (it.list === 'done' && isCaughtUp(it, now))) ? it.list : film ? (any ? 'done' : want || it.list || 'plan') : r.simkl ? want || it.list || 'plan' : ['hold', 'dropped'].includes(want) ? want : any ? (isCaughtUp(it, now) && it.ended ? 'done' : 'watching') : want === 'done' ? 'done' : want || 'plan';
    touch(it, now);
  }
  tell(groups.size, groups.size, ''); return res;
}
if (typeof module !== 'undefined') module.exports = { parseCSV, readCSV, readJSON, readXML, runImport, unzip, parseWhen, animeLink, animeSpan, firstName };
