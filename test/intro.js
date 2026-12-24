/* The opening animation: shows once per opening, leaves by itself, can be skipped, and never blocks the app. Run after build.sh. */
const { chromium, devices } = require('playwright'), { spawn } = require('child_process');
(async () => {
  const ok = (n, x) => console.log(x ? 'ok   ' : 'FAIL ', n), errs = [], srv = spawn('python3', ['-m', 'http.server', '8181', '-d', 'dist/preview'], { stdio: 'ignore' }); await new Promise(r => setTimeout(r, 900));
  const b = await chromium.launch(), url = 'http://localhost:8181/', there = p => p.evaluate(() => !!document.getElementById('intro')), open = async (o, prep) => { const c = await b.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block', ...o }), p = await c.newPage(); p.on('pageerror', e => errs.push(e.message)); if (prep) await prep(c); await p.goto(url, { waitUntil: 'commit' }); await p.waitForFunction(() => typeof ui !== 'undefined'); return p; };
  try {
    let p = await open(); ok('it shows when the app opens', await there(p)); const t = Date.now(); await p.waitForFunction(() => !document.getElementById('intro')); ok('it leaves by itself within 5 seconds', Date.now() - t < 5000); await p.click('#nav a[href="#discover"]'); ok('the app works after it', /discover/.test(p.url()));
    await p.reload(); ok('a reload does not play it again', !await there(p));
    p = await open(); const s = Date.now(); await p.locator('#intro').click({ force: true }); await p.waitForFunction(() => !document.getElementById('intro')); ok('a tap skips to the page', Date.now() - s < 2500 && !/#t-/.test(p.url()));
    p = await open({ reducedMotion: 'reduce' }); ok('not shown to people who ask for less motion', !await there(p));
    p = await open({}, c => c.route(/fonts\.g/, r => r.abort())); await p.waitForFunction(() => !document.getElementById('intro')); ok('it works without the font', true);
    let pics = 0; p = await open({}, async c => { await c.addInitScript(() => localStorage.setItem('reelmark-reel', JSON.stringify(['https://pics.example/1.jpg', 'https://pics.example/gone.jpg']))); await c.route(/pics\.example/, r => { pics++; return /gone/.test(r.request().url()) ? r.abort() : r.fulfill({ contentType: 'image/png', path: 'app/icon-192.png' }); }); });
    await p.waitForTimeout(650); await p.screenshot({ path: '/tmp/shots/reel.png' }); await p.waitForFunction(() => !document.getElementById('intro')); ok('the reel uses your own posters, and a missing one does no harm', pics > 1);
  } catch (e) { ok(e.message.split('\n')[0], false); }
  console.log(errs.length ? errs : 'no page errors'); await b.close(); srv.kill();
})();
