/* A page opens with what fits on the screen, the rest follows and nothing is lost. Run after build.sh. */
const { chromium, devices } = require('playwright'), { spawn } = require('child_process');
(async () => {
  const ok = (n, x) => console.log(x ? 'ok   ' : 'FAIL ', n), errs = [], srv = spawn('python3', ['-m', 'http.server', '8197', '-d', 'dist/preview'], { stdio: 'ignore' }); await new Promise(r => setTimeout(r, 900));
  const b = await chromium.launch();
  try {
    const c = await b.newContext({ ...devices['iPhone 13'], serviceWorkers: 'block' }), p = await c.newPage(); p.setDefaultTimeout(5000); p.on('pageerror', e => errs.push(e.message));
    await p.addInitScript(() => { Object.defineProperty(HTMLInputElement.prototype, 'switch', { value: true, configurable: true }); });
    await p.goto('http://localhost:8197/'); await p.waitForSelector('#s-next'); await p.waitForTimeout(300);
    const r = await p.evaluate(async () => {
      const d = 864e5, t = Date.now(), wait = n => new Promise(f => setTimeout(f, n)), cards = () => [...document.querySelectorAll('.shelf')].map(s => [...s.querySelectorAll('b')].map(b => b.textContent).join()).join('|'), out = {};
      for (let i = 0; i < 40; i++) S.items['tv9' + i] = { id: 'tv9' + i, kind: 'anime', title: 'Long row ' + i, list: 'watching', ids: {}, added: t, updated: t, fetched: t, seen: { '1x1': t - i * d }, eps: [1, 2, 3].map(n => ({ s: 1, n, name: 'E', at: new Date(t - 30 * d + n * d).toISOString() })) };
      render(); const whole = cards(); await wait(50); location.hash = 'next'; await wait(600); const rows = document.querySelectorAll('.urow').length;
      const first = new Promise(f => addEventListener('hashchange', () => f(document.querySelector('#s-next').children.length), { once: true })); location.hash = 'home'; out.first = await first; await wait(700); out.same = cards() === whole; out.all = document.querySelector('#s-next').children.length;
      out.felt = [...document.querySelectorAll('#s-next .stub')].every(x => x.querySelector('.hx')); out.once = !document.querySelector('.hx + .hx');
      location.hash = 'next'; await wait(5); render(); await wait(600); out.rows = rows > 30 && document.querySelectorAll('.urow').length === rows;
      out.tap = ['#nav a', '.stub', '#refresh, .tops a'].every(s => getComputedStyle(document.querySelector(s)).touchAction === 'manipulation'); return out;
    });
    ok('a long row starts with six cards', r.first === 6); ok('then every row is complete and in the same order', r.same && r.all === 30); ok('cards that came later can be felt too, once each', r.felt && r.once);
    ok('drawing a page again halfway neither loses nor doubles anything', r.rows); ok('taps do not wait for a second tap', r.tap); if (process.env.SHOW) console.log(r);
  } catch (e) { ok(e.message.split('\n').slice(0, 3).join(' '), false); }
  console.log(errs.length ? errs : 'no page errors'); await b.close(); srv.kill();
})();
