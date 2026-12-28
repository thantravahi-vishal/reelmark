const assert = require('assert'), { test } = require('node:test'), fs = require('fs'), vm = require('vm'), zlib = require('zlib');
const core = require('../app/core.js'); Object.assign(global, core, { airedEps: (i, n) => i.eps.filter(e => core.epTime(e) <= n) });
const sw = require('../app/sweep.js'); Object.assign(global, sw); const api = require('../app/api.js'); const imp = require('../app/importers.js');
const NOW = Date.UTC(2026, 11, 23, 10), D = core.DAY;
const show = (id, n, o) => ({ id, kind: 'tv', title: 'Show ' + id, year: 2026, genres: ['Drama'], runtime: 40, ids: { imdb: 'tt' + id }, seen: {}, list: 'plan', updated: 1, eps: Array.from({ length: n }, (_, i) => ({ s: 1, n: i + 1, name: 'Part ' + (i + 1), at: new Date(NOW - (n - i - 1) * 7 * D + (i === n - 1 ? D : 0)).toISOString(), rt: 40 })), ...o });
const st = (...i) => { const s = core.newState(); i.forEach(x => s.items[x.id] = x); return s; };

test('progress, next episode and auto status', () => {
  const a = show('tv1', 5, {}); core.mark(a, ['1x1'], NOW, NOW); assert.equal(a.list, 'watching'); assert.equal(core.nextEp(a, NOW).n, 2);
  assert.deepEqual(core.progress(a, NOW), { seen: 1, aired: 4, total: 5 }); a.ended = true; core.mark(a, ['1x2', '1x3', '1x4'], NOW, NOW); assert.equal(a.list, 'done');
  core.unmark(a, ['1x4'], NOW); assert.equal(a.list, 'watching');
});
test('skipping ahead continues after the furthest episode', () => { const a = show('tv1', 5, {}); core.mark(a, ['1x3'], NOW, NOW); assert.equal(core.nextEp(a, NOW).n, 4); core.mark(a, ['1x4'], NOW, NOW); assert.equal(core.nextEp(a, NOW).n, 1); });
test('rewatch keeps the first viewing and closes itself', () => {
  const a = show('tv1', 3, { ended: true }); core.mark(a, ['1x1', '1x2'], NOW - 50 * D, NOW); core.startRewatch(a, NOW); assert.equal(core.nextEp(a, NOW).n, 1); core.mark(a, ['1x1', '1x2'], NOW, NOW); assert.ok(a.rewatches[0].end); assert.equal(a.seen['1x1'], NOW - 50 * D); const s = core.stats(st(a), null, null, NOW); assert.equal(s.count, 4); assert.equal(s.again, 2);
});
test('merge keeps the newest and respects deletions', () => { const a = st({ ...show('tv1', 2), updated: 5, rating: 5 }, { ...show('tv2', 2), updated: 5 }), b = st({ ...show('tv1', 2), updated: 9, rating: 8 }); b.deleted.tv2 = 7; const m = core.mergeStates(a, b); assert.equal(m.items.tv1.rating, 8); assert.ok(!m.items.tv2); assert.deepEqual(Object.keys(core.mergeStates(b, a).items), ['tv1']); });
test('streaks', () => assert.deepEqual(core.streaks(['2026-12-20', '2026-12-21', '2026-12-22', '2026-12-10'], '2026-12-23'), { cur: 3, best: 3 }));
test('calendar file is well formed', () => { const s = core.makeICS(st(show('tv1', 3, { title: 'A, B; "C" ' + 'long '.repeat(20) })), NOW); assert.ok(s.split('\r\n').every(l => Buffer.byteLength(l) <= 75)); assert.match(s, /SUMMARY:A\\, B\\;/); assert.equal(s.split('BEGIN:VEVENT').length, s.split('END:VEVENT').length); });
test('csv guards formulas and quotes', () => { const c = core.makeListCSV([show('tv1', 1, { title: '=HYPERLINK("x")' })], NOW); assert.match(c, /"'=HYPERLINK\(""x""\)"/); });
test('MyAnimeList sync, both directions', () => {
  const a = show('tv1', 5, { mal: { 1: 77 } }); core.mark(a, ['1x1', '1x2'], NOW, NOW); const s = st(a);
  let p = core.malPlan(s, {}, NOW); assert.equal(p.push[0].eps, 2); core.malApply(s, p, NOW);
  p = core.malPlan(s, { 77: { title: 'x', eps: 3, score: 7, status: 'watching' } }, NOW); assert.equal(p.push.length, 0); core.malApply(s, p, NOW); assert.ok('1x3' in a.seen); assert.equal(a.rating, 7);
  core.unmark(a, ['1x3'], NOW); p = core.malPlan(s, { 77: { eps: 3, score: 7, status: 'watching' }, 88: { title: 'New', eps: 1, score: 0, status: 'watching' } }, NOW); assert.equal(p.push[0].eps, 2); assert.equal(p.missing[0].id, 88);
});
test('reads player reports', () => {
  assert.equal(core.readScrobble({ event: 'media.play', Metadata: {} }), null);
  assert.deepEqual(core.readScrobble({ event: 'media.scrobble', Metadata: { type: 'episode', grandparentTitle: 'X', parentIndex: 2, index: 3 } }).e, 3);
  assert.equal(core.readScrobble({ NotificationType: 'PlaybackStop', PlayedToCompletion: 'False', ItemType: 'Movie' }), null);
  assert.equal(core.readScrobble({ NotificationType: 'PlaybackStop', PlayedToCompletion: true, ItemType: 'Episode', SeriesName: 'S', SeasonNumber: '1', EpisodeNumber: '4' }).e, 4);
  const s = st(show('tv1', 5)); assert.ok(core.applyScrobble(s, core.readScrobble({ title: 'show TV1', season: 1, episode: 2 }), NOW)); assert.ok('1x2' in s.items.tv1.seen);
});
const fake = { async search(q, k) { return [{ id: k === 'movie' ? 'mv9' : 'tv9', kind: k === 'movie' ? 'movie' : 'tv', title: q, year: 2020 }]; }, async fromUrl() { return null; }, async get(id) { return id[0] === 'm' ? { id, kind: 'movie', title: 'Film', year: 2020, ids: {}, eps: [], ended: true } : show(id, 6, { title: 'Dark Water', ended: true, year: 2020 }); } };
const run = async (text, name) => { const r = text[0] === '<' ? imp.readXML(text) : /^[\[{]/.test(text) ? imp.readJSON(text, name) : imp.readCSV(text, name), s = core.newState(); return { r, s, x: await imp.runImport(s, r.recs, fake, () => { }) }; };
test('imports: Netflix', async () => { const { r, s } = await run('Title,Date\n"Dark Water: Season 1: Part 2","25/12/2023"\n"Film","3/1/2024"\n', 'NetflixViewingHistory.csv'); assert.equal(r.from, 'Netflix'); assert.ok('1x2' in s.items.tv9.seen); assert.equal(new Date(s.items.tv9.seen['1x2']).getMonth(), 11); assert.equal(s.items.mv9.list, 'done'); });
test('imports: Letterboxd, IMDb', async () => { let o = await run('Date,Name,Year,Letterboxd URI,Rating,Rewatch,Tags,Watched Date\n2024-01-02,Film,2020,https://boxd.it/x,4.5,,,2024-01-01\n', 'diary.csv'); assert.equal(o.s.items.mv9.rating, 9); assert.equal(core.localDay(o.s.items.mv9.seen.m), '2024-01-01'); o = await run('Const,Your Rating,Date Rated,Title,URL,Title Type,IMDb Rating,Runtime (mins),Year\ntt1,8,2024-01-02,Film,u,Movie,7,100,2020\n', 'ratings.csv'); assert.equal(o.s.items.mv9.rating, 8); });
test('imports: MyAnimeList, Trakt, Simkl, TV Time, own CSV', async () => {
  let o = await run('<?xml version="1.0"?><myanimelist><anime><series_animedb_id>5</series_animedb_id><series_title><![CDATA[Dark Water]]></series_title><series_type>TV</series_type><my_watched_episodes>3</my_watched_episodes><my_score>7</my_score><my_status>On-Hold</my_status><my_finish_date>0000-00-00</my_finish_date></anime></myanimelist>', 'a.xml'); assert.equal(Object.keys(o.s.items.tv9.seen).length, 3); assert.equal(o.s.items.tv9.list, 'hold'); assert.equal(o.s.items.tv9.mal[1], 5);
  o = await run(JSON.stringify([{ plays: 2, show: { title: 'Dark Water', year: 2020, ids: {} }, seasons: [{ number: 1, episodes: [{ number: 1, last_watched_at: '2024-01-01T10:00:00.000Z' }] }] }]), 'watched-shows.json'); assert.equal(o.s.items.tv9.seen['1x1'], Date.UTC(2024, 0, 1, 10));
  o = await run(JSON.stringify({ shows: [{ status: 'completed', user_rating: 9, watched_episodes_count: 6, show: { title: 'Dark Water', year: 2020, ids: {} } }], movies: [{ status: 'plantowatch', movie: { title: 'Film', year: 2020, ids: {} } }] }), 'SimklBackup.json'); assert.ok(Object.keys(o.s.items.tv9.seen).length >= 5); assert.equal(o.s.items.tv9.rating, 9); assert.equal(o.s.items.mv9.list, 'plan'); assert.ok(!o.s.items.mv9.seen.m);
  o = await run('created_at,tv_show_name,episode_season_number,episode_number\n2023-05-01 10:00:00,Dark Water,1,4\n', 'seen_episode.csv'); assert.ok('1x4' in o.s.items.tv9.seen);
  const src = st(show('tv9', 6, { title: 'Dark Water', year: 2020 })); core.mark(src.items.tv9, ['1x1', '1x3'], Date.UTC(2024, 1, 1), NOW); o = await run(core.makeHistoryCSV(src), 'h.csv'); assert.deepEqual(Object.keys(o.s.items.tv9.seen).sort(), ['1x1', '1x3']);
  const again = await imp.runImport(o.s, o.r.recs, fake, () => { }); assert.equal(again.watches, 0);
});
test('real services: replies in their documented shape are read correctly', async () => {
  const calls = []; global.local = { tmdb: 'k' }; global.epLabel = e => e.s + 'x' + e.n;
  global.DOMParser = class { parseFromString(t) { return { body: { textContent: t.replace(/<[^>]+>/g, '') } }; } };
  global.fetch = async u => { calls.push(u); const S = { id: 82, name: 'X', type: 'Animation', language: 'Japanese', genres: ['Anime', 'Action'], status: 'Ended', runtime: 24, premiered: '2011-04-17', rating: { average: 9 }, network: { name: 'N', country: { name: 'Japan' } }, externals: { thetvdb: 1, imdb: 'tt2' }, image: { medium: 'http://a/b.jpg' }, summary: '<p>Hi</p>', _embedded: { episodes: [{ season: 1, number: 1, name: 'A', airstamp: '2011-04-18T01:00:00+00:00', runtime: 24 }, { season: 1, number: null }], cast: [{ person: { name: 'P' } }] } };
    const b = u.includes('/search/shows') ? [{ show: S }] : u.includes('/shows/82') || u.includes('/lookup') ? S : u.includes('external_ids') ? { tvdb_id: 1 } : u.includes('/search/movie') ? { results: [{ id: 5, title: 'M', release_date: '2020-01-01', genre_ids: [878], vote_average: 7.77, poster_path: '/p.jpg' }] } : { id: 5, title: 'M', release_date: '2020-01-01', genres: [{ id: 18, name: 'Drama' }], runtime: 100, credits: { crew: [{ job: 'Director', name: 'D' }], cast: [] }, production_countries: [] }; return { ok: true, status: 200, json: async () => b }; };
  const R = api.RealApi, s = await R.get('tv82'); assert.equal(s.kind, 'anime'); assert.equal(s.eps.length, 1); assert.equal(s.img, 'https://a/b.jpg'); assert.equal(s.summary, 'Hi'); assert.deepEqual((await R.get('mv5')).directors, ['D']); assert.equal((await R.get('x7')).ids.tmdb, 7);
  assert.equal((await R.search('m', '')).length, 2); assert.equal((await R.fromUrl('https://www.imdb.com/title/tt2/')).id, 'tv82'); assert.equal(await R.fromUrl('https://example.com'), undefined);
});
test('zip archives', async () => { const name = Buffer.from('a.csv'), data = Buffer.from('Title,Date\nFilm,3/1/2024\n'), c = zlib.deflateRawSync(data), l = Buffer.alloc(30), h = Buffer.alloc(46), e = Buffer.alloc(22); l.writeUInt32LE(0x04034b50); l.writeUInt16LE(5, 26); h.writeUInt32LE(0x02014b50); h.writeUInt16LE(8, 10); h.writeUInt32LE(c.length, 20); h.writeUInt16LE(5, 28); e.writeUInt32LE(0x06054b50); e.writeUInt16LE(1, 10); e.writeUInt32LE(30 + 5 + c.length, 16); const b = Buffer.concat([l, name, c, h, name, e]); const o = await imp.unzip(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); assert.equal(o[0][1], data.toString()); });
test('Google helper', () => {
  const sg = b => Array.from(b, x => x > 127 ? x - 256 : x), P = {}, files = {}, mails = []; let trig = 0, malCalls = [];
  const F = id => ({ getId: () => id, getBlob: () => ({ getDataAsString: () => files[id] }), setContent: t => { files[id] = t; } }), out = t => ({ t, setMimeType(m) { this.m = m; return this; }, setTitle() { return this; }, addMetaTag() { return this; } });
  const fold = { getId: () => 'fold', createFile: (n, t) => { const id = typeof n === 'string' ? n : 'bk'; files[id] = t || ''; return F(id); } }, tb = { timeBased: () => tb, everyDays: () => tb, everyMinutes: () => tb, onMonthDay: () => tb, atHour: () => tb, create: () => trig++ };
  const g = { PropertiesService: { getScriptProperties: () => ({ getProperty: k => P[k] ?? null, setProperty: (k, v) => P[k] = v, setProperties: o => Object.assign(P, o), deleteProperty: k => delete P[k] }) }, DriveApp: { createFolder: () => fold, getFolderById: () => fold, getFileById: F }, LockService: { getScriptLock: () => ({ waitLock() { }, releaseLock() { } }) }, ContentService: { createTextOutput: out, MimeType: { JSON: 'J', ICAL: 'I', RSS: 'R', CSV: 'C' } }, HtmlService: { createHtmlOutput: out }, ScriptApp: { getProjectTriggers: () => [], newTrigger: () => tb, getService: () => ({ getUrl: () => 'https://script.google.com/macros/s/A/exec' }) }, Utilities: { getUuid: () => require('crypto').randomUUID(), formatDate: () => '8 PM', newBlob: t => ({ getBytes: () => sg(Buffer.from(t)) }), DigestAlgorithm: {}, base64EncodeWebSafe: b => Buffer.from(b.map(x => x & 255)).toString('base64url'), base64DecodeWebSafe: s => sg(Buffer.from(s, 'base64url')), computeDigest: (a, v) => sg(require('crypto').createHash('sha256').update(Buffer.from(v.map(x => x & 255))).digest()), sleep() { } }, MailApp: { sendEmail: m => mails.push(m) }, Session: { getEffectiveUser: () => ({ getEmail: () => 'me' }), getScriptTimeZone: () => 'UTC' },
    UrlFetchApp: { fetch: (u, o) => { malCalls.push([u, o]); return { getResponseCode: () => 200, getContentText: () => JSON.stringify(/token$/.test(u) ? { access_token: 'a', refresh_token: 'r', expires_in: 3600 } : { data: [{ node: { id: 1, title: 'Q', media_type: 'tv' }, list_status: { status: 'watching', score: 5, num_episodes_watched: 2 } }], paging: {} }) }; } }, console };
  vm.createContext(g); vm.runInContext(fs.readFileSync(__dirname + '/../dist/google-helper.txt', 'utf8').replace("MAL_CLIENT_ID = ''", "MAL_CLIENT_ID = 'cid'"), g);
  const first = g.doGet({ parameter: {} }); const k = first.t.match(/k=([\w-]+)/)[1]; assert.equal(trig, 3); assert.ok(!g.doGet({ parameter: {} }).t.includes(k)); assert.match(g.doGet({ parameter: { k: 'bad', f: 'json' } }).t, /no longer valid/);
  const post = (d, o) => JSON.parse(g.doPost({ parameter: {}, postData: { contents: JSON.stringify({ k, do: d, ...o }) } }).t);
  assert.match(JSON.parse(g.doPost({ parameter: {}, postData: { contents: '{"k":"x","do":"pull"}' } }).t).error, /no longer valid/);
  { const { missed, ...r } = post('pull'); assert.deepEqual(r, { rev: 0, state: null, beats: {} }); assert.deepEqual(missed.notes, []); }; const a = show('tv1', 5); a.eps.forEach((e, i) => { e.at = new Date(Date.now() - (3 - i) * D).toISOString(); }); assert.equal(post('push', { rev: 0, state: st(a) }).rev, 1); assert.ok(post('push', { rev: 0, state: st(a) }).conflict);
  assert.match(g.doGet({ parameter: { k, f: 'ical' } }).t, /BEGIN:VEVENT/); assert.match(g.doGet({ parameter: { k, f: 'rss' } }).t, /<rss/);
  const px = '--b\r\nContent-Disposition: form-data; name="payload"\r\nContent-Type: application/json\r\n\r\n' + JSON.stringify({ event: 'media.scrobble', Metadata: { type: 'episode', grandparentTitle: 'Show tv1', parentIndex: 1, index: 1 } }) + '\r\n--b--';
  assert.equal(JSON.parse(g.doPost({ parameter: { k, f: 'scrobble' }, postData: { contents: px } }).t).marked, 'Show tv1'); assert.equal(JSON.parse(g.doGet({ parameter: { k, f: 'scrobble', title: 'Other', episode: '2' } }).t).waiting, 'Other'); const r = post('pull'); assert.ok('1x1' in r.state.items.tv1.seen); assert.equal(post('push', { rev: r.rev, state: r.state }).inbox.length, 1);
  assert.ok(post('backup').ok); g.dailyEmail(); assert.equal(mails.length, 2); const u = new URL(post('malLogin').url); g.doGet({ parameter: { state: u.searchParams.get('state'), code: 'c' } }); assert.equal(malCalls[0][1].payload.code_verifier, u.searchParams.get('code_challenge')); assert.equal(post('malList').list[1].eps, 2); assert.ok(post('malUpdate', { items: [{ id: 1, eps: 3, score: 5, status: 'watching' }] }).ok);
});
test('suggestions come from completed, planned and watching only, and never repeat a title you have', () => {
  const s = core.newState(), add = (id, list, o) => { s.items[id] = { id, kind: 'anime', title: id, year: 2020, genres: [], ids: {}, seen: {}, list, ...o }; };
  add('a', 'done', { genres: ['Drama'] }); add('b', 'plan'); add('c', 'watching'); add('d', 'dropped', { genres: ['Horror'] }); add('e', 'hold'); add('f', 'done', { rating: 3 });
  assert.deepEqual(core.seedsOf(s, 'anime', 0).map(i => i.id).sort(), ['a', 'b', 'c']); assert.deepEqual(core.seedsOf(s, 'movie', 0), []);
  for (let i = 0; i < 20; i++) add('n' + i, 'done'); const one = core.seedsOf(s, 'anime', 1).map(i => i.id), two = core.seedsOf(s, 'anime', 2).map(i => i.id); assert.equal(new Set(one).size, 8); assert.notDeepEqual(one, two);
  const c = (id, title, year, genres = []) => ({ id, kind: 'anime', title, year, genres, siteRating: 7, because: 'a' }); assert.deepEqual(core.rankRecs(s, [c('x1', 'D', 2020), c('x2', 'A', 2021), c('x3', 'A', 1990), c('x4', 'New', 2020, ['Drama'])]).map(r => r.id), ['x4', 'x3']);
});

test('anime seasons follow the calendar', () => {
  assert.deepEqual(core.animeSeasons(new Date(2026, 11, 24)).map(x => x.label), ['Fall 2026', 'Winter 2027', 'Summer 2026', 'Spring 2026', 'Winter 2026', 'Fall 2025']); assert.equal(core.animeSeasons(new Date(2027, 0, 1))[0].key, '2027-winter');
});

test('search joins English and Japanese names, and finds parts of a name', () => {
  const { joinFound, nameScore } = api, X = (id, title, kind, year, o) => ({ id, title, kind, year, ids: {}, ...o });
  const mal = (n, en, romaji, o) => ({ id: 'ma' + n, mal: n, kind: 'anime', title: en, titles: { en, romaji, ja: '' }, other: [], year: 2013, ids: {}, ...o });
  const src = { shows: [X('tv1', 'Shingeki no Umi', 'anime', 2013), X('tv5', 'Sea News', 'tv', 1990), X('tv6', 'Unrelated', 'tv', 2001)], tds: [X('x9', 'Attack on Sea', 'anime', 2013, { ids: { tmdb: 9 } }), X('x8', 'Attack on Sea', 'tv', 2025)], films: [X('mv3', 'Attack on Sea: The Film', 'movie', 2015)], mal: [mal(1, 'Attack on Sea', 'Shingeki no Umi'), mal(2, 'Attack on Sea Season 2', 'Shingeki no Umi Season 2'), mal(7, 'Attack School', 'Kougeki Gakkou')] };
  const l = joinFound('attack on sea', '', src); assert.deepEqual(l.map(x => x.id), ['tv1', 'x8', 'mv3']); assert.equal(l[0].titles.en, 'Attack on Sea'); assert.deepEqual(l[0].mal, { 1: 1 });
  assert.ok(joinFound('attack', 'anime', src).map(x => x.id).join() === 'tv1,ma7'); assert.equal(joinFound('shingeki', '', src)[0].id, 'tv1');
  assert.deepEqual([nameScore('dem sla', ['Demon Slayer']), nameScore('slay', ['Demon Slayer']), nameScore('ayer', ['Demon Slayer']), nameScore('zzz', ['Demon Slayer'])], [3, 3, 2, 0]);
});

test('the file for Simkl has its columns, one line per title and per anime season', () => {
  const at = Date.UTC(2026, 11, 5, 20), e = (s, n) => ({ s, n, d: '2026-01-0' + n }), c = core.makeSimklCSV([
    { id: 'a', kind: 'anime', title: 'Sea Tale', year: 2023, list: 'watching', rating: 9, mal: { 1: 11, 2: 22 }, ids: { tvdb: 5 }, eps: [e(1, 1), e(1, 2), e(2, 1), e(2, 2)], seen: { '1x1': 0, '1x2': at, '2x1': at } },
    { id: 'b', kind: 'tv', title: 'Salt, and Sand', year: 2020, list: 'done', ids: { tvdb: 7, tmdb: 8, imdb: 'tt9' }, eps: [e(1, 1), e(2, 3)], seen: { '1x1': 0, '2x3': at } },
    { id: 'c', kind: 'movie', title: 'Kite', year: 2025, list: 'plan', ids: { tmdb: 3 }, seen: {} }, { id: 'd', kind: 'anime', title: 'New One', year: 2026, list: 'plan', mal: { 1: 44 }, ids: {}, eps: [], seen: {} }], NOW).trim().split('\r\n');
  assert.deepEqual(c, ['Type,TVDB_ID,TMDB_ID,IMDB_ID,MAL_ID,Title,Year,LastEpWatched,Watchlist,WatchedDate,Rating,Memo',
    'anime,,,,11,Sea Tale,2023,S01E02,completed,05-12-2026,9,', 'anime,,,,22,Sea Tale Season 2,,S01E01,watching,05-12-2026,9,', 'tv,7,8,tt9,,"Salt, and Sand",2020,S02E03,completed,05-12-2026,,', 'movie,,3,,,Kite,2025,,plan to watch,,,', 'anime,,,,44,New One,2026,,plan to watch,,,']);
});

test('recently watched has each title once, with its latest episode', () => {
  const e = (s, n) => ({ s, n, at: '' }), st = core.newState(); st.items = { a: { id: 'a', kind: 'anime', title: 'A', eps: [e(1, 1), e(1, 2), e(1, 10), e(2, 1)], seen: { '1x1': 5, '1x2': 90, '1x10': 90, '2x1': 0 } }, b: { id: 'b', kind: 'movie', title: 'B', eps: [], seen: { m: 95 } }, c: { id: 'c', kind: 'tv', title: 'C', eps: [e(1, 1)], seen: { '1x1': 0 } } };
  assert.deepEqual(core.lastWatched(st, 10).map(x => x.it.id + x.key), ['bm', 'a1x10']); assert.equal(core.lastWatched(st, 1).length, 1);
});
