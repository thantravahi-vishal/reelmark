const test = require('node:test'), assert = require('assert/strict');
const core = require('../app/core.js'); Object.assign(global, core, { KINDS: { anime: 1, movie: 1, tv: 1 }, upcomingEp: core.upcomingEp }); const D = 864e5, NOW = Date.parse('2026-12-27T12:00:00Z'); global.tasteOf = () => ({});
const sm = require('../app/smart.js');
const show = (id, title, seasons, o = {}) => ({ id, kind: 'anime', title, genres: ['Action'], ids: {}, seen: {}, list: 'watching', added: 1, updated: 1, runtime: 24, eps: seasons.flatMap((n, s) => Array.from({ length: n }, (_, i) => ({ s: s + 1, n: i + 1, name: 'Name ' + (s + 1) + '-' + (i + 1), at: new Date(NOW - (400 - s * 100 - i) * D).toISOString() }))), ...o });
const lib = (...l) => { const s = core.newState(); l.forEach(i => { s.items[i.id] = i; }); return s; }, copy = x => JSON.parse(JSON.stringify(x)), seen = i => Object.keys(i.seen).sort().join();
test('two devices marking the same show keep both marks', () => {
  const a = lib(show('tv1', 'Sea Tale', [5])), b = copy(a); core.mark(a.items.tv1, ['1x4'], NOW, NOW); core.mark(b.items.tv1, ['1x1'], NOW, NOW + 5); b.items.tv1.fav = true;
  for (const m of [core.mergeStates(a, b), core.mergeStates(b, a)]) { assert.equal(seen(m.items.tv1), '1x1,1x4'); assert.equal(m.items.tv1.fav, true); }
});
test('an unmark is not undone by the other device, whichever copy is newer', () => {
  const a = lib(show('tv1', 'Sea Tale', [5], { seen: { '1x1': NOW - D, '1x2': NOW - D } })), b = copy(a); core.unmark(a.items.tv1, ['1x2'], NOW); b.items.tv1.rating = 8; b.items.tv1.updated = NOW + 9;
  assert.equal(seen(core.mergeStates(a, b).items.tv1), '1x1'); assert.equal(seen(core.mergeStates(b, a).items.tv1), '1x1');
  const m = core.mergeStates(a, b); core.mark(m.items.tv1, ['1x2'], 0, NOW + 20); assert.equal(seen(core.mergeStates(m, a).items.tv1), '1x1,1x2'); assert.equal(seen(core.mergeStates(b, m).items.tv1), '1x1,1x2');
});
test('undo stays undone, and a finished movie moves to Completed from the other copy', () => {
  const old = show('tv1', 'Sea Tale', [3]), cur = copy(old); core.mark(cur, ['1x1'], NOW, NOW); const back = core.touch(core.putBack(copy(old), cur, NOW + 1), NOW + 1); assert.equal(seen(core.mergeStates(lib(back), lib(cur)).items.tv1), '');
  const m = { id: 'mv1', kind: 'movie', title: 'Film', seen: {}, list: 'plan', updated: 5 }, w = { ...m, seen: { m: NOW }, list: 'done', updated: 3 }; assert.equal(core.mergeStates(lib(m), lib(w)).items.mv1.list, 'done');
});
test('rewatches are joined, and a stopped one stays away', () => {
  const a = lib(show('tv1', 'Sea Tale', [3], { seen: { '1x1': 1, '1x2': 1, '1x3': 1 }, rewatches: [{ start: 50, end: 0, seen: {} }] })), b = copy(a); core.mark(a.items.tv1, ['1x1'], NOW, NOW); core.mark(b.items.tv1, ['1x2'], NOW, NOW + 1); assert.equal(Object.keys(core.mergeStates(a, b).items.tv1.rewatches[0].seen).length, 2);
  const c = copy(b); c.items.tv1.rewatches = []; core.touch(core.putBack(c.items.tv1, b.items.tv1, NOW + 9), NOW + 9); assert.equal(core.mergeStates(c, b).items.tv1.rewatches.length, 0);
});
test('voice: next, finished, undo and mishearing', () => {
  const s = lib(show('tv1', 'One Piece', [3, 8], { seen: { '1x1': 1, '1x2': 1, '1x3': 1 } }), show('tv2', 'Naruto', [5], { seen: { '1x1': 1 } }), { id: 'mv1', kind: 'movie', title: 'Night Film', seen: {}, list: 'plan', premiered: '2025-01-01' });
  assert.match(sm.answer(s, "What's next?", NOW).say, /^Next is Naruto, episode 2\. Then One Piece, season 2 episode 1\.$/); assert.match(sm.answer(s, '', NOW).say, /^Next is/);
  let r = sm.answer(s, 'I finished episode 5 of One Piece.', NOW); assert.equal(r.say, 'Marked One Piece, season 2 episode 5, and 4 earlier episodes. Next is season 2 episode 6.'); assert.ok('2x5' in s.items.tv1.seen);
  sm.unmarkAll(s, r.did, NOW + 1); assert.equal(seen(s.items.tv1), '1x1,1x2,1x3'); assert.deepEqual(sm.answer(s, 'undo', NOW), { undo: true });
  assert.match(sm.answer(s, 'season two episode three of one peace', NOW).say, /^Marked One Piece, season 2 episode 3/); assert.match(sm.answer(s, 'the next episode of Naruto', NOW).say, /^Marked Naruto, episode 2\./); assert.match(sm.answer(s, 'Naruto episode twenty', NOW).say, /could not find episode 20 of Naruto/);
  assert.match(sm.answer(s, 'I watched Night Film', NOW).say, /^Marked Night Film/); assert.match(sm.answer(s, 'I finished episode 2 of Bleach', NOW).say, /could not find bleach/); assert.match(sm.answer(s, 'episode 2 of naruto', NOW).say, /already marked/); assert.equal(sm.spokenNumber('one hundred and five'), 105);
});
test('voice asks when two titles fit equally well', () => { const s = lib(show('tv1', 'Dark Matter', [3]), show('tv2', 'Dark Winds', [3])); assert.match(sm.answer(s, 'episode 1 of dark', NOW).say, /Did you mean/); assert.equal(seen(s.items.tv1) + seen(s.items.tv2), ''); });
test('tonight fits the time and the mood, and leaves out what is not released', () => {
  const s = lib(show('tv1', 'Sea Tale', [5]), { id: 'mv1', kind: 'movie', title: 'Long', genres: ['Comedy'], runtime: 150, seen: {}, list: 'plan', premiered: '2025-01-01' }, { id: 'mv2', kind: 'movie', title: 'Later', genres: ['Comedy'], runtime: 80, seen: {}, list: 'plan', premiered: '2027-05-01' }, { id: 'mv3', kind: 'movie', title: 'Short', genres: ['Comedy'], runtime: 85, seen: {}, list: 'plan', premiered: '2025-05-01' });
  assert.deepEqual(sm.tonight(s, 90, 'light', NOW).map(x => x.i.id), ['mv3']); const l = sm.tonight(s, 45, 'any', NOW); assert.deepEqual(l.map(x => x.i.id), ['tv1']); assert.equal(l[0].fits, 2); assert.equal(sm.tonight(s, 180, 'light', NOW).length, 2);
});
test('catch-up plan', () => {
  const i = show('tv1', 'Sea Tale', [10], { coming: { when: 'Jan 6, 2027' } }), c = sm.catchUp(i, NOW); assert.equal(c.left, 10); assert.equal(c.perDay, Math.ceil(10 / Math.floor((c.date - NOW) / D))); assert.equal(new Date(sm.whenDate('Jan 2027')).getMonth(), 0); assert.equal(sm.whenDate('2027'), 0);
  assert.equal(core.localDay(sm.finishBy(10, 2, NOW)), core.localDay(NOW + 4 * D)); i.seen = Object.fromEntries(i.eps.slice(0, 8).map(e => [core.epKey(e), 1])); assert.equal(sm.catchUp(i, NOW), null);
});
test('going back to an earlier copy wins everywhere', () => {
  const day1 = lib(show('tv1', 'A', [5], { seen: { '1x1': 5 } }), show('tv2', 'B', [3])), today = copy(day1); core.mark(today.items.tv1, ['1x2', '1x3'], NOW - 50, NOW - 50); delete today.items.tv2; today.deleted.tv2 = NOW - 40; today.items.tv3 = show('tv3', 'C', [2], { updated: NOW - 30 });
  const s = sm.rollBack(today, day1, NOW), m = core.mergeStates(s, today), n = core.mergeStates(today, s); for (const x of [m, n]) { assert.equal(seen(x.items.tv1), '1x1'); assert.ok(x.items.tv2); assert.ok(!x.items.tv3); }
});
test('filler numbers follow MyAnimeList entries over seasons', () => {
  const i = show('tv1', 'A', [3, 4, 2], { mal: { 1: 10, 3: 30 } }), f = sm.fillerKeys(i, { 10: [{ n: 5, filler: true }, { n: 1, recap: true }], 30: [{ n: 2, filler: true }] }); assert.deepEqual(f, { k: ['2x2', '3x2'], r: ['1x1'] });
  assert.deepEqual(sm.fillerKeys(i, { 30: Array.from({ length: 12 }, (_, n) => ({ n: n + 1, filler: true })) }).k, []);
  i.fill = f; i.skipFill = true; i.seen = { '1x1': 1, '1x2': 1, '1x3': 1, '2x1': 1 }; assert.equal(core.epKey(core.nextEp(i, NOW)), '2x3'); assert.equal(core.progress(i, NOW).aired, 7); assert.deepEqual(sm.earlierKeys(i, ['2x4'], NOW), ['2x3']);
});
test('names of unwatched episodes stay hidden until the shield is off', () => { const i = show('tv1', 'A', [2], { seen: { '1x1': 1 } }), s = lib(i); assert.equal(core.epName(s, i, i.eps[0]), 'Name 1-1'); assert.equal(core.epName(s, i, i.eps[1]), ''); s.settings.spoiler = false; assert.equal(core.epName(s, i, i.eps[1]), 'Name 1-2'); });
test('what each service is worth', () => { const s = lib(show('tv1', 'A', [2], { list: 'plan' }), show('tv2', 'B', [2], { list: 'plan' }), show('tv3', 'C', [2], { seen: { '1x1': NOW - D } })), w = sm.worth(s, { tv1: ['X'], tv2: ['X', 'Y'], tv3: ['Y'] }, NOW); assert.deepEqual(w.map(x => [x.name, x.plan, x.only, x.watching, x.minutes]), [['Y', 1, 0, 1, 24], ['X', 2, 1, 0, 0]]); });
test('gaps before the furthest watched episode are filled once, and can be undone', () => {
  const ep = (s, n, at) => ({ s, n, name: '', at: new Date(at).toISOString() }), t = Date.now(), d = 864e5, eps = [ep(1, 1, t - 90 * d), ep(1, 2, t - 80 * d), ep(1, 3, t - 70 * d), ep(2, 1, t - 20 * d), ep(2, 2, t - 10 * d), ep(2, 3, t + 10 * d)];
  const mk = (id, seen, o) => ({ id, kind: 'anime', title: id, list: 'watching', updated: 5, eps, seen, ...o }), s = core.newState();
  [mk('tv1', { '2x1': 7 }), mk('tv2', { '1x1': 1 }), mk('tv3', { '1x3': 9 }, { off: { '1x2': 4 } }), mk('tv4', { '2x2': 9 }, { ended: true }), mk('tv5', { '2x1': 9 }, { list: 'plan', skipFill: true, fill: { k: ['1x2'] } }), mk('tv6', { '2x1': 9 }, { list: '' })].forEach(i => { s.items[i.id] = i; });
  const l = core.fillGaps(s, t); assert.deepEqual(l.map(x => [x[0], x[1].join()]), [['tv1', '1x1,1x2,1x3'], ['tv3', '1x1'], ['tv4', '1x1,1x2,1x3,2x1'], ['tv5', '1x1,1x3']]);
  assert.equal(s.items.tv1.seen['1x1'], 0); assert.equal(s.items.tv1.seen['2x1'], 7); assert.equal(s.items.tv1.updated, 5); assert.equal(s.items.tv4.list, 'done'); assert.equal(s.items.tv5.list, 'plan'); assert.deepEqual(core.fillGaps(s, t), []);
  const other = core.newState(); other.items.tv1 = mk('tv1', { '2x1': 7 }); assert.equal(Object.keys(core.mergeStates(other, s).items.tv1.seen).length, 4); assert.equal(Object.keys(core.mergeStates(s, other).items.tv1.seen).length, 4);
  const old = structuredClone(s); core.undoGaps(s, l, t); assert.deepEqual(s.items.tv1.seen, { '2x1': 7 }); assert.equal(s.items.tv4.list, 'watching'); assert.deepEqual(core.mergeStates(old, s).items.tv1.seen, { '2x1': 7 }); assert.deepEqual(core.fillGaps(s, t), []);
});
test('a tracked episode marks the earlier ones, and a later report still brings their day', () => {
  const t = Date.now(), d = 864e5, s = core.newState(); s.items.tv1 = { id: 'tv1', kind: 'anime', title: 'Night', list: 'plan', ids: {}, seen: {}, eps: [1, 2, 3].map(n => ({ s: 1, n, name: '', at: new Date(t - 90 * d + n * d).toISOString() })) };
  const say = (e, ts) => core.applyScrobble(s, { title: 'Night', s: 1, e, type: 'episode' }, ts); say(3, 300); assert.deepEqual(s.items.tv1.seen, { '1x1': 0, '1x2': 0, '1x3': 300 }); say(2, 200); assert.equal(s.items.tv1.seen['1x2'], 200); say(2, 900); assert.equal(s.items.tv1.seen['1x2'], 200);
});
test('the service you watched on is remembered, on every device', () => {
  const s = core.newState(), other = core.newState(), mk = () => ({ id: 'tv1', kind: 'anime', title: 'Night', list: 'watching', ids: {}, seen: {}, updated: 1, eps: [{ s: 1, n: 1, name: '', at: '2026-01-01' }] }); s.items.tv1 = mk(); other.items.tv1 = { ...mk(), updated: 99 };
  const q = core.readScrobble({ service: 'Crunchyroll', title: 'Night', season: 1, episode: 1 }); core.applyScrobble(s, q, 500); core.applyScrobble(s, q, 400); assert.deepEqual(s.items.tv1.via, { Crunchyroll: 500 }); assert.equal(core.applyScrobble(s, { ...q, title: 'None' }, 5), null);
  assert.deepEqual(core.mergeStates(s, other).items.tv1.via, { Crunchyroll: 500 }); assert.deepEqual(core.mergeStates(other, s).items.tv1.via, { Crunchyroll: 500 });
});
