/* Marking an episode fills in everything before it. Run after build.sh. */
const { chromium, devices } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const T = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png' };
const srv = http.createServer((q, r) => { const f = path.join('dist/preview', q.url.split('?')[0] === '/' ? 'index.html' : q.url.split('?')[0]); try { r.setHeader('Content-Type', T[f.split('.').pop()] || 'text/plain'); r.end(require('./files.js')(f)); } catch (e) { r.statusCode = 404; r.end(); } }).listen(8105);
(async () => {
  const b = await chromium.launch(), c = await b.newContext({ reducedMotion: 'reduce', ...devices['iPhone 13'] }), p = await c.newPage(), errs = []; p.on('pageerror', e => errs.push(e.message));
  const ok = (n, x) => console.log(x ? 'ok   ' : 'FAIL ', n), seen = () => p.evaluate(() => ({ ...currentSeen(S.items.tvT) })), toast = () => p.locator('#toast').innerText();
  await p.goto('http://localhost:8105/'); await p.waitForTimeout(700);
  await p.evaluate(() => { const D = 864e5, e = (s, n, d) => ({ s, n, name: '', at: new Date(Date.now() + d * D).toISOString(), rt: 40 });
    S.items.tvT = { id: 'tvT', kind: 'tv', title: 'Three Seasons', year: 2024, genres: [], ids: {}, seen: { '1x2': 5000 }, list: 'plan', added: 1, updated: 1, fetched: Date.now(), ended: false, eps: [e(1, 1, -90), e(1, 2, -80), e(1, 3, -70), e(2, 1, -60), e(2, 2, -50), e(3, 1, -10), e(3, 2, -3), e(3, 3, 7)] }; location.hash = 't-tvT'; });
  await p.waitForTimeout(500); const open = async s => { await p.click('#seasons [data-v="' + s + '"]'); await p.waitForTimeout(150); };
  await open(3); await p.click('[data-ep="3x1"]'); await p.waitForTimeout(300); let s = await seen(), t = await toast(), day = await p.evaluate(() => localDay(S.items.tvT.seen['3x1']) === localDay(Date.now()));
  ok('fills every season before it', Object.keys(s).sort().join() === '1x1,1x2,1x3,2x1,2x2,3x1'); ok('keeps the old date, leaves others undated', s['1x2'] === 5000 && s['1x1'] === 0 && day); ok('says so: ' + t.split('\n')[0], /S03 E01 and 4 earlier episodes/.test(t)); ok('moves to Watching', await p.evaluate(() => S.items.tvT.list) === 'watching');
  await p.click('[data-do=undo]'); await p.waitForTimeout(300); ok('undo restores all of it', JSON.stringify(await seen()) === '{"1x2":5000}' && await p.evaluate(() => S.items.tvT.list) === 'plan');
  await open(2); await p.click('[data-do=season][data-v="2"]'); await p.waitForTimeout(300); ok('a season fills the ones before', Object.keys(await seen()).length === 5);
  await open(1); await p.click('[data-ep="1x1"]'); await p.waitForTimeout(300); ok('unmarking takes off only that one', Object.keys(await seen()).length === 4 && !('1x1' in await seen()));
  await p.click('[data-do=menu]'); await p.click('dialog [data-do=rw]'); await p.waitForTimeout(300); await open(2); await p.click('[data-ep="2x1"]'); await p.waitForTimeout(300); ok('a rewatch fills only itself', Object.keys(await seen()).length === 4 && await p.evaluate(() => !('1x1' in S.items.tvT.seen)));
  ok('nothing unaired is marked', !('3x3' in await seen())); console.log(errs.length ? errs : 'no page errors'); await b.close(); srv.close();
})();
