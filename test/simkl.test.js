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
const fake = o => ({ async search(q) { return Object.keys(cat).filter(k => plainTitle(cat[k].title) === plainTitle(q)).map(full); }, async get(id) { if (o && o.down) throw new Error('No connection'); return full(id); },
  async fromUrl(u) { const m = u.match(/id=(\d+)/); const k = m && Object.keys(cat).find(k => cat[k].tvdb === +m[1]); return k ? full(k) : null; } });
const an = (title, year, status, count, total, o = {}) => ({ status, watched_episodes_count: count, total_episodes_count: total, not_aired_episodes_count: 0, last_watched_at: '2024-05-01T10:00:00Z', anime_type: 'tv', show: { title, year, ids: { simkl: 1, ...o.ids } }, ...o.x });
const go = async (j, api = fake(), s = core.newState()) => { const r = imp.readJSON(JSON.stringify(j), 'SimklBackup.json'); return { s, x: await imp.runImport(s, r.recs, api, () => { }) }; };
const count = (it, s) => Object.keys(it.seen).filter(k => k.startsWith(s + 'x')).length;

test('anime seasons join one title, split halves included', async () => {
  const ids = { tvdb: '100' }, { s, x } = await go({ anime: [
    an('Titan Wall Season 3 Part 2', 2019, 'watching', 4, 10, { ids: { ...ids, mal: '33' } }), an('Titan Wall', 2013, 'completed', 25, 25, { ids: { ...ids, mal: '11' }, x: { user_rating: 9 } }), an('Titan Wall Season 3', 2018, 'completed', 12, 12, { ids })] });
  const it = s.items.tv1; assert.equal(Object.keys(s.items).length, 1); assert.equal(count(it, 1), 25); assert.equal(count(it, 2), 0); assert.equal(count(it, 3), 16); assert.ok('3x16' in it.seen && !('3x17' in it.seen)); assert.equal(it.list, 'watching'); assert.equal(it.mal[1], 11); assert.equal(it.rating, 9); assert.deepEqual(x.missed, []);
});
test('a season named without a number is placed by its year, or reported', async () => {
  const ids = { tvdb: '300' }; let o = await go({ anime: [an('Blade District: Red Light Arc', 2021, 'completed', 11, 11, { ids }), an('Blade District', 2019, 'completed', 26, 26, { ids })] });
  assert.equal(count(o.s.items.tv3, 2), 11); assert.equal(count(o.s.items.tv3, 1), 26); assert.equal(count(o.s.items.tv3, 3), 0);
  o = await go({ anime: [an('Blade District: Lost Arc', 2022, 'completed', 7, 7, { ids })] }); assert.equal(Object.keys(o.s.items.tv3.seen).length, 0); assert.match(o.x.missed[0], /Lost Arc: season not certain/);
});
test('long runs numbered straight through, and per-episode season numbers', async () => {
  let o = await go({ anime: [an('Long Voyage', 1999, 'watching', 35, 50, { ids: { tvdb: '200' }, x: { seasons: [{ number: 1, episodes: Array.from({ length: 35 }, (_, i) => ({ number: i + 1, watched_at: '2023-01-02T10:00:00Z' })) }] } })] });
  assert.equal(count(o.s.items.tv2, 1), 8); assert.equal(count(o.s.items.tv2, 2), 22); assert.equal(count(o.s.items.tv2, 3), 5); assert.equal(o.s.items.tv2.seen['3x5'], Date.UTC(2023, 0, 2, 10));
  o = await go({ anime: [an('Odd Name', 2019, 'watching', 1, 10, { ids: { tvdb: '100' }, x: { mapped_tvdb_seasons: [3], seasons: [{ number: 1, episodes: [{ number: 1, watched_at: '2023-01-02T10:00:00Z', tvdb: { season: 3, episode: 13 } }] }] } })] });
  assert.deepEqual(Object.keys(o.s.items.tv1.seen), ['3x13']);
});
test('specials never mark the main series', async () => { const { s, x } = await go({ anime: [an('Titan Wall: Lost Girls', 2017, 'completed', 3, 3, { ids: { tvdb: '100' }, x: { anime_type: 'ova' } })] }); assert.equal(Object.keys(s.items).length, 0); assert.equal(x.missed[0], 'Titan Wall: Lost Girls'); });
test('shows keep Simkl\'s list, and a second import adds nothing', async () => {
  const j = { shows: [{ status: 'completed', watched_episodes_count: 12, total_episodes_count: 12, last_watched_at: '2024-05-01T10:00:00Z', show: { title: 'Plain Show', year: 2020, ids: { tvdb: '400' } } }] }, { s, x } = await go(j);
  assert.equal(x.watches, 12); assert.equal(s.items.tv4.list, 'done'); assert.equal(s.items.tv4.seen['2x6'], Date.UTC(2024, 4, 1, 10)); assert.equal(s.items.tv4.seen['1x1'], 0);
  assert.equal((await go(j, fake(), s)).x.watches, 0); assert.deepEqual((await go(j, fake({ down: true }))).x.failed, ['Plain Show']);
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
