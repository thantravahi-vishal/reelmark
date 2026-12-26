/* Appearance: each choice shows at once, is kept, and no page gets wider than the screen or hard to read. Run after build.sh. */
const { chromium, devices } = require('playwright'), fs = require('fs'), path = require('path');
const ok = (n, c) => { if (!c) throw new Error(n); console.log('ok   ', n); }, PAGES = ['home', 'next', 'calendar', 'discover', 'lists', 'mylists', 'you', 'look', 'review', 'friends', 'setup', 'tonight', 'services', 'best', 'title'];
(async () => {
  const b = await chromium.launch(), site = 'file://' + path.resolve(__dirname, '../dist/preview/index.html'), errors = [];
  const c = await b.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 1, serviceWorkers: 'block' }), p = await c.newPage(); p.on('pageerror', e => errors.push(e.message)); await p.route(/^https?:/, r => r.abort());
  const go = async (h, q = p) => { await q.evaluate(h => { location.hash = h === 'title' ? 't-' + Object.values(S.items).find(i => i.kind === 'anime' && i.list === 'watching').id : h; }, h); await q.waitForTimeout(250); }, css = (s, k) => p.locator(s).first().evaluate((e, k) => getComputedStyle(e)[k], k);
  await p.goto(site + '#you'); await p.waitForSelector('#intro', { state: 'detached' }); await p.click('.lookgo'); await p.waitForSelector('.swatches');
  await p.click('[data-v=ocean]'); ok('theme changes at once', await css('body', 'backgroundColor') === 'rgb(10, 20, 36)' && await p.getAttribute('meta[name=theme-color]', 'content') === '#0a1424');
  await p.click('.ink[data-v=blue]'); ok('colour changes', await css('.chip[aria-pressed=true]', 'color') === 'rgb(134, 186, 255)');
  await p.click('[data-k=font][data-v=nunito]'); ok('font changes, and is fetched', /^Nunito/.test(await css('body', 'fontFamily')) && await p.locator('#font-nunito').count() === 1);
  await p.click('[data-k=size][data-v="1.25"]'); ok('text grows', await css('body', 'fontSize') === '18.75px');
  const w0 = await p.evaluate(() => innerWidth); await p.click('[data-k=zoom][data-v="1.2"]'); await p.waitForTimeout(300); const w1 = await p.evaluate(() => innerWidth); ok('zoom makes everything bigger and still fits', w1 < w0 / 1.15 && w1 > w0 / 1.25);
  await p.click('[data-v=slide]'); await go('you'); ok('the choices are kept', await p.evaluate(() => JSON.parse(localStorage.getItem('reelmark-look')).move) === 'slide');
  await p.uncheck('[data-look=intro]').catch(() => { }); await go('look'); await p.uncheck('[data-look=intro]'); await p.evaluate(() => sessionStorage.clear()); await p.reload(); await p.waitForTimeout(400);
  ok('after opening again all is as chosen, without the opening animation', await css('body', 'fontSize') === '18.75px' && await css('body', 'backgroundColor') === 'rgb(10, 20, 36)' && await p.locator('#intro').count() === 0 && await p.evaluate(() => innerWidth) === w1);
  const wide = [], faint = [];
  const measure = async (where, q = p) => { const r = await q.evaluate(() => {
    const out = [], cv = document.createElement('canvas').getContext('2d', { willReadFrequently: true }), rgb = s => { cv.clearRect(0, 0, 1, 1); cv.fillStyle = s; cv.fillRect(0, 0, 1, 1); const d = cv.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
    const lum = c => { const f = c.slice(0, 3).map(v => (v /= 255) <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * f[0] + .7152 * f[1] + .0722 * f[2]; }, over = (t, u) => t.slice(0, 3).map((v, i) => v * t[3] + u[i] * (1 - t[3]));
    for (const e of document.querySelectorAll('#view *, #bar *')) {
      if (![...e.childNodes].some(n => n.nodeType === 3 && n.data.trim()) || !e.offsetParent || e.closest('.poster,.ov,.slide,.scard,.pick1,.hero1,svg,[disabled],.torn') || e.closest('.kinds') || e.closest('.poster-card')) continue;
      let u = [], x = e; for (; x; x = x.parentElement) { const s = getComputedStyle(x), g = rgb(s.backgroundColor); if (s.backgroundImage !== 'none') { u = null; break; } if (g[3]) u.push(g); if (g[3] === 1) break; } if (!u) continue;
      let bg = rgb(getComputedStyle(document.body).backgroundColor); u.reverse().forEach(g => { bg = over(g, bg); }); const fg = over(rgb(getComputedStyle(e).color), bg), a = lum(fg), z = lum(bg), k = (Math.max(a, z) + .05) / (Math.min(a, z) + .05); if (k < 4.4) out.push(e.textContent.trim().slice(0, 24) + ' ' + k.toFixed(1));
    }
    const W = document.documentElement.clientWidth, cut = [...document.querySelectorAll('#view .btn, #view .chip, #view .seg button, #bar h1')].filter(e => e.offsetParent && !e.closest('.chips,.shelf') && (e.getBoundingClientRect().right > W + 1 || e.scrollWidth > e.clientWidth + 2 && !e.matches('h1'))).map(e => e.textContent.trim().slice(0, 24));
    return { over: document.body.scrollWidth > W + 1, cut, out: [...new Set(out)] };
  }); if (r.over || r.cut.length) wide.push(where + ' ' + (r.over ? 'WIDE ' : '') + r.cut.join()); if (r.out.length) faint.push(where + ': ' + r.out.slice(0, 5).join(', ')); };
  await p.evaluate(() => { Look.set('zoom', 1.3); Look.set('move', 'off'); Look.set('font', 'open'); }); for (const x of PAGES) { await go(x); await measure('biggest ' + x); }
  ok('biggest text and zoom: nothing is cut off or too wide' + (wide.length ? ' ' + wide.join(' | ') : ''), !wide.length);
  await p.evaluate(() => { Look.reset(); Look.set('move', 'off'); });
  await Promise.all([['midnight', 'gold'], ['black', 'violet'], ['ocean', 'coral'], ['forest', 'green'], ['light', 'gold'], ['light', 'teal'], ['light', 'pink']].map(async ([t, a]) => { const p = await c.newPage(); p.on('pageerror', e => errors.push(e.message)); await p.goto(site + '#look'); await p.waitForSelector('.swatches'); await p.evaluate(([t, a]) => { Look.set('theme', t); Look.set('accent', a); }, [t, a]); for (const x of PAGES) { await go(x, p); await measure(t + ' ' + a + ' ' + x, p); if (process.env.SHOTS && a !== 'teal' && a !== 'pink') await p.screenshot({ path: `/tmp/shots/look-${t}-${x}.png` }); } await p.close(); }));
  ok('all text is easy to read in every theme' + (faint.length ? ' ' + faint.join(' | ') : ''), !faint.length);
  await go('look'); await p.click('[data-do=lookreset]'); ok('back to the original look', await css('body', 'backgroundColor') === 'rgb(12, 17, 18)' && await css('body', 'fontSize') === '15px');
  ok('no errors' + errors.join(), !errors.length); await b.close();
})().catch(e => { console.log('FAIL ', e.message); process.exit(1); });
