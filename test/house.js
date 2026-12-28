/* Runs the real server/worker.js in Node, with a stand-in for Cloudflare's storage, a clock the test can move, and the outside world played by `reply`. */
const { DatabaseSync } = require('node:sqlite'), fs = require('fs');
function house(reply) {
  const H = { t: Date.now(), alarm: null, warn: [], sent: [], out: 0 }, db = new DatabaseSync(':memory:');
  class Clock extends Date { constructor(...a) { a.length ? super(...a) : super(H.t); } static now() { return H.t; } }
  const storage = { sql: { exec: (q, ...a) => { const s = db.prepare(q); return /^SELECT/.test(q) ? { toArray: () => s.all(...a) } : (s.run(...a), { toArray: () => [] }); } }, transactionSync: f => { db.exec('SAVEPOINT s'); try { const r = f(); db.exec('RELEASE s'); return r; } catch (e) { db.exec('ROLLBACK TO s'); db.exec('RELEASE s'); throw e; } }, getAlarm: async () => H.alarm, setAlarm: async t => { H.alarm = +t; } };
  const net = async (u, o = {}) => { H.out++; u = String(u); if (/push\.apple/.test(u)) { H.sent.push({ u, o, t: H.t }); return new Response('', { status: H.refuse && o.body ? 400 : H.gone ? 410 : 201 }); } const r = await reply(u, o, H); return r instanceof Response ? r : r === null ? new Response('', { status: 404 }) : r === undefined ? new Response('', { status: 400 }) : new Response(JSON.stringify(r)); };
  const code = fs.readFileSync(__dirname + '/../server/worker.js', 'utf8').replace('export class House', 'class House').replace('export default', 'const worker =');
  const { House, worker } = new Function('Date', 'setTimeout', 'fetch', 'console', code + '\nreturn { House, worker };')(Clock, (f, ms) => { H.t += ms; setImmediate(f); }, net, { warn: m => H.warn.push(m) });
  H.h = new House({ storage }, { GOOGLE: 'https://script.google.com/x/exec' }); const env = { HOUSE: { idFromName: n => n, get: () => H.h } }, at = 'https://reelmark.test.workers.dev/';
  H.raw = (body, q) => worker.fetch(new Request(at + (q || ''), body === undefined ? {} : { method: 'POST', body: typeof body === 'string' ? body : JSON.stringify(body) }), env);
  H.call = async (k, d, o) => (await H.raw({ k, do: d, ...o })).json();
  // Lets time pass until `t`, ringing the alarm whenever it is due.
  H.until = async t => { for (let n = 0; H.alarm !== null && H.alarm <= t; n++) { if (n > 3000) throw new Error('the alarm never rests'); H.t = Math.max(H.t, H.alarm); H.alarm = null; H.out = 0; await H.h.alarm(); H.most = Math.max(H.most || 0, H.out); } H.t = Math.max(H.t, t); };
  return H;
}
module.exports = house;
