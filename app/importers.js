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
function readJSON(text, name) {
  const j = JSON.parse(text);
  if (j.v === 1 && j.items && j.settings) return { from: 'Reelmark', state: j };
  const ids = x => ({ imdb: x.imdb || '', tvdb: n0(x.tvdb), tmdb: n0(x.tmdb), mal: n0(x.mal) }), out = [];
  const seasons = (base, list) => (list || []).forEach(s => (s.episodes || []).forEach(e => out.push({ ...base, s: s.number, e: e.number, at: parseWhen(e.watched_at || e.last_watched_at) })));
  if (!Array.isArray(j) && (j.shows || j.movies || j.anime)) { // Simkl backup
    for (const [part, type] of [['shows', 'show'], ['anime', 'anime'], ['movies', 'movie']]) (j[part] || []).forEach(x => {
      const o = x.show || x.movie || x.anime || x, film = type === 'movie' || x.anime_type === 'movie', l = { watching: 'watching', plantowatch: 'plan', hold: 'hold', completed: 'done', dropped: 'dropped', notinteresting: 'dropped' }[x.status] || '';
      const b = { type: film ? 'movie' : type, title: o.title, year: o.year, ids: ids(o.ids || {}) }, last = parseWhen(x.last_watched_at), count = n0(x.watched_episodes_count), total = n0(x.total_episodes_count);
      if (type === 'anime' && !film) { // Simkl lists every anime season as a title of its own; runImport puts them back together.
        const z = seasonOf(o.title), pt = String(o.title).match(/\b(?:part|cour)\s*(\d)\b|\b(\d)(?:st|nd|rd|th)\s+(?:part|cour)\b/i);
        b.title = z.base; b.part = { name: o.title, hint: z.season, year: n0(o.year), total, map: (x.mapped_tvdb_seasons || []).map(Number), half: pt ? +(pt[1] || pt[2]) : 1, extra: /ova|special|music/i.test(x.anime_type || '') };
      }
      out.push({ ...b, list: l, rating: n0(x.user_rating), at: film && l === 'done' ? last : 0, count: film ? 0 : count, last, whole: !film && l === 'done' && (!count || count >= total - n0(x.not_aired_episodes_count)), listed: count > 0 && (x.seasons || []).reduce((n, s) => n + (s.episodes || []).length, 0) >= count, memo: x.memo && x.memo.text });
      if (!film) (x.seasons || []).forEach(s => (s.episodes || []).forEach(e => out.push({ ...b, s: s.number, e: e.number, tv: e.tvdb, at: parseWhen(e.watched_at) })));
    });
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

/* The episodes one Simkl anime entry stands for, in order, or null when that cannot be told safely. */
function animeSpan(it, p, alone) {
  const nums = [...new Set(it.eps.map(e => e.s))], of = n => it.eps.filter(e => e.s === n), yr = e => e.at ? new Date(e.at).getUTCFullYear() : 0; let l = [];
  const mapped = p.map.filter(n => nums.includes(n));
  if (mapped.length) l = it.eps.filter(e => mapped.includes(e.s));
  else if (p.hint > 1) l = of(p.hint);
  else if (alone && p.total > of(nums[0]).length && p.year <= yr(it.eps[0] || {})) return it.eps; // one long run, numbered straight through
  else if (p.year && it.eps[0] && p.year > yr(it.eps[0])) {
    const c = nums.filter(n => yr(of(n)[0]) === p.year), fit = c.filter(n => of(n).length === p.total); l = c.length === 1 ? of(c[0]) : fit.length === 1 ? of(fit[0]) : [];
  } else l = of(nums[0]);
  if (!l.length) return null;
  if (p.total && p.total < l.length) {
    const from = p.half > 1 ? l.length - p.total : p.year > yr(l[0]) ? l.findIndex(e => yr(e) >= p.year) : 0;
    if (from < 0) return null; l = l.slice(from, from + p.total);
  }
  return l;
}

/* Finds each title once, then writes its watches. tell(done, total, title) reports progress. */
async function runImport(state, recs, api, tell) {
  const groups = new Map(), res = { titles: 0, watches: 0, missed: [], failed: [] }, now = Date.now();
  recs.forEach(r => { const k = r.part && r.part.extra ? 'x|' + plainTitle(r.part.name) : r.part && r.ids.tvdb ? 't|' + r.ids.tvdb : (r.type === 'movie' ? 'm' : 's') + '|' + plainTitle(r.title) + (r.type === 'movie' ? '|' + (r.year || '') : ''); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r); });
  // A film listed without a year in one file and with it in another is one film.
  let i = 0;
  for (const list of groups.values()) {
    let r = list[0]; const film = r.type === 'movie', extra = r.part && r.part.extra; tell(i++, groups.size, r.title);
    if (r.part) r = extra ? { ...r, title: r.part.name, ids: {} } : list.reduce((a, b) => (b.year || 9999) < (a.year || 9999) ? b : a);
    const q = { type: film ? 'movie' : 'episode', title: r.title, year: r.year, ids: extra ? {} : (list.find(x => x.ids && (x.ids.imdb || x.ids.tvdb || x.ids.tmdb)) || r).ids };
    let it = findItem(state, q);
    try {
      if (!it) {
        let hit = null;
        if (film && q.ids && q.ids.tmdb) hit = { id: 'mv' + q.ids.tmdb };
        else if (q.ids && q.ids.imdb) hit = await api.fromUrl(q.ids.imdb);
        if (hit && (hit.kind || 'movie') === 'movie' !== film) hit = null;
        if (!hit && !film && q.ids && q.ids.tvdb) hit = await api.fromUrl('https://thetvdb.com/?id=' + q.ids.tvdb);
        if (!hit) {
          const found = (await api.search(r.title, film ? 'movie' : '')).filter(x => isMovie(x) === film);
          hit = found.find(x => plainTitle(x.title) === plainTitle(r.title) && (!r.year || Math.abs(x.year - r.year) <= 1 || (r.part && !extra && x.year < r.year)));
          if (!hit && r.part && !extra && r.ids.mal) { const m = await api.fromUrl('https://myanimelist.net/anime/' + r.ids.mal); if (m && !isMovie(m) && (!r.year || m.year <= r.year + 1)) hit = m; }
          if (!hit && !extra) hit = found.find(x => r.year && x.year === r.year) || (r.year ? null : found[0]);
        }
        if (!hit) { res.missed.push(r.part ? r.part.name : r.title); continue; }
        it = await api.get(hit.id); const old = state.items[it.id]; if (old) it = old; else { it.added = now; it.seen = {}; }
      }
    } catch (e) { if (e.needKey) { res.needKey = true; res.missed.push(r.title); } else res.failed.push(r.title); continue; }
    state.items[it.id] = it; delete state.deleted[it.id]; it.seen = it.seen || {}; res.titles++;
    const put = (k, t) => { if (!(k in it.seen)) { it.seen[k] = t || 0; res.watches++; } else if (!it.seen[k] && t) it.seen[k] = t; };
    let want = ''; const spans = new Map(), alone = new Set(list.filter(x => x.part).map(x => x.part.name)).size === 1;
    const span = x => { if (!spans.has(x.part.name)) { const l = extra ? it.eps : animeSpan(it, x.part, alone); spans.set(x.part.name, l); if (!l && (x.count || x.e != null || x.list === 'done')) res.missed.push(x.part.name + ': season not certain'); } return spans.get(x.part.name); };
    const lists = new Set(list.filter(x => x.e == null && x.list).map(x => x.list));
    for (const x of list) {
      if (x.rating) it.rating = Math.max(1, Math.min(10, x.rating)); if (x.fav) it.fav = true; if (x.memo) it.memo = x.memo; if (x.list) want = x.list;
      if (x.ids && x.ids.mal && !x.part) (it.mal = it.mal || {})[x.season || 1] = x.ids.mal;
      if (film) { if (x.list === 'done' || (x.at && x.list !== 'plan')) { if (x.rewatch && 'm' in it.seen && x.at && it.seen.m !== x.at) (it.rewatches = it.rewatches || []).push({ start: x.at, end: x.at, seen: { m: x.at } }); else put('m', x.at); } continue; }
      if (x.part) {
        const l = span(x); if (!l) continue; const s = l[0] && l[0].s; if (x.ids.mal && s && !extra) { it.mal = it.mal || {}; if (!it.mal[s]) it.mal[s] = x.ids.mal; }
        if (x.e != null) { const t = !extra && x.tv && it.eps.find(e => e.s === x.tv.season && e.n === x.tv.episode), e = t || l[x.e - 1]; if (e) put(epKey(e), x.at); }
        else { const aired = l.filter(e => epTime(e) <= now), got = x.whole ? aired : x.listed ? [] : aired.slice(0, x.count); got.forEach((e, n) => put(epKey(e), n === got.length - 1 && !x.listed ? x.last : 0)); }
        continue;
      }
      if (x.epName) { const e = it.eps.find(e => plainTitle(e.name) === plainTitle(x.epName)) || it.eps.find(e => e.s === x.s && +((x.epName.match(/^(?:episode|chapter)\s+(\d+)$/i) || [])[1]) === e.n); if (e) put(epKey(e), x.at); else res.missed.push(r.title + ': ' + x.epName); }
      else if (x.e != null) { if (it.eps.some(e => e.s === x.s && e.n === x.e)) put(x.s + 'x' + x.e, x.at); }
      else if (x.whole) { const l = airedEps(it, now); l.forEach((e, n) => put(epKey(e), n === l.length - 1 && !x.listed ? x.last : 0)); }
      else if (x.listed) continue;
      else if (x.count) { const from = it.eps.filter(e => !x.season || x.season === 1 && x.count > it.eps.filter(e => e.s === 1).length ? true : e.s === x.season); from.slice(0, x.count).forEach(e => put(epKey(e), x.at)); }
      else if (x.list === 'done') airedEps(it, now).forEach(e => put(epKey(e), 0));
    }
    if (lists.size > 1 && !film) want = ['watching', 'hold', 'done', 'plan', 'dropped'].find(l => lists.has(l));
    const any = Object.keys(it.seen).length;
    it.list = film ? (any ? 'done' : want || 'plan') : ['hold', 'dropped'].includes(want) ? want : any ? (isCaughtUp(it, now) && (it.ended || want === 'done') ? 'done' : 'watching') : want === 'done' ? 'done' : want || 'plan';
    touch(it, now);
  }
  tell(groups.size, groups.size, ''); return res;
}
if (typeof module !== 'undefined') module.exports = { parseCSV, readCSV, readJSON, readXML, runImport, unzip, parseWhen };
