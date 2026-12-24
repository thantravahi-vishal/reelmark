/* The bottom bar, the round button, taps you can feel, Up Next and the Discover banner. Run after build.sh. */
const { chromium, devices } = require('playwright'), { spawn } = require('child_process');
(async () => {
  const ok = (n, x) => console.log(x ? 'ok   ' : 'FAIL ', n), errs = [], srv = spawn('python3', ['-m', 'http.server', '8183', '-d', 'dist/preview'], { stdio: 'ignore' }); await new Promise(r => setTimeout(r, 900));
  const b = await chromium.launch();
  try {
    for (const iphone of [true, false]) { // with and without the iPhone's switch control
      const c = await b.newContext({ reducedMotion: 'reduce', ...devices['iPhone 13'], serviceWorkers: 'block' }), p = await c.newPage(), say = iphone ? 'iPhone: ' : 'other: '; p.setDefaultTimeout(5000); p.on('pageerror', e => errs.push(e.message));
      if (iphone) await p.addInitScript(() => { Object.defineProperty(HTMLInputElement.prototype, 'switch', { value: true, configurable: true }); });
      await p.goto('http://localhost:8183/'); await p.waitForSelector('#s-next'); await p.waitForTimeout(150); const at = () => p.evaluate(() => location.hash), tick = sel => p.evaluate(s => document.querySelector(s + ' .hx input').checked, sel);
      await p.tap('#nav a[href="#next"]'); await p.waitForSelector('.urow'); ok(say + 'a tab opens its page and is the one lit', await at() === '#next' && await p.locator('#nav [aria-current]').innerText() === 'Up Next'); if (iphone) ok(say + 'the hidden switch flips once, which is the tick', await tick('#nav a[href="#next"]'));
      const seen = () => p.evaluate(() => Object.values(S.items).reduce((n, i) => n + Object.keys(i.seen || {}).length, 0)), n0 = await seen(), ep = await p.locator('.urow .stub').first().getAttribute('data-ep'); await p.waitForTimeout(100); await p.tap('.urow .stub >> nth=0'); await p.waitForTimeout(500); ok(say + 'the round tick marks one episode, ' + ep, await seen() === n0 + 1);
      await p.waitForTimeout(100); await p.tap('.tops a[href="#calendar"]'); await p.waitForSelector('.cal'); ok(say + 'Calendar is a tab of Up Next', await p.locator('#nav [aria-current]').innerText() === 'Up Next');
      await p.tap('#nav a[href="#discover"]'); await p.waitForSelector('.slide b'); await p.waitForTimeout(100); await p.tap('.kinds button[data-v=movie]'); await p.waitForTimeout(400); const heads = (await p.locator('#view h2').allInnerTexts()).join(); ok(say + 'the Movies filter leaves only movies', /Movies for you/.test(heads) && !/anime|Series for you|on TV/.test(heads) && !/Anime|TV ·/.test(await p.locator('#hero').innerText()));
      await p.tap('.kinds button >> nth=0'); await p.waitForSelector('.dots i >> nth=2', { state: 'attached' }); await p.waitForTimeout(300); await p.evaluate(() => { const s = document.querySelector('.slides'); s.scrollTo(s.firstChild.offsetWidth + 12, 0); }); await p.waitForTimeout(300); ok(say + 'the banner dots follow a swipe', await p.evaluate(() => [...document.querySelectorAll('.dots i')].findIndex(d => d.classList.contains('on'))) === 1);
      await p.evaluate(() => scrollTo(0, 900)); await p.waitForTimeout(450); ok(say + 'going down hides the bar, the round button points up', await p.evaluate(() => document.body.matches('.down.far') && getComputedStyle(document.querySelector('#nav')).opacity === '0'));
      await p.evaluate(() => scrollTo(0, 800)); await p.waitForTimeout(100); ok(say + 'going up brings it back', await p.evaluate(() => !document.body.matches('.down')));
      await p.tap('#top'); await p.waitForFunction(() => scrollY < 5); await p.waitForTimeout(100); await p.tap('#top'); await p.waitForTimeout(200); ok(say + 'the round button goes up, then opens the search with the cursor in it', await at() === '#search' && await p.evaluate(() => document.activeElement.id) === 'q');
      await p.fill('#q', 'lant'); await p.press('#q', 'Enter'); await p.waitForSelector('#results .pc'); ok(say + 'the search form works', /Lantern/.test(await p.locator('#results').innerText())); await c.close();
    }
  } catch (e) { ok(e.message.split('\n').slice(0, 3).join(' '), false); }
  console.log(errs.length ? errs : 'no page errors'); await b.close(); srv.kill();
})();
