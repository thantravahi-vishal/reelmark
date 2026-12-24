/* Simkl files: anime seasons are separate titles there and one title here. Also runs the exporter against stand-in replies. */
const assert = require('assert'), { test } = require('node:test'), fs = require('fs'), vm = require('vm'), path = require('path');
const core = require('../app/core.js'); Object.assign(global, core, { airedEps: (i, n) => i.eps.filter(e => core.epTime(e) <= n) }, require('../app/sweep.js'));
const imp = require('../app/importers.js');
const season = (s, n, y, m = 1) => Array.from({ length: n }, (_, i) => ({ s, n: i + 1, name: 's' + s + 'e' + (i + 1), at: new Date(Date.UTC(y, m - 1, 1 + i * 7)).toISOString(), rt: 24 }));
const cat = {
  tv1: { title: 'Titan Wall', year: 2013, tvdb: 100, eps: [...season(1, 25, 2013), ...season(2, 12, 2017), ...season(3, 12, 2018, 7), ...season(3, 10, 2019, 4).map(e => ({ ...e, n: e.n + 12 }))] },
  tv2: { title: 'Long Voyage', year: 1999, tvdb: 200, eps: [...season(1, 8, 1999), ...season(2, 22, 2000), ...season(3, 20, 2001)] },
  tv3: { title: 'Blade District', year: 2019, tvdb: 300, eps: [...season(1, 26, 2019), ...season(2, 11, 2021, 5), ...season(3, 11, 2023)] },
  tv4: { title: 'Plain Show', year: 2020, tvdb: 400, eps: [...season(1, 6, 2020), ...season(2, 6, 2021)] }
};
const full = id => ({ id, kind: id === 'tv4' ? 'tv' : 'anime', ended: false, genres: [], ids: { tvdb: cat[id].tvdb }, seen: {}, ...JSON.parse(JSON.stringify(cat[id])) });
const fake = o => ({ async animeMap() { return (o && o.xml) || ""; }, async search(q) { return Object.keys(cat).filter(k => plainTitle(cat[k].title) === plainTitle(q)).map(full); }, async get(id) { if (o && o.down) throw new Error('No connection'); return full(id); },
  async fromUrl(u) { const m = u.match(/id=(\d+)/); const k = m && Object.keys(cat).find(k => cat[k].tvdb === +m[1]); return k ? full(k) : null; } });
let sid = 1;
const an = (title, year, status, count, total, o = {}) => ({ status, watched_episodes_count: count, total_episodes_count: total, not_aired_episodes_count: 0, last_watched_at: '2024-05-01T10:00:00Z', anime_type: 'tv', show: { title, year, ids: { simkl: ++sid, ...o.ids } }, ...o.x });
const go = async (j, api = fake(), s = core.newState()) => { const r = imp.readJSON(JSON.stringify(j), 'SimklBackup.json'); return { s, x: await imp.runImport(s, r.recs, api, () => { }) }; };
const count = (it, s) => Object.keys(it.seen).filter(k => k.startsWith(s + 'x')).length;

test('anime seasons join one title, split halves included', async () => {
  const ids = { tvdb: '100' }, { s, x } = await go({ anime: [
    an('Titan Wall Season 3 Part 2', 2019, 'watching', 4, 10, { ids: { ...ids, mal: '33' } }), an('Titan Wall', 2013, 'completed', 25, 25, { ids: { ...ids, mal: '11' }, x: { user_rating: 9 } }), an('Titan Wall Season 3', 2018, 'completed', 12, 12, { ids })] });
  const it = s.items.tv1; assert.equal(Object.keys(s.items).length, 1); assert.equal(count(it, 1), 25); assert.equal(count(it, 2), 0); assert.equal(count(it, 3), 16); assert.ok('3x16' in it.seen && !('3x17' in it.seen)); assert.equal(it.list, 'watching'); assert.equal(it.mal[1], 11); assert.equal(it.rating, 9); assert.deepEqual(x.missed, []);
});
test('a season named without a number is placed by its year, or kept by itself', async () => {
  const ids = { tvdb: '300' }; let o = await go({ anime: [an('Blade District: Red Light Arc', 2021, 'completed', 11, 11, { ids }), an('Blade District', 2019, 'completed', 26, 26, { ids })] });
  assert.equal(count(o.s.items.tv3, 2), 11); assert.equal(count(o.s.items.tv3, 1), 26); assert.equal(count(o.s.items.tv3, 3), 0);
  o = await go({ anime: [an('Blade District: Lost Arc', 2022, 'completed', 7, 7, { ids })] }); const own = Object.values(o.s.items).find(i => i.own); assert.equal(Object.keys(o.s.items.tv3 ? o.s.items.tv3.seen : {}).length, 0); assert.deepEqual([own.title, own.list, Object.keys(own.seen).length], ['Blade District: Lost Arc', 'done', 7]);
});
test('long runs numbered straight through, and per-episode season numbers', async () => {
  let o = await go({ anime: [an('Long Voyage', 1999, 'watching', 35, 50, { ids: { tvdb: '200' }, x: { seasons: [{ number: 1, episodes: Array.from({ length: 35 }, (_, i) => ({ number: i + 1, watched_at: '2023-01-02T10:00:00Z' })) }] } })] });
  assert.equal(count(o.s.items.tv2, 1), 8); assert.equal(count(o.s.items.tv2, 2), 22); assert.equal(count(o.s.items.tv2, 3), 5); assert.equal(o.s.items.tv2.seen['3x5'], Date.UTC(2023, 0, 2, 10));
  o = await go({ anime: [an('Odd Name', 2019, 'watching', 1, 10, { ids: { tvdb: '100' }, x: { mapped_tvdb_seasons: [3], seasons: [{ number: 1, episodes: [{ number: 1, watched_at: '2023-01-02T10:00:00Z', tvdb: { season: 3, episode: 13 } }] }] } })] });
  assert.deepEqual(Object.keys(o.s.items.tv1.seen), ['3x13']);
});
test('specials never mark the main series', async () => { const { s, x } = await go({ anime: [an('Titan Wall: Lost Girls', 2017, 'completed', 3, 3, { ids: { tvdb: '100' }, x: { anime_type: 'ova' } })] }); assert.ok(!s.items.tv1); assert.deepEqual(x.own, ['Titan Wall: Lost Girls']); assert.equal(Object.keys(Object.values(s.items)[0].seen).length, 3); });
test('shows keep Simkl\'s list, and a second import adds nothing', async () => {
  const j = { shows: [{ status: 'completed', watched_episodes_count: 12, total_episodes_count: 12, last_watched_at: '2024-05-01T10:00:00Z', show: { title: 'Plain Show', year: 2020, ids: { tvdb: '400' } } }] }, { s, x } = await go(j);
  assert.equal(x.watches, 12); assert.equal(s.items.tv4.list, 'done'); assert.equal(s.items.tv4.seen['2x6'], Date.UTC(2024, 4, 1, 10)); assert.equal(s.items.tv4.seen['1x1'], 0);
  assert.equal((await go(j, fake(), s)).x.watches, 0); assert.deepEqual((await go(j, fake({ down: true }))).x.failed, ['Plain Show']);
});
test('the season map places entries that name no show, no season and share a title', async () => {
  const xml = `<anime-list><anime anidbid="7" tvdbid="100" defaulttvdbseason="1" episodeoffset=""><name>Titan no Kabe</name></anime><anime anidbid="8" tvdbid="100" defaulttvdbseason="3" episodeoffset="12" tmdbtv=""><name>x</name></anime><anime anidbid="9" tvdbid="200" defaulttvdbseason="a" episodeoffset="30"><name>y</name><mapping-list><mapping anidbseason="1" tvdbseason="9" start="1" end="20" offset="0"/></mapping-list></anime><anime anidbid="10" tvdbid="100" defaulttvdbseason="0" episodeoffset=""><name>z</name></anime></anime-list>`;
  assert.deepEqual(imp.animeLink(xml, 8).place(2), [3, 14]); assert.equal(imp.firstName(xml, 100), 'Titan no Kabe'); assert.ok(imp.animeLink(xml, 10).special); assert.equal(imp.animeLink(xml, 1), null);
  const { s } = await go({ anime: [an('Titan Wall', 2019, 'completed', 10, 10, { ids: { anidb: '8' } }), an('Long Voyage', 2001, 'plantowatch', 5, 20, { ids: { anidb: '9' } }), an('Titan Wall OAD', 2014, 'completed', 2, 2, { ids: { anidb: '10' } })] }, fake({ xml }));
  assert.equal(count(s.items.tv1, 3), 10); assert.ok('3x22' in s.items.tv1.seen); assert.equal(Object.keys(s.items.tv1.seen).length, 10); assert.equal(s.items.tv1.list, 'done');
  assert.equal(count(s.items.tv2, 3), 5); assert.equal(s.items.tv2.list, 'plan'); assert.equal(Object.values(s.items).filter(i => i.own).length, 1);
});
test('where the catalogues split seasons differently, the year decides and entries count on from each other', async () => {
  const xml = `<anime-list><anime anidbid="1" tvdbid="300" defaulttvdbseason="1" episodeoffset=""><name>a</name></anime><anime anidbid="2" tvdbid="300" defaulttvdbseason="2" episodeoffset=""><name>b</name></anime><anime anidbid="3" tvdbid="300" defaulttvdbseason="3" episodeoffset=""><name>c</name></anime></anime-list>`;
  const { s } = await go({ anime: [an('Blade District: Red Light Arc', 2021, 'completed', 6, 6, { ids: { anidb: '3' } }), an('Blade District: Train Arc', 2021, 'plantowatch', 0, 5, { ids: { anidb: '2' } }), an('Blade District', 2019, 'completed', 26, 26, { ids: { anidb: '1' } })] }, fake({ xml }));
  const it = s.items.tv3; assert.ok(!('2x5' in it.seen) && '2x6' in it.seen && '2x11' in it.seen); assert.equal(count(it, 2), 6); assert.equal(count(it, 3), 0);
});
test('shows: seasons split differently, and shows no catalogue has', async () => {
  const sh = (title, year, n, o) => ({ status: 'dropped', watched_episodes_count: n, total_episodes_count: 12, show: { title, year, ids: { simkl: ++sid, ...o } }, seasons: [{ number: 1, episodes: Array.from({ length: n }, (_, i) => ({ number: i + 1, watched_at: '2024-01-01T00:00:00Z' })) }] });
  const { s, x } = await go({ shows: [sh('Plain Show', 2020, 9, { tvdb: '400' }), sh('Nobody Knows It', 2018, 4, {})] });
  assert.equal(count(s.items.tv4, 1), 6); assert.equal(count(s.items.tv4, 2), 3); const own = Object.values(s.items).find(i => i.own); assert.deepEqual([own.kind, own.list, Object.keys(own.seen).length, x.missed.length], ['tv', 'dropped', 4, 0]);
});
test('lists: favourites become favourites, other lists are kept', async () => {
  const read = (type, name) => imp.readJSON(JSON.stringify({ name, type, media_type: 'anime', items: [{ title: 'Titan Wall', year: 2013, ids: { simkl: 5, tvdb: '100' } }] }), 'list.json').recs, s = core.newState();
  await imp.runImport(s, [...read('favorite', 'Fav'), ...read('custom', 'Best walls')], fake(), () => { }); assert.equal(s.items.tv1.fav, true); assert.equal(s.items.tv1.list, 'plan'); assert.deepEqual(Object.values(s.lists).map(l => [l.name, l.items]), [['Best walls', ['tv1']]]);
});
test('exporter: asks for approval, saves a file the importer reads, forgets the permission', () => {
  const store = {}, logs = [], saved = [], asked = []; let ok = false, big = true;
  const reply = (c, b) => ({ getResponseCode: () => c, getContentText: () => JSON.stringify(b) });
  const box = { console: { log: t => logs.push(t) }, Utilities: { sleep() { } }, DriveApp: { createFile: (n, t) => { saved.push([n, t]); return { getUrl: () => 'https://drive' }; } },
    PropertiesService: { getScriptProperties: () => ({ getProperty: k => store[k] || null, setProperty: (k, v) => { store[k] = v; }, setProperties: o => Object.assign(store, o), deleteProperty: k => { delete store[k]; }, deleteAllProperties: () => { for (const k in store) delete store[k]; } }) },
    UrlFetchApp: { fetch(u, o) { asked.push(u); if (u.endsWith('/oauth2/device')) { assert.equal(o.payload.scope, 'media:read'); return reply(200, { device_code: 'dev', user_code: 'AB-CD', verification_uri: 'https://simkl.com/pin' }); }
      if (u.endsWith('/oauth2/token')) return ok ? reply(200, { access_token: 'T' }) : reply(400, { error: 'authorization_pending' });
      assert.equal(o.headers.Authorization, 'Bearer T'); if (/all-items\/shows\?/.test(u) && big) return reply(400, { error: 'max_items' });
      if (/shows\/completed/.test(u)) return reply(200, { shows: [{ status: 'completed', show: { title: 'Plain Show', ids: {} } }] }); return reply(200, {}); } } };
  vm.createContext(box); vm.runInContext(fs.readFileSync(path.join(__dirname, '../app/simkl-export.txt'), 'utf8'), box);
  box.exportSimkl(); assert.match(logs.pop(), /paste your Simkl Client ID/); box.SIMKL_CLIENT_ID = 'abc';
  box.exportSimkl(); assert.match(logs.pop(), /simkl\.com\/pin/); box.exportSimkl(); assert.match(logs.pop(), /not seen your approval/); ok = true; box.exportSimkl(); assert.match(logs.pop(), /Done: 1 shows, 0 movies/);
  assert.equal(imp.readJSON(saved[0][1], saved[0][0]).recs.length, 1); assert.deepEqual(store, {}); assert.ok(asked.some(u => /anime\?.*full_anime_seasons.*include_all_episodes=original/.test(u)));
});

/* ---------- Crunchyroll ---------- */
const cr = items => ({ crunchyroll: 1, items }), W = Date.UTC(2024, 4, 1);
test('Crunchyroll: placed by name, then number, with dates; nothing guessed, nothing doubled', async () => {
  const named = fake(); const j = cr([['Titan Wall', 1, 3, 's1e3', W], ['Titan Wall', 9, 1, 's2e4', W + 1], ['Titan Wall', 3, 13, 'Other', W + 2], ['Long Voyage', 2, 9, '', W + 3], ['Long Voyage', 1, 9, '', W + 4], ['Titan Wall', 9, 99, 'x', W], ['Unknown Thing', 1, 1, 'Pilot', W]]);
  const { s, x } = await go(j, named), seen = id => s.items[id].seen; assert.deepEqual(seen('tv1'), { '1x3': W, '2x4': W + 1, '3x13': W + 2 }); assert.deepEqual(seen('tv2'), { '2x9': W + 3, '2x1': W + 4 }); assert.equal(s.items.tv1.list, 'watching');
  assert.deepEqual(x.missed.sort(), ['Titan Wall: 1 episode', 'Unknown Thing']); assert.equal((await go(j, named, s)).x.watches, 0);
});
test('Crunchyroll: keeps your Dropped and Completed lists, and dates you already have', async () => {
  const { s } = await go(cr([['Long Voyage', 1, 1, '', W]])); s.items.tv2.list = 'dropped'; await go(cr([['Long Voyage', 1, 1, '', W + 9], ['Long Voyage', 1, 2, '', W]]), fake(), s); assert.equal(s.items.tv2.list, 'dropped'); assert.equal(s.items.tv2.seen['1x1'], W); assert.equal(s.items.tv2.seen['1x2'], W);
});
test('Crunchyroll: the shortcut reads every page, and carries on where the time ran out', async () => {
  const src = fs.readFileSync(path.join(__dirname, '../app/crunchyroll.js'), 'utf8'), ls = {}; let slow = 0, dead = false, login = true, inPage = true, needDev = false; const CONF = 'window.__APP_CONFIG__ = {"cxApiParams":{"accountAuthClientId":"page_id","anonClientId":"guest"}};';
  const run = () => new Promise(completion => { const box = { completion, btoa, crypto, document: { scripts: [{ textContent: 'x' }, { textContent: inPage ? CONF : '' }], cookie: 'a=1; device_id=dd' }, Date, setTimeout, clearInterval, setInterval: (f, ms) => setInterval(() => dead || f(), ms), location: { hostname: 'www.crunchyroll.com' }, localStorage: { getItem: k => ls[k] ?? null, setItem: (k, v) => { ls[k] = String(v); }, removeItem: k => delete ls[k] }, fetch: async (u, o) => { if (dead) return new Promise(() => { }); if (slow) await new Promise(r => setTimeout(r, slow)); if (/token/.test(u)) { assert.match(o.body, /etp_rt_cookie/); assert.equal(o.headers.Authorization, 'Basic ' + btoa('page_id:')); return login && (!needDev || /device_id=dd&/.test(o.body)) ? { ok: true, json: async () => ({ access_token: 't', account_id: 'a' }) } : { ok: false, status: 401, json: async () => ({ code: 'auth.invalid' }) }; } if (u.endsWith('.com/')) return { ok: true, text: async () => CONF }; const n = +u.match(/page=(\d+)/)[1]; return { ok: true, json: async () => ({ total: 2050, data: Array.from({ length: n < 21 ? 100 : 50 }, (_, i) => ({ date_played: '2024-05-01T00:00:00Z', fully_watched: i !== 0, playhead: 1, panel: { title: 'E', type: 'episode', episode_metadata: { series_title: 'S', season_number: 1, episode_number: n * 1000 + i, duration_ms: 1e6 } } })) }) }; } }; vm.runInNewContext(src, box); });
  let r = JSON.parse(await run()); assert.equal(r.items.length, 2050 - 21); assert.equal(r.more, false); slow = 700;
  assert.match(await run(), /^Reelmark: Still reading/); const again = await run(); assert.equal(JSON.parse(again.startsWith('{') ? again : await run()).items.length, 2050 - 21); assert.deepEqual(ls, {}); // the page went on by itself
  slow = 900; assert.match(await run(), /Still reading/); dead = true; const part = JSON.parse(ls['reelmark-page']); assert.ok(part.next > 1 && part.items.length); await new Promise(r => setTimeout(r, 2600)); dead = false; slow = 0; // the phone stopped the page; the next run goes on from there
  const l = JSON.parse(await run()).items; assert.equal(l.length, 2050 - 21); assert.equal(new Set(l.map(i => i[2])).size, l.length);
  slow = 0; inPage = false; needDev = true; assert.equal(JSON.parse(await run()).items.length, 2050 - 21); login = false; assert.match(await run(), /^Reelmark: .*step 2, 401 auth\.invalid.*logged in/);
});

/* ---------- Netflix and Prime Video ---------- */
const shortcut = (hostname, fetch, o = {}) => new Promise(completion => vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../app/crunchyroll.js'), 'utf8'), { completion, btoa, crypto, Date, fetch, setTimeout, setInterval, clearInterval, location: { hostname, pathname: '/' }, document: { scripts: [{ textContent: o.script || '' }], cookie: '', documentElement: { innerHTML: o.html || '' } }, localStorage: { getItem: () => null, setItem() { }, removeItem() { } }, DOMParser: class { parseFromString(t) { return { documentElement: { textContent: t.replace(/&#34;/g, '"') } }; } } })), J = (j, status = 200) => ({ ok: status < 300, status, json: async () => j, text: async () => '' });
test('Netflix: every page, shows and films told apart, half watched left out', async () => {
  const script = 'x={"userInfo":{"data":{"name":"A","userGuid":"G\\x3D1"}}}', full = { bookmark: 95, duration: 100, date: W }, row = (series, season, ep) => ({ ...full, title: series + ': ' + season + ': "' + ep + '"', seriesTitle: series, episodeTitle: ep });
  const pages = [[row('Titan Wall', 'Season 2', 's2e4'), { ...row('Titan Wall', 'Season 1', 's1e1'), bookmark: 20 }, { ...full, title: 'Blue Film' }], [row('Titan Wall', 'Season 1', 'Episode 3')], [row('Other Name', 'Season 1', 's3e13')]];
  let flaky = true; const r = JSON.parse(await shortcut('www.netflix.com', async (u, o) => { assert.match(decodeURIComponent(o.body), /"guid":"G=1"/); if (flaky) { flaky = false; return J({}, 502); } const n = +/viewingActivity",(\d+),50/.exec(decodeURIComponent(u))[1]; return J({ jsonGraph: { aui: { viewingActivity: { value: { viewedItems: pages[n] || [] } } } } }); }, { script }));
  assert.equal(r.from, 'Netflix'); assert.equal(r.more, false); assert.deepEqual(r.items.map(i => i.slice(0, 4)), [['Titan Wall', 2, 0, 's2e4'], ['Blue Film', 0, 0, ''], ['Titan Wall', 1, 3, 'Episode 3'], ['Other Name', 1, 0, 's3e13']]);
  const { s, x } = await go(r); assert.deepEqual(s.items.tv1.seen, { '2x4': W, '1x3': W }); assert.ok(x.missed.includes('Other Name') && x.missed.includes('Blue Film'));
  assert.match(await shortcut('www.netflix.com', async () => J({}), {}), /^Reelmark: .*Log in on netflix/);
});
test('Netflix: a show under another title is taken only when its episode names agree', async () => {
  const api = n => { const f = fake(), one = f.search; return { ...f, search: async () => one('Titan Wall') }; }, j = name => ({ reelmark: 1, from: 'Netflix', items: [['Wall of Titans', 1, 0, name, W]] });
  const names = { ...api(), get: async id => { const t = await fake().get(id); t.eps[0].name = 'The Long Night'; return t; } };
  assert.deepEqual((await go(j('The Long Night'), names)).s.items.tv1.seen, { '1x1': W }); assert.deepEqual((await go(j('Another Morning'), names)).x.missed, ['Wall of Titans']);
});
test('Prime Video: seasons, episodes and films, page after page, half watched left out', async () => {
  const w = (titles, nextToken) => J({ widgets: [{ widgetType: 'other' }, { widgetType: 'watch-history', content: { content: { titles: [{ date: 'x', titles }], nextToken } } }] }), t = (gti, text, children) => ({ gti, time: W, title: { text }, children });
  const asked = [], r = JSON.parse(await shortcut('www.primevideo.com', async u => { asked.push(u); const q = decodeURIComponent(u); if (/enrich/.test(u)) return J({ enrichments: { e2: { progress: { percentage: 30 } }, m1: { progress: { percentage: 97 } } } }); return /nextToken/.test(u) ? (assert.match(q, /"nextToken":"a\+b="/), w([t('s2', 'Titan Wall', [t('e3', 'Episode 2: Episode 2')])])) : w([t('s1', 'Titan Wall - Season 3', [t('e1', 'Episode 13: &#34;Finale&#34;'), t('e2', 'Episode 1: Start')]), t('m1', 'Blue Film', [])], 'a+b='); }, { html: '<a href="/region/eu/detail/x">' }));
  assert.ok(asked.every(u => u.startsWith('https://www.primevideo.com/region/eu/api/'))); assert.deepEqual(r.items.map(i => i.slice(0, 4)), [['Titan Wall', 3, 13, 'Finale'], ['Blue Film', 0, 0, ''], ['Titan Wall', 1, 2, 'Episode 2']]);
  assert.deepEqual((await go(r)).s.items.tv1.seen, { '3x13': W, '1x2': W }); assert.match(await shortcut('www.primevideo.com', async () => J({}, 403)), /step 1, 403.*log in/); assert.match(await shortcut('example.com', async () => J({})), /Open crunchyroll\.com, netflix\.com/);
});
