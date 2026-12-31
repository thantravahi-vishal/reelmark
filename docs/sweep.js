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

if (typeof module !== 'undefined') module.exports = { EARLY, earlyTitle, becomes, planSeasons, newsFor, NEWEST, sweep, applySweep, applyFresh, newlyOut, nextOut, showToItem, movieToItem, movieDate, seasonOf, pickAnime, plainText, TV_PATH, MOVIE_ASK, TMDB_GENRES };
