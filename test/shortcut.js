/* The shortcut's code on a slow page in a real browser. Run after build.sh. */
const { chromium, devices } = require('playwright'), fs = require('fs'), code = fs.readFileSync('dist/app/crunchyroll.js', 'utf8');
(async () => {
  const b = await chromium.launch(), c = await b.newContext({ reducedMotion: 'reduce', ...devices['iPhone 13'] }), p = await c.newPage(), ok = (n, x) => console.log(x ? 'ok   ' : 'FAIL ', n); p.setDefaultTimeout(15000);
  await c.route('**/*', async r => { const u = decodeURIComponent(r.request().url()); if (!/pathEval/.test(u)) return r.fulfill({ contentType: 'text/html', headers: { 'content-security-policy': "style-src 'none'" }, body: '<body>Netflix<script>x={"userInfo":{"data":{"userGuid":"G"}}}</script>' }); await new Promise(f => setTimeout(f, 1800)); const n = +/y",(\d+)/.exec(u)[1]; return r.fulfill({ contentType: 'application/json', body: JSON.stringify({ jsonGraph: { aui: { viewingActivity: { value: { viewedItems: n < 4 ? [{ title: 'Film ' + n, date: 1 }] : [] } } } } }) }); });
  await p.goto('https://www.netflix.com/settings/viewed'); const run = async () => { const t = Date.now(), x = await p.evaluate(s => new Promise(completion => { new Function('completion', s)(completion); }), code); return { x, ms: Date.now() - t }; };
  let r = await run(); ok('answers in time on a slow page', r.ms < 3200 && /Still reading/.test(r.x)); await p.waitForFunction(() => /Ready, 4 found/.test(document.getElementById('reelmark-note').textContent)); await p.screenshot({ path: '/tmp/shots/note.png' });
  r = await run(); ok('the next run hands it over at once', r.ms < 500 && JSON.parse(r.x).items.length === 4 && await p.evaluate(() => localStorage.length) === 0); await b.close();
})().catch(e => { console.log('FAIL ', e.message); process.exit(1); });
