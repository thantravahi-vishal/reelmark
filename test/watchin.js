/* Where to watch, against stand-in TMDB replies. Run after build.sh. */
const { chromium, devices } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path');
const T = { html: 'text/html', js: 'text/javascript', css: 'text/css', png: 'image/png' };
const srv = http.createServer((q, r) => { const f = path.join('dist/app', q.url.split('?')[0] === '/' ? 'index.html' : q.url.split('?')[0]); try { r.setHeader('Content-Type', T[f.split('.').pop()] || 'text/plain'); r.end(require('./files.js')(f)); } catch (e) { r.statusCode = 404; r.end(); } }).listen(8106);
(async () => {
  const b = await chromium.launch(), c = await b.newContext({ reducedMotion: 'reduce', ...devices['iPhone 13'], serviceWorkers: 'block' }), p = await c.newPage(), errs = [], asked = []; p.on('pageerror', e => errs.push(e.message));
  const ok = (n, x) => console.log(x ? 'ok   ' : 'FAIL ', n), P = (n, i) => ({ provider_name: n, provider_id: i, display_priority: i, logo_path: '/' + i + '.jpg' });
  await c.route(u => u.host !== 'localhost:8106', r => { const u = new URL(r.request().url()), a = u.pathname; if (u.host !== 'api.themoviedb.org') return r.abort(); asked.push(a); const o = (x, s = 200) => r.fulfill({ status: s, headers: { 'access-control-allow-origin': '*' }, contentType: 'application/json', body: JSON.stringify(x) });
    if (a === '/3/movie/5/watch/providers') return o({ id: 5, results: { US: { flatrate: [P('Hulu', 9)] }, IN: { link: 'https://www.themoviedb.org/movie/5-x/watch?locale=IN', flatrate: [P('JioHotstar', 3), P('Netflix', 1), P('Netflix basic with Ads', 2)], rent: [P('Apple TV', 4)], buy: [P('Apple TV', 4)] } } });
    if (a.startsWith('/3/find/')) return o({ tv_results: [{ id: 7 }], movie_results: [] });
    if (a === '/3/tv/7/watch/providers') return o({ results: { IN: { link: 'javascript:alert(1)', flatrate: [P('Netflix', 1), P('Crunchyroll', 2)] } } });
    if (a === '/3/tv/7/season/2/watch/providers') return o({ results: { IN: { flatrate: [P('Crunchyroll', 2)] } } });
    if (a === '/3/movie/6/watch/providers') return o({ results: {} }); return o({}, 404); });
  await p.goto('http://localhost:8106/'); await p.evaluate(() => localStorage.setItem('reelmark-local', JSON.stringify({ tmdb: 'k', country: 'US' }))); await p.reload(); await p.waitForTimeout(700);
  await p.evaluate(() => { const D = 864e5, base = { genres: [], seen: {}, list: 'plan', added: 1, updated: 1, fetched: Date.now(), year: 2020, eps: [] }, e = (s, n) => ({ s, n, name: '', at: new Date(Date.now() - D * 9).toISOString(), rt: 40 });
    S.sweptAt = Date.now(); S.items.mv5 = { ...base, id: 'mv5', kind: 'movie', title: 'A & B', ids: { tmdb: 5 } }; S.items.mv6 = { ...base, id: 'mv6', kind: 'movie', title: 'Nowhere', ids: { tmdb: 6 } }; S.items.tv9 = { ...base, id: 'tv9', kind: 'anime', title: 'Two Parts', ids: { imdb: 'tt1' }, seen: { '1x1': 1 }, eps: [e(1, 1), e(2, 1)] }; S.items.ow1 = { ...base, id: 'ow1', own: true, kind: 'tv', title: 'Unknown One', ids: {} }; });
  const open = async id => { await p.evaluate(x => { location.hash = 't-' + x; }, id); await p.waitForTimeout(700); return { text: (await p.locator('#watch').innerText()).replace(/\s+/g, ' '), links: await p.locator('.wtw a').evaluateAll(l => l.map(a => a.href)) }; };
  let r = await open('mv5'); await p.screenshot({ path: '/tmp/shots/watch.png' });
  ok('movie: Indian services, one Netflix, rent and buy joined', /in India/.test(r.text) && r.links.length === 3 && !/Hulu|with Ads/.test(r.text) && /Rent, Buy/.test(r.text) && /JustWatch/.test(r.text));
  ok('links: a search on the service, or TMDB\'s page', r.links[0] === 'https://www.netflix.com/search?q=A%20%26%20B' && r.links[1] === 'https://www.themoviedb.org/movie/5-x/watch?locale=IN');
  r = await open('tv9'); ok('show: the season you are on', /For season 2/.test(r.text) && r.links.length === 1 && /Other seasons are also on Netflix/.test(r.text) && !(await p.locator('#watch').innerHTML()).includes('javascript:'));
  r = await open('mv6'); ok('says when nothing has it', /Not listed on any streaming service in India/.test(r.text)); r = await open('ow1'); ok('says when the title is unknown', /does not have this title/.test(r.text));
  await p.evaluate(() => { location.hash = 'setup'; }); await p.waitForTimeout(300); await p.selectOption('#s-watch', 'US'); r = await open('mv5'); ok('another country can be chosen', /in United States/.test(r.text) && /Hulu/.test(r.text));
  console.log(errs.length ? errs : 'no page errors'); await b.close(); srv.close();
})().catch(e => { console.error(e); process.exit(1); });
