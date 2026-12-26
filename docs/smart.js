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

if (typeof module !== 'undefined') module.exports = { upNext, earlierKeys, markThrough, unmarkAll, nextRows, spokenNumber, heard, answer, MOODS, tonight, whenDate, catchUp, finishBy, rollBack, fillerKeys, worth };
