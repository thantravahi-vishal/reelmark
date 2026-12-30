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
    p = await open(); await p.waitForFunction(() => document.documentElement.classList.contains('landing')); const gap = await p.evaluate(async () => { const n = document.querySelector('#intro .name'); n.getAnimations().filter(a => a.effect.getTiming().duration === 620).forEach(a => { a.pause(); a.currentTime = 620; }); const r = document.createRange(); r.selectNodeContents(document.querySelector('#bar .name')); const a = n.getBoundingClientRect(), b = r.getBoundingClientRect(); return Math.max(Math.abs(a.left - b.left), Math.abs(a.right - b.right), Math.abs(a.top + a.height / 2 - b.top - b.height / 2)); }); ok('the name lands exactly on the one in the header', gap < 1); await p.waitForFunction(() => !document.getElementById('intro')); ok('the header name shows again', await p.evaluate(() => getComputedStyle(document.querySelector('#bar .name')).visibility === 'visible'));
  } catch (e) { ok(e.message.split('\n')[0], false); }
  console.log(errs.length ? errs : 'no page errors'); await b.close(); srv.kill();
})();
