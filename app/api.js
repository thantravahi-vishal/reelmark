/* Where titles come from. TV and anime: TVmaze (no key). Movies, charts and recommendations: TMDB (free personal key).
   Extra anime names: Jikan. All calls go straight from the phone to these services. */
const RealApi = (() => {
  const TM = 'https://api.tvmaze.com', TD = 'https://api.themoviedb.org/3', JK = 'https://api.jikan.moe/v4', GENRES = TMDB_GENRES, fromShow = showToItem, fromMovie = m => movieToItem(m, local.country);
  const TD2 = 'https://api.tmdb.org/3'; let tdHost = TD;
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
      catch (e) { throw Object.assign(new Error('No connection to ' + name + '. Check your internet and try again.'), { offline: true }); }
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
    const at = base => getJSON('TMDB', 30, 1000, base + p + '?' + u, bearer ? { headers: { Authorization: 'Bearer ' + k } } : undefined);
    return at(tdHost).catch(e => { if (!e.offline) throw e; const other = tdHost === TD ? TD2 : TD; return at(other).then(v => { tdHost = other; return v; }); }); // some Indian networks block TMDB's main address, so its second one is tried
  }
  const fromTdTv = t => ({ id: 'x' + t.id, kind: (t.origin_country || []).includes('JP') && (t.genre_ids || []).includes(16) ? 'anime' : 'tv', title: t.name, premiered: t.first_air_date || '', year: t.first_air_date ? +t.first_air_date.slice(0, 4) : 0,
    genres: (t.genre_ids || []).map(g => GENRES[g]).filter(Boolean), img: t.poster_path ? TMDB_IMG + t.poster_path : '', summary: t.overview || '', siteRating: Math.round((t.vote_average || 0) * 10) / 10, ids: { tmdb: t.id } });
  const lookup = async (k, v) => { const s = await tm('/lookup/shows?' + k + '=' + encodeURIComponent(v)); return s && fromShow(s); };

  async function get(id) {
    if (id.startsWith('mv')) {
      const a = MOVIE_ASK(+id.slice(2)), m = await td(a.path, a.q); if (!m) throw Object.assign(new Error('That movie was not found.'), { notFound: true });
      return fromMovie(m);
    }
    if (id.startsWith('x')) {
      const x = await td('/tv/' + +id.slice(1) + '/external_ids') || {};
      const s = (x.tvdb_id && await lookup('thetvdb', x.tvdb_id)) || (x.imdb_id && await lookup('imdb', x.imdb_id));
      if (!s) throw Object.assign(new Error('TVmaze does not have this show yet, so its episodes cannot be tracked.'), { notFound: true });
      const it = await get(s.id); it.ids.tmdb = +id.slice(1); return it;
    }
    const s = await tm(TV_PATH(+id.slice(2))); if (!s) throw Object.assign(new Error('That show was not found.'), { notFound: true });
    return fromShow(s);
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
    const r = await jk('/anime?limit=5&q=' + encodeURIComponent(it.title)); return pickAnime(r && r.data, it);
  }
  async function tmdbId(it) {
    if (it.ids.tmdb) return it.ids.tmdb;
    for (const [src, v] of [['imdb_id', it.ids.imdb], ['tvdb_id', it.ids.tvdb]]) if (v) { const f = await td('/find/' + v, { external_source: src }); if (f && f.tv_results[0]) return it.ids.tmdb = f.tv_results[0].id; }
    return 0;
  }
  // Where a title streams in one country. TMDB passes on JustWatch's list; `season` narrows it when that season is known there.
  async function watch(it, country, season) {
    let id = await tmdbId(it); const movie = isMovie(it);
    if (!id && !movie) { const r = await td('/search/tv', { query: it.title }), x = ((r && r.results) || []).find(x => [x.name, x.original_name].some(n => plainTitle(n) === plainTitle(it.title)) && (!it.year || !x.first_air_date || Math.abs(+x.first_air_date.slice(0, 4) - it.year) <= 1)); id = x ? x.id : 0; }
    if (!id) return { known: false };
    const base = (movie ? '/movie/' : '/tv/') + id, [all, one] = await Promise.all([td(base + '/watch/providers'), movie || !season ? null : td(base + '/season/' + season + '/watch/providers').catch(() => null)]);
    const pick = r => {
      const c = r && r.results && r.results[country]; if (!c) return [];
      const out = [], add = (l, how) => (l || []).slice().sort((a, b) => a.display_priority - b.display_priority).forEach(p => { const name = String(p.provider_name || '').replace(/\s+(?:basic\s+|standard\s+)?with ads$/i, ''), old = out.find(o => o.name === name); if (old) { if (!old.how.includes(how)) old.how.push(how); } else out.push({ name, how: [how], logo: /^\/[\w.-]+$/.test(p.logo_path || '') ? 'https://image.tmdb.org/t/p/w92' + p.logo_path : '' }); });
      add(c.flatrate, 'Subscription'); add(c.free, 'Free'); add(c.ads, 'Free with ads'); add(c.rent, 'Rent'); add(c.buy, 'Buy'); return out;
    };
    const show = pick(all), part = pick(one), link = ((one && one.results && one.results[country]) || (all && all.results && all.results[country]) || {}).link || '';
    return { known: true, season: part.length ? season : 0, list: part.length ? part : show, other: part.length ? show.filter(s => !part.some(p => p.name === s.name)).map(s => s.name) : [], link: /^https:\/\/www\.themoviedb\.org\//.test(link) ? link : 'https://www.themoviedb.org' + base + '/watch?locale=' + country };
  }
  async function recs(seeds) {
    const all = await Promise.allSettled(seeds.map(async it => {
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
  // Films from the last four months that a subscription in your country has now.
  const ott = async c => (await td('/discover/movie', { watch_region: c, with_watch_monetization_types: 'flatrate', sort_by: 'popularity.desc', 'primary_release_date.gte': localDay(Date.now() - 120 * 864e5), 'primary_release_date.lte': localDay(Date.now()) })).results.map(fromMovie);
  // One anime season from MyAnimeList, new seasons of older shows included, most followed first.
  async function season(year, name, page) {
    const r = await jk('/seasons/' + year + '/' + name + '?sfw=true&page=' + (page || 1)); if (!r) return { list: [], more: false };
    return { more: !!(r.pagination && r.pagination.has_next_page), list: r.data.filter(a => !['Music', 'PV', 'CM'].includes(a.type)).sort((a, b) => (b.members || 0) - (a.members || 0)).map(a => ({ id: 'ma' + a.mal_id, mal: a.mal_id, kind: a.type === 'Movie' ? 'movie' : 'anime', title: a.title_english || a.title, titles: { en: a.title_english || a.title, romaji: a.title, ja: a.title_japanese || '' }, year: a.year || year, premiered: (a.aired && a.aired.from || '').slice(0, 10), waiting: a.status === 'Not yet aired', siteRating: a.score || 0, ids: {}, genres: [], img: a.images && a.images.jpg ? a.images.jpg.large_image_url || a.images.jpg.image_url : '' })) };
  }
  const trending = async () => (await td('/trending/all/week')).results.filter(x => x.media_type === 'movie' || x.media_type === 'tv').map(x => x.media_type === 'movie' ? fromMovie(x) : fromTdTv(x));
  // Films and new series that came out in the last month, or come in the next two.
  async function newNext(soon) {
    const d = n => localDay(Date.now() + n * 864e5), from = soon ? d(1) : d(-30), to = soon ? d(60) : d(0), all = await Promise.all(['anime', 'movie', 'tv'].map(kind => browse({ kind, sort: 'popular', from, to }).then(l => l.filter(x => x.kind === kind && x.img).slice(0, 8))));
    return [].concat(...all);
  }
  const theatres = async () => (await td('/movie/now_playing', { region: local.country || 'US' })).results.map(fromMovie);
  // Answers one question from the background check in sweep.js: null means not found, undefined means it failed.
  async function ask(q) {
    try {
      if (q.svc === 'TMDB') return await td(q.path, q.q);
      if (q.svc === 'Wikidata') return await getJSON('Wikidata', 1, 1000, 'https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(q.q));
      return await (q.svc === 'Jikan' ? jk : tm)(q.path);
    } catch (e) { return undefined; }
  }
  // Which season of which show each anime entry is. Read only while importing from Simkl; about 3.5 MB.
  const animeMap = async () => { const r = await fetch('https://raw.githubusercontent.com/Anime-Lists/anime-lists/master/anime-list-master.xml'); if (!r.ok) throw new Error('The anime season list did not answer.'); return r.text(); };
  const checkKey = async () => { await td('/configuration'); return true; };
  return { get, search, fromUrl, animeTitles, recs, browse, today, theatres, ott, trending, newNext, season, ask, watch, animeMap, checkKey, hasMovies: () => !!key(), genres: [...new Set(Object.values(GENRES))].sort() };
})();

if (typeof module !== 'undefined') module.exports = { RealApi };
