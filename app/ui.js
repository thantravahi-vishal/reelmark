/* Reelmark screens. Text from outside always goes through esc() (the h`` template does it) before it reaches the page. */
var local = {}; // stays on this phone: keys and helper address
const Api = window.DemoApi || RealApi, DEMO = !!window.DemoApi, $ = s => document.querySelector(s), now = () => Date.now();
let S = newState(), ui = { dkind: '', kind: 'anime', status: 'watching', sort: 'updated', month: 0, day: '', find: '', fkind: '', shown: 60, edit: false, picked: new Set(), period: 'year', pshift: 0 };
const temp = {}; // titles looked at but not added yet

const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => '&#' + c.charCodeAt(0) + ';');
class Raw { constructor(s) { this.s = s; } toString() { return this.s; } }
const raw = s => new Raw(s), put = v => v instanceof Raw ? v.s : Array.isArray(v) ? v.map(put).join('') : v === false || v == null ? '' : esc(v);
const h = (p, ...v) => raw(p.reduce((a, x, i) => a + put(v[i - 1]) + x));
const ICON = { look: 'M12 3a9 9 0 1 0 0 18c1.5 0 2-1 2-2 0-1.500 1-2.500 2.500-2.500H18c1.700 0 3-1.300 3-3.500C21 7 17 3 12 3zM7.500 12h.01M9.500 7.800h.01M14.500 7.800h.01', star: 'M12 3.500l2.600 5.400 5.900.8-4.300 4.100 1.100 5.900L12 16.800l-5.300 2.900 1.100-5.900L3.500 9.700l5.900-.8z', clock: 'M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16zM12 8v4.500l3 1.500', down: 'M6 9.500l6 6 6-6', home: 'M4 11 12 4l8 7v9h-6v-6h-4v6H4z', cal: 'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4', find: 'M10.5 4a6.5 6.5 0 1 0 0 13 6.5 6.5 0 0 0 0-13zM20 20l-4.8-4.8', lists: 'M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01', next: 'M4 10h16v10H4zM6 6.500h12M8.500 3h7', disc: 'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM15.500 8.500l-2 5-5 2 2-5z', you: 'M12 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM4 21c1-5 4-6 8-6s7 1 8 6', back: 'M15 5l-7 7 7 7', check: 'M5 12.5l4.5 4.5L19 7.5', heart: 'M12 20C5 15 3 12 3 8.500A4.500 4.500 0 0 1 12 7a4.500 4.500 0 0 1 9 1.500C21 12 19 15 12 20z', share: 'M12 15V4M8 7l4-4 4 4M6 11H5v9h14v-9h-1', again: 'M19 12a7 7 0 1 1-2-5M19 3v5h-5', close: 'M6 6l12 12M18 6 6 18', gear: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 5v4M9 15v4', plus: 'M12 5v14M5 12h14', more: 'M5 12h.01M12 12h.01M19 12h.01', paste: 'M8 5H6v15h12V5h-2M9 3h6v4H9z' };
const icon = n => raw(`<svg class="i" viewBox="0 0 24 24" aria-hidden="true"><path d="${ICON[n]}"/></svg>`);
// Anime first, then movies, then TV. Sorting is stable, so the order inside each kind stays.
const kindRank = i => Object.keys(KINDS).indexOf(i.kind), animeFirst = (list, of = x => x) => list.slice().sort((a, b) => kindRank(of(a)) - kindRank(of(b)));
const T = it => titleOf(it, it.kind === 'anime' ? S.settings.titleLang : 'en');
// One formatter each, kept: making a new one for every date is what made long pages slow to open.
const dayF = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' }), timeF = new Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' }), monthF = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
const fmtDay = t => dayF.format(new Date(t));
const fmtTime = t => timeF.format(new Date(t));
const dur = m => m >= 1440 ? Math.floor(m / 1440) + 'd ' + Math.round(m % 1440 / 60) + 'h' : m >= 60 ? Math.floor(m / 60) + 'h ' + Math.round(m % 60) + 'm' : Math.round(m) + 'm';
const plural = (n, w) => n.toLocaleString() + ' ' + w + (n === 1 ? '' : 's');
const uid = () => now().toString(36) + Math.random().toString(36).slice(2, 7);

/* ---------- posters: the real image when there is one, a drawn one otherwise ---------- */
function hash(s) { let x = 7; for (const c of String(s)) x = (x * 31 + c.charCodeAt(0)) >>> 0; return x; }
function drawn(it) {
  const P = [['#12355b', '#f2b84b', '#e4572e', '#fff3d6'], ['#3d0e2c', '#f58a9c', '#ffd45e', '#ffe9ee'], ['#0f4c4a', '#f4e3b5', '#ee7d45', '#f7f1df'], ['#46237a', '#ffcf56', '#ff6b8b', '#fbeeff'], ['#8a1c2b', '#ffd9a0', '#26153a', '#fff1dc'], ['#1b4079', '#cbe7f2', '#ff7f50', '#f4fbff'], ['#26221d', '#e8c07d', '#c8452d', '#f7ecd8'], ['#0b5d8a', '#ffe28a', '#f45d6c', '#f0fbff']];
  const n = hash(it.id + it.title), [a, b, c, d] = P[n % P.length], k = (n >>> 4) % 6, r = i => (n >>> i) % 40;
  const art = [
    `<circle cx="${60 + r(3)}" cy="92" r="42" fill="${b}"/><path d="M0 170 40 110 78 158 122 96 160 150V240H0z" fill="${c}"/><path d="M0 196 52 150 96 190 160 160V240H0z" fill="${a}" stroke="${c}" stroke-width="2"/>`,
    `<g fill="${c}">${[0, 1, 2, 3, 4, 5].map(i => `<rect x="${i * 27}" y="${92 + ((n >>> i * 3) % 60)}" width="25" height="160"/>`).join('')}</g><g fill="${b}">${Array.from({ length: 18 }, (_, i) => `<rect x="${6 + (i % 6) * 27}" y="${160 + Math.floor(i / 6) * 16}" width="${(n >>> i) % 2 ? 5 : 12}" height="7"/>`).join('')}</g><circle cx="118" cy="50" r="17" fill="${d}"/>`,
    `<path d="M14 128Q80 56 146 128 80 200 14 128z" fill="${d}"/><circle cx="80" cy="128" r="31" fill="${c}"/><circle cx="80" cy="128" r="14" fill="${a}"/><circle cx="90" cy="118" r="5" fill="${d}"/>`,
    `<circle cx="80" cy="96" r="52" fill="${c}"/>${[0, 1, 2, 3].map(i => `<path d="M-10 ${138 + i * 22}q22 -16 45 0t45 0 45 0 45 0V260H-10z" fill="${[b, c, d, b][i]}" opacity="${.95 - i * .1}"/>`).join('')}`,
    `<path d="M80 40 146 200H14z" fill="${b}"/><path d="M80 40 146 200H80z" fill="${c}"/><circle cx="80" cy="132" r="17" fill="${a}"/><circle cx="80" cy="132" r="7" fill="${d}"/>`,
    `<path d="M50 240V120a30 30 0 0 1 60 0V240z" fill="${b}"/><path d="M62 240V126a18 18 0 0 1 36 0V240z" fill="${a}"/><path d="M62 240 20 260H140L98 240z" fill="${d}"/><circle cx="${20 + r(5)}" cy="54" r="5" fill="${d}"/><circle cx="130" cy="${70 + r(2)}" r="4" fill="${d}"/><circle cx="110" cy="40" r="3" fill="${d}"/>`][k];
  const words = T(it).split(' '), lines = ['']; words.forEach(w => { const l = lines.length - 1; if (lines[l] && (lines[l] + ' ' + w).length > 12) lines.push(w); else lines[l] = (lines[l] + ' ' + w).trim(); });
  const long = Math.max(...lines.map(l => l.length)), fs = Math.min(18, 190 / Math.max(long, 6));
  return raw(`<svg viewBox="0 0 160 240" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${esc(T(it))}"><rect width="160" height="240" fill="${a}"/>${art}<g class="cap"><rect y="${236 - lines.slice(0, 4).length * fs * 1.2 - 10}" width="160" height="200" fill="${a}"/><g fill="${d}" font-family="Outfit,Arial,sans-serif" font-weight="800" font-size="${fs}">${lines.slice(0, 4).map((l, i, x) => `<text x="12" y="${230 - (x.length - 1 - i) * fs * 1.2}">${esc(l)}</text>`).join('')}</g></g></svg>`);
}
const poster = it => h`<span class="poster">${it.img && /^https:/.test(it.img) ? h`<img src="${it.img}" alt="" loading="lazy" decoding="async" data-id="${it.id}" data-title="${it.title}">` : drawn(it)}</span>`;
const glow = it => h`<span class="glow" aria-hidden="true">${poster(it)}</span>`; // the poster as coloured light behind it
addEventListener('error', e => { const i = e.target; if (i.tagName === 'IMG' && i.dataset.id) i.outerHTML = drawn({ id: i.dataset.id, title: i.dataset.title }).s; }, true);

const mine = id => { const i = S.items[id]; return i && i.list ? i : null; };
const card = (it, note, tag) => tile(it, note, { label: tag || '' });
const chips = (name, opts, cur) => h`<div class="chips">${opts.map(([v, l]) => h`<button class="chip" data-do="set" data-k="${name}" data-v="${v}" aria-pressed="${String(v) === String(cur)}">${l}</button>`)}</div>`;
const select = (id, opts, cur, attr) => h`<select id="${id}" ${raw(attr || '')}>${opts.map(([v, l]) => h`<option value="${v}" ${raw(String(v) === String(cur) ? 'selected' : '')}>${l}</option>`)}</select>`;
const bars = (rows, fmt) => { const top = Math.max(1, ...rows.map(r => r[1])); return h`<div class="bars">${rows.map(r => h`<div><span>${r[0]}</span><i style="width:${r[1] ? Math.max(3, r[1] / top * 100) : 0}%"></i><span>${(fmt || dur)(r[1])}</span></div>`)}</div>`; };

/* ---------- saving ---------- */
const db = { open: () => new Promise((ok, no) => { const r = indexedDB.open('reelmark', 1); r.onupgradeneeded = () => r.result.createObjectStore('kv'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); }) };
async function store(mode, f) { const d = await (db.p = db.p || db.open()); return new Promise((ok, no) => { const t = d.transaction('kv', mode), r = f(t.objectStore('kv')); t.oncomplete = () => ok(r.result); t.onerror = () => no(t.error); }); }
let saveT, syncT, saveFailed = false;
function save() {
  clearTimeout(saveT); saveT = setTimeout(flush, 250);
  if (local.helper) { clearTimeout(syncT); syncT = setTimeout(() => syncNow(true), 8000); }
}
async function flush() { clearTimeout(saveT); saveT = 0; try { await store('readwrite', s => s.put(S, 'state')); saveFailed = false; } catch (e) { if (!saveFailed) toast('This browser is not letting the app save. Download a backup from You.'); saveFailed = true; } }
const saveLocal = () => { try { localStorage.setItem('reelmark-local', JSON.stringify(local)); } catch (e) { } };
document.addEventListener('visibilitychange', () => { if (document.hidden) { if (saveT) flush(); } else if (local.helper) syncNow(true); });

let undoFn = null, toastT;
function toast(msg, undo) { undoFn = undo || null; $('#toast').innerHTML = h`<span>${msg}</span>${undo ? h`<button data-do="undo">Undo</button>` : h`<span style="width:8px"></span>`}`; $('#toast').classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => $('#toast').classList.remove('on'), undo ? 6000 : 4500); }
function change(it, msg, fn) { const before = JSON.stringify(it), was = !!S.items[it.id]; if (!was) { it.added = now(); it.seen = it.seen || {}; S.items[it.id] = it; delete S.deleted[it.id]; }
  fn(it); touch(it); save();
  if (msg) toast(msg, () => { const old = JSON.parse(before); if (was) S.items[it.id] = touch(putBack(old, S.items[it.id], now()), now()); else { delete S.items[it.id]; S.deleted[it.id] = now(); temp[it.id] = old; } save(); render(); });
  if (!was && it.kind === 'anime' && !it.titles) nameAnime(it.id); }
async function nameAnime(id) { try { const r = await Api.animeTitles(S.items[id]); const it = S.items[id]; if (r && it) { it.titles = r.titles; if (r.mal && !it.mal) it.mal = { 1: r.mal }; touch(it); save(); } } catch (e) { } }

/* ---------- home ---------- */
const eps = it => (it.eps || []);
const leftOf = i => { const p = progress(i, now()); return p.aired - p.seen; };
const watchQueue = () => upNext(S, now());
function viewHome() {
  const all = Object.values(S.items).filter(i => i.list), t = now();
  if (!all.length) return h`<div class="empty"><h3>Your library is empty</h3><p>Search for something you are watching, or bring your history from another tracker.</p><div class="row" style="justify-content:center"><a class="btn" href="#search">Find a title</a><a class="btn soft" href="#setup">Import history</a></div></div>
    ${!Api.hasMovies() ? keyCard() : ''}`;
  const queue = watchQueue();
  const seen1 = new Set(), soon = schedule(S, t, t + 60 * DAY, ['watching', 'plan', 'done']).filter(x => !seen1.has(x.it.id) && seen1.add(x.it.id)).slice(0, 20), recent = lastWatched(S, 10);
  return h`${oldHelper() ? h`<div class="panel"><p>Your Google script needs an update before iPhone history can arrive.</p><a class="btn soft" href="#setup">Show me how</a></div>` : ''}${movedNote()}${lastNote()}${filledNote()}
  <div class="head first"><h2>Watch next</h2><a class="see" href="#next">See all</a></div>${queue.length ? h`<div class="shelf" id="s-next">${queue.slice(0, 30).map(x => ticket(x.i, x.e))}</div>` : h`<p class="dim">You are caught up on everything you are watching.</p>`}
  ${quick()}${freshRow()}
  ${recent.length ? row('Recently watched', 's-recent', recent.map(e => tile(e.it, monthDay(e.ts) + (e.ep ? ', ' + epLabel(e.ep) : ''), { label: '' })), h`<a class="see" href="#history">See all</a>`) : ''}
  ${soon.length ? row('Airing next', 's-soon', soon.map(x => tile(x.it, monthDay(x.t) + (x.allDay ? '' : ', ' + fmtTime(x.t)), { label: x.ep ? epLabel(x.ep) : 'Release' })), h`<a class="see" href="#calendar">See all</a>`) : ''}
  ${PLAN.map(([k, name]) => { const l = sortItems(all.filter(i => i.kind === k && i.list === 'plan'), 'added', S.settings.titleLang, t); return l.length ? row('Plan to watch · ' + name, 's-plan-' + k, l.slice(0, 20).map(i => tile(i)), seeList(k, 'plan')) : ''; })}`;
}
/* ---------- suggestions, one row for each kind, from what you completed, plan and are watching ---------- */
const PLAN = [['anime', 'Anime'], ['movie', 'Movies'], ['tv', 'TV']], PICKS = [['anime', 'Anime'], ['movie', 'Movies'], ['tv', 'Series']], picks = {};
const today = () => Math.floor(now() / DAY), pickKey = k => 'reelmark-picks-' + k;
function pickCards(k) {
  const p = picks[k]; if (!p) return h`<p class="dim">Loading…</p>`; if (p.error) return p.error.needKey ? h`<p class="dim">Suggestions need your free TMDB key. <a href="#setup">Add it in Setup</a>.</p>` : h`<p class="dim">${p.error.message}</p>`;
  const all = rankRecs(S, p.v).filter(x => x.kind === k), good = all.filter(x => x.img || DEMO).filter(x => x.siteRating >= 6.5), l = (good.length > 5 ? good : all).slice(0, 20); l.forEach(keep);
  return l.length ? l.map(recCard) : h`<p class="dim">Nothing to suggest right now.</p>`;
}
let picking = false;
async function loadPicks() {
  if (picking) return; picking = true; try { await fetchPicks(); } finally { picking = false; }
}
async function fetchPicks() {
  for (const [k] of PICKS) {
    if (!picks[k] && !DEMO) try { const x = JSON.parse(localStorage.getItem(pickKey(k))); if (x && x.v) picks[k] = x; } catch (e) { }
    const p = picks[k], seeds = seedsOf(S, k, today()); if (p && !p.error) drawPicks(k); if (p && !p.error && p.day === today() && p.n >= seeds.length) continue; // once a day, or sooner when your lists have grown
    try {
      let v = seeds.length ? await Api.recs(seeds) : []; if (rankRecs(S, v).filter(x => x.kind === k).length < 8) v = v.concat(await Api.browse({ kind: k, sort: 'rating' }));
      v = v.filter(x => x.kind === k).map(x => ({ ...x, summary: '' })); picks[k] = { day: today(), n: seeds.length, v }; if (!DEMO) try { localStorage.setItem(pickKey(k), JSON.stringify(picks[k])); } catch (e) { }
    } catch (e) { if (!p || !p.v) picks[k] = { error: e }; }
    drawPicks(k);
  }
}
function drawPicks(k) { const el = $('#pick-' + k); if (el) { const x = el.scrollLeft; el.innerHTML = put(pickCards(k)); el.scrollLeft = x; } }
const lastSeen = i => Math.max(i.added || 0, ...Object.values(currentSeen(i)));
const keyCard = () => h`<div class="panel" style="margin-top:14px"><h3>Turn on movies and recommendations</h3><p>TV and anime work right away. Movies, charts and recommendations need a free TMDB key, which takes about two minutes to get.</p><a class="btn" href="#setup">Add the key</a></div>`;
function clock(t) { let s = Math.max(0, Math.floor((t - now()) / 1000)); const p = [[Math.floor(s / 86400), 'days'], [Math.floor(s % 86400 / 3600), 'hours'], [Math.floor(s % 3600 / 60), 'min']]; if (!p[0][0]) { p.shift(); p.push([s % 60, 'sec']); } return h`${p.map(x => h`<span><b>${pad(x[0])}</b>${x[1]}</span>`)}`; }
setInterval(() => document.querySelectorAll('[data-t]').forEach(e => { e.innerHTML = clock(+e.dataset.t); }), 1000);
/* A poster for the sideways rows: year and public rating on it, how far you are, and a short label when there is something to know. */
const monthDay = t => monthF.format(new Date(t));
function label(it, e) {
  const today = localDay(now()), day = it.premiered || ''; if (isMovie(it)) return day > today ? 'Coming soon' : day > localDay(now() - 30 * DAY) ? 'New release' : '';
  if (!eps(it).length) return day > today ? 'Coming soon' : ''; const p = progress(it, now()), left = p.aired - p.seen, more = upcomingEp(it, now()); e = e || nextEp(it, now());
  if (!p.aired || (!left && more && it.list === 'plan')) return 'Coming soon'; if (!left) return ''; if (e && epTime(e) > now() - 7 * DAY) return 'New episode';
  return !more && left > 1 && it.eps.some(x => epTime(x) > now() - 120 * DAY && epTime(x) <= now()) ? 'Binge ready' : '';
}
function years(it) { if (isMovie(it) || !eps(it).length) return it.year || ''; const last = Math.max(...it.eps.map(e => epTime(e)).filter(t => t && t < 9e15)), y = new Date(last).getFullYear(); return !it.year ? '' : !it.ended ? it.year + ' - Now' : y > it.year ? it.year + ' - ' + y : it.year; }
/* Public ratings. TVmaze has none for many new shows, so those are looked up on TMDB, then MyAnimeList, and kept on this device for a week. */
const RATES = 'reelmark-rates', rates = (() => { try { return JSON.parse(localStorage.getItem(RATES)) || {}; } catch (e) { return {}; } })(), rateQ = new Set(); let rating = 0;
const rateOf = it => it.siteRating || (rates[it.id] || [])[0] || 0, stars = it => { const r = rateOf(it); if (!it.siteRating) askRate(it); return r ? h`<i class="star">★</i> ${r.toFixed(1)}` : ''; };
function askRate(it) {
  const old = rates[it.id]; if (!Api.score || !/^tv/.test(it.id) || rateQ.has(it.id) || (old && old[1] > now() - (old[0] ? 7 : 2) * DAY)) return; rateQ.add(it.id);
  if (rating < 4) { rating++; setTimeout(nextRate, 300); }
}
async function nextRate() {
  for (const id of rateQ) {
    if (rateQ[id]) continue; rateQ[id] = true; const it = S.items[id] || temp[id];
    try { if (it) { rates[id] = [await Api.score(it), now()]; localStorage.setItem(RATES, JSON.stringify(rates)); if (rates[id][0]) document.querySelectorAll('[data-rate-of="' + id + '"]').forEach(e => { e.innerHTML = put(stars(it)); }); } } catch (e) { } // tried again next time the app opens
  }
  rating--;
}
function face(it, o = {}) {
  const p = !isMovie(it) && it.list && eps(it).length ? progress(it, now()) : null, tag = o.label != null ? o.label : label(it);
  return h`<span class="pw">${poster(it)}${tag ? h`<span class="tag">${tag}</span>` : ''}${o.count ? h`<span class="count">${o.count}</span>` : ''}<span class="ov"><span><span data-rate-of="${it.id}">${stars(it)}</span>${it.list && it.rating ? h`<small>You ${it.rating}</small>` : ''}</span>${p && p.aired ? h`<span class="bar"><span class="meter"><i style="width:${p.seen / p.aired * 100}%"></i></span>${p.seen}/${p.aired}</span>` : ''}</span></span>`;
}
const tile = (it, note, o) => h`<a class="pc" href="#t-${it.id}">${face(it, o)}<b>${T(it)}</b><small>${note == null ? years(it) : note}</small></a>`;
const row = (title, id, cards, see) => h`<div class="head"><h2>${title}</h2>${see || ''}</div><div class="shelf" id="${id}">${cards}</div>`;
const seeList = (kind, status) => h`<button class="see" data-do="golist" data-kind="${kind}" data-v="${status}">See all</button>`;
function ticket(it, e) {
  const p = progress(it, now());
  return h`<div class="ticket"><a class="t pc" href="#t-${it.id}">${face(it, { label: label(it, e), count: e ? p.aired - p.seen : 0 })}<b>${T(it)}</b></a>
  <div class="mark"><small>${e ? epLabel(e) : 'Movie'}${activeRewatch(it) ? ', again' : ''}</small><button class="stub" data-do="tear" data-id="${it.id}" data-ep="${e ? epKey(e) : 'm'}" aria-label="Mark ${T(it)} ${e ? epLabel(e) : ''} as watched">${icon('check')}</button></div></div>`;
}
async function fill(sel, job, draw) { try { const r = await job(), el = $(sel); if (el) el.innerHTML = r.length ? h`${r.map(draw)}`.s : '<p class="dim">Nothing to show right now.</p>'; } catch (e) { const el = $(sel); if (el) el.innerHTML = e.needKey ? '<p class="dim">Movies need your free TMDB key. <a href="#setup">Add it in Setup</a>.</p>' : h`<p class="dim">${e.message}</p>`.s; } }

/* ---------- up next ---------- */
const NEW = 14 * DAY, freshEps = (it, t) => eps(it).filter(e => epTime(e) <= t && epTime(e) > t - NEW && !(epKey(e) in currentSeen(it))).length;
function epRow(it, e, note) {
  const p = progress(it, now()), left = p.aired - p.seen;
  return h`<div class="ticket urow"><a href="#t-${it.id}"><span class="up">${poster(it)}${e && left ? h`<span class="count">${left}</span>` : ''}</span><span class="ub"><b>${T(it)}</b><span class="ue">${e ? epLabel(e) : 'Movie'}${it.runtime ? h`<small>${it.runtime}m</small>` : ''}${note ? h`<em>${note}</em>` : ''}</span>${epName(S, it, e) ? h`<small class="un">${e.name}</small>` : ''}${e ? h`<span class="bar"><span class="meter"><i style="width:${p.aired ? p.seen / p.aired * 100 : 0}%"></i></span><small>${p.seen}/${p.aired}${it.runtime && left ? ' · ' + dur(left * it.runtime) + ' left' : ''}</small></span>` : ''}</span></a><button class="stub" data-do="tear" data-id="${it.id}" data-ep="${e ? epKey(e) : 'm'}" aria-label="Mark ${T(it)} ${e ? epLabel(e) : ''} as watched">${icon('check')}</button></div>`;
}
function viewNext() {
  const t = now(), queue = watchQueue(), out = x => x.e ? freshEps(x.i, t) : 0, fresh = queue.filter(out), rest = queue.filter(x => !out(x));
  const start = animeFirst(Object.values(S.items).filter(i => i.list === 'plan' && !isMovie(i)).map(i => ({ i, e: nextEp(i, t) })).filter(x => x.e).sort((a, b) => (b.i.siteRating || 0) - (a.i.siteRating || 0)), x => x.i);
  const part = (name, l, note, see) => l.length ? h`<div class="head"><h2>${name} <span class="n">${l.length}</span></h2>${see || ''}</div>${l.slice(0, see ? 10 : 200).map(x => epRow(x.i, x.e, note && note(x)))}` : '';
  return h`<div class="stack">${part('New episodes', fresh, x => x.e.n === 1 && x.e.s > 1 ? 'New season' : out(x) > 1 ? out(x) + ' new' : 'New')}${part('Watch next', rest)}${part('Start watching', start, null, start.length ? seeList(start[0].i.kind, 'plan') : '')}${queue.length || start.length ? '' : h`<div class="empty"><h3>You are all caught up</h3><p>New episodes of what you watch show up here.</p><a class="btn" href="#discover">Find something new</a></div>`}</div>`;
}
function viewUpcoming() {
  const t = now(), by = new Map(), today = localDay(t), next = localDay(t + DAY); schedule(S, t, t + 60 * DAY).slice(0, 80).forEach(x => { const k = localDay(x.t); by.set(k, [...(by.get(k) || []), x]); });
  if (!by.size) return h`<div class="empty"><h3>Nothing scheduled</h3><p>Release dates of titles on your lists show up here.</p></div>`;
  return h`${[...by].map(([k, l]) => h`<h3 class="day">${k === today ? 'Today' : k === next ? 'Tomorrow' : fmtDay(k + 'T12:00')}</h3>${l.map(x => line(x.it, x.ep ? epLabel(x.ep) + (epName(S, x.it, x.ep) ? ' · ' + x.ep.name : '') : 'Release', x.allDay ? '' : fmtTime(x.t)))}`)}`;
}

/* ---------- calendar ---------- */
function viewCalendar() {
  const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() + ui.month); d.setHours(0, 0, 0, 0);
  const end = new Date(d); end.setMonth(end.getMonth() + 1);
  const sch = schedule(S, +d, +end), by = {}; sch.forEach(x => { (by[localDay(x.t)] = by[localDay(x.t)] || []).push(x); });
  const today = localDay(now()), cells = Array.from({ length: (d.getDay() + 6) % 7 }, () => h`<span></span>`);
  for (const x = new Date(d); x < end; x.setDate(x.getDate() + 1)) { const k = localDay(x), n = (by[k] || []).length; cells.push(h`<button class="${k === today ? 'today' : ''}" data-do="day" data-v="${k}" aria-pressed="${ui.day === k}" aria-label="${fmtDay(+x)}, ${plural(n, 'release')}">${x.getDate()}${n ? h`<i>${n}</i>` : ''}</button>`); }
  const days = ui.day ? [ui.day] : Object.keys(by).filter(k => ui.month !== 0 || k >= today);
  return h`<div class="month"><button class="btn soft" data-do="month" data-v="-1">Earlier</button><h2>${d.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })}</h2><button class="btn soft" data-do="month" data-v="1">Later</button></div>
  <div class="cal">${['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(x => h`<small>${x}</small>`)}${cells}</div>
  ${days.map(k => h`<h3 style="margin:22px 0 6px">${fmtDay(k + 'T12:00:00')}</h3>${(by[k] || []).map(x => line(x.it, (x.ep ? epLabel(x.ep) + (epName(S, x.it, x.ep) ? ' · ' + x.ep.name : '') : 'Release'), x.allDay ? '' : fmtTime(x.t)))}${!by[k] ? h`<p class="dim">Nothing from your lists on this day.</p>` : ''}`)}
  ${!days.length ? h`<p class="dim" style="margin-top:18px">Nothing more from your lists this month.</p>` : ''}
  <div class="panel" style="margin-top:22px"><h3>Get these in your phone's calendar</h3><p>Every entry carries an alert, so your iPhone and Apple Watch can notify you when something airs.</p><div class="row">${local.helper ? h`<button class="btn" data-do="copyfeed" data-v="ical">Copy the live link</button>` : ''}<button class="btn soft" data-do="dl" data-v="ics">Download calendar file</button></div>${local.helper ? '' : h`<p style="margin-top:10px"><small>A file is a one-time copy. For a calendar that updates itself, <a href="#setup">set up the Google helper</a>.</small></p>`}</div>`;
}
const line = (it, sub, end) => h`<a class="line" href="#t-${it.id}">${poster(it)}<span><b>${T(it)}</b><small>${sub}</small></span><small>${end}</small></a>`;

/* ---------- discover ---------- */
function viewDiscover() {
  const k = ui.dkind, on = x => !k || k === x;
  return h`<div id="aura" aria-hidden="true"></div>${langRow()}<div id="hero"><div class="slides"><div class="slide"></div></div></div>
  ${langOn() ? langPage() : h`${on('anime') ? seasonRow() : ''}
  ${PICKS.filter(x => on(x[0])).map(([k, name]) => row(name + ' for you', 'pick-' + k, pickCards(k)))}
  ${ottBox()}
  ${bestBox()}
  ${row('Trending · this week', 'trending', h`<p class="dim">Loading…</p>`, h`<button class="see" data-do="gobest" data-v="top">See all</button>`)}
  ${on('movie') ? row('In theatres', 'theatres', h`<p class="dim">Loading…</p>`) : ''}
  ${k === 'movie' ? '' : row('New on TV today', 'today', h`<p class="dim">Loading…</p>`)}`}
  ${genreBox()}`;
}
function viewSearch() {
  return h`<form class="searchbar" data-form="search"><input id="q" type="search" enterkeyhint="search" placeholder="Title, or a link you copied" value="${ui.find}" aria-label="Search" autocomplete="off"><button type="button" class="btn soft" data-do="paste" aria-label="Paste and search">${icon('paste')}</button></form>
  <div id="results">${ui.find ? h`<p class="dim">Searching…</p>` : h`<p class="dim">Type any part of a name, in English or Japanese, or paste a link to a title.</p>`}</div>`;
}
const seasonNow = () => { const l = animeSeasons(now()); return l.find(x => x.key === ui.animeSeason) || l[0]; };
function seasonRow() {
  const cur = seasonNow();
  return h`<div class="head first"><h2 id="s-name">${cur.label} anime</h2><button class="see" id="s-all" data-do="seasonall">${ui.seasonAll ? 'Show less' : 'See all'}</button></div>
  <div class="chips" id="s-chips">${animeSeasons(now()).map((x, i) => h`<button class="chip" data-do="pickseason" data-v="${x.key}" aria-pressed="${String(x.key === cur.key)}">${x.label}${i < 2 ? h`<i class="when">${i ? 'Next' : 'Airing now'}</i>` : ''}</button>`)}</div><div id="season" class="${ui.seasonAll ? 'grid' : 'shelf'}"><p class="dim">Loading…</p></div>`;
}
const seasonOwned = x => { const names = [x.title, ...Object.values(x.titles)].filter(Boolean).map(t => plainTitle(seasonOf(t).base)); return Object.values(S.items).find(i => i.list && isMovie(i) === isMovie(x) && Object.values(i.mal || {}).includes(x.mal)) || Object.values(S.items).find(i => i.list && isMovie(i) === isMovie(x) && (i.kind === 'anime' || isMovie(i)) && [i.title, ...Object.values(i.titles || {})].some(t => t && names.includes(plainTitle(seasonOf(t).base)))); };
let seasonList = {};
function seasonTile(x, alias) {
  seasonList[x.id] = x; const m = seasonOwned(x), soon = x.waiting || x.premiered > localDay(now()), note = typeof alias === 'string' ? alias : soon && x.premiered ? monthDay(x.premiered + 'T12:00') : x.year || '';
  const inside = h`<span class="pw">${poster(x)}${m || soon ? h`<span class="tag">${m ? STATUS[m.list] : 'Coming soon'}</span>` : ''}${x.siteRating ? h`<span class="ov"><span><i class="star">★</i> ${x.siteRating.toFixed(1)}</span></span>` : ''}</span><b>${T(x)}</b><small>${note}</small>`;
  return m ? h`<a class="pc" href="#t-${m.id}">${inside}</a>` : h`<button class="pc" data-do="openseason" data-id="${x.id}">${inside}</button>`;
}
// The row shows the first page; "See all" reads the rest of the season.
// A show from TMDB, shown as the season that started: its poster, its year and the day it began.
function startTile(x) { keep(x); const m = owned(x), soon = x.began > localDay(now()); return tile({ ...x, id: (m || x).id, year: +x.began.slice(0, 4), img: x.cover || x.img, titles: m && m.titles }, [x.part, monthDay(x.began + 'T12:00')].filter(Boolean).join(' · '), { label: m ? STATUS[m.list] : soon ? 'Coming soon' : x.part ? '' : 'New' }); }
// Whatever was saved shows at once, even if it is old, and is replaced when newer data arrives. Otherwise MyAnimeList gets a short head start, then TMDB runs beside it and the first to answer fills the row.
async function fillSeason() {
  const cur = seasonNow(), all = !!ui.seasonAll, live = () => $('#season') && seasonNow().key === cur.key && !!ui.seasonAll === all; let got = [], from = '';
  const draw = more => { const el = $('#season'); if (!el) return; const left = el.scrollLeft; el.innerHTML = got.length ? h`${(all ? got : got.slice(0, 25)).map(x => x.mal ? seasonTile(x) : startTile(x))}${more ? h`<p class="dim">Loading more…</p>` : ''}`.s : '<p class="dim">Nothing is listed for this season yet.</p>'; el.scrollLeft = left; };
  const put = (who, list, more) => { if (!live() || (from && from !== who)) return false; from = who; got = list; draw(more); return true; };
  const old = savedSeason(cur), backup = Api.seasonAlt && Api.hasMovies();
  try {
    let r = old && old.r, alt = old && old.alt;
    if (old) { got = r.list; draw(all && r.more); }
    if (!old || !old.fresh) {
      const mal = cached('season' + cur.key, () => firstPage(cur)).then(r => { if (!r.list.length && backup) throw new Error('Nothing listed'); put('mal', r.list, all && r.more); return { r, alt: false }; });
      const td = backup && new Promise(ok => setTimeout(ok, 600)).then(() => from === 'mal' ? mal : cached('alt' + cur.key, () => firstPage(cur, false, true, l => old || put('alt', l, false))).then(r => { if (!r.list.length) throw new Error('Nothing listed'); put('alt', r.list, false); return { r, alt: true }; }));
      const first = await Promise.any(td ? [mal, td] : [mal]).catch(e => { if (e.errors.every(x => x.message === 'Nothing listed')) return { r: { list: [], more: false } }; throw e.errors[0]; });
      if (!live()) return; const done = from === 'alt' && !first.alt ? await td : first; r = done.r; alt = done.alt; got = r.list; draw(all && r.more);
    }
    if (!live()) return;
    if (all && !alt) for (let n = 2; r.more && n <= 12; n++) { r = await cached('season' + cur.key + n, () => Api.season(cur.year, cur.name, n)); if (!live()) return; const ids = new Set(got.map(x => x.id)); got = got.concat(r.list.filter(x => !ids.has(x.id))); draw(r.more); }
    nearSeasons();
  } catch (e) { if (live()) { const old = $('#season').querySelector('p'); if (got.length) { if (old) old.textContent = 'The rest could not be loaded. Try again in a minute.'; } else $('#season').innerHTML = '<p class="dim">This season could not be loaded.</p><button class="btn soft" data-do="pickseason" data-v="' + cur.key + '">Try again</button>'; } }
}
// The start of each season is kept, and the other seasons are fetched ahead, so switching is instant. A copy under a day old is not fetched again.
const seasonKey = (x, alt) => 'reelmark-season-' + x.key + (alt ? '-tmdb' : '');
function savedSeason(x) { return [false, true].map(alt => { try { const v = JSON.parse(localStorage.getItem(seasonKey(x, alt))); return v && { r: v.r, t: v.t, alt, fresh: now() - v.t < DAY }; } catch (e) { return null; } }).filter(Boolean).sort((a, b) => b.fresh - a.fresh || (a.fresh ? a.alt - b.alt : b.t - a.t))[0]; }
async function firstPage(x, quiet, alt, part) { const r = await (alt ? Api.seasonAlt(x.year, x.name, part, quiet) : Api.season(x.year, x.name, 1, quiet)); if (r.list.length && !r.missed && !DEMO) try { localStorage.setItem(seasonKey(x, alt), JSON.stringify({ t: now(), r })); } catch (e) { } return r; }
let ahead = false;
async function nearSeasons() {
  if (ahead || DEMO) return; ahead = true; const l = animeSeasons(now()), backup = !!Api.seasonAlt && Api.hasMovies();
  try { Object.keys(localStorage).filter(k => k.startsWith('reelmark-season-') && !l.some(x => k.startsWith(seasonKey(x)))).forEach(k => localStorage.removeItem(k)); } catch (e) { }
  for (const x of l) if (!(savedSeason(x) || {}).fresh) try { await firstPage(x, true, backup); } catch (e) { }
  ahead = false;
}


/* Is this title from TMDB one of yours? TVmaze and TMDB number shows differently, and the link between the two is only known once a title
   has been opened, so names count too: the same name, not a film, and a first year at most one apart. */
let nameBook = null;
function byName(x) {
  const n = Object.keys(S.items).length; if (!nameBook || nameBook.of !== S.items || nameBook.n !== n || nameBook.at < now() - 6e4) { const m = new Map(); Object.values(S.items).filter(i => !isMovie(i)).forEach(i => new Set([i.title, ...Object.values(i.titles || {})].filter(Boolean).map(plainTitle)).forEach(t => { if (t) m.set(t, [...(m.get(t) || []), i.id]); })); nameBook = { of: S.items, n, at: now(), m }; }
  const names = [x.title, ...Object.values(x.titles || {})].filter(Boolean).map(plainTitle), year = x.premiered ? +x.premiered.slice(0, 4) : x.year;
  for (const t of names) for (const id of nameBook.m.get(t) || []) { const i = S.items[id]; if (i && i.list && !(i.ids.tmdb && x.ids.tmdb && i.ids.tmdb !== x.ids.tmdb) && (!i.year || !year || Math.abs(i.year - year) <= 1)) return i; }
}
const owned = x => mine(x.id) || (x.id[0] !== 'x' ? undefined : Object.values(S.items).find(i => i.list && !isMovie(i) && i.ids.tmdb && i.ids.tmdb === x.ids.tmdb) || byName(x));

const recCard = r => h`<div>${tile(r, r.why.length ? 'Like ' + r.why[0] : null)}<button class="chip" style="margin-top:6px;width:100%;padding:0 4px;font-size:13px" data-do="skip" data-id="${r.id}">Not for me</button></div>`;
let searchN = 0;
async function runSearch() {
  const q = ui.find.trim(), n = ++searchN, el = $('#results'), kind = ui.fkind; if (!q || !el) return;
  const live = () => n === searchN && $('#results'), bar = chips('fkind', [['', 'All'], ...Object.entries(KINDS)], kind);
  // Your own titles come first among equally good matches, under any of their names.
  const draw = (list, done) => {
    if (!live()) return; const got = new Map(), names = i => [i.title, ...Object.values(i.titles || {})].filter(Boolean);
    list.forEach(x => { const o = owned(x) || x; if (!got.has(o.id)) got.set(o.id, { x, o, names: [...names(o), ...(x.names || [])] }); });
    Object.values(S.items).filter(i => i.list && (!kind || i.kind === kind) && !got.has(i.id) && nameScore(q, names(i)) > 1).forEach(i => got.set(i.id, { x: i, o: i, names: names(i) }));
    const rank = e => nameScore(q, e.names) + (mine(e.o.id) ? .5 : 0), all = [...got.values()].map(e => [rank(e), e]).sort((a, b) => b[0] - a[0]).map(e => e[1]);
    $('#results').innerHTML = h`${bar}${all.length ? h`<div class="grid">${all.map(foundTile(q))}</div>` : done ? h`<p class="dim">Nothing matched "${q}". Check the spelling, or try another part of the name.</p>` : ''}${done ? '' : h`<p class="dim">Searching…</p>`}${!Api.hasMovies() ? keyCard() : ''}<p style="margin-top:18px"><button class="btn soft" data-do="clearfind">Clear search</button></p>`;
  };
  try {
    const url = /^https?:|^tt\d{6,}$|^www\./.test(q) ? await Api.fromUrl(q) : undefined;
    if (url && url.id) { if (n === searchN) location.hash = '#t-' + keep(url).id; return; }
    if (url !== undefined) return draw([], true);
    draw([], false); draw(await Api.find(q, kind, l => draw(l, false)), true);
  } catch (e) { if (live()) el.innerHTML = e.needKey ? keyCard().s : h`<p>${e.message}</p><button class="btn soft" data-do="retry">Try again</button>`.s; }
}
// When the match is on another name of the title, that name is shown under it.
const foundTile = q => ({ x, o, names }) => {
  const best = nameScore(q, [T(o)]), alias = names.find(t => nameScore(q, [t]) > best), note = alias && plainTitle(alias) !== plainTitle(T(o)) ? alias : null, m = mine(o.id);
  if (!m && x.id.startsWith('ma')) return seasonTile(x, note); if (!m) keep(x); return tile(o, note, m ? { label: STATUS[m.list] } : {});
};
const keep = x => { if (!S.items[x.id]) temp[x.id] = temp[x.id] || x; return x; };

// The banner on Discover: what is trending, one at a time, with the page lit by the picture you are on.
const kindOnly = l => ui.dkind ? l.filter(x => x.kind === ui.dkind) : l;
async function fillHero() {
  const k = ui.dkind, lang = langOn(); let l; try { l = lang ? [] : kindOnly(await cached('trending', Api.trending)).filter(x => x.wide || x.img || DEMO).slice(0, 10); } catch (e) { l = []; }
  if (lang) try { const day = n => localDay(now() - n * DAY), some = (await Promise.all((k ? [k] : ['movie', 'tv']).map(kind => cached('hero' + kind + lang, () => Api.browse({ kind, lang, sort: 'popular', from: day(150), to: day(0) }))))).map(x => x.filter(y => y.wide || y.img || DEMO)); l = some[1] ? some[0].slice(0, 10 - Math.min(5, some[1].length)).concat(some[1].slice(0, 5)) : some[0].slice(0, 10); } catch (e) { }
  else if (k && l.length < 10) try { const day = n => localDay(now() - n * DAY), q = { kind: k, sort: 'popular', from: day(150), to: day(0) }, had = new Set(l.map(x => x.id)); l = [...l, ...(await cached('hero' + k, () => Api.browse(q))).filter(x => !had.has(x.id) && (x.wide || x.img || DEMO))].slice(0, 10); } catch (e) { } // some weeks no anime is among the trending titles, and the page must not lose its picture and light
  const el = $('#hero'); if (!el || ui.dkind !== k || langOn() !== lang) return; if (!l.length) { el.remove(); return; } l.forEach(keep);
  const art = x => poster({ ...x, img: x.wide || x.img });
  const light = x => { const a = $('#aura'), s = document.createElement('span'); if (!a) return; s.className = 'glow'; s.innerHTML = art(x).s; a.append(s); requestAnimationFrame(() => requestAnimationFrame(() => s.classList.add('on'))); while (a.children.length > 2) a.firstChild.remove(); };
  el.innerHTML = h`<div class="slides">${l.map((x, i) => { const o = owned(x) || x; return h`<a class="slide" href="#t-${o.id}">${art(x)}<span class="rank" aria-hidden="true">${i + 1}</span><span class="cap2"><b>${T(o)}</b><small>${[isMovie(x) ? 'Movie' : KINDS[x.kind], x.year].filter(Boolean).join(' · ')}${x.siteRating ? ' ★ ' + x.siteRating.toFixed(1) : ''}${o.list ? h`<i>${STATUS[o.list]}</i>` : ''}</small></span></a>`; })}</div><div class="dots">${l.map((x, i) => h`<i class="${i ? '' : 'on'}"></i>`)}</div>`.s;
  let at = 0; light(l[0]); const s = el.firstChild; s.addEventListener('scroll', () => { const n = Math.max(0, Math.min(l.length - 1, s.scrollLeft + s.clientWidth > s.scrollWidth - 4 ? l.length - 1 : Math.round(s.scrollLeft / (s.firstChild.offsetWidth + 12)))); if (n === at) return; at = n; el.lastChild.querySelectorAll('i').forEach((d, i) => d.classList.toggle('on', i === n)); light(l[n]); }, { passive: true });
}

/* ---------- lists ---------- */
function viewLists() {
  const all = Object.values(S.items).filter(i => i.list && i.kind === ui.kind);
  const show = all.filter(i => i.list === ui.status);
  return h`${chips('kind', Object.entries(KINDS), ui.kind)}${chips('status', Object.entries(STATUS).filter(([k]) => ui.kind !== 'movie' || k !== 'watching').map(([k, l]) => [k, l + ' ' + all.filter(i => i.list === k).length]), ui.status)}
  <button class="btn soft wide1" data-do="sharepro">${icon('share')}Share my lists</button>
  ${itemsBlock(show, 'main')}`;
}
function viewMyLists() {
  const lists = Object.values(S.lists).sort((a, b) => a.name.localeCompare(b.name)), favs = Object.values(S.items).filter(i => i.fav && i.list);
  return h`<div class="row" style="margin-bottom:12px"><button class="btn" data-do="newlist">New list</button><button class="btn soft" data-do="addcode">Add a shared list</button></div>
  ${favs.length ? h`<a class="line" href="#l-favourites">${poster(favs[0])}<span><b>Favourites</b><small>${plural(favs.length, 'title')}</small></span></a>` : ''}
  ${lists.map(l => { const it = listItems(S, l); return h`<a class="line" href="#l-${l.id}">${it[0] ? poster(it[0]) : h`<span class="poster"></span>`}<span><b>${l.name}</b><small>${plural(it.length, 'title')}${l.auto ? ', fills itself' : ''}${l.by ? ', shared by ' + l.by : ''}</small></span></a>`; })}`;
}
const SORTS = [['updated', 'Last changed'], ['title', 'Title'], ['rating', 'My rating'], ['year', 'Year'], ['added', 'Date added'], ['left', 'Fewest left']];
function itemsBlock(items, where) {
  const s = sortItems(items, ui.sort, S.settings.titleLang, now()), cut = s.slice(0, ui.shown);
  if (!items.length) return h`<div class="empty"><h3>Nothing here yet</h3><p>Titles you add will show up here.</p><a class="btn" href="#discover">Find a title</a></div>`;
  return h`<div class="row" style="margin:4px 0 14px;flex-wrap:nowrap">${select('sort', SORTS, ui.sort, 'data-set="sort" aria-label="Sort"')}<button class="btn soft" style="white-space:nowrap" data-do="edit">${ui.edit ? 'Done' : 'Quick edit'}</button></div>
  ${ui.edit ? h`<div class="row" style="margin-bottom:10px"><button class="btn soft" data-do="pickall" data-where="${where}">Select all</button>${select('bulk', [['', 'With selected…'], ...Object.entries(STATUS).map(([k, l]) => ['list:' + k, 'Move to ' + l]), ['remove', 'Remove from library']], '', 'data-bulk="1" style="width:auto;flex:1" aria-label="Action for selected"')}</div>
    <table><tr><th></th><th>Title</th><th>Rating</th></tr>${cut.map(i => h`<tr><td style="width:36px"><input type="checkbox" style="width:22px;height:22px" data-pick="${i.id}" ${raw(ui.picked.has(i.id) ? 'checked' : '')} aria-label="Select ${T(i)}"></td><td>${T(i)} <small>${i.year || ''}</small></td><td style="width:74px"><input inputmode="numeric" data-rate="${i.id}" value="${i.rating || ''}" aria-label="Rating for ${T(i)}, 1 to 10"></td></tr>`)}</table>`
    : h`<div class="grid">${cut.map(i => tile(i, null, { count: i.list === 'watching' && !isMovie(i) ? leftOf(i) : 0 }))}</div>`}
  ${s.length > ui.shown ? h`<p style="text-align:center;margin-top:16px"><button class="btn soft" data-do="more">Show more</button></p>` : ''}`;
}
function viewList(id) {
  if (id === 'favourites') return h`${itemsBlock(Object.values(S.items).filter(i => i.fav && i.list), 'fav')}<p style="margin-top:18px"><button class="btn soft" data-do="sharelist" data-id="favourites">${icon('share')}Share favourites</button></p>`;
  const l = S.lists[id]; if (!l) return h`<p>That list is gone.</p>`;
  return h`${l.note ? h`<p>${l.note}</p>` : ''}${itemsBlock(listItems(S, l), l.id)}<div class="row" style="margin-top:20px"><button class="btn soft" data-do="sharelist" data-id="${id}">${icon('share')}Share</button><button class="btn soft" data-do="editlist" data-id="${id}">Edit list</button><button class="btn soft" data-do="dellist" data-id="${id}">Delete list</button></div>`;
}
function listDialog(l) {
  const r = l.rules || {}, genres = [...new Set([].concat(...Object.values(S.items).map(i => i.genres || [])))].sort();
  dialog(h`<h2>${l.id ? 'Edit list' : 'New list'}</h2><form data-form="list" data-id="${l.id || ''}"><label class="field">Name<input id="l-name" required maxlength="80" value="${l.name || ''}"></label><label class="field">Note<input id="l-note" maxlength="300" value="${l.note || ''}"></label>
  <label class="tick"><input type="checkbox" id="l-auto" ${raw(l.auto ? 'checked' : '')} ${raw(l.id ? 'disabled' : '')}>Fill this list by itself using rules</label>
  <div id="rules" ${raw(l.auto ? '' : 'hidden')}><div class="two"><label class="field">Type${select('r-kind', [['', 'Any'], ...Object.entries(KINDS)], r.kind)}</label><label class="field">In list${select('r-status', [['', 'Any'], ...Object.entries(STATUS)], r.status)}</label><label class="field">Genre${select('r-genre', [['', 'Any'], ...genres.map(g => [g, g])], r.genre)}</label><label class="field">My rating at least<input id="r-minRating" inputmode="numeric" value="${r.minRating || ''}"></label><label class="field">From year<input id="r-from" inputmode="numeric" value="${r.from || ''}"></label><label class="field">To year<input id="r-to" inputmode="numeric" value="${r.to || ''}"></label></div><label class="tick"><input type="checkbox" id="r-fav" ${raw(r.fav ? 'checked' : '')}>Favourites only</label></div>
  <div class="row end"><button type="button" class="btn soft" data-do="close">Cancel</button><button class="btn">Save list</button></div></form>`);
}

/* ---------- where to watch ---------- */
const COUNTRIES = [['IN', 'India'], ['US', 'United States'], ['GB', 'United Kingdom'], ['CA', 'Canada'], ['AU', 'Australia'], ['JP', 'Japan'], ['KR', 'South Korea'], ['DE', 'Germany'], ['FR', 'France'], ['ES', 'Spain'], ['BR', 'Brazil']];
const watchIn = () => S.settings.watchIn || 'IN', places = {};
// These services open straight on a search for the title. The rest go through TMDB's page, which has the exact links.
const SEARCH_AT = [[/^netflix/i, 'https://www.netflix.com/search?q='], [/^(amazon )?prime video|^amazon prime video/i, 'https://www.primevideo.com/search?phrase='], [/^crunchyroll$/i, 'https://www.crunchyroll.com/search?q='], [/^youtube/i, 'https://www.youtube.com/results?search_query=']];
// The season you picked on the page, otherwise the one you are on.
function watchSeason(it) { if (isMovie(it)) return 0; if (ui.season && ui.season.id === it.id && eps(it).some(e => e.s === ui.season.s)) return ui.season.s; const n = nextEp(it, now()) || upcomingEp(it, now()), l = eps(it); return n ? n.s : l.length ? l[l.length - 1].s : 0; }
/* Only services confirmed for your country (vikas's rule: check it, don't guess). The streaming list (JustWatch, through TMDB) misses many anime, so also:
   where you watched the title yourself in the last year, what MyAnimeList's data lists for your country, and Crunchyroll's own catalogue there,
   which the iPhone script reads once a week. A service known only from another country is left out. */
const svcKey = n => /channel/i.test(n) ? n.toLowerCase() : (/netflix|crunchyroll|prime|hotstar|disney|sony ?liv/i.exec(n) || [n])[0].toLowerCase().replace('disney', 'hotstar').replace(' ', '');
const SHOP = /store|google play|rakuten|fandango|microsoft/i, SHELF = 'reelmark-shelf'; let shelfAsk = null;
const countryName = c => { try { return new Intl.DisplayNames(['en'], { type: 'region' }).of(c); } catch (e) { return c; } };
async function shelf(c) { // the titles in Crunchyroll's catalogue for country c, or null while that is not known
  let k = null; try { k = JSON.parse(localStorage.getItem(SHELF)); } catch (e) { }
  if (local.helper && CLOUD && onCloud() && !(k && k.c === c && k.at > now() - (k.titles.length ? DAY : 36e5))) {
    shelfAsk = shelfAsk || helper('shelf', { c }).then(r => { const v = { c, at: now(), titles: Array.isArray(r.titles) ? r.titles : [] }; try { localStorage.setItem(SHELF, JSON.stringify(v)); } catch (e) { } return v; }).catch(() => null).finally(() => { shelfAsk = null; });
    k = await shelfAsk || k;
  }
  return k && k.c === c && k.titles.length ? new Set(k.titles) : null;
}
async function whereIs(it, c, s, light) {
  let lost = null; const anime = it.kind === 'anime', [r, m, cr] = await Promise.all([Api.hasMovies() ? Api.watch(it, c, s).catch(e => ({ known: false, failed: e })) : { known: false, list: [], other: [] }, light || !anime || !Api.streams ? [] : Api.streams(it, s).catch(e => { lost = e; return []; }), anime ? shelf(c) : null]), w = { other: [], link: '', season: 0, ...r, list: (r.list || []).slice() };
  const have = n => w.list.some(p => svcKey(p.name) === svcKey(n)), add = (name, how, url) => { name = /^(amazon )?prime/i.test(name) ? 'Prime Video' : name; if (!have(name)) w.list.push({ name, how: [how], logo: '', url }); };
  for (const n in it.via || {}) if (it.via[n] > now() - 365 * DAY) add(n, 'You watched it here');
  m.filter(x => x.country === c).forEach(x => add(x.name, (SHOP.test(x.name) ? 'Rent or buy' : 'Listed for ' + countryName(c)) + (x.old ? ', an earlier season' : ''), x.url));
  if (cr && [it.title, ...Object.values(it.titles || {})].some(t => t && cr.has(plainTitle(t)))) add('Crunchyroll', 'In its catalogue for ' + countryName(c) + (s > 1 ? ', which does not say the season' : ''));
  // Links straight to the title, where the server has a source for them. A service only that source knows is confirmed for the country as well.
  if (w.id && !light && onCloud() && local.me && local.me.links) try {
    const l = (await helper('links', { id: w.id, movie: isMovie(it), c })).list || [], same = (p, x) => x.type === 'addon' ? /channel/i.test(p.name) && p.name.toLowerCase().includes(x.name.toLowerCase()) : svcKey(p.name) === svcKey(x.name);
    w.list.forEach(p => { const x = l.find(x => same(p, x)); if (x) p.url = x.url; });
    l.filter(x => x.type !== 'addon' && !w.other.some(n => svcKey(n) === svcKey(x.name))).forEach(x => add(x.name, { subscription: 'Subscription', free: 'Free', rent: 'Rent', buy: 'Buy' }[x.type] + (s > 1 ? ', season not stated' : ''), x.url)); w.direct = l.length > 0;
  } catch (e) { } // without them the usual links stay
  w.other = w.other.filter(n => !have(n)); if ((w.failed || lost) && !w.list.length) throw w.failed || lost; return w;
}
// A search on the service itself where that is known, else the exact page, else JustWatch.
function openAt(p, it, w) { const m = SEARCH_AT.find(x => x[0].test(p.name)); return p.url || (m ? m[1] + encodeURIComponent(it.title) : w.link || 'https://www.justwatch.com/' + watchIn().toLowerCase() + '/search?q=' + encodeURIComponent(it.title)); }
function watchBox(it) {
  const c = watchIn(), where = (COUNTRIES.find(x => x[0] === c) || [c, c])[1], s = watchSeason(it), k = it.id + c + s, w = places[k], head = h`<h3>Where to watch in ${where}</h3>`;
  if (!Api.hasMovies() && it.kind !== 'anime') return h`${head}<p>This needs your free TMDB key. Add it in You, then Setup.</p>`;
  if (!w) { places[k] = { wait: true }; whereIs(it, c, s).then(r => { places[k] = r; }).catch(e => { places[k] = { error: e.message }; }).then(() => { const b = $('#watch'); if (b && b.dataset.id === it.id) b.innerHTML = watchBox(it); }); }
  if (!w || w.wait) return h`${head}<p class="dim">Checking…</p>`;
  if (w.error) { delete places[k]; return h`${head}<p>${w.error}</p>`; }
  const go = p => openAt(p, it, w);
  const look = 'https://www.justwatch.com/' + c.toLowerCase() + '/search?q=' + encodeURIComponent(it.title);
  if (!w.list.length) return h`${head}<p>No service is confirmed for ${where}.</p><p><small><a href="${look}" target="_blank" rel="noopener">Check on JustWatch</a></small></p>`;
  return h`${head}${w.season ? h`<p class="dim">For season ${w.season}</p>` : ''}<div class="wtw">${w.list.map(p => h`<a href="${go(p)}" target="_blank" rel="noopener">${p.logo ? h`<img src="${p.logo}" alt="" width="44" height="44" loading="lazy">` : h`<i>${p.name[0]}</i>`}<span><b>${p.name}</b><small>${p.how.join(', ')}</small></span></a>`)}</div>${w.other.length ? h`<p class="dim">Other seasons are also on ${w.other.join(', ')}.</p>` : ''}<p><small>Streaming data from <a href="https://www.justwatch.com" target="_blank" rel="noopener">JustWatch</a>${w.direct ? ' and Movie of the Night' : ''}. <a href="${look}" target="_blank" rel="noopener">See all options</a></small></p>`;
}

/* ---------- one title ---------- */
const extras = {}; // picture and similar titles, once they have been asked for
function titleMore(it) {
  if (extras[it.id] || !Api.more || !Api.hasMovies()) return; const x = extras[it.id] = { wait: true };
  Api.more(it).then(r => { Object.assign(x, r, { wait: false }); if (r.wide && it.wide !== r.wide) { it.wide = r.wide; if (S.items[it.id] === it) save(); } }).catch(() => { delete extras[it.id]; x.failed = true; x.wait = false; }).then(() => {
    const a = $('#art'), b = $('#like'); if (a && a.dataset.id === it.id && x.wide && !a.querySelector('.wide')) a.innerHTML = art(it).s; if (b && b.dataset.id === it.id) b.innerHTML = likeRow(it, x).s; });
}
const art = it => /^https:/.test(it.wide || '') ? h`<img class="wide" src="${it.wide}" alt="">` : poster(it);
function likeRow(it, x) {
  if (!Api.hasMovies()) return ''; const name = it.kind === 'anime' ? 'Similar anime' : isMovie(it) ? 'Similar movies' : 'Similar series';
  if (!x || x.wait) return h`<h2>${name}</h2><p class="dim">Loading…</p>`; if (x.failed) return h`<h2>${name}</h2><p class="dim">These could not be loaded. Open the page again to retry.</p>`; if (!x.list.length) return h``;
  return h`<h2>${name}</h2><div class="shelf" id="s-like">${x.list.map(r => { keep(r); const m = owned(r); return tile(m || r, null, m ? { label: STATUS[m.list] } : {}); })}</div>`;
}
/* The one card with what is next, how far you are, the button to mark it, and the status. */
function nextCard(it, n, p, t) {
  const id = it.id, up = upcomingEp(it, t), rw = activeRewatch(it), seen = currentSeen(it), film = isMovie(it), future = film && it.premiered && epTime({ at: it.premiered }) > t, when = up ? epTime(up) : future ? epTime({ at: it.premiered }) : 0;
  const many = new Set(eps(it).map(e => e.s)).size > 1, short = e => (many ? 'S' + e.s + ' ' : '') + 'E' + e.n, date = x => new Date(x).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }), left = p.aired - p.seen, done = film && 'm' in seen;
  const top = n ? [(p.seen ? 'Up next' : 'Start with') + ' · ' + short(n), epName(S, it, n) || 'Episode ' + n.n, [n.rt || it.runtime ? (n.rt || it.runtime) + 'm' : '', n.at ? date(epTime(n)) : ''].filter(Boolean).join(' · ')]
    : film ? [future ? 'Not out yet' : 'Movie', done && seen.m ? 'Watched ' + fmtDay(seen.m) : done ? 'Watched' : future ? 'Out ' + date(when) : 'Not watched yet', [it.runtime ? dur(it.runtime) : '', !future && it.premiered ? date(epTime({ at: it.premiered })) : ''].filter(Boolean).join(' · ')]
    : up ? ['Next episode · ' + short(up), up.n === 1 && up.s > 1 ? 'New season' : epName(S, it, up) || 'Episode ' + up.n, 'Airs ' + fmtDay(when) + (up.at.length > 10 ? ', ' + fmtTime(when) : '')]
    : it.coming ? ['Announced', it.coming.name, it.coming.when ? 'Expected ' + it.coming.when : 'No date yet'] : p.aired ? ['All caught up', it.ended ? 'You have finished it' : 'No new episode has a date yet', ''] : ['Episodes', 'None are listed yet', ''];
  const mark = film ? (future ? '' : h`<button class="btn gold" data-do="movie" data-id="${id}">${icon('check')}${rw ? 'Watched again' : done ? 'Watched' : 'Mark watched'}</button>`) : n ? h`<button class="btn gold" data-do="ep" data-id="${id}" data-ep="${epKey(n)}" aria-label="Mark ${epLabel(n)} as watched">${icon('check')}Mark ${short(n)} watched</button>` : '';
  const later1 = !it.list && !p.aired && (!film || future) ? h`<button class="btn gold" data-do="set" data-k="list:${id}" data-v="plan">${icon('plus')}Plan to watch</button>` : '';
  return h`<section class="panel upnext"><div class="un1"><span class="still">${art(it)}</span><span><small>${top[0]}</small><b>${top[1]}</b>${top[2] ? h`<small>${top[2]}</small>` : ''}</span></div>
  ${when && !n ? h`<div class="clock" data-t="${when}">${clock(when)}</div>` : ''}
  ${p.aired && !film ? h`<div class="split"><span><b>${p.seen} of ${p.aired}</b> watched</span>${left ? h`<span>${left} left</span>` : ''}</div><div class="meter"><i style="width:${p.seen / p.aired * 100}%"></i></div>${left && it.runtime ? h`<p class="dim left">${icon('clock')}${dur(left * it.runtime)} to go</p>` : ''}${n && when ? h`<p class="dim">${short(up)} airs ${fmtDay(when)}${up.at.length > 10 ? ', ' + fmtTime(when) : ''}.</p>` : ''}` : ''}
  ${rw ? h`<p class="dim">Rewatching since ${fmtDay(rw.start)}.</p>` : ''}
  <div class="acts">${mark || later1}<button class="btn soft" data-do="status" data-id="${id}" aria-haspopup="dialog">${it.list ? STATUS[it.list] : 'Add to my lists'}${icon('down')}</button></div>${EARLY.test(id) ? h`<p class="dim later">Its full episode list is not out yet. Once it is on your list, Reelmark looks every day and adds the episodes by itself.</p>` : ''}</section>`;
}
function viewTitle(id) {
  const it = S.items[id] || temp[id];
  if (!it || (!it.fetched && !it.failed)) { load(id); if (!it) return h`<p class="wait">Loading…</p>`; }
  if (it.failed) return h`<div class="empty"><h3>This title did not load</h3><p>${it.failed}</p><button class="btn" data-do="reload" data-id="${id}">Try again</button></div>`;
  titleMore(it); askFiller(it); const t = now(), p = progress(it, t), n = !isMovie(it) && nextEp(it, t), seen = currentSeen(it), rate = rateOf(it), names = it.titles || {}, other = [names.romaji, names.en, it.title].find(x => x && x !== T(it)), count = eps(it).length;
  const tool = (act, ic, label, on) => h`<span><button class="tool" data-do="${act}" data-id="${id}" aria-label="${label}" ${raw(on === undefined ? '' : 'aria-pressed="' + on + '"')}>${icon(ic)}</button><small>${label}</small></span>`;
  const soon = !isMovie(it) && (it.coming || (count && epTime(eps(it)[0]) > now()));
  const facts = [rate ? [h`${icon('star')}${rate.toFixed(1)}`, 'Public rating'] : !isMovie(it) && !askRate(it) ? [h`<span data-rate-of="${id}">–</span>`, 'Public rating'] : null, !isMovie(it) && count && !(soon && count === 1) ? [count, count === 1 ? 'Episode' : 'Episodes'] : null, it.runtime ? [isMovie(it) ? dur(it.runtime) : it.runtime + 'm', isMovie(it) ? 'Length' : 'Each'] : null].filter(Boolean);
  return h`<div class="hero1"><div class="art1" id="art" data-id="${id}" aria-hidden="true">${art(it)}</div>${poster(it)}<h1>${T(it)}</h1>${other ? h`<p class="dim">${other}</p>` : ''}<p>${[soon ? it.year || '' : years(it), isMovie(it) ? 'Movie' : KINDS[it.kind], isMovie(it) ? '' : it.ended ? 'Ended' : soon ? 'Not out yet' : count ? 'Ongoing' : '', it.network].filter(Boolean).join(' · ')}</p>${it.genres && it.genres.length ? h`<p>${it.genres.slice(0, 4).join('  ·  ')}</p>` : ''}</div>
  <div class="facts"><button data-do="mynotes" data-id="${id}"><b class="${it.rating ? 'mine' : ''}">${it.rating ? h`${icon('star')}${it.rating}` : icon('star')}</b><small>${it.rating ? 'My rating' : 'Rate'}</small></button>${facts.map(([a, b]) => h`<span><b>${a}</b><small>${b}</small></span>`)}</div>
  ${nextCard(it, n, p, t)}
  <div class="tools">${tool('fav', 'heart', 'Favourite', !!it.fav)}${tool('tolist', 'plus', 'Add to list')}${tool('share', 'share', 'Share')}${tool('menu', 'more', 'More')}</div>
  <div class="cols">${isMovie(it) ? '' : seasonBox(it, seen, n, p, t)}
  <div class="side">${isMovie(it) ? '' : planBox(it)}<div class="panel" id="watch" data-id="${id}">${watchBox(it)}</div>
  ${aboutBox(it)}</div></div><section id="like" data-id="${id}">${likeRow(it, extras[id])}</section>`;
}
const PEEK = 5; // episodes shown before "Show all"
function seasonBox(it, seen, n, p, t) {
  const seasons = [...new Set(eps(it).map(e => e.s))]; if (!seasons.length) return '';
  const s = watchSeason(it), list = eps(it).filter(e => e.s === s), out = list.filter(e => epTime(e) <= t), k = out.filter(e => epKey(e) in seen).length, all = ui.allEps === it.id + s || list.length <= PEEK + 1;
  const at = n && n.s === s ? list.findIndex(e => epKey(e) === epKey(n)) : 0, from = all ? 0 : Math.max(0, Math.min(at - 1, list.length - PEEK)), some = all ? list : list.slice(from, from + PEEK);
  const fill = it.fill || { k: [], r: [] }, hidden = ui.names !== it.id && list.some(e => e.name && !epName(S, it, e));
  const full = x => { const l = eps(it).filter(e => e.s === x && epTime(e) <= t); return l.length && l.every(e => epKey(e) in seen); };
  return h`<section class="seasons"><div class="split"><h2>Seasons</h2></div>${away(it)}
  <div class="chips" id="seasons">${seasons.map(x => h`<button class="chip" data-do="pick" data-id="${it.id}" data-v="${x}" aria-pressed="${x === s}">${x > 1900 ? x : 'Season ' + x}${full(x) ? h`<span class="ok" aria-label="watched">${icon('check')}</span>` : ''}</button>`)}</div>
  ${fill.k.length ? h`<button class="chip fillchip" data-do="skipfill" data-id="${it.id}" aria-pressed="${!!it.skipFill}">${it.skipFill ? 'Skipping ' : 'Skip '}${plural(fill.k.length, 'filler episode')}</button>` : ''}<div class="panel"><div class="split"><h3>Episodes</h3><small>${k} of ${list.length}</small></div>
  <ul class="eps">${some.map(e => { const ts = seen[epKey(e)], on = epKey(e) in seen, aired = epTime(e) <= t; return h`<li><span>${e.n}. ${(ui.names === it.id ? e.name : epName(S, it, e)) || 'Episode ' + e.n}${fill.k.includes(epKey(e)) ? h`<em class="fl">Filler</em>` : fill.r.includes(epKey(e)) ? h`<em class="fl">Recap</em>` : ''}<br><small>${on && ts ? 'Watched ' + fmtDay(ts) : it.own && !e.at ? 'Air date not known' : e.at ? (aired ? 'Aired ' : 'Airs ') + new Date(epTime(e)).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : 'Date not set'}</small></span>${aired ? h`<button class="chk" data-do="ep" data-id="${it.id}" data-ep="${epKey(e)}" aria-pressed="${on}" aria-label="${epLabel(e)} watched">${icon('check')}</button>` : ''}</li>`; })}</ul>
  ${hidden || p.seen ? h`<div class="links">${p.seen ? h`<button data-do="story" data-id="${it.id}">Story so far</button>` : ''}${hidden ? h`<button data-do="names" data-id="${it.id}">Show names</button>` : ''}</div>` : ''}<div class="links">${list.length > PEEK + 1 ? h`<button data-do="alleps" data-id="${it.id}" data-v="${s}">${all ? 'Show fewer' : 'Show all ' + list.length}</button>` : ''}${out.length ? h`<button data-do="season" data-id="${it.id}" data-v="${s}">${k === out.length ? 'Unmark season' : 'Mark season watched'}</button>` : ''}</div></div></section>`;
}
function aboutBox(it) {
  const from = it.from && S.items[it.from], long = (it.summary || '').length > 220, open = ui.about === it.id; if (!it.summary && !from && !(it.cast || []).length && !(it.directors || []).length) return '';
  return h`<div class="panel"><h3>About</h3>${it.summary ? h`<p class="${long && !open ? 'clamp' : ''}">${it.summary}</p>${long ? h`<div class="links"><button data-do="about" data-id="${it.id}">${open ? 'Show less' : 'Read more'}</button></div>` : ''}` : ''}${it.directors && it.directors.length ? h`<p class="dim">Directed by ${it.directors.join(', ')}</p>` : ''}${it.cast && it.cast.length ? h`<p class="dim">With ${it.cast.join(', ')}</p>` : ''}${from ? h`<p class="dim">Added for you as the sequel to <a href="#t-${it.from}">${T(from)}</a>.</p>` : ''}</div>`;
}
// Things used now and then live behind the "..." button, so the page itself stays short.
function moreDialog(id) {
  const it = item({ id }), rw = activeRewatch(it), done = (it.rewatches || []).filter(r => r.end).length, opt = (act, label, note) => h`<button class="opt" data-do="${act}" data-id="${id}"><b>${label}</b>${note ? h`<small>${note}</small>` : ''}</button>`;
  dialog(h`<h2>${T(it)}</h2>${opt('mynotes', 'Rate or write a note', it.rating ? 'Rated ' + it.rating + ' of 10' : '')}${rw ? opt('stoprw', 'Stop this rewatch') : Object.keys(it.seen || {}).length ? opt('rw', 'Start a rewatch', done ? 'Rewatched ' + plural(done, 'time') : '') : ''}${it.kind === 'anime' && Object.keys(S.malSnap || {}).length ? opt('malnums', 'MyAnimeList numbers') : ''}${it.list ? opt('remove', 'Remove from my library') : ''}<div class="row end" style="margin-top:14px"><button class="btn soft" data-do="close">Close</button></div>`);
}
function notesDialog(id) {
  const it = item({ id });
  dialog(h`<h2>Rate or write a note</h2><div class="stars">${[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(r => h`<button class="${it.rating >= r ? 'on' : ''}" data-do="rate" data-id="${id}" data-v="${r}" aria-label="Rate ${r} of 10">${r}</button>`)}</div><label class="field" style="margin-top:16px">Short memo, up to 140 characters<input id="memo" maxlength="140" value="${it.memo || ''}" data-note="memo" data-id="${id}"></label><label class="field">Full review<textarea id="review" rows="4" data-note="review" data-id="${id}">${it.review || ''}</textarea></label><div class="row end"><button class="btn" data-do="close">Done</button></div>`);
}
function malDialog(id) {
  const it = item({ id }), seasons = [...new Set(eps(it).map(e => e.s))];
  dialog(h`<h2>MyAnimeList numbers</h2><p class="dim">MyAnimeList keeps each season as its own entry. Sync uses the number from the entry's web address.</p>${seasons.map(s => h`<label class="field">Season ${s}<input inputmode="numeric" id="mal-${s}" data-mal="${s}" data-id="${id}" value="${(it.mal || {})[s] || ''}"></label>`)}<div class="row end"><button class="btn" data-do="close">Done</button></div>`);
}
const loading = {};
async function load(id, force) {
  if (loading[id]) return; loading[id] = true;
  try {
    const f = await Api.get(id), old = S.items[f.id];
    if (old) refresh(old, f); else temp[f.id] = f;
    if (f.id !== id && S.items[id]) { becomes(S, S.items[id], f, now()); delete temp[f.id]; save(); }
    if (f.id !== id) { delete temp[id]; if (location.hash === '#t-' + id) location.replace('#t-' + f.id); }
    if (f.kind === 'anime' && !old && !f.titles) Api.animeTitles(f).then(r => { if (r && temp[f.id]) { f.titles = r.titles; if (r.mal) f.mal = { 1: r.mal }; } }).catch(() => { });
  } catch (e) { if (!S.items[id]) temp[id] = { id, title: '', failed: e.needKey ? 'Movies need your free TMDB key. Add it in You, then Setup.' : e.message }; else S.items[id].fetched = now(); }
  delete loading[id]; if (location.hash === '#t-' + id || force) render();
}
function refresh(old, f) { applyFresh(old, f, now()); save(); }
// While the app is open it can do the background check itself. With the Google helper connected, the helper does it.
let sweeping = false;
async function runSweep(force) {
  if (DEMO || sweeping || importing || (!force && (S.sweptAt || 0) > now() - (local.helper ? oldHelper() ? 24 : 72 : 6) * 36e5)) return []; sweeping = true;
  try {
    const stop = now() + 24e4, g = sweep(S, now(), { tmdb: Api.hasMovies(), country: local.country, more: () => now() < stop }); let r = g.next();
    while (!r.done) r = g.next(await Api.ask(r.value));
    const added = applySweep(S, r.value, now()); save();
    const all = [...added, ...[...r.value.moved, ...(r.value.news || [])].map(m => m.it)];
    if (all.length) toast(all.length === 1 ? 'New season or sequel: ' + T(all[0]) : all.length + ' new seasons and sequels');
    if ((all.length || r.value.fresh.length) && ['home', 'calendar', 'lists'].includes(route) && !ui.edit && !$('#dlg').open) render();
    return [...added.map(i => ({ i, text: 'Sequel to ' + (S.items[i.from] ? T(S.items[i.from]) : ''), when: (i.coming && i.coming.when) || i.year || 'No date yet' })), ...[...r.value.moved, ...(r.value.news || [])].map(m => ({ i: m.it, text: m.name, when: m.when || 'No date yet' }))];
  } finally { sweeping = false; }
}

/* ---------- you: stats, review, history, friends, settings ---------- */
function heat(days) {
  const end = new Date(); end.setHours(12, 0, 0, 0); const w = 53, start = new Date(end); start.setDate(start.getDate() - (w - 1) * 7 - (end.getDay() + 6) % 7); let r = '', m = -1, x = new Date(start);
  for (let i = 0; x <= end; i++, x.setDate(x.getDate() + 1)) { const c = Math.floor(i / 7), v = days[localDay(x)] || 0, o = v ? Math.min(1, .3 + v / 240) : 0; if (i % 7 === 0 && x.getMonth() !== m) { m = x.getMonth(); if (c < w - 2) r += `<text x="${c * 15}" y="12" font-size="13" fill="var(--dim)">${x.toLocaleDateString(undefined, { month: 'short' })}</text>`; }
    r += `<rect x="${c * 15}" y="${20 + i % 7 * 15}" width="12" height="12" rx="3" fill="${v ? 'var(--accent)' : 'var(--line)'}" ${v ? `opacity="${o}"` : ''}><title>${esc(fmtDay(+x) + ': ' + (v ? dur(v) : 'nothing'))}</title></rect>`; }
  return raw(`<div class="heat" id="heat"><svg width="${w * 15}" height="126" role="img" aria-label="Watching per day over the last year">${r}</svg></div>`);
}
function statBlocks(s) { return h`<div class="two">${[['Genres', s.genres], ['Networks', s.networks], ['Countries', s.countries], ['Directors', s.directors]].filter(x => x[1].length).map(([n, r]) => h`<div class="panel"><h3>${n}</h3>${bars(r.slice(0, 6))}</div>`)}</div>`; }
function viewYou() {
  const s = stats(S), name = S.settings.name;
  return h`<div class="poster-card"><h2>${name || 'Your time on screen'}</h2><p>${s.archetype[0]}. ${s.archetype[1]}</p><div class="big" style="margin-top:14px"><span><b>${dur(s.minutes)}</b>watched in total</span><span><b>${s.episodes.toLocaleString()}</b>episodes</span><span><b>${s.movies.toLocaleString()}</b>movies</span><span><b>${s.streak.cur}</b>day streak, best ${s.streak.best}</span></div></div>
  <a class="lookgo" href="#look">${icon('look')}<span><b>Appearance</b><small>Theme, colour, font, text size, zoom, animations</small></span><small>${Look.THEMES[Look.get().theme][0]}</small></a>
  <div class="row" style="margin:14px 0"><a class="btn" href="#review">Year and month in review</a><a class="btn soft" href="#history">History</a><a class="btn soft" href="#friends">Friends</a><button class="btn soft" data-do="sharepro">Share my profile</button><a class="btn soft" href="#setup">Setup, import and backup</a><a class="btn soft" href="#about">Features</a></div>
  <div class="panel"><h3>The last 12 months</h3>${heat(s.days)}</div>
  <div class="two"><div class="panel"><h3>Where the time went</h3>${bars(Object.entries(KINDS).map(([k, l]) => [l, s.kinds[k]]))}</div><div class="panel"><h3>Most watched</h3>${bars(s.titles.slice(0, 5).map(([id, m]) => [T(S.items[id]), m]))}</div></div>
  ${statBlocks(s)}<p class="dim">${s.rated ? 'You have rated ' + plural(s.rated, 'title') + ', ' + s.avgRating.toFixed(1) + ' on average. ' : ''}${s.again ? plural(s.again, 'viewing') + ' were rewatches.' : ''}</p>`;
}
function periodRange(shift) { const d = new Date(), y = ui.period === 'year', a = y ? new Date(d.getFullYear() + shift, 0, 1) : new Date(d.getFullYear(), d.getMonth() + shift, 1), b = y ? new Date(a.getFullYear() + 1, 0, 1) : new Date(a.getFullYear(), a.getMonth() + 1, 1); return [+a, +b, y ? String(a.getFullYear()) : a.toLocaleDateString(undefined, { month: 'long', year: 'numeric' })]; }
function viewReview() {
  const [a, b, label] = periodRange(ui.pshift), s = stats(S, a, b), [pa, pb, pl] = periodRange(ui.pshift - 1), q = stats(S, pa, pb), top = s.titles.slice(0, 5).map(([id, m]) => [S.items[id], m]), first = s.ev[s.ev.length - 1], diff = s.minutes - q.minutes;
  const split = ui.period === 'year' ? Array.from({ length: 12 }, (_, i) => [new Date(2000, i, 1).toLocaleDateString(undefined, { month: 'short' }), s.ev.filter(e => new Date(e.ts).getMonth() === i).reduce((x, e) => x + e.min, 0)]) : ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((n, i) => [n, s.ev.filter(e => new Date(e.ts).getDay() === i).reduce((x, e) => x + e.min, 0)]);
  return h`${chips('period', [['year', 'By year'], ['month', 'By month']], ui.period)}<div class="row" style="justify-content:space-between;margin:8px 0 14px"><button class="btn soft" data-do="shift" data-v="-1">Before</button><button class="btn soft" data-do="shift" data-v="1" ${raw(ui.pshift >= 0 ? 'disabled' : '')}>After</button></div>
  <div class="poster-card"><h2>${label}</h2>${s.count ? h`<p>${diff && q.minutes ? dur(Math.abs(diff)) + (diff > 0 ? ' more than ' : ' less than ') + pl + '.' : ''} ${s.archetype[0]}.</p><div class="big" style="margin-top:14px"><span><b>${dur(s.minutes)}</b>watched</span><span><b>${s.episodes}</b>episodes</span><span><b>${s.movies}</b>movies</span><span><b>${s.streak.best}</b>days in a row at best</span></div>` : h`<p>Nothing with a date was watched in this period.</p>`}</div>
  ${s.count ? h`<h2>What you watched most</h2><div class="shelf">${top.map(([i, m]) => card(i, dur(m)))}</div>
  <div class="two" style="margin-top:16px"><div class="panel"><h3>${ui.period === 'year' ? 'Month by month' : 'By weekday'}</h3>${bars(split)}</div><div class="panel"><h3>Moments</h3>${first ? line(first.it, 'First of the ' + ui.period + (first.ep ? ', ' + epLabel(first.ep) : ''), fmtDay(first.ts)) : ''}${s.busiest ? h`<p style="margin-top:12px">Your biggest day was ${fmtDay(s.busiest[0] + 'T12:00:00')}, with ${dur(s.busiest[1])}.</p>` : ''}${s.again ? h`<p>${plural(s.again, 'repeat viewing')} along the way.</p>` : ''}</div></div>${statBlocks(s)}<button class="btn" data-do="sharereview">${icon('share')}Share this review</button>` : ''}`;
}
function viewHistory() {
  const ev = events(S), cut = ev.slice(0, ui.shown); let last = '';
  return h`<p class="dim">${plural(ev.length, 'viewing')}, newest first.</p>${cut.map(e => { const d = e.ts ? fmtDay(e.ts) + ' ' + new Date(e.ts).getFullYear() : 'Date not known', head = d !== last ? h`<h3 style="margin:20px 0 6px">${d}</h3>` : ''; last = d; return h`${head}${line(e.it, (e.ep ? epLabel(e.ep) + ' · ' + e.ep.name : 'Movie') + (e.again ? ' · Rewatch' : ''), e.ts ? fmtTime(e.ts) : '')}`; })}${ev.length > ui.shown ? h`<p style="text-align:center;margin-top:16px"><button class="btn soft" data-do="more">Show more</button></p>` : ''}`;
}
function viewFriends() {
  const fr = Object.values(S.friends);
  return h`<div class="panel"><h3>Share your profile</h3><p>There is no public profile here, so nobody sees your lists unless you send them a code.</p>${S.settings.privateProfile ? h`<p><b>Your profile is private.</b> Turn that off in Setup to make a code.</p>` : h`<button class="btn" data-do="myprofile">${icon('share')}Send my code</button>`}</div>
  <div class="panel"><h3>Add a friend</h3><form data-form="code"><label class="field">Paste the code they sent you<textarea id="code" rows="3" required></textarea></label><button class="btn">Add</button></form></div>
  ${fr.map(f => { const c = compareWith(S, f), sec = (t, l) => l.length ? h`<h3 style="margin:16px 0 8px">${t}</h3><div class="shelf">${l.map(x => { keep({ ...x, rating: 0 }); return card(S.items[x.id] || x); })}</div>` : ''; return h`<h2>Watch with ${f.name}</h2><p class="dim">${c.match != null ? c.match + '% taste match. ' : ''}List from ${fmtDay(f.updated)}. Ask for a new code to refresh it.</p>${sec('You both want to watch', c.both)}${sec(f.name + ' has seen, you want to', c.theySaw)}${sec('You have seen, ' + f.name + ' wants to', c.youSaw)}${sec('You have both seen', c.seenBoth.slice(0, 20))}${!c.both.length && !c.theySaw.length && !c.youSaw.length && !c.seenBoth.length ? h`<p>No titles in common yet.</p>` : ''}<button class="btn soft" data-do="unfriend" data-id="${f.id}">Remove ${f.name}</button>`; })}`;
}
// The owner's view of the move: what still runs on Google, and the way to end it.
const cloudPanel = () => DEMO || !CLOUD || !local.helper || local.expired ? '' : !onCloud() ? h`<div class="panel" id="cloud"><h3>Moving to Cloudflare</h3><p>${moveErr || 'Your library has not moved yet.'} Until it has, Reelmark keeps using Google and nothing is lost.</p><button class="btn soft" data-do="movenow">Try now</button></div>` : guest() ? '' : googlePanel();
const guest = () => !!local.me && !local.me.owner; // someone the owner invited
function viewSetup() {
  const st = S.settings, tick = (k, l) => h`<label class="tick"><input type="checkbox" data-setting="${k}" ${raw(st[k] ? 'checked' : '')}>${l}</label>`;
  return h`${oldPanel()}${lastNote()}${accountPanel()}${cloudPanel()}<div class="panel"><h3>Bring your history</h3><p>Choose a file from Simkl, Trakt, TV Time, Letterboxd, IMDb, Netflix, MyAnimeList (also AniList and Kitsu in that format), a Reelmark backup, or any CSV with a title column. Zip files are fine.</p><div class="row"><button class="btn" data-do="import">Choose files</button><button class="btn soft" data-do="fillall">Mark missing earlier episodes</button></div><div id="imp"></div></div>
  <div class="panel"><h3>Back up and export</h3><div class="row"><button class="btn soft" data-do="dl" data-v="json">Full backup (JSON)</button><button class="btn soft" data-do="dl" data-v="lists">Lists (CSV)</button><button class="btn soft" data-do="dl" data-v="history">History (CSV)</button><button class="btn soft" data-do="dl" data-v="rss">History (RSS)</button><button class="btn soft" data-do="dl" data-v="simkl">For Simkl (CSV)</button></div>${local.helper && !DEMO ? h`<h4>Go back to an earlier day</h4><p>A copy of each of the last 7 days is kept ${onCloud() ? 'with your account, and one for each of the last months' : 'in Google Drive'}.</p><button class="btn soft" data-do="oldday">See the copies</button>` : ''}</div>
  <div class="panel"><h3>Movies and recommendations</h3>${DEMO ? h`<p>In the real app you add a free TMDB key here. This preview does not need one.</p>` : h`<p>${Api.hasMovies() ? 'Your TMDB key is saved on this device.' : 'These come from TMDB, which gives each person a free key.'}</p><ol class="steps"><li>Make a free account at <a href="https://www.themoviedb.org/signup" target="_blank" rel="noopener">themoviedb.org</a>.</li><li>Open <a href="https://www.themoviedb.org/settings/api" target="_blank" rel="noopener">its API settings</a> and request a key for personal use.</li><li>Paste the API key here.</li></ol><form data-form="tmdb"><label class="field">TMDB API key<input id="tmdb" type="password" autocomplete="off" value="${local.tmdb || ''}"></label><button class="btn">Check and save</button></form>`}</div>
  ${!DEMO && onCloud() && !guest() && local.me ? h`<div class="panel" id="direct"><h3>Open titles directly</h3><p>${local.me.links ? 'On. JioHotstar, SonyLIV, ZEE5 and others open on the title itself, for everyone you invited too.' : 'JioHotstar, SonyLIV, ZEE5 and others open the TMDB page first, because TMDB does not pass on the exact links. A free key from Movie of the Night does.'}</p>${local.me.links ? h`<button class="btn soft" data-do="linksoff">Turn off</button>` : h`<ol class="steps"><li>Make a free account at <a href="https://developers.movieofthenight.com" target="_blank" rel="noopener">developers.movieofthenight.com</a>. It asks for no card.</li><li>Copy the API key from its dashboard.</li><li>Paste it here.</li></ol><form data-form="linkkey"><label class="field">Movie of the Night API key<input id="linkkey" type="password" autocomplete="off"></label><button class="btn">Check and save</button></form>`}</div>` : ''}
  <div class="panel"><h3>${guest() || CLOUD ? 'Sync and links' : 'Google helper'}</h3>${CLOUD && !local.helper ? h`<p>Log in to keep your devices in step.</p>` : guest() || CLOUD ? '' : h`<p>A small script in your own Google account. It keeps your devices in step, saves a monthly backup to Drive, gives you live calendar, RSS and JSON links, sends notifications to your iPhone, finds sequels, syncs MyAnimeList and accepts automatic tracking from Plex and Jellyfin.</p>`}
  ${DEMO ? h`<p class="dim">This works in the real app, not in this preview.</p>` : h`${local.helper || CLOUD ? '' : h`<p>It takes about five minutes and is easier on a computer.</p><ol class="steps"><li><button class="btn soft" data-do="copyscript">Copy the helper script</button></li><li>Open <a href="https://script.google.com/home/projects/create" target="_blank" rel="noopener">a new Google script</a>, delete what is there, paste, and save.</li><li>Choose Deploy, New deployment, Web app. Set "Execute as" to Me and "Who has access" to Anyone, then allow access. Google warns that the app is unverified, because it is your own script.</li><li>Open the web app link. It shows your private helper link, once. Paste it here.</li></ol>`}${CLOUD && !local.helper ? '' : guest() || CLOUD ? h`<button class="btn soft" data-do="sync">Sync now</button>` : h`<form data-form="helper"><label class="field">Helper link<input id="helper" type="password" autocomplete="off" placeholder="https://script.google.com/macros/s/…/exec?k=…" value="${local.helper ? local.helper + '?k=' + local.token : ''}"></label><div class="row"><button class="btn">${local.helper ? 'Save' : 'Connect'}</button>${local.helper ? h`<button type="button" class="btn soft" data-do="sync">Sync now</button>` : ''}</div></form>`}
  ${local.helper ? h`<p style="margin-top:12px"><small>${local.lastSync ? 'Last synced ' + fmtDay(local.lastSync) + ', ' + fmtTime(local.lastSync) : 'Not synced yet'}</small></p><div class="row"><button class="btn soft" data-do="copyfeed" data-v="ical">Copy calendar link</button><button class="btn soft" data-do="copyfeed" data-v="rss">Copy RSS link</button><button class="btn soft" data-do="copyfeed" data-v="json">Copy JSON link</button><button class="btn soft" data-do="copyfeed" data-v="scrobble">Copy auto-tracking link</button>${guest() || CLOUD ? '' : h`<button class="btn soft" data-do="backupnow">Back up to Drive now</button><button class="btn soft" data-do="copyscript">Copy the latest helper script</button>`}</div><p style="margin-top:10px"><small>Treat these links like passwords: anyone who has one can use it.</small></p><h3 style="margin-top:16px">MyAnimeList</h3><div class="row"><button class="btn soft" data-do="mallogin">Connect MyAnimeList</button><button class="btn soft" data-do="malsync">Sync MyAnimeList now</button></div>` : ''}`}</div>
  ${helpPanel()}${phonePanel()}
  ${trackPanel()}
  ${notePanel()}
  <div class="panel"><h3>Preferences</h3><label class="field">Your name, shown to friends<input id="s-name" maxlength="40" data-setting="name" value="${st.name}"></label><label class="field">Anime titles in${select('s-lang', [['en', 'English'], ['romaji', 'Romaji'], ['ja', 'Japanese']], st.titleLang, 'data-setting="titleLang"')}</label><label class="field">Show where to watch in${select('s-watch', COUNTRIES, watchIn(), 'data-setting="watchIn"')}</label>${DEMO ? '' : h`<label class="field">Country for "New on TV" and "In theatres"${select('s-country', COUNTRIES, local.country || 'US', 'data-country="1"')}</label>`}
  <label class="tick"><input type="checkbox" data-setting="spoiler" ${raw(st.spoiler !== false ? 'checked' : '')}>Hide the names of episodes I have not watched</label>${tick('autoPaste', 'Search what I copied when I open Search')}${tick('privateProfile', 'Private profile: never make a friend code')}${tick('shareRatings', 'Include my ratings in friend codes')}${tick('shareWatched', 'Include what I watched in friend codes')}</div>
  <div class="panel"><h3>Start over</h3><p>Deletes everything saved on this device. Download a backup first.</p><button class="btn soft" data-do="wipe">Delete my data</button></div>`;
}
const FEATURES = [['Works here', ['Rewatch tracking with sessions, episode progress and history', 'Watchlists: 5 lists each for TV, anime and movies', 'Personal recommendations from your own ratings', 'Your own lists and lists that fill themselves, with no limit on number or size', 'Anime titles in English, Romaji or Japanese', 'Favourites', 'Year and month in review for every year and month', 'RSS, JSON and CSV export, plus JSON restore', 'No ads, private by default', 'Watch with friends, by exchanging codes', 'Quick edit: bulk move, bulk remove and typed ratings', 'All-time stats, heatmap, streaks and viewer type', 'Search from what you copied, links included', 'Where to watch each title in India, or another country you choose', 'Import from Simkl, Trakt, TV Time, Letterboxd, IMDb, Netflix, MyAnimeList and CSV', 'Sequels added to Plan to watch by themselves', 'Dashboard, history, calendar, countdowns and catalogue', 'Reviews and 140-character memos', 'Tonight: one pick that fits your time and mood', 'Catch-up plans before a new season', 'Which subscription has most of your lists', 'Hidden names for episodes you have not watched', 'Filler labels for anime, and skipping filler', 'The story so far, only up to where you are', 'Similar titles on every page']],
  ['Needs a login', ['A copy of each of the last 7 days, plus monthly copies', 'Watch next widget with mark buttons', 'Siri: ask what is next, or say what you finished', 'Watch together: swipe separately, see what you both like', 'A warning when automatic tracking stops', 'Two-way MyAnimeList sync', 'Calendar link that updates itself, with alerts on iPhone and Apple Watch', 'Live RSS and JSON links for other apps', 'iPhone notifications when an episode, season or movie comes out', 'Finding sequels and new dates while the app is closed', 'Your own login, and separate accounts for up to ' + (CLOUD ? 10 : 5) + ' people you invite', 'Sync between devices', 'Automatic tracking from Jellyfin, Plex and anything that can send a web request. Plex only sends these reports to Plex Pass members']],
  ['Works differently or only partly', ['Automatic tracking needs the free tracker add-on in Chrome or Edge on a computer. What you watch in the Netflix and Crunchyroll phone or TV apps is picked up from their history while that browser is open. Other phone apps do not report what you watch', 'Notifications follow the listed air time. A streaming service may add the episode earlier or later', 'Posting to social networks opens the share sheet; it does not post by itself', 'Following people and finding lists works by codes from people you know. There is no public community to browse', 'Charts use TMDB popularity and ratings, without box office figures']],
  ['Cannot be copied', ['Simkl\'s Discord channel, its PRO and VIP badges and its priority support exist only inside Simkl']]];
const viewAbout = () => h`${FEATURES.map(([t, l]) => h`<div class="panel"><h3>${t}</h3><ul class="steps">${l.map(x => h`<li>${x}</li>`)}</ul></div>`)}
  <div class="panel"><h3>Credits</h3><p>TV and anime data from <a href="https://www.tvmaze.com" target="_blank" rel="noopener">TVmaze</a>, licensed <a href="https://creativecommons.org/licenses/by-sa/4.0/" target="_blank" rel="noopener">CC BY-SA</a>.</p>${DEMO ? '' : h`<p><img src="https://www.themoviedb.org/assets/2/v4/logos/v2/blue_short-8e7b30f73a4020692ccca9c88bafe5dcb6f8a62a4c6bc55cd9ba82bb2cd95f6c.svg" alt="TMDB" width="130"></p>`}<p>This product uses the TMDB API but is not endorsed or certified by TMDB.</p><p>Where to watch: <a href="https://www.justwatch.com" target="_blank" rel="noopener">JustWatch</a>, through TMDB.</p><p>Japanese and Romaji titles and anime sequels from <a href="https://tenrai.org" target="_blank" rel="noopener">Tenrai</a>. TV sequels from <a href="https://www.wikidata.org" target="_blank" rel="noopener">Wikidata</a>. Some streaming services for anime from MyAnimeList's data, also through Tenrai. Anime seasons in Simkl files are matched with <a href="https://github.com/Anime-Lists/anime-lists" target="_blank" rel="noopener">Anime-Lists</a>.</p><p class="dim">Reelmark is independent. It is not connected to Simkl or any other tracker.</p></div>`;

/* ---------- moving between screens ---------- */
const TABS = [['home', 'Home', 'home'], ['next', 'Up Next', 'next'], ['discover', 'Discover', 'disc']];
const TOPS = [[['home', 'Dashboard'], ['lists', 'Watchlists'], ['mylists', 'Custom lists']], [['next', 'Up next'], ['upcoming', 'Upcoming'], ['calendar', 'Calendar']]];
const VIEWS = { home: [viewHome, 'Reelmark'], next: [viewNext, 'Up Next'], upcoming: [viewUpcoming, 'Up Next', 'next'], calendar: [viewCalendar, 'Up Next', 'next'], discover: [viewDiscover, 'Discover'], search: [viewSearch, 'Search', 'discover'], lists: [viewLists, 'Reelmark', 'home'], mylists: [viewMyLists, 'Reelmark', 'home'], you: [viewYou, 'You', 'home'], review: [viewReview, 'In review', 'you'], history: [viewHistory, 'History', 'you'], friends: [viewFriends, 'Friends', 'you'], setup: [viewSetup, 'Setup', 'you'], about: [viewAbout, 'Features', 'you'] };
// The bar stays in place between screens, so its highlight can glide to the tab you tap.
let tabNow = '';
function paintNav(x, sub) {
  const nav = $('#nav'); if (!nav.children.length) nav.innerHTML = h`<i class="glide"></i>${TABS.map(([k, n, i]) => h`<a href="#${k}">${icon(i)}<span>${n}</span></a>`)}`.s;
  let k = sub ? tabNow || 'home' : VIEWS[x] ? x : 'home'; while (VIEWS[k] && VIEWS[k][2]) k = VIEWS[k][2]; if (!TABS.some(t => t[0] === k)) k = 'home';
  const g = nav.firstChild, was = nav.querySelector('[aria-current]'), left = a => a.offsetLeft; let to = null; tabNow = k;
  nav.querySelectorAll('a').forEach(a => { if (a.hash === '#' + k) { to = a; a.setAttribute('aria-current', 'page'); } else a.removeAttribute('aria-current'); }); if (!to.offsetWidth) return;
  const end = `translateX(${left(to)}px)`; g.style.width = to.offsetWidth + 'px'; g.style.transform = end;
  if (was && was !== to && g.animate && !Look.still()) { // it stretches on the way, then settles
    const a = Math.min(left(was), left(to)), wide = Math.max(left(was) + was.offsetWidth, left(to) + to.offsetWidth) - a, w = to.offsetWidth + 'px';
    g.animate([{ transform: `translateX(${left(was)}px)`, width: was.offsetWidth + 'px' }, { transform: `translateX(${a}px)`, width: wide * .92 + 'px', offset: .4 }, { transform: `translateX(${left(to) + (left(to) > left(was) ? 4 : -4)}px)`, width: w, offset: .78 }, { transform: end, width: w }], { duration: 260, easing: 'ease-out' });
    to.querySelector('svg').animate([{ transform: 'scale(.8)' }, { transform: 'scale(1.18)', offset: .6 }, { transform: 'none' }], { duration: 260, easing: 'ease-out' });
  }
}
addEventListener('resize', () => { if (route) paintNav(route, /^[tl]-/.test(route)); });

/* A tap you can feel. iPhones give a web page one way to do this: the tick of their own on/off switch, when a finger really taps its label.
   So the bar and the mark buttons carry an invisible label with a hidden switch. Android has a vibration call. */
const FEEL = '.sw, .ink, #nav a, #top, .tops a, .stub, .chk, .chip, .seg button, .types button, #refresh, .btn.gold[data-do], .tool:not([data-do=share])', SWITCH = 'switch' in HTMLInputElement.prototype && navigator.maxTouchPoints > 0;
function arm(all) {
  all.forEach(b => {
    if (b.closest('form') || b.querySelector(':scope > .hx')) return; const l = document.createElement('label'), i = document.createElement('input');
    l.className = 'hx'; l.setAttribute('aria-hidden', 'true'); i.type = 'checkbox'; i.setAttribute('switch', ''); i.tabIndex = -1; l.append(i); b.append(l);
  });
}
if (SWITCH) {
  let due = 0; const fresh = new Set(), look = () => { due = 0; const all = new Set(); fresh.forEach(n => { if (!n.isConnected) return; if (n.matches(FEEL)) all.add(n); n.querySelectorAll(FEEL).forEach(b => all.add(b)); }); fresh.clear(); arm(all); }; // only what is new on the page, not the whole page each time
  fresh.add(document.body); due = requestAnimationFrame(look); new MutationObserver(l => { l.forEach(r => { if (r.target.matches(FEEL)) fresh.add(r.target); r.addedNodes.forEach(n => { if (n.nodeType === 1 && n.className !== 'hx') fresh.add(n); }); }); if (!due && fresh.size) due = requestAnimationFrame(look); }).observe(document.body, { childList: true, subtree: true });
  ['click', 'input', 'change'].forEach(n => addEventListener(n, e => { if (e.target.matches && e.target.matches('.hx input')) e.stopImmediatePropagation(); }, true)); // the switch's own events mean nothing to the app
}
let route = '', trail = 0; const scrolls = {}, slides = {};
/* Your place. A page is drawn anew each time, and many of its rows fill in later, so where you were (down the page and along each row) is put back
   bit by bit as they fill. It ends once everything is there, when you touch the page, or after some seconds. */
const SLIDES = '.shelf[id], #genres, #s-chips'; let want = null;
function keepPlace() {
  if (!want) return; if (now() > want.until || want.route !== route) { want = null; return; }
  document.querySelectorAll(SLIDES).forEach(e => { const x = want.x[e.id]; if (!x) return; e.scrollLeft = x; if (Math.abs(e.scrollLeft - x) < 2) want.x = { ...want.x, [e.id]: 0 }; }); // back in place, so it is yours again
  if (want.y) { scrollTo(0, want.y); if (Math.abs(scrollY - want.y) < 2 && !document.querySelector('.shelf>.dim:only-child')) want.y = 0; } // rows above that are still loading would push it away again
}
new MutationObserver(keepPlace).observe($('#view'), { childList: true, subtree: true });
['touchstart', 'wheel', 'mousedown', 'keydown'].forEach(n => addEventListener(n, () => { want = null; }, { passive: true, capture: true }));
/* A new page shows at once with what fits on the screen. The rest of each long row and list follows, one row for each frame, so a tap is never kept waiting. */
function later(page, tall) {
  const rest = []; page.querySelectorAll(tall ? '.shelf, .grid, .stack' : '.shelf').forEach((box, i) => {
    const n = !box.matches('.shelf') ? 15 : tall && i > 2 ? 1 : 6; // one card holds the height of a row further down
    if (box.children.length < n + 3) return; const f = document.createDocumentFragment(), last = box.children[n - 1]; while (last.nextSibling) f.append(last.nextSibling); rest.push([box, last, f]);
  });
  const step = () => { const x = rest.shift(); if (!x) return; if (x[0].isConnected && x[0].lastChild === x[1]) x[0].append(x[2]); if (rest.length) requestAnimationFrame(step); }; // a row that was drawn again meanwhile is complete already
  if (rest.length) requestAnimationFrame(() => setTimeout(step));
}
const BACK = x => [...TABS, ...TOPS.flat(), ['best'], ['genre'], ['genreall']].some(t => t[0] === x); // the pages that remember your place
function render() {
  if (gated() && location.hash !== '#login') history.replaceState(null, '', '#login');
  const x = location.hash.slice(1) || 'home', same = x === route, from = route; if (!same) { scrolls[route] = scrollY; Object.assign(ui, { shown: 60, edit: false, moreUp: '', season: null, allEps: '', about: '' }); ui.picked.clear(); route = x; if (x === 'discover' && ui.dwas !== undefined) { ui.dkind = ui.dwas; delete ui.dwas; } } // See all of one kind does not change what Discover shows
  const y = scrollY, id = x.slice(2), sub = /^[tl]-/.test(x), v = VIEWS[x] || VIEWS.home, l = x[0] === 'l' && sub ? S.lists[id] : null, open = same && document.querySelector('details[open]') ? [...document.querySelectorAll('details')].map(d => d.open) : null;
  const tops = sub ? null : TOPS.find(g => g.some(t => t[0] === x)) || (VIEWS[x] ? null : TOPS[0]), slid = {}; document.querySelectorAll(SLIDES).forEach(e => { slid[e.id] = want && want.route === from && want.x[e.id] || e.scrollLeft; }); if (from) slides[from] = ui.anew ? {} : slid;
  const heatX = $('#heat') ? $('#heat').scrollLeft : 1e4;
  document.body.classList.toggle('gate', x === 'login'); paintNav(x, sub); // measured before the page changes, or the phone has to lay everything out twice
  $('#bar').innerHTML = h`<div>${sub || v[2] && !tops ? h`<button data-do="back" data-up="${sub && x[0] === 'l' ? 'mylists' : v[2] || 'home'}" aria-label="Back">${icon('back')}</button>` : ''}${!sub && v[1] === 'Reelmark' ? h`<h1 class="name"><b>Reel</b><span>mark</span></h1>` : h`<h1>${sub ? (x[0] === 't' ? '' : l ? l.name : 'Favourites') : v[1]}</h1>`}${DEMO && !sub ? h`<span class="try">Preview with made-up titles</span>` : ''}${x === 'discover' ? typeBox() : ''}${canRefresh() && !sub ? h`<button id="refresh" class="${syncing ? 'spin' : ''}" data-do="refresh" aria-label="Refresh">${icon('again')}</button>` : ''}${tops || x === 'discover' ? h`<a href="#you" aria-label="You, stats and setup">${icon('you')}</a>` : ''}</div>${tops ? h`<nav class="tops" aria-label="Your library">${tops.map(([k, n]) => h`<a href="#${k}" ${raw(k === x ? 'aria-current="page"' : '')}>${n}</a>`)}</nav>` : ''}`.s;
  const to = same ? y : BACK(x) ? scrolls[x] || 0 : 0, page = document.createElement('template');
  page.innerHTML = (sub ? (x[0] === 't' ? viewTitle(id) : viewList(id)) : v[0]()).s; if (!same) later(page.content, !to); $('#view').replaceChildren(page.content);
  document.body.classList.toggle('art', !!$('.hero1')); if (x === 'setup' && local.me && local.me.owner && !DEMO) loadPeople();
  document.body.classList.toggle('stage', x === 'discover'); if (!same) document.body.classList.remove('down');
  if (open) document.querySelectorAll('details').forEach((d, i) => { if (open[i] !== undefined) d.open = open[i]; });
  if ($('#heat')) $('#heat').scrollLeft = heatX;
  const row = $('#seasons'), cur = row && row.querySelector('[aria-pressed=true]'); if (cur) row.scrollLeft = cur.offsetLeft - row.offsetLeft - (row.clientWidth - cur.offsetWidth) / 2;
  if (!same) Look.enter($('#view'));
  scrollTo(0, to);
  want = { route: x, x: (same || BACK(x)) && slides[x] || {}, y: same && x !== 'discover' ? 0 : to, until: now() + 6e3 }; keepPlace(); ui.anew = false;
  if ($('#pick-anime')) loadPicks();
  if (x === 'search' && ui.find) runSearch();
  if (x === 'best') showLang();
  if (x === 'discover') {
    const face1 = x => { keep(x); return tile(owned(x) || x); }; fillHero(); fillCat(); if ($('#season')) fillSeason(); showLang(); if (langOn()) return void fillLang(); fillOtt(); fillBest();
    fill('#trending', () => cached('trending', Api.trending).then(l => animeFirst(kindOnly(l))), face1); fill('#theatres', () => cached('theatres', Api.theatres), face1); fill('#today', () => cached('today', Api.today).then(l => animeFirst(kindOnly(l))), x => { keep(x); return tile(owned(x) || x, x.airs ? fmtTime(x.airs) + (x.network ? ', ' + x.network : '') : null, { label: x.ep || '' }); }); }
}
/* What the rows of Discover show is kept in memory for half an hour, and on the phone for three days. A saved row shows at once. If it is over an hour old, a newer one
   is fetched quietly for the next time, so nothing changes under your finger. Refresh asks for everything again. Saved under how many days off its dates are, so tomorrow finds it too. */
const memo = {}, KEEPS = /^(best|hero|genre|trending|theatres|today)/; let rowsP = null, rowsT = 0, anew = false;
const savedRows = () => rowsP = rowsP || (DEMO ? Promise.resolve({}) : store('readonly', s => s.get('rows')).then(r => r || {}, () => ({})));
const rowName = k => k === 'today' ? k + localDay(now()) + local.country : k.replace(/\d{4}-\d\d-\d\d/g, d => 'd' + Math.round((Date.parse(d) - Date.parse(localDay(now()))) / DAY)) + (k === 'theatres' ? local.country : '');
async function keepRow(k, v) {
  if (DEMO || !Array.isArray(v) || !v.length) return; const all = await savedRows(); all[rowName(k)] = { t: now(), l: [...v], more: !!v.more };
  Object.keys(all).sort((a, b) => all[b].t - all[a].t).slice(60).forEach(x => delete all[x]); clearTimeout(rowsT); rowsT = setTimeout(() => store('readwrite', s => s.put(all, 'rows')).catch(() => { }), 600);
}
const cached = (k, f) => {
  if (memo[k] && memo[k].t > now() - 18e5) return memo[k].p; const get = () => f().then(v => { if (KEEPS.test(k)) keepRow(k, v); return v; }), force = anew;
  const old = async () => { const x = KEEPS.test(k) && (await savedRows())[rowName(k)]; return x && x.t > now() - 3 * DAY ? x : null; }, give = x => Object.assign([...x.l], { more: x.more });
  const p = (async () => {
    if (force) try { return await get(); } catch (e) { const x = await old(); if (x) return give(x); throw e; }
    const x = await old(); if (!x) return get(); if (x.t < now() - 36e5) get().then(v => { memo[k] = { t: now(), p: Promise.resolve(v) }; }, () => { }); return give(x);
  })();
  memo[k] = { t: now(), p }; p.catch(() => { if (memo[k] && memo[k].p === p) delete memo[k]; }); return p;
};
addEventListener('hashchange', () => { trail++; takeLink(); if ($('#dlg').open) $('#dlg').close(); if (location.hash !== '#search' || route !== 'search') render(); if (location.hash === '#search') autoPaste(); });
function dialog(html) { $('#dlg').innerHTML = html.s; if (!$('#dlg').open) $('#dlg').showModal(); }
function ask(title, body, yes, fn) { dialog(h`<h2>${title}</h2><p>${body}</p><div class="row end"><button class="btn soft" data-do="close">Cancel</button><button class="btn" data-do="yes">${yes}</button></div>`); ask.fn = fn; }

/* ---------- sharing ---------- */
const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 8192) s += String.fromCharCode(...u8.subarray(i, i + 8192)); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const un64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
async function pack(o) { return 'RM1.' + b64(new Uint8Array(await new Response(new Blob([JSON.stringify(o)]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer())); }
async function unpack(s) { const m = String(s).match(/RM1\.([\w-]+)/); if (!m) throw new Error('That is not a Reelmark link or code.'); try { return JSON.parse(new TextDecoder().decode(await inflate(un64(m[1]), 'deflate-raw'))); } catch (e) { throw new Error('That code is damaged or cut short. Copy all of it and try again.'); } }
async function copy(text, msg) { try { await navigator.clipboard.writeText(text); toast(msg || 'Copied'); } catch (e) { dialog(h`<h2>Copy this</h2><textarea rows="6" readonly>${text}</textarea><div class="row end" style="margin-top:12px"><button class="btn" data-do="close">Close</button></div>`); } }
async function share(text) { if (navigator.share && !DEMO) { try { await navigator.share({ text }); return; } catch (e) { if (e.name === 'AbortError') return; } } copy(text, 'Copied. Paste it anywhere to share.'); }
/* A list becomes a web page. With an account the link is short and the page follows the list; without one, the whole list travels inside the link. */
async function shareList(id) {
  if (!sharedList(S, id).items.length) throw new Error('Add a title to this list first.');
  const page = location.origin + location.pathname.replace(/[^/]*$/, '') + 'list.html#'; let url = '', live = false;
  if (local.helper && !local.expired) { await syncNow(true); try { url = page + (await helper('share', { list: id })).id; live = true; } catch (e) { if (!/Unknown request/.test(e.message)) throw e; } } // "Unknown request" is an older helper script
  if (!url) { const l = sharedList(S, id); url = page + await pack(l); if (url.length > 6000) { l.items.forEach(i => i.pop()); url = page + await pack(l); } }
  dialog(h`<h2>Your list is a web page</h2><p>Anyone with the link can see the titles, without an account. ${live ? 'The page follows your changes to the list within a few minutes.' : 'Later changes to the list need a new link.'}</p><div class="row"><a class="btn" href="${url}" target="_blank" rel="noopener">Open the page</a><button class="btn soft" data-do="copyshare" data-v="${url}">Copy link</button>${navigator.share ? h`<button class="btn soft" data-do="sendshare" data-v="${url}">${icon('share')}Send</button>` : ''}</div><div class="row" style="justify-content:space-between;margin-top:14px">${live ? h`<button class="btn soft" data-do="unshare" data-id="${id}">Stop sharing</button>` : h`<span></span>`}<button class="btn soft" data-do="close">Done</button></div>`);
}
const cleanName = s => String(s || '').slice(0, 80);
async function useCode(s) {
  const short = String(s).match(/(?:list\.html#|^\s*)([0-9a-f]{20})\s*$/m), o = short ? await call(SERVER, { do: 'shared', id: short[1] }) : await unpack(s), okId = i => typeof i === 'string' && /^(tv|mv|x)\d+$/.test(i);
  if (o.t === 'profile') { const f = { id: 'f' + hash(o.name), name: cleanName(o.name), items: (o.items || []).filter(i => okId(i[0])).map(i => [i[0], String(i[1]), KINDS[i[2]] ? i[2] : 'tv', +i[3] || 0, STATUS[i[4]] ? i[4] : '', +i[5] || 0, +i[6] || 0]), updated: now() }; S.friends[f.id] = f; delete S.deleted[f.id]; save(); render(); toast(f.name + ' added'); }
  else if (o.t === 'list') { const l = { id: 'l' + uid(), name: cleanName(o.name), note: String(o.note || '').slice(0, 300), by: cleanName(o.by), items: [], refs: {}, updated: now() }; (o.items || []).filter(i => okId(i[0])).forEach(i => { l.items.push(i[0]); l.refs[i[0]] = { id: i[0], title: String(i[1]), kind: KINDS[i[2]] ? i[2] : 'tv', year: +i[3] || 0, img: fullImg(i[4]), ids: {} }; keep(l.refs[i[0]]); }); S.lists[l.id] = l; save(); location.hash = '#l-' + l.id; }
  else throw new Error('That is not a Reelmark code.');
}
let pasted = '';
async function autoPaste(force) {
  if (!force && (!S.settings.autoPaste || DEMO || ui.find)) return;
  try { const t = (await navigator.clipboard.readText()).trim(); if (!t || t.length > 300 || (!force && t === pasted)) return; pasted = t; if (/^RM1\./.test(t)) return; if (location.hash !== '#search') return; ui.find = t; render(); }
  catch (e) { if (force) { $('#q').focus(); toast('Press and hold the search box, then tap Paste.'); } }
}
async function download(name, text, type) {
  if (DEMO) { const d = window.claude && await window.claude.use('downloads'); if (!d) return copy(text, 'Copied. This view cannot save files.'); try { await d.save({ filename: name, data: text }); } catch (e) { toast('The file was not saved.'); } return; }
  const f = new File([text], name, { type }); // iPhone home-screen apps save through the share sheet
  if (navigator.canShare && navigator.canShare({ files: [f] }) && /iPhone|iPad|Android/.test(navigator.userAgent)) { try { await navigator.share({ files: [f] }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(f); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 6e4);
}

/* ---------- the server: Cloudflare, or the Google helper before that ---------- */
const helper = (cmd, data) => call(local.helper, { k: local.token, do: cmd, ...data });
async function call(url, data) {
  let r; try { r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(data) }); } catch (e) { throw new Error(url === CLOUD ? 'Your Reelmark server did not answer. Check your connection.' : 'The Google helper did not answer. Check the link and your connection.'); }
  let j; try { j = await r.json(); } catch (e) { throw new Error(url === CLOUD ? 'Your Reelmark server gave no answer that could be read. Try again in a minute.' : 'The helper link does not work. Make sure it was deployed for "Anyone".'); }
  if (j.error) throw new Error(j.error); return j;
}
/* ---------- notifications ---------- */
const canPush = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
// These services have no way for other apps to read a history. Your own Safari can, so a shortcut does.
let crCode = '', autoCode = '';
const loadAuto = () => { if (!autoCode && !DEMO) fetch('scriptable.txt').then(r => r.ok ? r.text() : '').then(t => { autoCode = t; }).catch(() => { }); };
function phonePanel() {
  loadAuto();
  if (!crCode && !DEMO) fetch('crunchyroll.js').then(r => r.ok ? r.text() : '').then(t => { crCode = t; }).catch(() => { });
  return h`<div class="panel" id="phone"><h3>Watch history, from your iPhone</h3><p>Marks what you have finished on Crunchyroll, Netflix or Prime Video, on any device, with the day you watched it. No laptop needed.</p>${DEMO ? h`<p class="dim">This works in the real app, not in this preview.</p>` : h`<h4>By itself: Crunchyroll, Netflix and Prime Video</h4><p>The free app <a href="https://apps.apple.com/us/app/scriptable/id1405459188" target="_blank" rel="noopener">Scriptable</a> reads your history each time you close one of their apps, and marks what is new.</p>
  ${onCloud() && local.token ? scriptFile() : local.helper && local.token ? h`<button class="btn" data-do="autocopy">Copy my script</button>` : h`<p class="dim">Log in first, so the script knows where to save.</p>`}
  <details style="margin-top:8px"><summary>${onCloud() ? 'Set it up by copying instead' : 'Set it up, once'}</summary>${onCloud() && local.token ? h`<button class="btn soft" data-do="autocopy" style="margin-top:8px">Copy my script</button>` : ''}<ol class="steps"><li>Tap Copy my script. Keep it private, because it can open your library.</li><li>In Scriptable, tap +, paste, name it <b>Reelmark</b> and run it. Log in to Crunchyroll when its page appears, then close the page. For Netflix, paste the same script again as a second one named <b>Reelmark Netflix</b> and run it. For Prime Video, do the same with <b>Reelmark Prime</b>. On Netflix, open Profiles, your own profile, then Viewing activity, and close the page there. It shows you the titles before it marks anything.</li><li>In Shortcuts, open Automation and make a new one: <b>App</b>, choose Crunchyroll, <b>Is Closed</b>, <b>Run Immediately</b>.</li><li>Add the Scriptable action <b>Run Script</b>, choose Reelmark, turn <b>Open When Run</b> off and <b>Allow Long Running</b> on. If a service ever needs a new login, open Scriptable and run Reelmark there once.</li><li>Do steps 3 and 4 again for the Netflix and Prime Video apps if you use them. Once a service is set up, Reelmark reads it each time.</li></ol></details>
  <details ${raw(document.documentElement.dataset.auto === 'on' ? 'open' : '')}><summary>Without Scriptable, using Safari</summary>${document.documentElement.dataset.auto === 'on' ? h`<p><b>Connected in this Safari.</b> Open crunchyroll.com or netflix.com in Safari and new episodes are marked.</p>` : ''}<ol class="steps"><li>Install the free app <a href="https://apps.apple.com/us/app/userscripts/id1463298887" target="_blank" rel="noopener">Userscripts</a>. In the iPhone's Settings, Apps, Safari, Extensions, turn it on and allow it on these sites.</li><li>In Safari, not from the Home Screen icon, open this page and log in.</li><li><a href="reelmark.user.js">Open the script</a> there. Tap the button beside the address, then Userscripts, then Install.</li><li>Refresh this page in Safari. It should say Connected.</li></ol></details><h4>By hand</h4><button class="btn" data-do="crpaste">${icon('paste')}Paste my history</button>
  <details style="margin-top:8px"><summary>Set up the shortcut, once</summary><ol class="steps"><li><button class="btn soft" data-do="crcopy">Copy the code</button></li><li>Open the iPhone's Settings, Apps, Shortcuts, Advanced, and turn on Allow Running Scripts.</li><li>In the Shortcuts app tap +, then search for and add <b>Run JavaScript on Web Page</b>. Delete the code in it and paste yours.</li><li>In that same action, tap the dim words <b>Web Page</b> and choose <b>Shortcut Input</b>. Without this the shortcut copies nothing.</li><li>Below it, add the action <b>Copy to Clipboard</b>.</li><li>Name the shortcut Reelmark. If it asks where to show it, choose Share Sheet.</li></ol></details>
  <details><summary>Each time you want to update</summary><ol class="steps"><li>In Safari, open one of these and log in there once: <b>crunchyroll.com</b>, <b>netflix.com/settings/viewed</b> or <b>primevideo.com/settings/watch-history</b>. Choose your own profile.</li><li>Tap Share, then Reelmark. A blue line on the page shows how far it is. If it says Ready, tap Share, then Reelmark once more.</li><li>Come back here and tap Paste my history. Then do the next service.</li></ol></details>`}</div>`;
}
async function crImport(text) {
  const t = String(text || '').trim(); if (/^Reelmark: /.test(t)) throw new Error(t.slice(10)); let j; try { j = JSON.parse(t); } catch (e) { }
  if (/^\/\/ Reelmark:/.test(t)) throw new Error('Your clipboard still holds the code, not your history. Run the shortcut on the streaming site in Safari, and check that its first action says Shortcut Input.');
  if (!j || !(j.crunchyroll || j.reelmark)) throw new Error('There is no watch history on your clipboard. Run the shortcut on the streaming site in Safari first.');
  const recs = readJSON(t, 'Crunchyroll').recs; if (!recs.length) throw new Error((j.from || 'Crunchyroll') + ' shows nothing finished on this profile.');
  await doImport(recs); if (j.more) { $('#dlg').insertAdjacentHTML('beforeend', '<p><b>Your history is long, so this was the first part.</b> Run the shortcut again and paste once more.</p>'); }
}
// The script as a file, for anyone with a login here. It holds none itself; a code connects it.
const FILE = (n, t) => h`<a class="btn soft" href="${new URL(n + '.scriptable', location.href.split('#')[0]).href}" target="_blank" rel="noopener">${t}</a>`;
const scriptFile = () => h`<ol class="steps"><li>Install Scriptable, then download the script. Netflix and Prime Video have their own.<div class="row" style="margin-top:8px">${FILE('Reelmark', 'Crunchyroll')}${FILE('Reelmark-Netflix', 'Netflix')}${FILE('Reelmark-Prime', 'Prime Video')}</div></li><li>Open the file from your downloads, choose Scriptable, and add it.</li><li>Run it in Scriptable. It asks for a code once.<div class="row" style="margin-top:8px"><button class="btn" data-do="paircode">Get a code</button></div></li><li>Log in to the service when its page appears, then close the page.</li><li>In Shortcuts, open Automation and make a new one: <b>App</b>, choose the service, <b>Is Closed</b>, <b>Run Immediately</b>. Add the Scriptable action <b>Run Script</b>, choose the script, turn <b>Open When Run</b> off and <b>Allow Long Running</b> on.</li></ol><div class="row"><button class="btn soft" data-do="sharefile">Share the file</button></div><p><small>The file has no login in it, so you can send it to anyone. They need a Reelmark login from you, under People.</small></p>`;
// The browser tracker (tracker/) marks the page when it is installed and connected.
function trackPanel() {
  const on = document.documentElement.dataset.tracker === 'on', phone = /iPhone|iPad|Android/.test(navigator.userAgent);
  return h`<div class="panel" id="tracking"><h3>Automatic tracking</h3>${on ? h`<p><b>The tracker is on in this browser.</b> Finish an episode or movie and it is marked here by itself.</p>` : h`<p>A small add-on for Chrome or Edge marks what you finish on Netflix, Crunchyroll, Prime Video, JioHotstar, SonyLIV, ZEE5, Apple TV and Disney+.</p>`}
  <p>It also reads your Netflix and Crunchyroll history, so what you watch in their phone and TV apps is marked too, whenever this browser is open on your laptop.</p>
  ${DEMO ? h`<p class="dim">This works in the real app, not in this preview.</p>` : on ? '' : phone ? h`<p>Set it up on your laptop: open Reelmark there, then You, Setup, Automatic tracking.</p>` : h`<ol class="steps"><li><a class="btn" href="reelmark-tracker.zip" download>Download the tracker</a></li><li>Right-click the downloaded file, choose Extract All, and keep the folder.</li><li>Open <code>chrome://extensions</code> in Chrome, or <code>edge://extensions</code> in Edge, and switch on Developer mode.</li><li>Choose Load unpacked and pick the folder that holds the file named manifest.json.</li><li>Come back here and refresh this page. ${local.helper ? 'The tracker connects by itself.' : 'Log in first, so the tracker knows where to save.'}</li></ol>`}</div>`;
}
addEventListener('tracker', () => { const p = $('#tracking'), q = $('#phone'); if (p) p.outerHTML = trackPanel(); if (q) q.outerHTML = phonePanel(); });
function notePanel() {
  const on = local.push && canPush() && Notification.permission === 'granted';
  return h`<div class="panel"><h3>Notifications</h3><p>Get a notification when an episode, season or movie in Watching, Plan to watch or Completed comes out, and when a sequel is added for you. Dropped titles stay silent.</p>${DEMO ? h`<p class="dim">This works in the real app, not in this preview.</p>` : !canPush() ? h`<p>Open Reelmark from its Home Screen icon to turn these on. iPhones need iOS 16.4 or newer.</p>` : !local.helper ? h`<p>Log in first. Your account is what sends them while the app is closed.</p>` : Notification.permission === 'denied' ? h`<p>Notifications are blocked. Turn them on in your device's Settings, Notifications, Reelmark.</p>` : on ? h`<div class="row"><button class="btn" data-do="pushtest">Send a test</button><button class="btn soft" data-do="pushoff">Turn off</button></div>` : h`<button class="btn" data-do="pushon">Turn on notifications</button>`}</div>
  <div class="panel"><h3>New seasons and sequels</h3><p>Reelmark looks for new seasons and sequels of what you are watching, plan to watch or have completed, and puts them in Plan to watch. For anime this happens as soon as they are announced. One you remove or drop is not added again.</p>${DEMO ? '' : h`<button class="btn soft" data-do="sequels">Look for new seasons now</button>`}</div>`;
}
const keyBytes = k => un64(k);
async function subscribe() { const reg = await navigator.serviceWorker.ready; let s = await reg.pushManager.getSubscription(); if (s && s.options && s.options.applicationServerKey && b64(new Uint8Array(s.options.applicationServerKey)) !== local.pushKey) { await s.unsubscribe(); s = null; } return s || reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(local.pushKey) }); }
// The phone can drop its address for notifications, so check it whenever the app opens.
async function keepPush() { try { if (!local.push || !canPush() || Notification.permission !== 'granted') return; const s = await subscribe(); if (s.endpoint !== local.push) { await helper('pushSave', { sub: s.toJSON() }); local.push = s.endpoint; saveLocal(); } } catch (e) { } }
// The service worker cannot read this page's settings, so leave it the helper's address.
const linkWorker = () => store('readwrite', s => local.helper ? s.put({ url: local.helper, k: local.token }, 'link') : s.delete('link')).catch(() => { });
let syncing = false, importing = false; // an import writes into S for minutes, so nothing may replace S meanwhile
const HELPER = 5, oldHelper = () => !DEMO && !!local.helper && !!local.lastSync && !guest() && !((local.me && local.me.v) >= HELPER);
const updateSteps = () => h`<ol class="steps"><li><button class="btn soft" data-do="copyscript">Copy the latest helper script</button></li><li>Open your project at <a href="https://script.google.com/home" target="_blank" rel="noopener">script.google.com</a>, paste it over the old script and save.</li><li>Choose startEmails at the top and press Run.</li><li>Choose Deploy, Manage deployments, the pencil, Version: New version, Deploy.</li><li><button class="btn soft" data-do="sync">Check again</button></li></ol>`;
const oldPanel = () => oldHelper() ? h`<div class="panel" id="old"><h3>Your Google script is an older version</h3><p>Until it is updated, ${local.me && local.me.v >= 4 ? 'notifications sent while your phone is offline can get lost' : local.me && local.me.v >= 3 ? 'new seasons are announced late, and notifications sent while your phone is offline can get lost' : 'watch history from your iPhone may not arrive here'}.</p>${updateSteps()}</div>` : '';
async function syncNow(quiet) {
  if (!local.helper || local.expired || syncing || importing) return; syncing = true; const mineIs = local.token, had = seenKeys(), first = !local.lastSync; let got = null; paintFresh();
  try {
    let r = await helper('pull'); if (r.beats) local.beats = r.beats; if (r.missed && local.push && navigator.serviceWorker && Notification.permission === 'granted') navigator.serviceWorker.ready.then(w => w.active && w.active.postMessage(r.missed)).catch(() => { }); if (r.state) { const was = JSON.stringify(S.items); S = mergeStates(S, r.state); if (JSON.stringify(S.items) !== was && !busyTyping()) render(); } // show what is new before the slower saving
    for (let n = 0; n < 4; n++) { if (r.state) S = mergeStates(S, r.state); r = await helper('push', { rev: r.rev, state: S, cfg: { tmdb: local.tmdb || '', country: local.country, site: location.origin + location.pathname, tz: Intl.DateTimeFormat().resolvedOptions().timeZone || '' } }); if (!r.conflict) break; }
    if (r.conflict) throw new Error('Another device was saving at the same time. Try again.');
    got = r.inbox && r.inbox.length ? await takeInbox(r.inbox) : { lost: [], waiting: 0, why: '' };
    const names = events(S).filter(e => !had.has(e.it.id + ':' + e.key)).map(e => T(e.it) + (e.ep ? ' ' + epLabel(e.ep) : ''));
    local.news = { ...(local.news || {}), now: first ? 0 : names.length, waiting: got.waiting, why: got.why, lost: [...((local.news || {}).lost || []), ...got.lost].slice(-10) }; if (names.length && !first) Object.assign(local.news, { at: now(), names: names.slice(0, 3), n: names.length });
    if (r.pushKey) local.pushKey = r.pushKey; if (r.me) local.me = r.me; local.lastSync = now(); saveLocal(); syncErr = ''; await flush(); if (!quiet) toast('Synced'); if (!busyTyping()) render(); return true;
  } catch (e) { syncErr = e.message; if (/no longer valid/.test(e.message) && local.me && local.token === mineIs) { local.expired = true; saveLocal(); toast('You were logged out on this device. Log in again in Setup.'); render(); } else if (!quiet) toast(e.message); return false; } finally { syncing = false; paintFresh(); }
}
/* What arrived, and a button to look again. Refresh collects what Scriptable has already sent; it cannot start Scriptable. */
let syncErr = '';
const seenKeys = () => new Set(events(S).map(e => e.it.id + ':' + e.key));
const canRefresh = () => !!local.helper && !local.expired;
// Home stays quiet unless something needs you: no connection, a film still waiting, or a title that could not be matched.
function freshRow() {
  const n = local.news || {}; if (!canRefresh()) return h`<div id="fresh"></div>`;
  return h`<div id="fresh">${syncErr && !syncing ? h`<p class="note"><b>Could not check for new viewings.</b> ${syncErr}</p>` : ''}${beatNote()}${n.waiting ? h`<p class="note"><b>${n.waiting} waiting to be added.</b> ${n.why}</p>` : ''}${(n.lost || []).map((x, i) => h`<div class="fresh"><span><b>${x.title}</b><small>${x.what}. It could not be matched, so it is not marked.</small></span><button class="btn soft" data-do="findlost" data-v="${i}">Find it</button><button class="btn soft" data-do="droplost" data-v="${i}" aria-label="Dismiss ${x.title}">${icon('close')}</button></div>`)}</div>`;
}
function paintFresh() { const el = $('#fresh'), b = $('#refresh'); if (el) el.outerHTML = freshRow(); if (b) b.classList.toggle('spin', syncing); }
// Pull down to refresh, in the Home Screen app. A browser has its own.
const PULL = 72; let pullY = null, pulled = 0;
const pullTo = (d, on) => { const e = $('#pull'); pulled = d; e.style.transform = `translate(-50%,${Math.min(d, 96)}px) rotate(${d * 3}deg)`; e.style.opacity = Math.min(1, d / PULL); e.classList.toggle('ready', d >= PULL); e.classList.toggle('spin', !!on); };
if (navigator.standalone || matchMedia('(display-mode: standalone)').matches) {
  addEventListener('touchstart', e => { pullY = scrollY <= 0 && e.touches.length === 1 && canRefresh() && !syncing && !$('#dlg').open && !gated() ? [e.touches[0].clientX, e.touches[0].clientY] : null; }, { passive: true });
  addEventListener('touchmove', e => { if (!pullY) return; const dx = Math.abs(e.touches[0].clientX - pullY[0]), dy = e.touches[0].clientY - pullY[1]; if (!pulled && dx > Math.abs(dy)) { pullY = null; return; } pullTo(scrollY <= 0 && dy > 0 ? dy * .5 : 0); }, { passive: true });
  const end = async () => { if (!pullY) return; pullY = null; if (pulled < PULL) return pullTo(0); pullTo(PULL, true); try { await DO.refresh(); } finally { pullTo(0); } };
  addEventListener('touchend', end); addEventListener('touchcancel', () => { pullY = null; pullTo(0); });
}
const busyTyping = () => !!document.activeElement && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName);
// Things a media player reported that are not in the library yet.
async function takeInbox(list) {
  const done = [], out = { lost: [], waiting: 0, why: '' };
  for (const raw of list) {
    const q = { ...raw, title: bareTitle(raw.title) }, film = q.type === 'movie', name = plainTitle(q.title);
    try {
      if (!applyScrobble(S, raw, q.ts) && !applyScrobble(S, q, q.ts)) {
        if (film && !Api.hasMovies()) throw Object.assign(new Error('Films need your free TMDB key on this device. Add it in Setup.'), { needKey: true });
        const hit = (q.ids && q.ids.imdb && film && await Api.fromUrl(q.ids.imdb)) || (await Api.search(q.title, film ? 'movie' : '')).filter(x => isMovie(x) === film).sort((a, b) => (plainTitle(b.title) === name) - (plainTitle(a.title) === name))[0];
        const it = hit && await Api.get(hit.id), had = it && S.items[it.id], own = it && (had ? (applyFresh(had, it, now()), had) : Object.assign(it, { added: now(), seen: {} })), p = !own || isMovie(own) ? null : q.e == null ? nextEp(own, now()) : reportedEp(own, q), e = own && (isMovie(own) ? 'm' : p && epKey(p));
        if (e) { S.items[own.id] = own; if (e === 'm') { if (!(e in currentSeen(own))) mark(own, [e], q.ts); } else markReported(own, e, q.ts, now()); sawOn(own, q, q.ts); } else if (own && !isMovie(own) && q.ts > now() - 14 * DAY) { out.waiting++; out.why = 'The newest episode of ' + T(own) + ' is not listed yet. It is marked by itself once it is.'; continue; } else out.lost.push({ title: q.title, what: film ? 'Movie' : q.s != null && q.e ? 'S' + q.s + ' E' + q.e : 'Episode', at: q.ts });
      }
      done.push(q.ts);
    } catch (e) { if (e.notFound) { out.lost.push({ title: q.title, what: film ? 'Movie' : 'Episode', at: q.ts }); done.push(q.ts); continue; } out.waiting++; out.why = e.message; } // kept, and tried again next time
  }
  if (done.length) { await flush(); await helper('clearInbox', { ts: done }); save(); }
  return out;
}
async function malSync() {
  toast('Reading MyAnimeList…'); const r = await helper('malList'), p = malPlan(S, r.list, now());
  for (let i = 0; i < p.push.length; i += 40) { toast('Updating MyAnimeList, ' + i + ' of ' + p.push.length); await helper('malUpdate', { items: p.push.slice(i, i + 40) }); }
  malApply(S, p, now()); save(); render();
  dialog(h`<h2>MyAnimeList is in step</h2><p>${plural(p.push.length, 'change')} sent, ${plural(p.pull.length, 'change')} received.</p>${p.missing.length ? h`<p>${plural(p.missing.length, 'title')} on MyAnimeList ${p.missing.length === 1 ? 'is' : 'are'} not in your library.</p>` : ''}<div class="row end"><button class="btn soft" data-do="close">Close</button>${p.missing.length ? h`<button class="btn" data-do="yes">Add them</button>` : ''}</div>`);
  ask.fn = () => doImport(p.missing.map(m => { const z = seasonOf(m.title); return { type: m.movie ? 'movie' : 'anime', title: z.base, season: z.season, ids: { mal: m.id }, count: m.eps, rating: m.score, list: { watching: 'watching', plan_to_watch: 'plan', completed: 'done', on_hold: 'hold', dropped: 'dropped' }[m.status], at: 0 }; }));
}
async function doImport(recs) {
  dialog(h`<h2>Importing</h2><p id="ip">Starting…</p><div class="meter" style="height:12px"><i id="ib" style="width:0"></i></div><p style="margin-top:12px"><small>Keep the app open. A big library can take several minutes, because the title service limits how fast it can be asked.</small></p>`);
  while (syncing || sweeping) await new Promise(r => setTimeout(r, 200));
  importing = true; let lock; try { lock = await navigator.wakeLock.request('screen'); } catch (e) { } // keeps the screen on where the phone allows it
  let r; try { r = await runImport(S, recs, Api, (i, n, t) => { if ($('#ib')) { $('#ib').style.width = i / n * 100 + '%'; $('#ip').textContent = n ? i + ' of ' + n + (t ? ': ' + t : '') : t + '…'; } if (i % 25 === 0) save(); }); }
  finally { importing = false; }
  if (lock) lock.release().catch(() => { });
  const gaps = fillNow(); planNow(); save(); render();
  dialog(h`<h2>Import finished</h2><p>${plural(r.titles, 'title')} and ${plural(r.watches, 'viewing')} added.${gaps.length ? ' ' + plural(countGaps(gaps), 'earlier episode') + ' marked as well, because a later one was watched. Home shows which.' : ''}</p>${r.needKey ? h`<p>Movies were left out because there is no TMDB key yet. Add it in Setup, then import the same file again. Nothing will be doubled.</p>` : ''}${r.failed.length ? h`<p><b>${plural(r.failed.length, 'title')} could not be looked up</b> because the connection dropped or the service was busy. Import the same file again to finish. Nothing will be doubled.</p>` : ''}${r.noMap ? h`<p>The list that says which season each anime entry is could not be read, so some seasons may be missing. Import the same file again later.</p>` : ''}${r.own.length ? h`<details><summary>${plural(r.own.length, 'title')} kept under ${r.own.length === 1 ? 'its' : 'their'} own name</summary><p>The catalogue does not list these specials or seasons, so they have no poster or air dates. What you watched is kept.</p><ul>${r.own.slice(0, 200).map(x => h`<li>${x}</li>`)}</ul></details>` : ''}${r.missed.length ? h`<details><summary>${plural(r.missed.length, 'entry').replace('entrys', 'entries')} not matched</summary><ul>${[...new Set(r.missed)].slice(0, 200).map(x => h`<li>${x}</li>`)}</ul></details>` : ''}<div class="row end"><button class="btn" data-do="close">Done</button></div>`);
}
$('#file').addEventListener('change', async e => {
  const files = [...e.target.files]; e.target.value = ''; if (!files.length) return;
  try { let recs = [], state = null; for (const f of files) { const r = await readFile(f); recs = recs.concat(r.recs); state = r.state || state; }
    if (state) { const n = Object.keys(state.items).length; ask('Restore this backup?', plural(n, 'title') + ' will be combined with what is on this device. The newest change to each title wins.', 'Restore', () => { S = mergeStates(S, state); save(); render(); $('#dlg').close(); toast('Backup restored'); }); }
    else await doImport(recs);
  } catch (x) { dialog(h`<h2>That file did not work</h2><p>${x.message}</p><div class="row end"><button class="btn" data-do="close">Close</button></div>`); }
});

/* ---------- earlier episodes that were never marked ---------- */
const countGaps = l => l.reduce((n, x) => n + x[1].length, 0);
function fillNow() { const l = fillGaps(S, now()); if (l.length) { local.filled = l; saveLocal(); } return l; }
// Once for the owner's whole library, because they asked for it. Imports and the button in Setup do the same.
function fillOnce() { if (DEMO || guest() || S.settings.gapsFilled || !Object.keys(S.items).length) return; const l = fillNow(); S.settings.gapsFilled = true; S.settings.updated = now(); save(); if (l.length && !busyTyping()) render(); }
// Seasons that were listed before the title came into the library.
function planNow() {
  const l = DEMO ? [] : planSeasons(S, now()); if (!l.length) return; save(); if (!busyTyping()) render();
  toast(l.length === 1 ? T(l[0].it) + ' moved to Plan to watch. ' + l[0].name + ' starts ' + fmtDay(l[0].when + 'T12:00') : plural(l.length, 'title') + ' with a coming season moved to Plan to watch');
}
const filledNote = () => { const l = local.filled; return !l || !l.length ? '' : h`<div class="panel" id="filled"><h3>${plural(countGaps(l), 'earlier episode')} marked</h3><p>${plural(l.length, 'title')} had a later episode marked, but not the ones before it. They have no date, so your daily numbers stay right.</p><details><summary>See the titles</summary><ul class="steps">${l.filter(x => S.items[x[0]]).sort((a, b) => b[1].length - a[1].length).map(x => h`<li><a href="#t-${x[0]}">${T(S.items[x[0]])}</a>, ${x[1].length}</li>`)}</ul></details><div class="row" style="margin-top:12px"><button class="btn" data-do="fillok">Looks right</button><button class="btn soft" data-do="fillundo">Undo all</button></div></div>`; };

/* ---------- taps ---------- */
// Marking an episode also marks every earlier one that is out, in all seasons. Their dates stay "not known", so today's numbers are not inflated.
const earlier = (it, keys) => earlierKeys(it, keys, now());
const labelOf = k => { const [s, n] = k.split('x'); return epLabel({ s: +s, n: +n }); };
function markUpTo(it, keys, what) {
  const before = earlier(it, keys);
  change(it, what + (before.length ? ' and ' + plural(before.length, 'earlier episode') : '') + ' marked as watched', i => { if (before.length) mark(i, before, 0); mark(i, keys, now()); });
}
const item = d => S.items[d.id] || temp[d.id];
const DO = {
  fillok() { delete local.filled; saveLocal(); render(); },
  fillundo() { undoGaps(S, local.filled || [], now()); delete local.filled; saveLocal(); save(); render(); toast('Those episodes are unmarked again'); },
  fillall() { const l = fillNow(); if (!l.length) return toast('Nothing is missing'); save(); location.hash = '#home'; },
  status(d) { const it = item(d); dialog(h`<h2>${T(it)}</h2>${Object.entries(STATUS).filter(([k]) => !isMovie(it) || k !== 'watching').map(([k, l]) => h`<button class="opt pickst" data-do="set" data-k="list:${d.id}" data-v="${k}" aria-pressed="${it.list === k}"><b>${l}</b>${it.list === k ? icon('check') : ''}</button>`)}<div class="row end" style="margin-top:14px"><button class="btn soft" data-do="close">Close</button></div>`); },
  set(d) { if (d.k.startsWith('list:')) { if ($('#dlg').open) $('#dlg').close(); const it = S.items[d.k.slice(5)] || temp[d.k.slice(5)]; if (it.list === d.v) return; change(it, 'Moved to ' + STATUS[d.v], i => { i.list = d.v; if (isMovie(i)) { if (d.v === 'done') { i.seen = i.seen || {}; if (!('m' in i.seen)) i.seen.m = now(); } } }); }
    else { const p = d.k.split('.'); (p[1] ? ui[p[0]] : ui)[p[1] || p[0]] = d.v; if (d.k === 'kind' && d.v === 'movie' && ui.status === 'watching') ui.status = 'plan'; if (d.k === 'period') ui.pshift = 0; ui.picked.clear(); } render(); },
  tear(d, el) { const it = S.items[d.id]; el.closest('.ticket').classList.add('torn'); setTimeout(() => { if (d.ep === 'm') change(it, 'Marked as watched', i => mark(i, ['m'], now())); else markUpTo(it, [d.ep], labelOf(d.ep)); render(); }, Look.still() ? 0 : 330); },
  ep(d) { const it = item(d), on = d.ep in currentSeen(it); if (on) change(it, 'Unmarked', i => unmark(i, [d.ep])); else markUpTo(it, [d.ep], labelOf(d.ep)); render(); },
  season(d) { const it = item(d), k = eps(it).filter(e => e.s === +d.v && epTime(e) <= now()).map(epKey), all = k.every(x => x in currentSeen(it)); ui.season = { id: d.id, s: +d.v }; if (all) change(it, 'Season unmarked', i => unmark(i, k)); else markUpTo(it, k, 'Season ' + d.v); render(); },
  movie(d) { const it = item(d), on = 'm' in currentSeen(it); change(it, on ? 'Unmarked' : 'Marked as watched', i => on ? unmark(i, ['m']) : mark(i, ['m'], now())); render(); },
  rate(d) { const it = item(d), v = +d.v; change(it, it.rating === v ? 'Rating removed' : 'Rated ' + v + ' of 10', i => { i.rating = i.rating === v ? 0 : v; if (!i.list) { if (isMovie(i)) mark(i, ['m'], now()); else i.list = 'watching'; } }); render(); if ($('#dlg').open) notesDialog(d.id); },
  fav(d) { const it = item(d); change(it, it.fav ? 'Removed from favourites' : 'Added to favourites', i => { i.fav = !i.fav; i.list = i.list || 'plan'; }); render(); },
  menu(d) { moreDialog(d.id); }, mynotes(d) { notesDialog(d.id); }, malnums(d) { malDialog(d.id); },
  pick(d) { ui.season = { id: d.id, s: +d.v }; ui.allEps = ''; render(); }, alleps(d) { const k = d.id + d.v; ui.allEps = ui.allEps === k ? '' : k; ui.season = { id: d.id, s: +d.v }; render(); }, about(d) { ui.about = ui.about === d.id ? '' : d.id; render(); },
  rw(d) { $('#dlg').close(); delete ui.season; change(item(d), 'Rewatch started', i => startRewatch(i, now())); render(); },
  stoprw(d) { $('#dlg').close(); change(item(d), 'Rewatch stopped', i => { const r = activeRewatch(i); if (Object.keys(r.seen).length) r.end = now(); else { i.rewatches.splice(i.rewatches.indexOf(r), 1); (i.off = i.off || {})['rw' + r.start] = now(); } }); render(); },
  remove(d) { $('#dlg').close(); const it = S.items[d.id]; drop([d.id]); toast('Removed from your library', () => { S.items[it.id] = touch(it, now()); delete S.deleted[it.id]; save(); render(); }); render(); },
  pickseason(d, el) { ui.animeSeason = d.v; ui.seasonAll = false; document.querySelectorAll('.chip[data-do=pickseason]').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === d.v)); $('#s-name').textContent = seasonNow().label + ' anime'; $('#s-all').textContent = 'See all'; const s = $('#season'); s.className = 'shelf'; s.scrollLeft = 0; s.innerHTML = '<p class="dim">Loading…</p>'; fillSeason(); },
  seasonall() { ui.seasonAll = !ui.seasonAll; $('#s-all').textContent = ui.seasonAll ? 'Show less' : 'See all'; $('#season').className = ui.seasonAll ? 'grid' : 'shelf'; fillSeason(); },
  // MyAnimeList lists each season by itself; open the whole show, or search for it when the names differ.
  async openseason(d, el) {
    const x = seasonList[d.id], names = [x.title, ...Object.values(x.titles)].filter(Boolean).map(t => seasonOf(t).base), kind = isMovie(x) ? 'movie' : ''; let any = 0; el.disabled = true; toast('Opening…');
    try { for (const q of [...new Set(names)].slice(0, 2)) { const all = await Api.search(q, kind); any += all.length; const hit = all.find(r => isMovie(r) === isMovie(x) && names.some(n => plainTitle(n) === plainTitle(r.title))); if (hit) { location.hash = '#t-' + keep(hit).id; return; } } if (!isMovie(x) && x.waiting) { location.hash = '#t-' + x.id; return; } const early = !isMovie(x) && await Api.get(x.id).catch(() => null); if (early && (!any || early.eps.length > 1)) { location.hash = '#t-' + keep(early).id; return; } ui.find = names[0]; ui.fkind = kind; location.hash = '#search'; toast('Pick the right one'); }
    finally { el.disabled = false; }
  },
  fab() { if (document.body.classList.contains('far')) return scrollTo({ top: 0, behavior: 'smooth' }); if (route !== 'search') { location.hash = '#search'; render(); } $('#q').focus(); },
  dkind(d) { ui.dkind = d.v; delete ui.dwas; ui.anew = true; render(); },
  golist(d) { ui.kind = d.kind; ui.status = d.v; location.hash = '#lists'; },


  skip(d) { S.skipped[d.id] = 1; save(); render(); },
  tolist(d) { const ls = Object.values(S.lists).filter(l => !l.auto); dialog(h`<h2>Add to a list</h2>${ls.map(l => h`<label class="tick"><input type="checkbox" data-inlist="${l.id}" data-id="${d.id}" ${raw((l.items || []).includes(d.id) ? 'checked' : '')}>${l.name}</label>`)}${ls.length ? '' : h`<p>You have no lists yet.</p>`}<div class="row end"><button class="btn soft" data-do="newlist">New list</button><button class="btn" data-do="close">Done</button></div>`); },
  newlist() { listDialog({}); }, editlist(d) { listDialog(S.lists[d.id]); },
  dellist(d) { const l = S.lists[d.id]; delete S.lists[d.id]; S.deleted[d.id] = now(); save(); location.hash = '#lists'; toast('List deleted', () => { l.updated = now(); delete S.deleted[l.id]; S.lists[l.id] = l; save(); render(); }); },
  async sharelist(d, el) { el.disabled = true; try { await shareList(d.id); } finally { el.disabled = false; } },
  async paircode() { try { const r = await helper('pairCode'); dialog(h`<h2>Your code</h2><p style="font-size:calc(30px*var(--fs));font-weight:700;letter-spacing:.08em;margin:12px 0" id="pair">${r.code}</p><p>Type it in Scriptable within 10 minutes. It works once. Keep it to yourself, because it opens your library.</p><div class="row end" style="margin-top:12px"><button class="btn soft" data-do="copypair" data-v="${r.code}">Copy</button><button class="btn" data-do="close">Close</button></div>`); } catch (e) { toast(e.message); } },
  copypair(d) { copy(d.v, 'Code copied'); }, sharefile() { return share('Reelmark for the Scriptable app. Open it on your iPhone, then follow the steps in Reelmark, Setup, Watch history:\n' + new URL('Reelmark.scriptable', location.href.split('#')[0]).href); },
  async linksoff() { try { local.me = (await helper('linkKey', { key: '' })).me; saveLocal(); Object.keys(places).forEach(x => delete places[x]); render(); } catch (e) { toast(e.message); } },
  autocopy() { if (!autoCode) return toast('The script is still loading. Try again in a moment.'); copy(autoCode.replace('__ACCOUNT__', () => JSON.stringify({ url: local.helper, k: local.token })), 'Script copied'); },
  crcopy() { if (!crCode) return toast('The code is still loading. Try again in a moment.'); copy(crCode, 'Code copied'); },
  async crpaste() { let t; try { t = await navigator.clipboard.readText(); } catch (e) { return dialog(h`<h2>Paste your history</h2><form data-form="cr"><label class="field">Press and hold in the box, then tap Paste<textarea id="cr" rows="5" required></textarea></label><div class="row end"><button type="button" class="btn soft" data-do="close">Cancel</button><button class="btn">Add</button></div></form>`); } await crImport(t); },
  async copyshare(d, el) { await copy(d.v, 'Link copied'); el.textContent = 'Copied'; }, sendshare(d) { share(d.v); },
  async unshare(d) { await helper('unshare', { list: d.id }); $('#dlg').close(); toast('The page is closed. The old link no longer works.'); },
  addcode() { dialog(h`<h2>Add a shared list</h2><form data-form="code"><label class="field">Paste the link you were sent<textarea id="code" rows="4" required></textarea></label><div class="row end"><button type="button" class="btn soft" data-do="close">Cancel</button><button class="btn">Add</button></div></form>`); },
  async myprofile() { share('Compare what we both want to watch. Paste this in Reelmark, under Friends:\n' + await pack(shareProfile(S))); },
  unfriend(d) { const f = S.friends[d.id]; delete S.friends[d.id]; S.deleted[d.id] = now(); save(); render(); toast(f.name + ' removed', () => { delete S.deleted[f.id]; f.updated = now(); S.friends[f.id] = f; save(); render(); }); },
  share(d) { const it = item(d), e = !isMovie(it) && events({ items: { x: it } })[0]; share([it.list === 'done' ? 'I watched ' : it.list === 'watching' ? 'I am watching ' : '', T(it), it.year ? ' (' + it.year + ')' : '', e && e.ep && it.list === 'watching' ? ', up to ' + epLabel(e.ep) : '', it.rating ? '. My rating: ' + it.rating + '/10' : ''].join('') + (it.memo ? '\n' + it.memo : '') + (it.review ? '\n\n' + it.review : '')); },
  sharereview() { const [a, b, l] = periodRange(ui.pshift), s = stats(S, a, b); share('My ' + l + ' on screen: ' + dur(s.minutes) + ', ' + plural(s.episodes, 'episode') + ' and ' + plural(s.movies, 'movie') + '. Most watched: ' + s.titles.slice(0, 3).map(x => T(S.items[x[0]])).join(', ') + '.'); },
  back(d) { if (trail > 0) { trail -= 2; history.back(); } else location.hash = '#' + d.up; },
  month(d) { ui.month += +d.v; ui.day = ''; render(); }, day(d) { ui.day = ui.day === d.v ? '' : d.v; render(); }, shift(d) { ui.pshift += +d.v; render(); },
  more() { ui.shown += 60; render(); }, edit() { ui.edit = !ui.edit; ui.picked.clear(); render(); },
  pickall() { const boxes = [...document.querySelectorAll('[data-pick]')], all = boxes.every(b => b.checked); boxes.forEach(b => { b.checked = !all; all ? ui.picked.delete(b.dataset.pick) : ui.picked.add(b.dataset.pick); }); },

  paste() { autoPaste(true); }, clearfind() { ui.find = ''; render(); }, retry() { render(); }, reload(d) { delete temp[d.id]; render(); },
  undo() { const f = undoFn; $('#toast').classList.remove('on'); undoFn = null; if (f) f(); }, close() { $('#dlg').close(); }, yes() { return ask.fn && ask.fn(); },
  async movenow() { toast('Moving…'); await moveServer(); render(); if (!onCloud()) return toast(moveErr || 'Not moved yet. Try again in a minute.'); if (await syncNow(true)) await leaveGoogle(); toast('Your library has moved'); },
  async pushon() {
    if (!local.pushKey) throw new Error('Your helper script is an older version. Copy the script again and replace it, then tap Sync now.');
    const p = Notification.requestPermission(), ok = await p; if (ok !== 'granted') { render(); throw new Error('Notifications were not allowed.'); }
    const s = await subscribe(); await helper('pushSave', { sub: s.toJSON() }); local.push = s.endpoint; saveLocal(); if (local.moved) { delete local.moved.push; saveLocal(); } await linkWorker(); render(); await helper('pushTest');
  },
  async pushtest() { await helper('pushTest'); toast('Test sent. It should arrive within a few seconds.'); },
  async pushoff() { const e = local.push; local.push = ''; saveLocal(); render(); const r = await navigator.serviceWorker.ready, s = await r.pushManager.getSubscription(); if (s) await s.unsubscribe(); await helper('pushDrop', { endpoint: e }); toast('Notifications are off'); },
  async sequels(d, el) { el.disabled = true; el.textContent = 'Looking. Keep the app open…'; S.sequels.checked = {}; const a = await runSweep(true); if (route === 'setup') render(); if (!a.length) toast('No new seasons or sequels found.'); else dialog(h`<h2>Added to Plan to watch</h2>${a.map(x => line(x.i, x.text, x.when))}<div class="row end" style="margin-top:14px"><button class="btn" data-do="close">Done</button></div>`); },
  import() { $('#file').click(); },
  dl(d) { const t = now(), day = localDay(t); ({ json: () => download('reelmark-backup-' + day + '.json', JSON.stringify(S), 'application/json'), lists: () => download('reelmark-lists-' + day + '.csv', '\ufeff' + makeListCSV(Object.values(S.items).filter(i => i.list), t), 'text/csv'), history: () => download('reelmark-history-' + day + '.csv', '\ufeff' + makeHistoryCSV(S), 'text/csv'), simkl: () => { const c = makeSimklCSV(Object.values(S.items).filter(i => i.list), t); download('reelmark-for-simkl-' + day + '.csv', c, 'text/csv'); if (c.length > 5e6) toast('Simkl takes files up to 5 MB, and this one is larger.'); }, rss: () => download('reelmark-history.rss', makeRSS(S, t), 'application/rss+xml'), ics: () => download('reelmark-calendar.ics', makeICS(S, t), 'text/calendar') })[d.v](); },
  copyfeed(d) { copy(local.helper + '?k=' + local.token + '&f=' + d.v, d.v === 'ical' ? 'Copied. On iPhone: Calendar, Calendars, Add Calendar, Add Subscription Calendar.' : 'Link copied'); },
  async copyscript() { const r = await fetch('google-helper.txt'); if (!r.ok) throw new Error('The script did not load. Try again.'); copy(await r.text(), 'Script copied'); },
  async refresh() {
    if (syncing) return; const ok = await syncNow(true), n = local.news || {}; Object.keys(memo).forEach(k => delete memo[k]); rowsGot.clear(); delete kept.cat; anew = true; render(); setTimeout(() => { anew = false; }, 1000);
    if (ok === true) toast(n.now ? 'Added ' + n.names.join(', ') + (n.now > n.names.length ? ' and ' + (n.now - n.names.length) + ' more' : '') : n.waiting || (n.lost || []).length ? 'Nothing added. See the note on Home.' : 'Nothing new'); else if (syncErr) toast('Could not check. ' + syncErr);
  },
  findlost(d) { const x = local.news.lost.splice(+d.v, 1)[0]; saveLocal(); ui.find = x.title; location.hash = '#search'; },
  droplost(d) { local.news.lost.splice(+d.v, 1); saveLocal(); paintFresh(); },
  sharepro() { return shareProfilePage(); }, sync() { syncNow(); }, async backupnow() { try { await syncNow(true); await helper('backup'); toast('Backup saved to your Drive'); } catch (e) { toast(e.message); } },
  async mallogin(d) { try { const r = await helper('malLogin', d && d.client ? { client: d.client } : {}); if (r.need) return dialog(h`<h2>Connect MyAnimeList</h2>${guest() ? h`<p>The owner of this Reelmark has to connect MyAnimeList first.</p><div class="row end"><button class="btn soft" data-do="close">Close</button></div>` : h`<p>MyAnimeList gives each app a free Client ID. This is needed once.</p><ol class="steps"><li>Open <a href="https://myanimelist.net/apiconfig" target="_blank" rel="noopener">its API page</a> and create an app of type "other".</li><li>As App Redirect URL, use <code>${r.back}</code></li><li>Paste its Client ID here.</li></ol><form data-form="malid"><label class="field">Client ID<input id="malid" autocomplete="off" autocapitalize="none"></label><div class="row end"><button type="button" class="btn soft" data-do="close">Close</button><button class="btn">Continue</button></div></form>`}`); dialog(h`<h2>Connect MyAnimeList</h2><p>Sign in on MyAnimeList and allow access. When it says you are connected, come back here and tap Sync MyAnimeList now.</p><div class="row end"><a class="btn" href="${/^https:/.test(r.url) ? r.url : '#setup'}" target="_blank" rel="noopener">Open MyAnimeList</a></div>`); } catch (e) { toast(e.message); } },
  async malsync() { try { await malSync(); } catch (e) { toast(e.message); } },
  wipe() { ask('Delete everything on this device?', 'This cannot be undone.' + (local.helper ? ' The copy in your account stays, and this device is logged out.' : ''), 'Delete', async () => { $('#dlg').close(); await forget(); }); },
};
function drop(ids) { ids.forEach(id => { const it = S.items[id]; if (!it) return; temp[id] = putBack({ ...it, off: { ...it.off }, list: '', seen: {}, rewatches: [], rating: 0, fav: false }, it, now()); delete S.items[id]; S.deleted[id] = Math.max(now(), it.updated || 0); }); save(); }
document.addEventListener('click', e => {
  const b = e.target.closest('[data-do]'), run = () => { const r = DO[b.dataset.do](b.dataset, b); if (r && r.catch) r.catch(x => toast(x.message)); };
  if (e.target.closest('.hx')) { const a = e.target.closest('a'); setTimeout(() => b ? run() : a && (location.hash = a.hash)); return; } // the switch ticks first, then the page changes
  if (navigator.vibrate && e.target.closest(FEEL)) navigator.vibrate(8);
  if (b) { e.preventDefault(); run(); }
});
document.addEventListener('submit', async e => {
  e.preventDefault(); const f = e.target.dataset.form;
  try {
    if (f === 'search') { ui.find = $('#q').value; $('#q').blur(); render(); }
    if (f === 'cr') await crImport($('#cr').value);
    if (f === 'malid') { const c = $('#malid').value.trim(); if (!/^[\w-]{20,80}$/.test(c)) throw new Error('That does not look like a Client ID. It is a long code of letters and numbers.'); await DO.mallogin({ client: c }); }
    if (f === 'code') { const c = $('#code').value; await useCode(c); $('#dlg').close(); }
    if (f === 'list') { const id = e.target.dataset.id || 'l' + uid(), l = S.lists[id] || { id, items: [] }; l.name = $('#l-name').value.trim() || 'Untitled'; l.note = $('#l-note').value.trim(); l.auto = $('#l-auto').checked; if (l.auto) { l.rules = {}; for (const k of ['kind', 'status', 'genre', 'minRating', 'from', 'to']) l.rules[k] = $('#r-' + k).value.trim(); l.rules.fav = $('#r-fav').checked; } l.updated = now(); S.lists[id] = l; save(); $('#dlg').close(); if (/^t-/.test(route) && !l.auto) { l.items.push(route.slice(2)); const it = S.items[route.slice(2)] || temp[route.slice(2)]; if (!it.list) (l.refs = l.refs || {})[it.id] = { id: it.id, title: it.title, kind: it.kind, year: it.year, img: it.img, ids: it.ids }; toast('Added to ' + l.name); } else if (location.hash === '#l-' + id) render(); else location.hash = '#l-' + id; }
    if (f === 'linkkey') { const k = $('#linkkey').value.trim(); if (!k) throw new Error('Paste the key first.'); local.me = (await helper('linkKey', { key: k })).me; saveLocal(); Object.keys(places).forEach(x => delete places[x]); toast('Titles now open directly'); render(); }
    if (f === 'tmdb') { local.tmdb = $('#tmdb').value.trim(); if (local.tmdb) { try { await Api.checkKey(); } catch (x) { local.tmdb = ''; throw x; } } saveLocal(); delete memo.theatres; toast(local.tmdb ? 'Movies and recommendations are on' : 'Key removed'); render(); }
    if (f === 'helper') { const m = $('#helper').value.trim().match(/^(https:\/\/script\.google(?:usercontent)?\.com\/\S+?\/exec)\?k=([\w-]+)$/); if (!m) throw new Error('That does not look like the helper link. It ends with ?k= and a long code.'); const old = [local.helper, local.token]; [local.helper, local.token] = [m[1], m[2]]; try { await helper('ping'); } catch (x) { [local.helper, local.token] = old; throw x; } delete local.expired; delete local.me; saveLocal(); linkWorker(); render(); await syncNow(); render(); }
  } catch (x) { toast(x.message); }
});
document.addEventListener('change', e => {
  const t = e.target, d = t.dataset;
  if (d.set) DO.set({ k: d.set, v: t.value });
  else if (d.setting) { S.settings[d.setting] = t.type === 'checkbox' ? t.checked : t.value.trim(); S.settings.updated = now(); save(); }
  else if (d.country) { local.country = t.value; saveLocal(); delete memo.today; delete memo.theatres; }
  else if (d.pick) t.checked ? ui.picked.add(d.pick) : ui.picked.delete(d.pick);
  else if (d.rate) { const v = Math.round(+t.value); if (t.value !== '' && !(v >= 1 && v <= 10)) { toast('Ratings go from 1 to 10.'); t.value = S.items[d.rate].rating || ''; return; } S.items[d.rate].rating = v || 0; t.value = v || ''; touch(S.items[d.rate]); save(); }
  else if (d.note) { const it = item(d); change(it, '', i => { i[d.note] = t.value.trim(); i.list = i.list || 'plan'; }); }
  else if (d.mal) { const it = item(d), n = +((t.value.match(/\d+/) || [])[0] || 0); change(it, '', i => { i.mal = i.mal || {}; if (n) i.mal[d.mal] = n; else delete i.mal[d.mal]; i.list = i.list || 'plan'; }); }
  else if (d.inlist) { const l = S.lists[d.inlist]; l.items = (l.items || []).filter(x => x !== d.id); if (t.checked) { l.items.push(d.id); const it = item(d); if (!it.list) (l.refs = l.refs || {})[it.id] = { id: it.id, title: it.title, kind: it.kind, year: it.year, img: it.img, ids: it.ids }; } l.updated = now(); save(); }
  else if (t.id === 'l-auto') $('#rules').hidden = !t.checked;
  else if (d.bulk && t.value) { const ids = [...ui.picked].filter(i => S.items[i]), act = t.value; t.value = ''; if (!ids.length) return toast('Select some titles first.'); const old = JSON.stringify(ids.map(i => S.items[i]));
    if (act === 'remove') drop(ids); else ids.forEach(i => { S.items[i].list = act.slice(5); touch(S.items[i]); }); save(); ui.picked.clear(); render();
    toast(plural(ids.length, 'title') + (act === 'remove' ? ' removed' : ' moved'), () => { JSON.parse(old).forEach(i => { S.items[i.id] = touch(i, now()); delete S.deleted[i.id]; }); save(); render(); }); }
});
let lastY = 0; addEventListener('scroll', () => { // going down hides the bar and leaves the round button; going up brings it back
  const y = Math.max(0, scrollY), c = document.body.classList; c.toggle('moved', y > 8); c.toggle('far', y > 500); $('#top').setAttribute('aria-label', y > 500 ? 'Back to the top' : 'Search');
  if (y < 90 || y < lastY - 5) c.remove('down'); else if (y > lastY + 5) c.add('down'); else return; lastY = y;
}, { passive: true });
let typeT; document.addEventListener('input', e => { if (e.target.id === 'q') { clearTimeout(typeT); const v = e.target.value; typeT = setTimeout(() => { if (v === ui.find || (v.trim().length < 2 && v)) return; ui.find = v; if (!v) return render(); if (!$('#results')) return; $('#results').innerHTML = '<p class="dim">Searching…</p>'; runSearch(); }, 450); } });
