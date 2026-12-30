/* The .scriptable file people download: no login in it, connected by a code. Run after build.sh. */
const test = require('node:test'), assert = require('node:assert/strict'), fs = require('fs'), house = require('./house.js'), core = require('../app/core.js');
const Fn = Object.getPrototypeOf(async () => { }).constructor;
test('the file holds no login, asks for a code once, and says when it needs a new one', async () => {
  const H = house(() => ({ data: [] })), A = H.h; A.setPerson('owner', { name: 'vik' }); const k = A.newToken('owner'); A.save('owner', core.newState()); await H.call(k, 'ping');
  const f = JSON.parse(fs.readFileSync('dist/app/Reelmark-Netflix.scriptable')); assert.equal(f.name, 'Reelmark Netflix'); assert.doesNotMatch(f.script, /__[A-Z]+__|[0-9a-f]{64}/); assert.match(f.script, /const ACCOUNT = \{"url": "https:[^"]+"\}/);
  const keys = {}, notes = []; let typed = [], asks = [];
  const Keychain = { contains: x => x in keys, get: x => keys[x], remove: x => { delete keys[x]; }, set: (x, v) => { keys[x] = v; } };
  class Req { constructor(u) { this.url = u; } async loadString() { const r = await (await H.raw(this.body, new URL(this.url).search)).text(); return r; } }
  class Alert { addAction() { } addCancelAction() { } addTextField() { } textFieldValue() { return this.v; } async presentAlert() { asks.push(this.title + ' ' + this.message); if (/Connect/.test(this.title)) { this.v = typed.shift(); return this.v === undefined ? -1 : 0; } return 0; } }
  class Notification { async schedule() { notes.push(this.title); } } class WebView { async loadURL() { throw new Error('offline'); } async present() { } }
  const run = config => { asks = []; notes.length = 0; return new Fn('args', 'WebView', 'Request', 'Notification', 'Keychain', 'Script', 'App', 'console', 'config', 'URLScheme', 'Alert', f.script)({ queryParameters: {}, plainTexts: [] }, WebView, Req, Notification, Keychain, { name: () => f.name, complete() { }, setWidget() { } }, { close() { } }, { log() { } }, config, { forRunningScript: () => 'x' }, Alert); };
  await run({}); assert.deepEqual(notes, ['Reelmark needs a code']); assert.equal(asks.length, 0);
  await run({ runsInApp: true }); assert.equal(asks.length, 1); assert.ok(!('reelmark login' in keys));
  const code = (await H.call(k, 'pairCode')).code; assert.match(code, /^[A-Z2-9]{4}-[A-Z2-9]{4}$/); typed = ['WRONG', code.toLowerCase().replace('-', ' ')]; await run({ runsInApp: true }); assert.match(asks[1], /wrong or too old/); assert.equal(keys['reelmark login'], k);
  await run({}); assert.ok(!asks.length && !notes.includes('Reelmark needs a code')); assert.match((await H.call(0, 'pair', { code })).error, /wrong or too old/); // a code works once
  assert.match((await H.call('x'.repeat(64), 'pairCode')).error, /no longer valid/); const late = (await H.call(k, 'pairCode')).code; H.t += 11 * 6e4; assert.match((await H.call(0, 'pair', { code: late })).error, /too old/); assert.match((await H.call(0, 'pair', {})).error, /wrong/);
});
