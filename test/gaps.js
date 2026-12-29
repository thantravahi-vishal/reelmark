/* Earlier episodes that were never marked, and a coming season: what the app does when it opens. Run after build.sh. */
const { chromium, devices } = require('playwright'), http = require('http'), fs = require('fs');
const srv = http.createServer((q, r) => { const f = 'dist/app/' + (q.url.split('?')[0].slice(1) || 'index.html'); try { r.setHeader('Content-Type', { html: 'text/html', js: 'text/javascript', css: 'text/css' }[f.split('.').pop()] || 'text/plain'); r.end(fs.readFileSync(f)); } catch (e) { r.statusCode = 404; r.end(); } }).listen(8121);
(async () => {
  const ok = (n, x) => console.log(x ? 'ok   ' : 'FAIL ', n), errs = [], b = await chromium.launch(), c = await b.newContext({ ...devices['iPhone 13'], reducedMotion: 'reduce', serviceWorkers: 'block' }), p = await c.newPage(); p.setDefaultTimeout(5000); p.on('pageerror', e => errs.push(e.message)); await c.route(u => u.host !== 'localhost:8121', r => r.abort());
  try {
    await p.goto('http://localhost:8121/'); await p.waitForTimeout(400);
    await p.evaluate(async () => {
      const D = 864e5, t = Date.now(), e = (s, n, at) => ({ s, n, name: '', at: new Date(at).toISOString() }), eps = [...Array.from({ length: 22 }, (_, i) => e(1, i + 1, t - (400 - i * 7) * D)), e(2, 1, t + 20 * D)], half = Object.fromEntries(eps.slice(11, 22).map(x => ['1x' + x.n, t - 200 * D]));
      const add = (id, title, list, seen) => { S.items[id] = { id, kind: 'anime', title, year: 2025, genres: [], ids: {}, seen, list, added: 1, updated: 1, fetched: t, eps }; };
      add('tv1', 'Assassin Days', 'done', half); add('tv2', 'Still Going', 'watching', { '1x3': 5 }); add('tv3', 'Fresh Start', 'watching', { '1x1': 5 }); S.sweptAt = t; local.solo = true; saveLocal(); await flush();
    });
    await p.goto('about:blank'); await p.goto('http://localhost:8121/'); await p.waitForSelector('#filled'); const t = await p.locator('#filled').innerText(), n = id => p.evaluate(i => Object.keys(S.items[i].seen).length, id), list = id => p.evaluate(i => S.items[i].list, id);
    ok('the whole library is filled when the app opens, and Home says so', /13 earlier episodes marked/.test(t) && /2 titles/.test(t) && await n('tv1') === 22 && await n('tv2') === 3 && await n('tv3') === 1);
    ok('a finished show with a coming season goes to Plan to watch', await list('tv1') === 'plan' && await list('tv2') === 'watching' && /Assassin Days moved to Plan to watch. Season 2 starts/.test(await p.locator('#toast').innerText()));
    await p.click('#filled summary'); await p.waitForTimeout(300); await p.screenshot({ path: '/tmp/shots/gaps.png' }); ok('the titles are listed', /Assassin Days, 11/.test(await p.locator('#filled').innerText()));
    await p.click('[data-do=fillundo]'); await p.waitForTimeout(700); ok('it can be undone', await n('tv1') === 11 && await n('tv2') === 1 && !await p.locator('#filled').count());
    await p.reload(); await p.waitForTimeout(600); ok('and is not done again by itself', await n('tv1') === 11 && !await p.locator('#filled').count());
    await p.evaluate(() => { delete S.items.tv2.off; location.hash = 'setup'; }); await p.click('[data-do=fillall]'); await p.waitForSelector('#filled'); ok('the button in Setup does it when asked, but leaves what you undid', await n('tv2') === 3 && await n('tv1') === 11);
    await p.click('[data-do=fillok]'); await p.waitForTimeout(300); ok('"Looks right" puts the note away', !await p.locator('#filled').count() && await n('tv2') === 3);
  } catch (e) { ok(e.message.split('\n').slice(0, 3).join(' '), false); }
  console.log(errs.length ? 'FAIL ' + errs : 'no page errors'); await b.close(); srv.close();
})();
