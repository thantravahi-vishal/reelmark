/* Reelmark's helpers on screen: tonight, together, subscriptions, catching up, filler and the story so far. */
Object.assign(ICON, { moon: 'M20 14.500A8.500 8.500 0 1 1 9.500 4a7 7 0 0 0 10.500 10.500z', pair: 'M9 11a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7zM2.500 20c.5-4 3-6 6.500-6s6 2 6.500 6M16 4.300a3.500 3.500 0 0 1 0 6.400M18 14.500c2 .8 3.200 2.700 3.500 5.500', card: 'M3 6h18v12H3zM3 10h18M7 15h4' });
const quick = () => h`<nav class="quick" aria-label="Helpers"><a href="#tonight">${icon('moon')}Tonight</a><a href="#together">${icon('pair')}Together</a><a href="#services">${icon('card')}Subscriptions</a></nav>`;
const joinWords = l => l.length > 1 ? l.slice(0, -1).join(', ') + ' and ' + l[l.length - 1] : l[0] || '';
const save2 = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } }, load2 = k => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };

/* ---------- tonight ---------- */
const TIMES = [[25, '25 min'], [45, '45 min'], [90, '1½ hours'], [150, '2½ hours']], INCLUDED = /^(Subscription|Free|You watched|Listed|In its)/;
function whereLine(it) { // where it streams, without holding up the rest
  if (!Api.hasMovies() && it.kind !== 'anime') return ''; const c = watchIn(), s = watchSeason(it), k = it.id + c + s, w = places[k];
  if (!w) { places[k] = { wait: true }; whereIs(it, c, s).then(r => { places[k] = r; }).catch(() => { delete places[k]; return 'no'; }).then(r => { const e = $('#wl'); if (e && e.dataset.id === it.id) e.innerHTML = r === 'no' ? '' : put(whereLine(it)); }); }
  if (!w || w.wait) return 'Checking where it streams…'; const l = (w.list || []).filter(p => p.how.some(x => INCLUDED.test(x))), go = p => openAt(p, it, w);
  return l.length ? h`On ${l.slice(0, 3).map((p, i) => h`${i ? ', ' : ''}<a href="${go(p)}" target="_blank" rel="noopener">${p.name}</a>`)}` : 'No subscription is confirmed for ' + (COUNTRIES.find(x => x[0] === c) || [c, c])[1];
}
function viewTonight() {
  const min = +ui.tmin || 45, mood = ui.tmood || 'any', key = min + mood, l = tonight(S, min, mood, now()); if (!ui.tn || ui.tn.key !== key) ui.tn = { key, n: 0 };
  const x = l.length ? l[ui.tn.n % l.length] : null, m = x && x.m * x.fits;
  return h`<h2 class="first2">How long do you have?</h2>${chips('tmin', TIMES, min)}<h2>What are you in the mood for?</h2>${chips('tmood', Object.entries(MOODS).map(([k, v]) => [k, v[0]]), mood)}
  ${x ? h`<section class="pick1"><div class="art1" aria-hidden="true">${art(x.i)}</div><a href="#t-${x.i.id}">${poster(x.i)}</a><h1>${T(x.i)}</h1><p>${x.e ? epLabel(x.e) + (x.fits > 1 ? ' and ' + plural(x.fits - 1, 'more episode') : '') : 'Movie'} · ${dur(m)}</p><p class="dim">${x.why}.</p><p id="wl" data-id="${x.i.id}">${whereLine(x.i)}</p>
  <div class="acts"><a class="btn gold" href="#t-${x.i.id}">Watch this</a>${l.length > 1 ? h`<button class="btn soft" data-do="another">Another one</button>` : ''}</div></section>` : h`<div class="empty"><h3>Nothing fits that</h3><p>Try more time or another mood. Picks come from Watching and Plan to watch.</p></div>`}`;
}

/* ---------- which subscription is worth it ---------- */
const WHERE = 'reelmark-where'; let checking = false;
const serviceTitles = () => { const recent = new Set(events(S).filter(e => e.ts > now() - 90 * DAY).map(e => e.it.id)), n = i => i.list === 'watching' ? 0 : recent.has(i.id) ? 1 : 2; return Object.values(S.items).filter(i => i.list === 'watching' || i.list === 'plan' || (i.list && recent.has(i.id))).sort((a, b) => n(a) - n(b) || (b.added || 0) - (a.added || 0)).slice(0, 180); };
function whereMap() { const w = load2(WHERE); return w && w.c === watchIn() ? w : { c: watchIn(), t: {} }; }
async function checkServices() {
  if (checking || !Api.hasMovies()) return; checking = true;
  try {
    const w = whereMap(), old = now() - 7 * DAY, todo = serviceTitles().filter(i => !(w.t[i.id] && w.t[i.id][1] > old)); let bad = 0;
    for (let n = 0; n < todo.length && route === 'services'; n += 6) {
      await Promise.all(todo.slice(n, n + 6).map(async i => { try { const r = await whereIs(i, w.c, 0, true); w.t[i.id] = [(r.list || []).filter(p => p.how.some(x => INCLUDED.test(x))).map(p => p.name), now()]; } catch (e) { bad++; } }));
      save2(WHERE, w); if (route === 'services') $('#worth').innerHTML = put(worthList(n + 6 < todo.length ? 'Checking your titles, ' + Math.min(n + 6, todo.length) + ' of ' + todo.length + '…' : bad ? plural(bad, 'title') + ' could not be checked. Open this page again to retry.' : ''));
    }
  } finally { checking = false; }
}
function worthList(note) {
  const w = whereMap(), mineNow = serviceTitles(), known = mineNow.filter(i => w.t[i.id]), where = Object.fromEntries(known.map(i => [i.id, w.t[i.id][0]])), l = worth(S, where, now()), none = known.filter(i => !where[i.id].length && i.list === 'plan').length;
  if (!l.length) return h`<p class="dim">${note || (mineNow.length ? 'None of your titles are on a subscription in this country.' : 'Add titles to Watching or Plan to watch first.')}</p>`;
  const top = l[0], skip = l.slice(1).filter(x => !x.only && !x.watching && !x.minutes);
  return h`<div class="panel best"><small>Best for your lists</small><h2>${top.name}</h2><p>${[top.plan ? plural(top.plan, 'title') + ' you plan to watch' : '', top.watching ? top.watching + ' you are watching' : ''].filter(Boolean).join(' and ')}${top.only ? ', ' + top.only + ' of them on no other subscription' : ''}.</p></div>${note ? h`<p class="dim">${note}</p>` : ''}
  ${l.slice(0, 12).map(x => h`<div class="svc"><b>${x.name}</b><span>${x.plan + x.watching}</span><div class="meter"><i style="width:${(x.plan + x.watching) / Math.max(1, ...l.map(y => y.plan + y.watching)) * 100}%"></i></div><small>${[x.plan ? x.plan + ' planned' : '', x.watching ? x.watching + ' watching' : '', x.only ? x.only + ' only here' : '', x.minutes ? dur(x.minutes) + ' in the last 90 days' : ''].filter(Boolean).join(' · ')}</small></div>`)}
  ${skip.length ? h`<p class="dim">You could do without ${joinWords(skip.slice(0, 4).map(x => x.name))}: what they have for you is also elsewhere.</p>` : ''}${none ? h`<p class="dim">${plural(none, 'planned title')} ${none === 1 ? 'is' : 'are'} on no subscription right now.</p>` : ''}
  <p><small>The time is for titles each service has now, wherever you watched them. Prices are not included. Data from <a href="https://www.justwatch.com" target="_blank" rel="noopener">JustWatch</a>.</small></p>`;
}
function viewServices() { if (!Api.hasMovies()) return keyCard(); setTimeout(checkServices); return h`<p class="dim">Which streaming service has the most of what you watch and plan to watch in ${(COUNTRIES.find(x => x[0] === watchIn()) || ['', watchIn()])[1]}.</p><div id="worth">${worthList('Checking your titles…')}</div>`; }

/* ---------- best and new: one line of choices, everything else behind Filter ---------- */
const LANGS = [['te', 'Telugu'], ['hi', 'Hindi'], ['ta', 'Tamil'], ['ml', 'Malayalam'], ['kn', 'Kannada'], ['en', 'English'], ['ko', 'Korean'], ['ja', 'Japanese'], ['bn', 'Bengali'], ['mr', 'Marathi'], ['pa', 'Punjabi'], ['zh', 'Chinese'], ['es', 'Spanish'], ['fr', 'French']], WHEN = [['soon', 'Upcoming'], ['new', 'New'], ['ott', 'On OTT'], ['top', 'Popular']];
ICON.filter = 'M4 7h9M17 7h3M4 17h3M11 17h9M15 9.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5zM9 19.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z';
const best = () => ui.best = ui.best || { when: 'soon', lang: local.bestLang || '', genre: '', year: '', by: 'rating', page: 1 }, langOn = () => ui.dkind === 'anime' ? '' : best().lang;
// Now on OTT has its own row on Discover, so there it is not a choice as well.
const bestWhen = () => best().when === 'ott' && route !== 'best' ? 'soon' : best().when;
const bestKinds = () => ui.dkind ? [ui.dkind] : ['anime', 'movie', 'tv'].filter(k => k !== 'anime' || !langOn() || langOn() === 'ja');
function bestAsk(kind, page, b = best(), when = bestWhen()) { // best rated is for anime only (vikas); movies and series go by how many watch them
  const by = kind === 'anime' && (b !== ui.best || ui.dkind) ? b.by : 'popular';
  const day = n => localDay(now() + n * DAY), q = { kind, page, genre: b.genre, lang: langOn(), sort: 'popular' };
  if (when === 'ott') return { ...q, ...(kind === 'afilm' ? { kind: 'movie', anime: true } : {}), ott: watchIn(), from: day(kind === 'movie' || kind === 'afilm' ? -270 : -120), to: day(0) };
  if (when === 'soon') return { ...q, from: day(1), to: day(400) }; if (b.when === 'new') return { ...q, from: day(-60), to: day(0) };
  return { ...q, sort: by, year: b.year, to: b.year ? '' : day(0), votes: by === 'rating' ? (langOn() && langOn() !== 'en' ? 20 : 200) / (b.year ? 4 : 1) : 0 };
}
/* New anime comes from TMDB. New seasons of older anime are not new shows there, so the ones starting next season are added from the season row. */
function nextSeasons() {
  const x = savedSeason(animeSeasons(now())[1]), day = localDay(now()); if (!x || best().genre) return [];
  return x.r.list.map(a => a.mal ? a : { ...a, premiered: a.began, img: a.cover || a.img }).filter(a => a.kind === 'anime' && (a.mal ? a.waiting : a.began > day)).slice(0, 16);
}
/* Now on OTT: anime, movies and series in turn, unless one kind is chosen. Anime brings its films along. g: a genre from GENRE. */
const ottKinds = g => (ui.dkind === 'anime' ? ['anime', 'afilm'] : genreKinds()).filter(k => !g || ottGenre(g, k)), ottGenre = (g, k) => genreId(g, k === 'afilm' ? 'movie' : k === 'anime' ? 'tv' : k);
async function ottMix(page, g, b = { by: 'rating', genre: '', year: '' }) {
  const lists = await Promise.all(ottKinds(g).map(k => { const q = { ...bestAsk(k, page, b, 'ott'), ...(g ? { gid: ottGenre(g, k) } : {}) }; return cached('best' + JSON.stringify(q), () => Api.browse(q)); })), out = new Map();
  for (let i = 0; i < Math.max(0, ...lists.map(l => l.length)); i++) lists.forEach(l => { if (l[i] && (l[i].img || DEMO)) out.set(l[i].id, l[i]); });
  return Object.assign([...out.values()], { more: lists.some(l => l.more) });
}
async function bestList(page) {
  if (bestWhen() === 'ott') { const l = await ottMix(page, '', best()); return { list: l, lists: [l], more: l.more }; }
  const b = best(), lists = await Promise.all(bestKinds().map(async kind => { const q = bestAsk(kind, page), l = await cached('best' + JSON.stringify(q), () => Api.browse(q)); if (kind !== 'anime' || bestWhen() !== 'soon' || page > 1) return l;
    const base = t => plainTitle(seasonOf(t).base), have = new Set(l.map(x => base(x.title))); return Object.assign([...l, ...nextSeasons().filter(x => !have.has(base(x.title)))].sort((a, c) => (a.premiered || '9') < (c.premiered || '9') ? -1 : 1), { more: l.more }); }));
  return { list: lists.flat().filter(x => x.img || DEMO), lists, more: lists.some(l => l.more) };
}
/* The language of movies and series, in the open at the top of Discover. Choosing one turns the whole page to that language. */
/* ---------- what Discover shows: everything, or one kind ---------- */
Object.assign(ICON, { shut: 'M6 6l12 12M18 6L6 18', kall: 'M12 4l9 4.500-9 4.500-9-4.500zM3 12.500l9 4.500 9-4.500M3 16.500l9 4.500 9-4.500', kanime: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM4.500 11c4 0 6.500-1.500 7.500-4.500 1 3 3.500 4.500 7.500 4.500M9 13.500v1M15 13.500v1M10 17c1.300.8 2.700.8 4 0', kmovie: 'M4 10h16v10H4zM4 10l-.8-3.500L18.800 3l.8 3.500zM8.500 5.500l2.500 2.800M13.500 4.300l2.500 2.800', ktv: 'M3 5h18v12H3zM8 21h8M12 17v4' });
const TYPES = { '': 'All', anime: 'Anime', movie: 'Movies', tv: 'TV shows' };
const typeBox = () => h`<div class="types"><button class="tnow" data-do="types" aria-expanded="false" aria-label="Title types: ${TYPES[ui.dkind]}">${icon('k' + (ui.dkind || 'all'))}<span>${TYPES[ui.dkind]}</span>${icon('down')}</button><div class="tpop" role="group" aria-label="Title types" hidden><div class="split"><b>Title types</b><button data-do="types" aria-expanded="true" aria-label="Close">${icon('shut')}</button></div><div class="kinds">${Object.entries(TYPES).map(([v, l]) => h`<button data-do="dkind" data-v="${v}" aria-pressed="${String(v === ui.dkind)}">${icon('k' + (v || 'all'))}${l}</button>`)}</div></div></div>`;
function showTypes(on) { const p = $('.tpop'); if (!p || p.hidden === !on) return; p.hidden = !on; $('.tnow').setAttribute('aria-expanded', String(on)); if (!on && p.contains(document.activeElement)) $('.tnow').focus(); }
document.addEventListener('pointerdown', e => { if (!e.target.closest('.types')) showTypes(false); }); document.addEventListener('keydown', e => { if (e.key === 'Escape') showTypes(false); });
const langRow = () => ui.dkind === 'anime' ? '' : h`<div class="chips langs" role="group" aria-label="Language">${[['', 'Any language'], ...LANGS].map(([v, l]) => h`<button class="chip" data-do="picklang" data-v="${v}" aria-pressed="${String(v === langOn())}">${l}</button>`)}</div>`;
const showLang = () => { const row = $('.langs'), cur = row && row.querySelector('[aria-pressed=true]'); if (cur) row.scrollLeft = cur.offsetLeft - row.offsetLeft - (row.clientWidth - cur.offsetWidth) / 2; };
const langName = () => (LANGS.find(l => l[0] === langOn()) || [])[1];
const ottRow = name => ({ k: '', w: 'ott', id: 'l-mix-ott', name: 'Now on OTT' + (name ? ' · ' + name : '') });
const langRows = () => [ottRow(langName() + (ui.dkind === 'movie' ? ' movies' : ui.dkind ? ' series' : '')), ...(ui.dkind ? [ui.dkind] : ['anime', 'movie', 'tv'].filter(k => k !== 'anime' || langOn() === 'ja')).flatMap(k => [['soon', 'Upcoming'], ['top', 'Best rated']].filter(w => w[0] !== 'top' || k === 'anime').map(([w, l]) => ({ k, w, id: 'l-' + k + '-' + w, name: l + ' · ' + (k === 'anime' ? 'Anime' : langName() + (k === 'movie' ? ' movies' : ' series')) })))];
// The same row on the page without a language
const ottBox = () => h`${rowPart(ottRow(), 'discover', 'golang')}<p id="l-none" hidden></p>`, fillOtt = () => fillRows([ottRow()], () => ottMix(1), () => route);
const langPage = () => !Api.hasMovies() ? keyCard() : h`${langRows().map(r => rowPart(r, 'discover', 'golang'))}<p class="dim" id="l-none" hidden>Nothing is listed in this language right now.</p>`;
const fillLang = () => fillRows(langRows(), r => { if (r.w === 'ott') return ottMix(1); const q = bestAsk(r.k, 1, { when: r.w, by: 'rating', genre: '', year: '' }, r.w); return cached('best' + JSON.stringify(q), () => Api.browse(q)); }, () => route);
function rowTile(r, x) {
  if (x.mal) return seasonTile(x); keep(x); const m = owned(x);
  return tile(m || x, r.w === 'ott' ? onNow[watchIn() + x.id] || 'Streaming now' : r.w === 'top' || !x.premiered ? x.year || '' : monthDay(x.premiered + 'T12:00') + (x.premiered.slice(0, 4) !== String(new Date().getFullYear()) ? ', ' + x.premiered.slice(0, 4) : ''), { label: m ? STATUS[m.list] : '' });
}
// Fills the rows of a language or genre page. An answer that comes after you chose something else is left out.
const rowsGot = new Map(), rowKey = (r, where) => JSON.stringify([langOn(), ui.dkind, where, r.id, watchIn()]), rowGot = (r, where) => { const g = rowsGot.get(rowKey(r, where)); return g && g.at > now() - 18e5 ? g.l : null; };
// The section of one row: what it showed before, or a place for it. A row known to be empty is left out.
function rowPart(r, where, go) { const l = rowGot(r, where); return l && !l.length ? '' : h`<section>${row(r.name, r.id, l ? l.map(x => rowTile(r, x)) : h`<p class="dim">Loading…</p>`, h`<button class="see" data-do="${go}" data-k="${r.k}" data-v="${r.w}">See all</button>`)}</section>`; }
async function fillRows(rows, get, where) {
  const key = () => JSON.stringify([langOn(), ui.dkind, where()]), was = key(), live = () => key() === was && !!$('#l-none');
  await Promise.all(rows.map(async r => {
    const rk = rowKey(r, where()), old = rowGot(r, where()); if (old) { const e = $('#' + r.id); if (e && r.w === 'ott') fillServices(old, [...e.children]); return; }
    try {
      const l = (await get(r)).filter(x => x.img || DEMO).slice(0, 20); rowsGot.set(rk, { at: now(), l }); const el = live() && $('#' + r.id); if (!el) return;
      if (!l.length) return el.closest('section').remove(); // an empty row says nothing useful
      el.innerHTML = h`${l.map(x => rowTile(r, x))}`.s; if (r.w === 'ott') fillServices(l, [...el.children]);
    } catch (e) { const el = live() && $('#' + r.id); if (el) el.innerHTML = h`<p class="dim">${e.message}</p>`.s; }
  }));
  if (rows.length && live() && !document.querySelector('[id^="l-"].shelf')) $('#l-none').hidden = false;
}
/* Genres. Each has its number at MyAnimeList for anime, and at TMDB for movies and for series; 0 means that kind has no such genre there. */
const GENRE = { Action: [1, 28, 10759], Adventure: [2, 12, 10759], Comedy: [4, 35, 35], Romance: [22, 10749, 0], Thriller: [41, 53, 0], Horror: [14, 27, 0], Fantasy: [10, 14, 10765], 'Sci-Fi': [24, 878, 10765], Drama: [8, 18, 18], Crime: [0, 80, 80], Mystery: [7, 9648, 9648], Isekai: [62, 0, 0], Supernatural: [37, 0, 0], 'Slice of Life': [36, 0, 0], Sports: [30, 0, 0], School: [23, 0, 0], Psychological: [40, 0, 0], 'Martial Arts': [17, 0, 0], Mecha: [18, 0, 0], Family: [0, 10751, 10751], Animation: [0, 16, 16], History: [13, 36, 0], War: [0, 10752, 10768], Music: [19, 10402, 0], Documentary: [0, 99, 99], Reality: [0, 0, 10764], Western: [0, 37, 37] };
const KIND3 = ['anime', 'movie', 'tv'], genreId = (g, k) => (GENRE[g] || [])[KIND3.indexOf(k)] || 0, genreOn = () => GENRE[ui.genre] ? ui.genre : 'Action';
const genreKinds = () => (ui.dkind ? [ui.dkind] : KIND3).filter(k => k !== 'anime' || ui.dkind || !langOn() || langOn() === 'ja');
/* Genres at the end of Discover, and below them every title of the chosen type, newest and best rated first. Tapping a genre leaves only that genre. */
const catOn = () => ui.cat && genreKinds().some(k => genreId(ui.cat, k)) ? ui.cat : '', catKinds = () => genreKinds().filter(k => !catOn() || genreId(catOn(), k)), catKey = () => JSON.stringify([catOn(), ui.dkind, langOn()]);
const catHead = () => h`<h2>Genres</h2>${catOn() ? h`<button class="see" data-do="opengenre" data-v="${catOn()}">New and upcoming</button>` : ''}`; // vikas: no heading between the genres and the titles
const catTile = x => { if (x.mal) return seasonTile(x); keep(x); const m = owned(x); return tile(m || x, [x.year || '', ui.dkind ? '' : isMovie(x) ? 'Movie' : KINDS[x.kind]].filter(Boolean).join(' · '), { label: m ? STATUS[m.list] : '' }); };
/* vikas: recently released first, highest rated first. So the years are gone through one stretch at a time, newest first, each from its highest rating down.
   Titles with too few votes for a fair rating come at the very end, most followed first. */
const catYears = k => k !== 'anime' && langOn() && langOn() !== 'en' ? [0, 1, 3, 10, 120] : [0, 1, 2, 3, 5, 10, 20, 120], catLast = k => catYears(k).length - (k === 'anime' ? 2 : 1); // MyAnimeList lists those without a rating at the end of each stretch itself
function catGet(k, step, page) {
  const y = catYears(k), day = n => localDay(now() - n * 365 * DAY), g = catOn() ? genreId(catOn(), k) : 0, end = step === y.length - 1, from = end ? '' : day(y[step + 1]), to = end ? day(0) : day(y[step]), votes = langOn() && langOn() !== 'en' ? 5 : 50;
  if (k === 'anime') return cached(['genre', g, 'span', page, from, to].join(), () => Api.animeGenre(g, 'span', page, from, to));
  const q = { kind: k, page, lang: langOn(), to, ...(g ? { gid: g } : {}), ...(end ? { sort: 'popular', below: votes } : { sort: 'rating', votes, from }) }; return cached('best' + JSON.stringify(q), () => Api.browse(q));
}
// The next titles of one kind, from where it had got to (at). Short stretches are joined, and the ones after a short one are asked for together.
async function catNext(k, at) {
  const out = []; let { step, page, done } = at;
  while (!done && out.length < 12) {
    const r = await catGet(k, step, page); out.push(...r.filter(x => x.img || DEMO)); if (r.more) { page++; continue; }
    page = 1; done = ++step > catLast(k); if (!done && out.length < 12 && k !== 'anime') for (let n = step; n <= Math.min(step + 2, catLast(k)); n++) catGet(k, n, 1).catch(() => { });
  }
  return { list: out, at: { step, page, done } };
}
function genreBox() {
  const k = keptFor('cat', catKey());
  return h`<div class="head" id="cathead">${catHead()}</div><div class="genres" id="genres">${['', ...Object.keys(GENRE).filter(g => genreKinds().some(k => genreId(g, k)))].map(g => h`<button data-do="pickcat" data-v="${g}" aria-pressed="${String(g === catOn())}">${g || 'All genres'}</button>`)}</div>
  <div id="cat" class="grid">${k ? k.list.map(catTile) : h`<p class="dim">Loading…</p>`}</div><p class="dim" id="catnote">${k ? k.note : ''}</p>${moreBtn('morecat', k && k.more)}`;
}
async function fillCat(add) {
  const el = $('#cat'), was = catKey(), k = keptFor('cat', was), live = () => el.isConnected && catKey() === was; if (!el || (k && !add)) return;
  const kinds = catKinds(), from = add && k ? k.pos : {}, got = await Promise.allSettled(kinds.map(x => catNext(x, from[x] || { step: 0, page: 1, done: false }))), bad = got.find(g => g.status === 'rejected'), good = got.filter(g => g.status === 'fulfilled').map(g => g.value); if (!live()) return;
  if (add && bad) return toast(bad.reason.message); // nothing is skipped: the same titles are asked for again next time
  const lists = good.map(g => g.list), out = new Map(), had = new Set(add && k ? k.list.map(x => x.id) : []); for (let i = 0; i < Math.max(0, ...lists.map(l => l.length)); i++) lists.forEach(l => { const x = l[i]; if (x && !had.has(x.id)) out.set(x.id, x); });
  const l = [...out.values()], note = bad ? bad.reason.message : '', more = !bad && good.some(g => !g.at.done), html = h`${l.map(catTile)}`.s; el.classList.remove('old'); $('#catnote').textContent = note; $('[data-do=morecat]').hidden = !more;
  if (add) el.insertAdjacentHTML('beforeend', html); else el.innerHTML = html || (note ? '' : '<p class="dim">Nothing is listed for this choice.</p>');
  if (!bad) kept.cat = { key: was, at: now(), list: add && k ? k.list.concat(l) : l, more, note, pos: Object.fromEntries(kinds.map((x, i) => [x, good[i].at])) };
}
const genreRows = () => [...(ottKinds(genreOn()).length ? [ottRow([langName(), ui.dkind && (langOn() ? { movie: 'movies', tv: 'series' } : { anime: 'Anime', movie: 'Movies', tv: 'Series' })[ui.dkind]].filter(Boolean).join(' '))] : []), ...genreKinds().filter(k => genreId(genreOn(), k)).flatMap(k => [['new', k === 'anime' ? 'Airing now' : 'New'], ['soon', 'Upcoming'], ['top', 'Best rated']].filter(w => w[0] !== 'top' || k === 'anime').map(([w, l]) => ({ k, w, id: 'l-' + k + '-' + w, name: l + ' · ' + [k !== 'anime' && langName(), k === 'anime' ? 'Anime' : langName() ? k === 'movie' ? 'movies' : 'series' : k === 'movie' ? 'Movies' : 'Series'].filter(Boolean).join(' ') })))];
function genreGet(r, page) {
  if (r.w === 'ott') return ottMix(page, genreOn());
  const id = genreId(genreOn(), r.k); if (r.k === 'anime') return cached(['genre', id, r.w, page].join(), () => Api.animeGenre(id, r.w, page));
  const q = { ...bestAsk(r.k, page, { when: r.w, by: 'rating', genre: '', year: '' }, r.w), gid: id }; if (r.w === 'new') q.from = localDay(now() - 120 * DAY); return cached('best' + JSON.stringify(q), () => Api.browse(q));
}
const viewGenre = () => { const l = genreRows(); setTimeout(() => { showLang(); fillGenre(); }); return h`<div class="tline">${typeBox()}${langRow()}</div>${l.map(r => rowPart(r, 'genre,' + genreOn(), 'genreall'))}${l.length ? '' : h`<div class="empty"><h3>No separate list</h3><p>${ui.dkind === 'tv' ? 'Series' : ui.dkind === 'movie' ? 'Movies' : 'Anime'} are not sorted under ${genreOn()}. Choose All to see the rest.</p></div>`}<p class="dim" id="l-none" hidden>Nothing is listed for this choice right now.</p>`; };
const fillGenre = () => fillRows(genreRows(), r => genreGet(r, 1), () => [route, genreOn()].join());
/* One row of a genre, in full. */
const genreRow = () => genreRows().find(r => ui.gall && r.k === ui.gall.k && r.w === ui.gall.w) || genreRows()[0];
const viewGenreAll = () => { const k = keptFor('genreall', gallKey()), r = genreRow(); ui.gpage = k ? k.page : 1; setTimeout(() => k ? r.w === 'ott' && $('#gall') && fillServices(k.list, [...$('#gall').children]) : fillGenreAll()); return h`<h2>${(r || {}).name || ''}</h2><div id="gall" class="grid">${k ? k.list.map(x => rowTile(r, x)) : h`<p class="dim">Loading…</p>`}</div>${moreBtn('moregenre', k && k.more)}`; };
async function fillGenreAll(add) {
  const r = genreRow(), el = $('#gall'), more = $('[data-do=moregenre]'); if (!r || !el) return;
  try {
    const got = await genreGet(r, ui.gpage), l = got.filter(x => x.img || DEMO); if (!el.isConnected) return; const html = h`${l.map(x => rowTile(r, x))}`.s, n = add ? el.children.length : 0;
    if (add) el.insertAdjacentHTML('beforeend', html); else el.innerHTML = html || '<p class="dim">Nothing is listed for this choice.</p>'; more.hidden = !got.more; if (l.length) kept.genreall = { key: gallKey(), at: now(), page: ui.gpage, more: got.more, list: add && kept.genreall ? kept.genreall.list.concat(l) : l }; if (r.w === 'ott') fillServices(l, [...el.children].slice(n));
  } catch (e) { if (!el.isConnected) return; if (add) { ui.gpage--; toast(e.message); } else el.innerHTML = h`<p class="dim">${e.message}</p>`.s; }
}
/* Which service each film is on, filled in under the poster as the answers come. */
const onNow = {};
async function fillServices(l, kids) {
  const c = watchIn();
  for (let n = 0; n < l.length && kids[n] && kids[n].isConnected; n += 6) await Promise.all(l.slice(n, n + 6).map(async (x, k) => { if (onNow[watchIn() + x.id]) return; try {
    const r = await Api.watch(x, c, 0), s = [...new Set((r.list || []).filter(p => p.how.some(h => INCLUDED.test(h))).map(p => p.name))]; if (!s.length) return; onNow[watchIn() + x.id] = s.slice(0, 2).join(', ') + (s.length > 2 ? ' +' + (s.length - 2) : '');
    const e = kids[n + k] && kids[n + k].querySelector(':scope > small'); if (e) e.textContent = onNow[watchIn() + x.id]; } catch (e) { } }));
}
function bestTile(x) {
  if (x.mal) return seasonTile(x); keep(x); if (bestWhen() === 'ott') { const m = owned(x); return tile(m || x, onNow[watchIn() + x.id] || 'Streaming now', { label: m ? STATUS[m.list] : '' }); }
  const m = owned(x), b = best(), year = (x.premiered || '').slice(0, 4), date = b.when === 'top' || !x.premiered ? x.year || '' : monthDay(x.premiered + 'T12:00') + (year !== String(new Date().getFullYear()) ? ', ' + year : '');
  return tile(m || x, [x.part || '', date, ui.dkind ? '' : isMovie(x) ? 'Movie' : KINDS[x.kind]].filter(Boolean).join(' · '), { label: m ? STATUS[m.list] : '' });
}
function bestChosen() { const b = best(); return [b.genre, b.when === 'top' && b.year, b.when === 'top' && ui.dkind === 'anime' && b.by === 'popular' && 'Most watched'].filter(Boolean); }
const bestLine = () => { const on = bestChosen(); return h`<div class="bline"><div class="seg">${WHEN.filter(w => w[0] !== 'ott' || route === 'best').map(([v, l]) => h`<button data-do="bestwhen" data-v="${v}" aria-pressed="${v === bestWhen()}">${v === 'top' && ui.dkind === 'anime' ? 'Best' : l}</button>`)}</div><button class="tool filt" data-do="bestfilter" aria-label="Filter" aria-pressed="${on.length > 0}">${icon('filter')}</button></div>${on.length ? h`<p class="chosen">${on.join(' · ')} <button class="inl" data-do="bestclear">Clear</button></p>` : ''}`; };
const bestBox = () => h`<div class="head"><h2>New and popular</h2><button class="see" data-do="gobest">See all</button></div><div id="bline">${bestLine()}</div><div id="best" class="shelf"><p class="dim">Loading…</p></div>`;
/* What is on the See all pages, kept while you look at a title and come back, or mark one: every page you loaded, and your place. Opening the page anew starts over. */
const kept = {}, bestKey = () => JSON.stringify([{ ...best(), page: 0 }, ui.dkind, watchIn()]), gallKey = () => JSON.stringify([genreOn(), ui.gall, ui.dkind, langOn(), watchIn()]);
const keptFor = (x, key) => kept[x] && kept[x].key === key && kept[x].at > now() - 18e5 ? kept[x] : null, startOver = x => { delete kept[x]; delete scrolls[x]; delete slides[x]; };
const moreBtn = (go, more) => h`<p class="morebtn"><button class="btn soft" data-do="${go}" ${raw(more ? '' : 'hidden')}>Show more</button></p>`;
const viewBest = () => { const k = keptFor('best', bestKey()); best().page = k ? k.page : 1; setTimeout(() => k ? bestWhen() === 'ott' && $('#best') && fillServices(k.list, [...$('#best').children]) : fillBest()); return h`<div class="tline">${typeBox()}<div id="langs">${langRow()}</div></div><div id="bline">${bestLine()}</div><div id="best" class="grid">${k ? k.list.map(bestTile) : h`<p class="dim">Loading…</p>`}</div>${moreBtn('morebest', k && k.more)}`; };
async function fillBest(add) {
  const el = $('#best'), key = () => JSON.stringify([best(), ui.dkind, route]), was = key(); if (!el) return; const shelf = el.className === 'shelf', more = $('[data-do=morebest]');
  try {
    const r = await bestList(best().page); if (key() !== was || !$('#best')) return; const l = shelf ? ui.dkind ? r.list.slice(0, 20) : r.lists.flatMap(l => l.filter(x => x.img || DEMO).slice(0, 8)) : r.list, html = h`${l.map(bestTile)}`.s;
    if (add) $('#best').insertAdjacentHTML('beforeend', html); else $('#best').innerHTML = html || '<p class="dim">Nothing is listed for this choice.</p>'; if (more) more.hidden = !r.more; if (!shelf && l.length) kept.best = { key: bestKey(), at: now(), page: best().page, more: r.more, list: add && kept.best ? kept.best.list.concat(l) : l }; if (bestWhen() === 'ott' && l.length) fillServices(l, [...$('#best').children].slice(add ? $('#best').children.length - l.length : 0));
  } catch (e) { if (key() !== was || !$('#best')) return; if (add) { best().page--; toast(e.message); } else $('#best').innerHTML = e.needKey ? '<p class="dim">This needs your free TMDB key. <a href="#setup">Add it in Setup</a>.</p>' : h`<p class="dim">${e.message}</p>`.s; }
}
function bestAgain() { delete kept.best; best().page = 1; if ($('#langs')) { $('#langs').innerHTML = put(langRow()); showLang(); } $('#bline').innerHTML = put(bestLine()); const e = $('#best'); e.scrollLeft = 0; e.innerHTML = '<p class="dim">Loading…</p>'; const m = $('[data-do=morebest]'); if (m) m.hidden = true; fillBest(); }
function bestSheet() {
  const b = best(), y = new Date().getFullYear(), set = (k, name, opts, cur) => h`<h4>${name}</h4><div class="wrapc">${opts.map(([v, l]) => h`<button class="chip" data-do="bestset" data-k="${k}" data-v="${v}" aria-pressed="${String(v) === String(cur)}">${l}</button>`)}</div>`, at = $('#dlg').open ? $('#dlg').scrollTop : 0;
  dialog(h`<div class="split"><h2>Filter</h2><button class="btn" data-do="close">Done</button></div>${b.when === 'top' ? h`${ui.dkind === 'anime' ? set('by', 'Order', [['rating', 'Best rated'], ['popular', 'Most watched']], b.by) : ''}<h4>Year</h4>${select('b-year', [['', 'Any year'], ...Array.from({ length: y - 1949 }, (_, i) => [y - i, y - i])], b.year, 'data-byear="1"')}` : ''}${set('genre', 'Genre', [['', 'Any'], ...Api.genres.map(g => [g, g])], b.genre)}`); $('#dlg').scrollTop = at;
}
document.addEventListener('change', e => { if (e.target.dataset.byear) { best().year = e.target.value; bestAgain(); } });

/* ---------- watch together ---------- */
let room = null, roomErr = '', roomBusy = false, votes = [], lastVote = null; const voted = new Set();
const roomCall = v => DEMO ? Api.together(v) : helper('together', { votes: v });
async function openRoom() {
  if (roomBusy) return; roomBusy = true;
  try { do { const send = votes.splice(0); let r; try { r = await roomCall(send); } catch (e) { votes.unshift(...send); throw e; } const had = new Set((room ? room.matches : r.matches).map(m => m.id)); room = r; r.voted.forEach(id => voted.add(id)); roomErr = ''; const fresh = r.matches.find(m => !had.has(m.id)); if (fresh) toast('It is a match: you both want ' + fresh.title); } while (votes.length); }
  catch (e) { roomErr = /Unknown request/.test(e.message) ? 'Your Google script needs the newest version first. The steps are at the top of Setup.' : e.message; }
  roomBusy = false; const m = $('#matches'); if (route === 'together') { if (m && $('#swipe')) m.innerHTML = put(matchList()); else render(); }
}
const same = (a, b) => a.kind === b.kind && plainTitle(a.title) === plainTitle(b.title);
const inLists = x => mine(x.id) || Object.values(S.items).find(i => i.list && same(i, x));
function roomDeck() { // what someone else liked is mixed in without saying so
  const out = [], add = x => { if (/^(tv|mv|x)\d+$/.test(x.id) && !voted.has(x.id) && !out.some(y => same(y, x))) out.push(x); }, theirs = room.deck, plan = animeFirst(Object.values(S.items).filter(i => i.list === 'plan')).map(i => ({ id: i.id, title: i.title, kind: i.kind, year: i.year, img: i.img })), hot = (ui.hot || []).filter(x => !inLists(x));
  theirs.forEach(add); plan.forEach(add); hot.forEach(add); return out.sort((a, b) => hash(a.id + today()) - hash(b.id + today()));
}
const matchList = () => h`<h2>You both want to watch</h2>${room.matches.length ? h`<div class="shelf">${room.matches.map(m => h`<div>${tile(keepCard(m), room.people.length > 1 ? 'With ' + joinWords(m.who) : null)}${inLists(m) ? '' : h`<button class="chip small" data-do="twadd" data-id="${m.id}">Add to plan</button>`}</div>`)}</div>` : h`<p class="dim">Matches show up here as soon as you both say yes.</p>`}`;
const keepCard = x => S.items[x.id] || keep({ genres: [], ids: {}, eps: [], ...x });
function viewTogether() {
  if (!DEMO && !canRefresh()) return h`<div class="empty"><h3>Log in first</h3><p>Watching together uses your Reelmark account and the people you invited.</p><a class="btn" href="#setup">Open Setup</a></div>`;
  if (!room) { if (!roomErr) { setTimeout(openRoom); return h`<p class="wait">Loading…</p>`; } const e = roomErr; roomErr = ''; return h`<div class="empty"><h3>This did not open</h3><p>${e}</p><button class="btn" data-do="retry">Try again</button></div>`; }
  if (!ui.hot) { ui.hot = []; if (Api.hasMovies()) cached('trending', Api.trending).then(l => { ui.hot = animeFirst(l); if (route === 'together' && !$('#swipe')) render(); }).catch(() => { }); }
  const l = roomDeck(), x = l[0], alone = !room.people.length;
  return h`<p class="dim">${alone ? '' : 'You and ' + joinWords(room.people) + ' each swipe on your own. Only what you both like is shown.'}</p>${alone ? h`<div class="panel"><h3>Invite someone first</h3><p>${guest() ? 'Nobody else is using Reelmark here yet.' : 'Make an invite link in Setup and send it to your brother. You can start swiping now, and matches appear once they do too.'}</p>${guest() ? '' : h`<a class="btn soft" href="#setup">Open Setup</a>`}</div>` : ''}
  ${x ? h`<section class="swipe" id="swipe" data-id="${x.id}">${l[1] ? h`<div class="scard under" aria-hidden="true">${poster(keepCard(l[1]))}</div>` : ''}<div class="scard" id="scard">${poster(keepCard(x))}<span class="yes">Yes</span><span class="no">No</span></div></section><div class="swname"><b>${T(keepCard(x))}</b><small>${[x.year, isMovie(x) ? 'Movie' : KINDS[x.kind]].filter(Boolean).join(' · ')}</small></div>
  <div class="swbtn"><button class="tool big1" data-do="vote" data-v="0" aria-label="No">${icon('close')}</button><button class="tool" data-do="unvote" aria-label="Take back the last answer" ${raw(lastVote ? '' : 'disabled')}>${icon('again')}</button><button class="tool big1 yes1" data-do="vote" data-v="1" aria-label="Yes">${icon('heart')}</button></div>` : h`<div class="empty"><h3>That is everything for now</h3><p>New titles arrive as your lists and the week's trending ones change.</p></div>`}
  <div id="matches">${matchList()}</div>`;
}
function sendVote(yes) {
  const id = $('#swipe') && $('#swipe').dataset.id; if (!id) return; const x = keepCard({ id }), el = $('#scard'), done = () => { voted.add(id); lastVote = id; votes.push({ id, v: yes ? 1 : 0, title: x.title, kind: x.kind, year: x.year, img: x.img }); render(); openRoom(); };
  if (Look.still()) return done(); el.style.transition = 'transform .24s,opacity .24s'; el.style.transform = `translateX(${yes ? 130 : -130}%) rotate(${yes ? 14 : -14}deg)`; el.style.opacity = 0; setTimeout(done, 230);
}
let grab = null;
addEventListener('pointerdown', e => { const c = e.target.closest && e.target.closest('#scard'); if (c) grab = { c, x: e.clientX, id: e.pointerId }; });
addEventListener('pointermove', e => { if (!grab || e.pointerId !== grab.id) return; const d = grab.d = e.clientX - grab.x; grab.c.style.transition = 'none'; grab.c.style.transform = `translateX(${d}px) rotate(${d / 22}deg)`; grab.c.querySelector('.yes').style.opacity = Math.max(0, d / 90); grab.c.querySelector('.no').style.opacity = Math.max(0, -d / 90); });
const letGo = e => { if (!grab || e.pointerId !== grab.id) return; const g = grab; grab = null; if (e.type === 'pointerup' && Math.abs(g.d || 0) > 90) return sendVote(g.d > 0); g.c.style.transition = 'transform .2s'; g.c.style.transform = ''; g.c.querySelectorAll('span.yes,span.no').forEach(x => { x.style.opacity = 0; }); };
addEventListener('pointerup', letGo); addEventListener('pointercancel', letGo);

/* ---------- on a title: catching up, filler and the story so far ---------- */
const longDay = t => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'long' });
function planBox(it) {
  if (!['watching', 'plan', 'hold'].includes(it.list)) return ''; const c = catchUp(it, now()); if (!c) return '';
  const per = +ui.perDay || (c.date && c.perDay <= 12 ? c.perDay : 2), end = finishBy(c.left, per, now()), late = c.date && end >= c.date, opts = [...new Set([1, 2, 3, 5, ...(c.date && c.perDay <= 12 ? [c.perDay] : [])])].sort((a, b) => a - b);
  return h`<div class="panel" id="plan" data-id="${it.id}"><h3>Catch-up plan</h3><p>${c.date ? c.perDay > 12 ? h`${c.left} episodes are too many to finish before ${c.what} on ${longDay(c.date)}.` : h`Watch <b>${c.perDay} a day</b> and you will finish before ${c.what} on ${longDay(c.date)}.` : h`${c.left} episodes, about ${dur(c.minutes)}.`}</p>
  <div class="chips">${opts.map(n => h`<button class="chip" data-do="perday" data-v="${n}" aria-pressed="${n === per}">${n} a day</button>`)}</div><p class="dim">At ${per} a day, about ${dur(c.minutes / c.left * per)}, you finish on ${new Date(end).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: new Date(end).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' })}${late ? ', which is too late for that' : ''}.</p></div>`;
}
const fillAsked = {};
async function askFiller(it) {
  const ids = [...new Set(Object.values(it.mal || {}))].filter(Boolean); if (it.kind !== 'anime' || !ids.length || !Api.episodes || fillAsked[it.id] || (it.fill && it.fill.at > now() - (it.ended ? 90 : 14) * DAY)) return; fillAsked[it.id] = true;
  try { const got = {}; for (const id of ids) got[id] = await Api.episodes(id); const f = { at: now(), ...fillerKeys(it, got) }, cur = item({ id: it.id }) || it, changed = JSON.stringify((cur.fill || {}).k || []) !== JSON.stringify(f.k); cur.fill = f; if (S.items[it.id]) { if (changed && cur.skipFill) touch(cur, now()); save(); } if (changed && location.hash === '#t-' + it.id && !busyTyping() && !$('#dlg').open) render(); } catch (e) { delete fillAsked[it.id]; }
}
const stories = {};
async function openStory(id, all) {
  const it = item({ id }), seen = { ...(it.seen || {}), ...currentSeen(it) }, past = eps(it).filter(e => epKey(e) in seen), n = all ? past.length : 6; dialog(h`<h2>Story so far</h2><p class="dim">Loading…</p>`);
  const s = stories[id] = stories[id] || await Api.story(it, [...new Set(past.map(e => e.s))]); if (!$('#dlg').open) return; const told = past.filter(e => s[epKey(e)]), l = told.slice(-n);
  dialog(h`<h2>Story so far</h2>${l.length ? h`<p class="dim">${T(it)}, only episodes you have watched.</p>${told.length > l.length ? h`<button class="btn soft" data-do="storyall" data-id="${id}">Show from the start</button>` : ''}${l.map(e => h`<div class="tale"><b>${epLabel(e)}${e.name ? ' · ' + e.name : ''}</b><p>${s[epKey(e)]}</p></div>`)}` : h`<p>Nobody has written summaries for the episodes you watched yet.</p>`}<div class="row end"><button class="btn" data-do="close">Done</button></div>`);
  if (!all) $('#dlg').scrollTop = 1e6;
}
const away = it => { const l = Object.values(it.seen || {}).filter(Boolean), d = l.length ? (now() - Math.max(...l)) / DAY : 0; return d > 30 ? h`<p class="dim">${d > 365 ? 'It has been over a year' : d > 60 ? 'It has been ' + Math.round(d / 30) + ' months' : 'It has been a month'} since you watched this. <button class="inl" data-do="story" data-id="${it.id}">Read the story so far</button></p>` : ''; };

/* ---------- tracking that has gone quiet, and earlier copies ---------- */
const quietOnes = () => Object.entries(local.beats || {}).filter(([, b]) => now() - (b.ok || b.since || now()) > 2 * DAY);
const beatNote = () => quietOnes().map(([n, b]) => h`<div class="fresh"><span><b>${n === 'Prime' ? 'Prime Video' : n} has stopped updating</b><small>${b.ok ? 'Last worked ' + fmtDay(b.ok) + '. ' : ''}${b.why || 'Nothing has arrived for 2 days.'} Open Scriptable and run Reelmark.</small></span><button class="btn soft" data-do="nobeat" data-v="${n}" aria-label="Stop checking ${n}">${icon('close')}</button></div>`);
async function goBackDialog() {
  dialog(h`<h2>Go back to an earlier day</h2><p class="dim">Loading…</p>`); const r = await helper('dailies').catch(e => { throw /Unknown/.test(e.message) ? new Error('Update your Google script first. The steps are at the top of Setup.') : e; });
  dialog(h`<h2>Go back to an earlier day</h2><p>${r.days.length ? 'Reelmark keeps a copy of each of the last 7 days. Going back changes your lists and marks on all your devices.' : 'The first copy is made tomorrow at 8 in the morning, then one every day.'}</p>${r.days.map(d => h`<button class="opt" data-do="goback" data-v="${d.slot}" data-n="${d.day}"><b>${fmtDay(d.day + 'T12:00')}</b><small>${plural(d.n, 'title')}</small></button>`)}<div class="row end" style="margin-top:14px"><button class="btn soft" data-do="close">Close</button></div>`);
}
function phraseSteps(kind) {
  return h`<ol class="steps"><li><button class="btn soft" data-do="copysay">Copy my Siri link</button></li><li>In Shortcuts, tap + and add <b>Ask for Input</b>. Choose Text, and write: What did you watch?</li><li>Add <b>URL Encode</b>. It uses the answer by itself.</li><li>Add <b>Get Contents of URL</b>. Paste the link, then with the cursor at its very end choose <b>URL Encoded Text</b> above the keyboard.</li><li>Add <b>Speak Text</b>.</li><li>Name the shortcut <b>My shows</b>.</li></ol><p>Then say "Hey Siri, My shows" and answer:</p><ul class="steps"><li>"What's next"</li><li>"I finished episode 5 of One Piece"</li><li>"Season 2 episode 3 of" and the title, or just the name of a movie</li><li>"Undo", to take the last one back</li></ul><p class="dim">This also works for JioHotstar, ZEE5, Sun NXT and ETV Win, which have no history to read. Earlier episodes are marked too.</p>`;
}
const helpPanel = () => h`<div class="panel" id="siri"><h3>Widget and Siri</h3>${DEMO ? h`<p class="dim">This works in the real app, not in this preview.</p>` : !local.helper ? h`<p class="dim">Log in first.</p>` : h`<details><summary>Watch next on your Home Screen</summary><ol class="steps"><li>Under Watch history below, tap Copy my script and paste it over your Reelmark script in Scriptable.</li><li>Press and hold the Home Screen, tap Edit, Add Widget, Scriptable, and pick the medium or large size.</li><li>Press and hold the new widget, tap Edit Widget. Script: <b>Reelmark</b>. When Interacting: <b>Run Script</b>.</li><li>Tap the tick beside an episode to mark it. Undo appears for ten minutes.</li></ol><p class="dim">iPhone decides when widgets refresh, so it can be up to half an hour behind. The buttons need iOS 17 and Scriptable 1.8 or newer.</p></details><details><summary>Ask Siri</summary>${phraseSteps()}</details>`}</div>`;

/* ---------- Appearance: every tap shows at once; the choices stay on this device (look.js) ---------- */
function viewLook() {
  const v = Look.get(), light = v.theme === 'light', on = (k, x) => String(v[k] === x); Object.keys(Look.FONTS).forEach(Look.loadFont);
  const chips = (k, l) => h`<div class="wrapc">${l.map(([x, n, css]) => h`<button class="chip" data-do="look" data-k="${k}" data-v="${x}" aria-pressed="${on(k, x)}" ${css ? h`style="font-family:${css}"` : ''}>${n}</button>`)}</div>`;
  return h`<div class="panel"><h3>Theme</h3><div class="swatches">${Object.entries(Look.THEMES).map(([k, [n, b]]) => h`<button class="sw" data-do="look" data-k="theme" data-v="${k}" aria-pressed="${on('theme', k)}"><i style="background:${b};--b:${k === 'light' ? '#17191c' : '#f3f3f4'}"></i>${n}</button>`)}</div></div>
  <div class="panel"><h3>Colour</h3><div class="inks">${Object.entries(Look.ACCENTS).map(([k, c]) => h`<button class="ink" data-do="look" data-k="accent" data-v="${k}" aria-pressed="${on('accent', k)}" aria-label="${c[0]}"><i style="background:${c[light ? 2 : 1]}"></i></button>`)}</div></div>
  <div class="panel"><h3>Font</h3>${chips('font', Object.entries(Look.FONTS).filter(([, f]) => !f[3]).map(([k, f]) => [k, f[0], f[1]]))}<h4>Bold headings</h4><p class="dim">Changes the titles; the rest stays easy to read.</p>${chips('font', Object.entries(Look.FONTS).filter(([, f]) => f[3]).map(([k, f]) => [k, f[0], f[3]]))}</div>
  <div class="panel"><h3>Text size</h3>${chips('size', Look.SIZES.map(([n, x]) => [x, n]))}</div>
  ${Look.canZoom() ? h`<div class="panel"><div class="split"><h3>Zoom</h3><b id="zoomv">${Math.round(v.zoom * 100)}%</b></div><p class="dim">Changes the size of everything, posters and buttons too. It applies when you let go.</p><div class="split"><button class="tool" data-do="zoomby" data-v="-1" aria-label="Smaller">−</button><input type="range" id="zoom" min="${Look.ZOOM[0] * 100}" max="${Look.ZOOM[1] * 100}" step="5" value="${Math.round(v.zoom * 100)}" aria-label="Zoom" aria-valuetext="${Math.round(v.zoom * 100)}%"><button class="tool" data-do="zoomby" data-v="1" aria-label="Bigger">+</button></div>${v.zoom !== 1 ? h`<button class="inl" data-do="look" data-k="zoom" data-v="1">Back to 100%</button>` : ''}</div>` : ''}
  <div class="panel"><h3>Animations</h3><p class="dim">How a page comes in. Off stops all movement in the app.</p>${chips('move', Object.entries(Look.MOVES))}<label class="tick" style="margin-top:10px"><input type="checkbox" data-look="intro" ${v.intro ? 'checked' : ''} ${v.move === 'off' ? 'disabled' : ''}>Opening animation</label></div>
  <button class="btn soft wide1" data-do="lookreset">Back to the original look</button><p class="dim">Your choices stay on this device.</p>`;
}
// While dragging only the number changes: resizing the page then would move the slider away from the finger.
document.addEventListener('input', e => { if (e.target.id === 'zoom') { $('#zoomv').textContent = e.target.value + '%'; e.target.setAttribute('aria-valuetext', e.target.value + '%'); } });
const zoomTo = n => { Look.set('zoom', n / 100); render(); setTimeout(() => { const z = $('#zoom'); if (z) z.scrollIntoView({ block: 'center' }); }, 60); };
document.addEventListener('change', e => { if (e.target.id === 'zoom') return zoomTo(+e.target.value); if (e.target.dataset.look) Look.set(e.target.dataset.look, e.target.checked); });

Object.assign(VIEWS, { look: [viewLook, 'Appearance', 'you'], tonight: [viewTonight, 'Tonight', 'home'], together: [viewTogether, 'Together', 'home'], services: [viewServices, 'Subscriptions', 'home'], best: [viewBest, 'New and popular', 'discover'], genre: [viewGenre, 'Action', 'discover'], genreall: [viewGenreAll, 'Action', 'genre'] });
const nameGenre = () => { VIEWS.genre[1] = VIEWS.genreall[1] = genreOn(); };
Object.assign(DO, {
  zoomby(d) { zoomTo(Math.round(Look.get().zoom * 100) + d.v * 5); }, look(d) { const n = +d.v; Look.set(d.k, d.k === 'size' || d.k === 'zoom' ? n : d.v); render(); if (d.k === 'move') Look.enter($('#view')); }, lookreset() { Look.reset(); render(); toast('Back to the original look'); },
  bestwhen(d) { best().when = d.v; bestAgain(); }, bestfilter() { bestSheet(); }, bestclear() { Object.assign(best(), { genre: '', year: '', by: 'rating' }); bestAgain(); },
  types(d, el) { showTypes(el.getAttribute('aria-expanded') !== 'true'); },
  bestset(d) { best()[d.k] = d.v; bestAgain(); bestSheet(); },
  picklang(d) { best().lang = d.v; local.bestLang = d.v; saveLocal(); if (route === 'best') bestAgain(); else { ui.anew = true; render(); } },
  pickcat(d) { ui.cat = d.v === catOn() ? '' : d.v; document.querySelectorAll('#genres button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.v === catOn()))); $('#cathead').innerHTML = put(catHead()); $('#cat').classList.add('old'); delete kept.cat; return fillCat(); }, // the old list stays, dimmed, until the new one is there, so the page does not jump
  async morecat(d, el) { el.disabled = true; await fillCat(true); el.disabled = false; },
  opengenre(d) { ui.genre = d.v; nameGenre(); startOver('genre'); location.hash = '#genre'; }, genreall(d) { startOver('genreall'); ui.gall = { k: d.k, w: d.v }; location.hash = '#genreall'; },
  async moregenre(d, el) { el.disabled = true; ui.gpage++; await fillGenreAll(true); el.disabled = false; },
  golang(d) { ui.dwas = ui.dkind; ui.dkind = d.k || ui.dkind; Object.assign(best(), { when: d.v, by: 'rating', genre: '', year: '' }); startOver('best'); location.hash = '#best'; },
  gobest(d) { if (d.v) Object.assign(best(), { when: d.v, by: 'popular', year: new Date().getFullYear() }); startOver('best'); location.hash = '#best'; }, async morebest(d, el) { el.disabled = true; best().page++; await fillBest(true); el.disabled = false; },
  another() { ui.tn.n++; render(); }, perday(d) { ui.perDay = d.v; const p = $('#plan'); if (p) p.outerHTML = put(planBox(item(p.dataset))); },
  vote(d) { sendVote(d.v === '1'); }, unvote() { if (!lastVote) return; const id = lastVote; lastVote = null; voted.delete(id); votes.push({ id, v: null }); render(); openRoom(); },
  async twadd(d, el) { el.disabled = true; const i = mine(d.id) || await Api.get(d.id); if (i.list) return el.remove(); change(i, T(i) + ' is in Plan to watch', x => { x.list = 'plan'; }); el.remove(); },
  story(d) { return openStory(d.id); }, storyall(d) { return openStory(d.id, true); }, names(d) { ui.names = d.id; render(); },
  skipfill(d) { const it = item(d); change(it, it.skipFill ? 'Filler counts again' : 'Filler episodes are skipped', i => { i.skipFill = !i.skipFill; i.list = i.list || 'plan'; }); render(); },
  async nobeat(d) { delete local.beats[d.v]; saveLocal(); paintFresh(); await helper('forgetBeat', { name: d.v }); },
  copysay() { copy(local.helper + '?k=' + local.token + '&f=say&q=', 'Link copied'); }, async oldday() { try { await goBackDialog(); } catch (e) { $('#dlg').close(); throw e; } },
  goback(d) { ask('Go back to ' + fmtDay(d.n + 'T12:00') + '?', 'Everything you marked or changed since then is taken back, on all your devices.', 'Go back', async () => { $('#dlg').close(); toast('Going back…'); const r = await helper('daily', { slot: d.v }), was = S; if (!r.state || !r.state.items) throw new Error('That copy could not be read.'); S = rollBack(S, r.state, now()); save(); render(); await syncNow(true); toast('Your library is as it was on ' + fmtDay(d.n + 'T12:00'), () => { S = rollBack(S, was, now()); save(); render(); syncNow(true); }); }); },
});

/* ---------- a page with your watchlists ---------- */
async function shareProfilePage() {
  if (S.settings.privateProfile) throw new Error('Your profile is private. Turn that off in Setup, Preferences, to share it.');
  if (DEMO || !local.helper || local.expired) throw new Error(DEMO ? 'This works in the real app, not in this preview.' : 'Log in first, so the page can stay up to date.'); if (oldHelper()) throw new Error('Update your Google script first. The steps are at the top of Setup.');
  if (!S.settings.name && local.me && local.me.name) { S.settings.name = local.me.name; S.settings.updated = now(); save(); }
  dialog(h`<h2>Your profile page</h2><p class="dim">Making the link…</p>`); if (!await syncNow(true)) throw new Error(syncErr || 'Could not reach your account. Try again.');
  const url = location.origin + location.pathname.replace(/[^/]*$/, '') + 'list.html#' + (await helper('share', { list: 'profile' })).id + (route === 'lists' ? '/' + ui.status + '/' + ui.kind : ''), on = S.settings.profile || PROFILE;
  dialog(h`<h2>Your profile page</h2><p>Anyone with the link can see these lists, without an account. They see titles and posters, not your ratings, notes or dates.</p>${[...Object.entries(STATUS), ['fav', 'Favourites']].map(([k, l]) => h`<label class="tick"><input type="checkbox" data-pro="${k}" ${raw(on.includes(k) ? 'checked' : '')}>${l}</label>`)}
  <div class="row" style="margin-top:12px"><a class="btn" href="${url}" target="_blank" rel="noopener">Open the page</a>${navigator.share ? h`<button class="btn soft" data-do="sendshare" data-v="${url}">${icon('share')}Send</button>` : ''}<button class="btn soft" data-do="copyshare" data-v="${url}">Copy link</button></div><p class="dim" style="margin-top:12px">The page follows your lists within a few minutes.</p><div class="row" style="justify-content:space-between"><button class="btn soft" data-do="unshare" data-id="profile">Stop sharing</button><button class="btn soft" data-do="close">Done</button></div>`);
}
let proT; document.addEventListener('change', e => { const k = e.target.dataset.pro; if (!k) return; const on = new Set(S.settings.profile || PROFILE); e.target.checked ? on.add(k) : on.delete(k); S.settings.profile = [...on]; S.settings.updated = now(); save(); clearTimeout(proT); proT = setTimeout(() => syncNow(true), 900); });
// A picture that does not load gives way to the poster.
document.addEventListener('error', e => { const i = e.target; if (!i.classList || !i.classList.contains('wide')) return; const id = (/^#t-(.+)/.exec(location.hash) || [])[1], it = id && item({ id }); if (it) i.replaceWith(document.createRange().createContextualFragment(poster(it).s)); else i.remove(); }, true);
