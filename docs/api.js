/* Where titles come from. TV and anime: TVmaze (no key). Movies, charts and recommendations: TMDB (free personal key).
   Extra anime names: Tenrai. All calls go straight from the phone to these services. */
// How well a name fits what was typed: the whole name, its start, the start of each word, or letters inside it.
function nameScore(q, names) {
  const want = plainTitle(q), words = want.split(' '), tight = want.replace(/ /g, ''); if (!want) return 0;
  return Math.max(0, ...names.map(n => { const t = plainTitle(n), has = t.split(' '); return t === want ? 5 : t.startsWith(want) ? 4 : words.every(w => has.some(x => x.startsWith(w))) ? 3 : t.replace(/ /g, '').includes(tight) ? 2 : 0; }));
}
/* One list from several sources. MyAnimeList knows the English, Japanese and short names of an anime, so it ties together
   a show that one source lists in English and another in Japanese. */
function joinFound(q, kind, src) {
  const base = n => plainTitle(seasonOf(n).base), near = (a, b) => !a || !b || Math.abs(a - b) <= 1, film = x => x.kind === 'movie', out = [];
  const add = (x, names) => {
    names = names.filter(Boolean); const keys = names.map(base), e = out.find(o => film(o.it) === film(x) && o.it.id[0] !== x.id[0] && near(o.it.year, x.year) && o.keys.some(k => keys.includes(k)));
    if (e) { e.names.push(...names); e.keys.push(...keys); if (x.ids.tmdb && !e.it.ids.tmdb) e.it = { ...e.it, ids: { ...e.it.ids, tmdb: x.ids.tmdb } }; } else if (!out.some(o => o.it.id === x.id)) out.push({ it: x, names, keys });
  };
  src.shows.forEach(x => add(x, [x.title])); src.tds.forEach(x => add(x, [x.title, x.orig])); src.films.forEach(x => add(x, [x.title, x.orig]));
  const seen = new Set();
  src.mal.forEach(g => {
    const names = [g.title, ...Object.values(g.titles), ...(g.other || [])].filter(Boolean), keys = names.map(base), id = film(g) + keys[0]; if (seen.has(id)) return; seen.add(id);
    let hits = out.filter(o => film(o.it) === film(g) && (film(g) ? near(o.it.year, g.year) : o.it.kind === 'anime') && o.keys.some(k => keys.includes(k)));
    hits.filter(o => o.it.id[0] === 'x').forEach(x => { const twin = hits.find(o => o.it.id[0] === 't' && near(o.it.year, x.it.year)); if (twin) { twin.names.push(...x.names); out.splice(out.indexOf(x), 1); hits = hits.filter(o => o !== x); } });
    if (!hits.length) return out.push({ it: g, names, keys });
    const plain = Object.fromEntries(Object.entries(g.titles).map(([k, t]) => [k, seasonOf(t).base]));
    hits.forEach(o => { o.names.push(...names); if (!film(o.it) && !o.it.titles) o.it = { ...o.it, titles: plain, ...(seasonOf(g.title).season === 1 ? { mal: { 1: g.mal } } : {}) }; });
  });
  const list = out.filter(o => !kind || o.it.kind === kind).map((o, n) => ({ ...o.it, names: [...new Set(o.names)], fit: nameScore(q, o.names), n }));
  list.sort((a, b) => b.fit - a.fit || (b.kind === 'anime') - (a.kind === 'anime') || a.n - b.n);
  const good = list.filter(x => x.fit > 0); return good.length > 2 ? good : [...good, ...list.filter(x => !x.fit).slice(0, 6)]; // loose matches only when there is little else, for misspellings
}
const RealApi = (() => {
  const TM = 'https://api.tvmaze.com', TD = 'https://api.themoviedb.org/3', JK = 'https://api.tenrai.org/v1', GENRES = TMDB_GENRES, fromShow = showToItem, fromMovie = m => movieToItem(m, local.country);
  const TD2 = 'https://api.tmdb.org/3'; let tdHost = TD; try { if (localStorage.getItem('reelmark-tmdb') === '2') tdHost = TD2; } catch (e) { }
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
  async function getJSON(name, max, per, url, opt, tries = 3) {
    const hit = cache.get(url); if (hit && Date.now() - hit.t < 36e5) return hit.v;
    for (let n = 0; ; n++) {
      let r;
      try { r = await paced(name, max, per, () => { const c = new AbortController(), t = setTimeout(() => c.abort(), tries < 3 ? 7000 : 20000); return fetch(url, { ...opt, signal: c.signal }).finally(() => clearTimeout(t)); }); }
      catch (e) { throw Object.assign(new Error('No connection to ' + name + '. Check your internet and try again.'), { offline: true }); }
      if (r.status === 404) return null;
      if ((r.status === 429 || r.status >= 500) && n < tries) { await sleep((tries < 3 ? 1200 : 2000) * 2 ** n); continue; }
      if (r.status === 401 && name.startsWith('TMDB')) throw new Error('TMDB did not accept your key. Check it in You, then Setup.');
      if (!r.ok) throw new Error(name + ' answered with error ' + r.status + '.');
      const v = await r.json(); cache.set(url, { t: Date.now(), v }); return v;
    }
  }
  const tm = p => getJSON('TVmaze', 18, 10000, TM + p);
  // Tenrai (MyAnimeList's data; it took over from Jikan, which closed in October 2026) allows 120 calls a minute and 4 a second. The quiet check for new seasons keeps to its own slow lane, so what you are waiting for never queues behind it.
  const jk = p => getJSON('Tenrai', 3, 1100, JK + p, undefined, 1), jkQuiet = p => getJSON('Tenrai, quiet', 1, 2200, JK + p);
  function td(p, q, quiet) { // the quiet lane is for fetching ahead, so it never holds up what is on the screen
    const k = key(); if (!k) throw Object.assign(new Error('Add your free TMDB key first.'), { needKey: true });
    const u = new URLSearchParams(q || {}), bearer = k.length > 40; // the long token goes in a header, the short key in the address
    if (!bearer) u.set('api_key', k);
    const at = base => getJSON(quiet ? 'TMDB, quiet' : 'TMDB', quiet ? 6 : 30, 1000, base + p + '?' + u, bearer ? { headers: { Authorization: 'Bearer ' + k } } : undefined);
    // Some Indian networks block TMDB's main address, and often it just never answers. So its second one is asked too after a moment, and the first to answer is remembered.
    return new Promise((ok, no) => {
      const one = tdHost, two = one === TD ? TD2 : TD; let asked = false, left = 1, over = false;
      const won = (v, from) => { if (over) return; over = true; clearTimeout(t); ok(v); if (from !== tdHost) { tdHost = from; try { localStorage.setItem('reelmark-tmdb', from === TD2 ? '2' : '1'); } catch (e) { } } };
      const lost = e => { if (over) return; if (!e.offline) { over = true; clearTimeout(t); return no(e); } left--; if (!asked) return second(); if (!left) { over = true; no(e); } };
      const second = () => { if (asked || over) return; asked = true; clearTimeout(t); left++; at(two).then(v => won(v, two), lost); }, t = setTimeout(second, quiet ? 5000 : 1200);
      at(one).then(v => won(v, one), lost);
    });
  }
  const fromTdTv = t => ({ id: 'x' + t.id, kind: (t.origin_country || []).includes('JP') && (t.genre_ids || []).includes(16) ? 'anime' : 'tv', title: t.name, premiered: t.first_air_date || '', year: t.first_air_date ? +t.first_air_date.slice(0, 4) : 0,
    genres: (t.genre_ids || []).map(g => GENRES[g]).filter(Boolean), img: t.poster_path ? TMDB_IMG + t.poster_path : '', summary: t.overview || '', siteRating: Math.round((t.vote_average || 0) * 10) / 10, ids: { tmdb: t.id } });
  const lookup = async (k, v) => { const s = await tm('/lookup/shows?' + k + '=' + encodeURIComponent(v)); return s && fromShow(s); };

  async function get(id) {
    if (id.startsWith('mv')) {
      const a = MOVIE_ASK(+id.slice(2)), m = await td(a.path, a.q); if (!m) throw Object.assign(new Error('That movie was not found.'), { notFound: true });
      return fromMovie(m);
    }
    if (EARLY.test(id)) { // not a TVmaze number: TVmaze's page when it has one, else what TMDB or MyAnimeList knows
      if (id[0] === 'x' && !key()) throw Object.assign(new Error('Add your free TMDB key first.'), { needKey: true });
      const g = earlyTitle(id, !!key(), Date.now()); let r = g.next(), bad = null; while (!r.done) { let v; try { v = await askNow(r.value); } catch (e) { bad = e; } r = g.next(v); }
      if (r.value) return r.value; throw r.value === undefined && bad || Object.assign(new Error('That show was not found.'), { notFound: true });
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
  // Search while typing. show() gets the list each time another source has answered.
  async function find(q, kind, show) {
    const src = { shows: [], tds: [], films: [], mal: [] }, film = kind === 'movie', enc = encodeURIComponent(q); let bad = null, good = 0;
    const run = (name, p) => p.then(l => { src[name] = l; good++; if (l.length) show(joinFound(q, kind, src)); }).catch(e => { bad = bad || e; }), jobs = [];
    if (!film) jobs.push(run('shows', tm('/search/shows?q=' + enc).then(r => (r || []).map(x => fromShow(x.show)))));
    if (!film && key()) jobs.push(run('tds', td('/search/tv', { query: q }).then(r => r.results.slice(0, 15).map(t => ({ ...fromTdTv(t), orig: t.original_name })))));
    if ((!kind || film) && key()) jobs.push(run('films', td('/search/movie', { query: q }).then(r => r.results.slice(0, 15).map(m => ({ ...fromMovie(m), orig: m.original_title })))));
    if (kind !== 'tv' && q.length > 2) jobs.push(run('mal', jk('/anime?sfw=true&limit=15&q=' + enc).then(r => (r ? r.data : []).filter(a => /^(TV|ONA|OVA|Movie)$/.test(a.type)).map(malItem))));
    await Promise.all(jobs); if (!good && bad) throw bad;
    // Anime known only to MyAnimeList so far: look for it in the episode list under its Japanese name.
    const lost = film ? [] : joinFound(q, kind, src).filter(x => x.id.startsWith('ma') && x.kind === 'anime' && x.fit).slice(0, 3);
    await Promise.all(lost.map(async x => { try { for (const n of new Set([x.titles.romaji, x.titles.en].map(t => seasonOf(t).base))) { const hit = (await tm('/search/shows?q=' + encodeURIComponent(n)) || []).find(r => plainTitle(r.show.name) === plainTitle(n)); if (hit) { if (!src.shows.some(s => s.id === 'tv' + hit.show.id)) src.shows.push(fromShow(hit.show)); return; } } } catch (e) { } }));
    return joinFound(q, kind, src);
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
  async function tdId(it) {
    let id = await tmdbId(it); const movie = isMovie(it);
    if (!id && !movie) { const r = await td('/search/tv', { query: it.title }), x = ((r && r.results) || []).find(x => [x.name, x.original_name].some(n => plainTitle(n) === plainTitle(it.title)) && (!it.year || !x.first_air_date || Math.abs(+x.first_air_date.slice(0, 4) - it.year) <= 1)); id = x ? x.id : 0; }
    return id;
  }
  // The wide picture behind a title, and what is like it: the same kind first.
  async function more(it) {
    const id = await tdId(it), movie = isMovie(it); if (!id) return { wide: '', list: [] };
    const r = await td((movie ? '/movie/' : '/tv/') + id, { append_to_response: 'recommendations,similar' }); if (!r) return { wide: '', list: [] };
    const got = new Map(), cartoon = x => (x.genre_ids || []).includes(16) && x.original_language === 'ja', self = movie ? r.original_language === 'ja' && (r.genres || []).some(g => g.id === 16) : it.kind === 'anime';
    const add = (l, ok) => ((l && l.results) || []).filter(x => x.id !== id && x.poster_path && ok(x)).forEach(x => { if (!got.has(x.id)) got.set(x.id, { ...(movie ? fromMovie(x) : fromTdTv(x)), same: cartoon(x) === self }); });
    add(r.recommendations, () => true); add(r.similar, x => (x.vote_count || 0) >= 25 && (x.genre_ids || []).some(g => (it.genres || []).includes(GENRES[g])));
    const all = [...got.values()], same = all.filter(x => x.same); return { wide: r.backdrop_path ? TMDB_IMG.replace(/w\d+$/, 'w780') + r.backdrop_path : '', list: (same.length > 3 ? same : [...same, ...all.filter(x => !x.same)]).slice(0, 18) };
  }
  // Which episodes MyAnimeList calls filler or recap, 100 at a time.
  async function episodes(mal) { const out = []; for (let page = 1; page < 25; page++) { const r = await jkQuiet('/anime/' + mal + '/episodes?page=' + page); if (!r) break; out.push(...(r.data || []).map(x => ({ n: x.mal_id, filler: !!x.filler, recap: !!x.recap }))); if (!(r.pagination && r.pagination.has_next_page)) break; } return out; }
  // What happened in each episode: TVmaze first, then TMDB for the ones it has no text for.
  async function story(it, seasons) {
    const out = {}; if (it.ids.tvmaze) ((await tm('/shows/' + it.ids.tvmaze + '/episodes')) || []).forEach(e => { const t = plainText(e.summary); if (t && e.number) out[e.season + 'x' + e.number] = t; });
    const need = seasons.filter(s => (it.eps || []).some(e => e.s === s && !out[epKey(e)])).slice(-6);
    if (need.length && key()) { const id = await tdId(it); if (id) (await Promise.all(need.map(s => td('/tv/' + id + '/season/' + s).catch(() => null)))).forEach((r, n) => ((r && r.episodes) || []).forEach(e => { const k = need[n] + 'x' + e.episode_number; if (e.overview && !out[k]) out[k] = e.overview; })); }
    return out;
  }
  // A show's public rating, when TVmaze has none.
  async function score(it) {
    const r1 = n => Math.round((n || 0) * 10) / 10; let bad = null;
    if (key()) try { const id = await tdId(it), r = id && await td('/tv/' + id, undefined, true); if (r && r.vote_count && r.vote_average) return r1(r.vote_average); } catch (e) { bad = e; }
    const mal = Object.values(it.mal || {}).filter(Boolean).pop(); if (mal) { const r = await jkQuiet('/anime/' + mal); if (r && r.data && r.data.score) return r1(r.data.score); }
    if (bad) throw bad; return 0;
  }
  async function watch(it, country, season) {
    const id = await tdId(it), movie = isMovie(it); if (!id) return { known: false };
    const base = (movie ? '/movie/' : '/tv/') + id, [all, one] = await Promise.all([td(base + '/watch/providers'), movie || !season ? null : td(base + '/season/' + season + '/watch/providers').catch(() => null)]);
    const pick = r => {
      const c = r && r.results && r.results[country]; if (!c) return [];
      const out = [], add = (l, how) => (l || []).slice().sort((a, b) => a.display_priority - b.display_priority).forEach(p => { const name = String(p.provider_name || '').replace(/\s+(?:basic\s+|standard\s+)?with ads$/i, ''), old = out.find(o => o.name === name); if (old) { if (!old.how.includes(how)) old.how.push(how); } else out.push({ name, how: [how], logo: /^\/[\w.-]+$/.test(p.logo_path || '') ? 'https://image.tmdb.org/t/p/w92' + p.logo_path : '' }); });
      add(c.flatrate, 'Subscription'); add(c.free, 'Free'); add(c.ads, 'Free with ads'); add(c.rent, 'Rent'); add(c.buy, 'Buy'); return out;
    };
    const show = pick(all), part = pick(one), link = ((one && one.results && one.results[country]) || (all && all.results && all.results[country]) || {}).link || '';
    return { known: true, id, season: part.length ? season : 0, list: part.length ? part : show, other: part.length ? show.filter(s => !part.some(p => p.name === s.name)).map(s => s.name) : [], link: /^https:\/\/www\.themoviedb\.org\//.test(link) ? link : 'https://www.themoviedb.org' + base + '/watch?locale=' + country };
  }
  /* Services MyAnimeList's data names for an anime: the season asked for, and the nearest one before it (marked `old`).
     Most links pass through JustWatch, which puts the country they were found for in the address; '' means it does not say. */
  async function streams(it, season) {
    const m = it.mal || {}, before = Object.keys(m).filter(k => m[k] && (!season || +k <= season)).sort((a, b) => b - a), ids = before.slice(0, 2).map(k => [m[k], !!season && +k !== season]);
    if (!ids.length || ids[0][1]) { // that season's own number is not known here yet
      const l = ((await jk('/anime?limit=10&q=' + encodeURIComponent(it.title))) || {}).data || [], own = season > 1 && l.find(a => [a.title_english, a.title].some(t => { const z = seasonOf(t); return z.season === season && plainTitle(z.base) === plainTitle(it.title); })), p = ids.length ? null : pickAnime(l, it);
      if (own) ids.unshift([own.mal_id, false]); if (p && !ids.some(x => x[0] === p.mal)) ids.push([p.mal, season > 1]);
    }
    const got = await Promise.allSettled(ids.slice(0, 2).map(async ([id, old]) => (((await jk('/anime/' + id + '/streaming')) || {}).data || []).map(x => {
      let u; try { u = new URL(x.url); } catch (e) { return null; } if (!x.name || !/^https?:$/.test(u.protocol)) return null; let to = u, country = '';
      if (u.hostname === 'click.justwatch.com') { country = (u.searchParams.get('uct_country') || '').toUpperCase(); try { to = new URL(u.searchParams.get('r')); } catch (e) { return null; } if (!/^https?:$/.test(to.protocol)) return null; }
      return { name: String(x.name).slice(0, 40), url: to.href.replace(/^http:/, 'https:'), country: /^[A-Z]{2}$/.test(country) ? country : '', old };
    }).filter(Boolean)));
    const good = got.filter(g => g.status === 'fulfilled'); if (got.length && !good.length) throw got[0].reason; return [].concat(...good.map(g => g.value));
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
    const movie = f.kind === 'movie', d = movie ? 'primary_release_date' : 'first_air_date', g = f.gid ? [String(f.gid)] : Object.keys(GENRES).filter(k => GENRES[k] === f.genre && (movie ? k < 10759 || k === '10770' : true));
    const q = { page: f.page || 1, sort_by: { rating: 'vote_average.desc', new: d + '.desc' }[f.sort] || 'popularity.desc', 'vote_count.gte': f.votes || (f.sort === 'rating' ? 100 : f.sort === 'new' ? 3 : 0) }; if (!movie) q.without_genres = '10763,10767'; // no news or talk shows
    if (f.kind === 'anime' || f.anime) { q.with_original_language = 'ja'; q.with_genres = '16' + (g.length && f.genre !== 'Animation' ? ',' + (g.find(x => x >= 10759) || g[0]) : ''); }
    else if (g.length) q.with_genres = g.join('|');
    if (f.below) q['vote_count.lte'] = f.below - 1;
    if (f.lang && f.kind !== 'anime' && !f.anime) q.with_original_language = f.lang;
    if (f.ott) { // streams in that country now: films that came out there in those months, in theatres or online, and shows that had a new episode in them
      const on = { watch_region: f.ott, with_watch_monetization_types: 'flatrate|free|ads' };
      return page(await (movie ? td('/discover/movie', { ...q, ...on, region: f.ott, with_release_type: '2|3|4', 'release_date.gte': f.from, 'release_date.lte': f.to }) : td('/discover/tv', { ...q, ...on, 'air_date.gte': f.from, 'air_date.lte': f.to })));
    }
    if (f.year) { q[d + '.gte'] = f.year + '-01-01'; q[d + '.lte'] = f.year + '-12-31'; }
    if (f.from) q[d + '.gte'] = f.from;
    if (f.to || f.sort === 'new') q[d + '.lte'] = f.to || localDay(Date.now());
    return page(await td('/discover/' + (movie ? 'movie' : 'tv'), q));
    function page(r) { return Object.assign(r.results.map(x => ({ ...(movie ? fromMovie(x) : fromTdTv(x)), wide: x.backdrop_path ? TMDB_IMG.replace(/w\d+$/, 'w780') + x.backdrop_path : '' })).filter(x => x.kind === f.kind), { more: (r.page || 1) < (r.total_pages || 1) }); }
  }
  async function today() {
    const c = (local.country || 'US'), [a, b] = await Promise.all([tm('/schedule?country=' + c + '&date=' + localDay(Date.now())), tm('/schedule/web?date=' + localDay(Date.now()))]), seen = {};
    [...(a || []), ...(b || [])].forEach(e => { const s = e.show || (e._embedded && e._embedded.show); if (s && !seen[s.id] && !['News', 'Talk Show', 'Sports'].includes(s.type)) seen[s.id] = Object.assign(fromShow(s), { airs: e.airstamp, ep: e.number ? epLabel({ s: e.season, n: e.number }) : '' }); });
    return Object.values(seen).sort((x, y) => y.pop - x.pop).slice(0, 20);
  }
  const malItem = a => { const from = ((a.aired && a.aired.from || '').match(/^\d{4}-\d\d-\d\d/) || [''])[0]; return { id: 'ma' + a.mal_id, mal: a.mal_id, kind: a.type === 'Movie' ? 'movie' : 'anime', title: a.title_english || a.title, titles: { en: a.title_english || a.title, romaji: a.title, ja: a.title_japanese || '' }, other: a.title_synonyms || [], year: a.year || parseInt(a.aired && a.aired.from) || 0, premiered: from, waiting: a.status === 'Not yet aired', siteRating: a.score || 0, ids: {}, genres: [], img: a.images && a.images.jpg ? a.images.jpg.large_image_url || a.images.jpg.image_url : '' }; };
  // Anime of one genre from MyAnimeList, which has many more of them than TMDB. w: 'new' is on air now, 'soon' is announced, 'top' is best rated.
  // 'span' is what started between two days, best rated first; id 0 is every genre.
  async function animeGenre(id, w, page, from, to) {
    const r = await jk('/anime?sfw=true&limit=25' + (id ? '&genres=' + id : '') + { new: '&status=airing&order_by=members', soon: '&status=upcoming&order_by=members', top: '&order_by=score', span: '&order_by=score&start_date=' + from + '&end_date=' + to }[w] + '&sort=desc&page=' + (page || 1)); if (!r) return [];
    return Object.assign(r.data.filter(a => !['Music', 'PV', 'CM'].includes(a.type)).map(malItem), { more: !!(r.pagination && r.pagination.has_next_page) });
  }
  // One anime season from MyAnimeList, new seasons of older shows included, most followed first.
  async function season(year, name, page, quiet) {
    const r = await (quiet ? jkQuiet : jk)('/seasons/' + year + '/' + name + '?sfw=true&page=' + (page || 1)); if (!r) return { list: [], more: false };
    return { more: !!(r.pagination && r.pagination.has_next_page), list: r.data.filter(a => !['Music', 'PV', 'CM'].includes(a.type)).sort((a, b) => (b.members || 0) - (a.members || 0)).map(a => ({ ...malItem(a), year: a.year || year })) };
  }
  /* The same season from TMDB, for when MyAnimeList is slow or down. Having an episode in those months is not enough (Doraemon always has one):
     the show, or one of its seasons, must have started then. A start in the last two weeks of a quarter counts for the next one. */
  // Shows that are new that season need one step, so they are handed to `part` first. Older shows need a look at their seasons, most popular first.
  async function seasonAlt(year, name, part = () => { }, quiet) {
    const m = ['winter', 'spring', 'summer', 'fall'].indexOf(name) * 3, from = localDay(new Date(year, m, -13)), to = localDay(new Date(year, m + 3, -14)), base = { with_original_language: 'ja', with_genres: 16, sort_by: 'popularity.desc' };
    const within = d => !!d && d >= from && d <= to, got = new Map(), byPop = l => l.sort((a, b) => b.pop - a.pop), result = () => byPop([...got.values()]);
    const list = (kind, pages) => Promise.all(pages.map(page => td('/discover/tv', { ...base, [kind + '.gte']: from, [kind + '.lte']: to, page }, quiet))).then(l => [...new Map([].concat(...l.map(r => r.results)).map(t => [t.id, t])).values()].filter(t => fromTdTv(t).kind === 'anime').map(t => ({ ...fromTdTv(t), summary: '', pop: t.popularity || 0 })));
    const older = list('air_date', [1, 2, 3, 4]); older.catch(() => { });
    (await list('first_air_date', [1, 2, 3])).forEach(x => got.set(x.id, { ...x, began: x.premiered, part: '' })); if (got.size) part(result());
    const rest = byPop((await older).filter(x => !got.has(x.id) && !within(x.premiered))); let missed = 0;
    for (let n = 0; n < rest.length; n += 24) {
      await Promise.all(rest.slice(n, n + 24).map(async x => {
        try { const s = ((await td('/tv/' + x.ids.tmdb, undefined, quiet)).seasons || []).filter(s => s.season_number > 0 && within(s.air_date)).pop(); if (s) got.set(x.id, { ...x, began: s.air_date, part: s.name || 'Season ' + s.season_number, cover: s.poster_path ? TMDB_IMG + s.poster_path : '' }); } catch (e) { missed++; }
      }));
      if (got.size) part(result());
    }
    return { more: false, missed, list: result() };
  }
  const trending = async () => (await td('/trending/all/week')).results.filter(x => x.media_type === 'movie' || x.media_type === 'tv').map(x => ({ ...(x.media_type === 'movie' ? fromMovie(x) : fromTdTv(x)), wide: x.backdrop_path ? TMDB_IMG.replace(/w\d+$/, 'w780') + x.backdrop_path : '' }));
  const theatres = async () => (await td('/movie/now_playing', { region: local.country || 'US' })).results.map(fromMovie);
  // Answers one question from the background check in sweep.js: null means not found, undefined means it failed.
  const askNow = q => q.svc === 'TMDB' ? td(q.path, q.q) : q.svc === 'Tenrai' ? jk(q.path) : tm(q.path); // the same, while you wait: a failure is thrown
  async function ask(q) {
    try {
      if (q.svc === 'TMDB') return await td(q.path, q.q);
      if (q.svc === 'Wikidata') return await getJSON('Wikidata', 1, 1000, 'https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(q.q));
      return await (q.svc === 'Tenrai' ? jkQuiet : tm)(q.path);
    } catch (e) { return undefined; }
  }
  // Which season of which show each anime entry is. Read only while importing from Simkl; about 3.5 MB.
  const animeMap = async () => { const r = await fetch('https://raw.githubusercontent.com/Anime-Lists/anime-lists/master/anime-list-master.xml'); if (!r.ok) throw new Error('The anime season list did not answer.'); return r.text(); };
  const checkKey = async () => { await td('/configuration'); return true; };
  return { get, search, find, fromUrl, animeTitles, recs, browse, animeGenre, today, theatres, trending, season, seasonAlt, ask, watch, streams, more, score, episodes, story, animeMap, checkKey, hasMovies: () => !!key(), genres: [...new Set(Object.values(GENRES))].sort() };
})();

if (typeof module !== 'undefined') module.exports = { RealApi, joinFound, nameScore };
