/* Where titles come from. TV and anime: TVmaze (no key). Movies, charts and recommendations: TMDB (free personal key).
   Extra anime names: Jikan. All calls go straight from the phone to these services. */
const RealApi = (() => {
  const TM = 'https://api.tvmaze.com', TD = 'https://api.themoviedb.org/3', JK = 'https://api.jikan.moe/v4', IMG = 'https://image.tmdb.org/t/p/w342';
  const GENRES = { 28: 'Action', 12: 'Adventure', 16: 'Animation', 35: 'Comedy', 80: 'Crime', 99: 'Documentary', 18: 'Drama', 10751: 'Family', 14: 'Fantasy', 36: 'History', 27: 'Horror', 10402: 'Music', 9648: 'Mystery', 10749: 'Romance', 878: 'Science-Fiction', 10770: 'TV Movie', 53: 'Thriller', 10752: 'War', 37: 'Western', 10759: 'Action', 10762: 'Children', 10763: 'News', 10764: 'Reality', 10765: 'Science-Fiction', 10766: 'Soap', 10767: 'Talk', 10768: 'War' };
  const key = () => (typeof local !== 'undefined' && local.tmdb) || '';
  const sleep = ms => new Promise(r => setTimeout(r, ms));

  // One queue per service keeps under its published limit; a 429 waits and tries again.
  const queues = {};
  function paced(name, max, per, job) {
    const q = queues[name] = queues[name] || { t: [], tail: Promise.resolve() };
    const slot = q.tail.then(async () => {
      while ((q.t = q.t.filter(x => Date.now() - x < per)).length >= max) await sleep(per - (Date.now() - q.t[0]) + 20);
      q.t.push(Date.now());
    });
    q.tail = slot;
    return slot.then(job);
  }
  const cache = new Map();
  async function getJSON(name, max, per, url, opt) {
    const hit = cache.get(url); if (hit && Date.now() - hit.t < 36e5) return hit.v;
    for (let n = 0; ; n++) {
      let r;
      try { r = await paced(name, max, per, () => fetch(url, opt)); }
      catch (e) { throw new Error('No connection to ' + name + '. Check your internet and try again.'); }
      if (r.status === 404) return null;
      if ((r.status === 429 || r.status >= 500) && n < 3) { await sleep(2000 * 2 ** n); continue; }
      if (r.status === 401 && name === 'TMDB') throw new Error('TMDB did not accept your key. Check it in You, then Setup.');
      if (!r.ok) throw new Error(name + ' answered with error ' + r.status + '.');
      const v = await r.json(); cache.set(url, { t: Date.now(), v }); return v;
    }
  }
  const tm = p => getJSON('TVmaze', 18, 10000, TM + p);
  const jk = p => getJSON('Jikan', 2, 1500, JK + p);
  function td(p, q) {
    const k = key(); if (!k) throw Object.assign(new Error('Add your free TMDB key first.'), { needKey: true });
    const u = new URLSearchParams(q || {}), bearer = k.length > 40; // the long token goes in a header, the short key in the address
    if (!bearer) u.set('api_key', k);
    return getJSON('TMDB', 30, 1000, TD + p + '?' + u, bearer ? { headers: { Authorization: 'Bearer ' + k } } : undefined);
  }
  const text = h => { const d = new DOMParser().parseFromString(h || '', 'text/html'); return d.body.textContent.trim(); };
  const https = u => u ? String(u).replace(/^http:/, 'https:') : '';

  function fromShow(s) {
    const net = s.network || s.webChannel || {}, anime = (s.genres || []).includes('Anime') || (s.type === 'Animation' && s.language === 'Japanese');
    return { id: 'tv' + s.id, kind: anime ? 'anime' : 'tv', title: s.name, year: s.premiered ? +s.premiered.slice(0, 4) : 0, premiered: s.premiered || '', genres: (s.genres || []).filter(g => g !== 'Anime'),
      network: net.name || '', country: (net.country && net.country.name) || (anime ? 'Japan' : ''), runtime: s.averageRuntime || s.runtime || 0, img: https(s.image && s.image.medium), summary: text(s.summary), siteRating: s.rating && s.rating.average || 0,
      ended: s.status === 'Ended', pop: s.weight || 0, ids: { tvmaze: s.id, imdb: s.externals && s.externals.imdb || '', tvdb: s.externals && s.externals.thetvdb || 0 } };
  }
  const eps = list => (list || []).filter(e => e.number).map(e => ({ s: e.season, n: e.number, name: e.name || '', at: e.airstamp || e.airdate || '', rt: e.runtime || 0 }));
  const fromMovie = m => ({ id: 'mv' + m.id, kind: 'movie', title: m.title, year: m.release_date ? +m.release_date.slice(0, 4) : 0, premiered: m.release_date || '', genres: m.genres ? m.genres.map(g => GENRES[g.id] || g.name) : (m.genre_ids || []).map(g => GENRES[g]).filter(Boolean),
    runtime: m.runtime || 0, img: m.poster_path ? IMG + m.poster_path : '', summary: m.overview || '', siteRating: Math.round((m.vote_average || 0) * 10) / 10, ended: true, ids: { tmdb: m.id, imdb: m.imdb_id || '' }, eps: [] });
  const fromTdTv = t => ({ id: 'x' + t.id, kind: (t.origin_country || []).includes('JP') && (t.genre_ids || []).includes(16) ? 'anime' : 'tv', title: t.name, year: t.first_air_date ? +t.first_air_date.slice(0, 4) : 0,
    genres: (t.genre_ids || []).map(g => GENRES[g]).filter(Boolean), img: t.poster_path ? IMG + t.poster_path : '', summary: t.overview || '', siteRating: Math.round((t.vote_average || 0) * 10) / 10, ids: { tmdb: t.id } });
  const lookup = async (k, v) => { const s = await tm('/lookup/shows?' + k + '=' + encodeURIComponent(v)); return s && fromShow(s); };

  async function get(id) {
    if (id.startsWith('mv')) {
      const m = await td('/movie/' + +id.slice(2), { append_to_response: 'credits' }); if (!m) throw new Error('That movie was not found.');
      const it = fromMovie(m), c = m.credits || {};
      it.directors = (c.crew || []).filter(x => x.job === 'Director').map(x => x.name); it.cast = (c.cast || []).slice(0, 8).map(x => x.name);
      it.country = (m.production_countries || [])[0] ? m.production_countries[0].name : ''; it.network = '';
      if (m.original_language === 'ja' && it.genres.includes('Animation')) it.titles = { ja: m.original_title };
      it.fetched = Date.now(); return it;
    }
    if (id.startsWith('x')) {
      const x = await td('/tv/' + +id.slice(1) + '/external_ids') || {};
      const s = (x.tvdb_id && await lookup('thetvdb', x.tvdb_id)) || (x.imdb_id && await lookup('imdb', x.imdb_id));
      if (!s) throw new Error('TVmaze does not have this show yet, so its episodes cannot be tracked.');
      const it = await get(s.id); it.ids.tmdb = +id.slice(1); return it;
    }
    const s = await tm('/shows/' + +id.slice(2) + '?embed[]=episodes&embed[]=cast'); if (!s) throw new Error('That show was not found.');
    const it = fromShow(s), em = s._embedded || {};
    it.eps = eps(em.episodes); it.cast = (em.cast || []).slice(0, 8).map(c => c.person.name); it.fetched = Date.now(); return it;
  }
  async function search(q, kind) {
    const jobs = [];
    if (kind !== 'movie') jobs.push(tm('/search/shows?q=' + encodeURIComponent(q)).then(r => (r || []).map(x => fromShow(x.show))));
    if ((!kind || kind === 'movie') && key()) jobs.push(td('/search/movie', { query: q }).then(r => (r.results || []).slice(0, 12).map(fromMovie)));
    const done = await Promise.allSettled(jobs), ok = done.filter(d => d.status === 'fulfilled').map(d => d.value);
    if (!ok.length && done.length) throw done[0].reason;
    const out = [], n = Math.max(0, ...ok.map(l => l.length)), exact = plainTitle(q);
    for (let i = 0; i < n; i++) ok.forEach(l => l[i] && out.push(l[i])); // alternate the two sources
    return out.filter(x => !kind || x.kind === kind).sort((a, b) => (plainTitle(b.title) === exact) - (plainTitle(a.title) === exact));
  }
  // Turns a copied web address into a title.
  async function fromUrl(u) {
    let m;
    if (m = u.match(/imdb\.com\/(?:[a-z-]+\/)?title\/(tt\d+)/i) || u.match(/^(tt\d{6,})$/)) {
      const s = await lookup('imdb', m[1]); if (s) return s;
      const f = await td('/find/' + m[1], { external_source: 'imdb_id' }); return f && f.movie_results[0] ? fromMovie(f.movie_results[0]) : f && f.tv_results[0] ? fromTdTv(f.tv_results[0]) : null;
    }
    if (m = u.match(/tvmaze\.com\/shows\/(\d+)/)) { const s = await tm('/shows/' + m[1]); return s && fromShow(s); }
    if (m = u.match(/themoviedb\.org\/movie\/(\d+)/)) { const x = await td('/movie/' + m[1]); return x && fromMovie(x); }
    if (m = u.match(/themoviedb\.org\/tv\/(\d+)/)) return get('x' + m[1]);
    if (m = u.match(/thetvdb\.com\/.*?(?:id=|\/series\/)(\d+)/)) return lookup('thetvdb', m[1]);
    if (m = u.match(/myanimelist\.net\/anime\/(\d+)/)) { const a = await jk('/anime/' + m[1]); return a ? (await search(seasonOf(a.data.title_english || a.data.title).base, a.data.type === 'Movie' ? 'movie' : ''))[0] || null : null; }
    if (m = u.match(/(?:thetvdb\.com\/(?:series|movies)|letterboxd\.com\/film|trakt\.tv\/(?:shows|movies))\/([a-z0-9-]+)/)) return (await search(m[1].replace(/-(19|20)\d\d$/, '').replace(/-/g, ' '), /film|movies/.test(u) ? 'movie' : ''))[0] || null;
    return undefined; // not an address this app knows
  }
  async function animeTitles(it) {
    const r = await jk('/anime?limit=5&q=' + encodeURIComponent(it.title)); const want = plainTitle(it.title), list = (r && r.data) || [];
    const a = list.find(x => [x.title, x.title_english, ...(x.title_synonyms || [])].some(t => plainTitle(t) === want)) || list.find(x => x.year && x.year === it.year);
    return a ? { titles: { en: a.title_english || it.title, romaji: a.title, ja: a.title_japanese || '' }, mal: a.mal_id } : null;
  }
  async function tmdbId(it) {
    if (it.ids.tmdb) return it.ids.tmdb;
    for (const [src, v] of [['imdb_id', it.ids.imdb], ['tvdb_id', it.ids.tvdb]]) if (v) { const f = await td('/find/' + v, { external_source: src }); if (f && f.tv_results[0]) return it.ids.tmdb = f.tv_results[0].id; }
    return 0;
  }
  async function recs(seeds) {
    const all = await Promise.allSettled(seeds.slice(0, 10).map(async it => {
      const id = await tmdbId(it); if (!id) return [];
      const r = await td((isMovie(it) ? '/movie/' : '/tv/') + id + '/recommendations');
      return ((r && r.results) || []).map(x => Object.assign(isMovie(it) ? fromMovie(x) : fromTdTv(x), { because: it.title }));
    }));
    const bad = all.find(a => a.status === 'rejected'); if (bad && all.every(a => a.status === 'rejected')) throw bad.reason;
    return [].concat(...all.filter(a => a.status === 'fulfilled').map(a => a.value));
  }
  // f: {kind, genre, year, sort: 'popular'|'rating'|'new', from, to, page}
  async function browse(f) {
    const movie = f.kind === 'movie', d = movie ? 'primary_release_date' : 'first_air_date', g = Object.keys(GENRES).filter(k => GENRES[k] === f.genre && (movie ? k < 10759 || k === '10770' : true));
    const q = { page: f.page || 1, sort_by: { rating: 'vote_average.desc', new: d + '.desc' }[f.sort] || 'popularity.desc', 'vote_count.gte': f.sort === 'rating' ? 100 : f.sort === 'new' ? 3 : 0 };
    if (f.kind === 'anime') { q.with_original_language = 'ja'; q.with_genres = '16' + (g.length && f.genre !== 'Animation' ? ',' + (g.find(x => x >= 10759) || g[0]) : ''); }
    else if (g.length) q.with_genres = g.join('|');
    if (f.year) { q[d + '.gte'] = f.year + '-01-01'; q[d + '.lte'] = f.year + '-12-31'; }
    if (f.from) q[d + '.gte'] = f.from;
    if (f.to || f.sort === 'new') q[d + '.lte'] = f.to || localDay(Date.now());
    const r = await td('/discover/' + (movie ? 'movie' : 'tv'), q); return r.results.map(movie ? fromMovie : fromTdTv);
  }
  async function today() {
    const c = (local.country || 'US'), [a, b] = await Promise.all([tm('/schedule?country=' + c + '&date=' + localDay(Date.now())), tm('/schedule/web?date=' + localDay(Date.now()))]), seen = {};
    [...(a || []), ...(b || [])].forEach(e => { const s = e.show || (e._embedded && e._embedded.show); if (s && !seen[s.id] && !['News', 'Talk Show', 'Sports'].includes(s.type)) seen[s.id] = Object.assign(fromShow(s), { airs: e.airstamp, ep: e.number ? epLabel({ s: e.season, n: e.number }) : '' }); });
    return Object.values(seen).sort((x, y) => y.pop - x.pop).slice(0, 20);
  }
  const theatres = async () => (await td('/movie/now_playing', { region: local.country || 'US' })).results.map(fromMovie);
  const checkKey = async () => { await td('/configuration'); return true; };
  return { get, search, fromUrl, animeTitles, recs, browse, today, theatres, checkKey, hasMovies: () => !!key(), genres: [...new Set(Object.values(GENRES))].sort(), _fromShow: fromShow };
})();

// "Name Season 2" and "Name 2nd Season" both mean season 2 of "Name".
function seasonOf(t) {
  t = String(t || ''); const m = t.match(/^(.*?)[\s:,-]+(?:season\s+(\d+)|(\d+)(?:st|nd|rd|th)\s+season)\b.*$/i);
  return m ? { base: m[1].trim(), season: +(m[2] || m[3]) } : { base: t.trim(), season: 1 };
}
if (typeof module !== 'undefined') module.exports = { RealApi, seasonOf };
