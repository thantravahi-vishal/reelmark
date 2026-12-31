/* ============================================================
   REELMARK SERVER, for one free Cloudflare account.
   One Worker answers the web address. Everything is kept in one Durable Object ("House"): accounts, libraries, notifications.
   build.sh puts the logic shared with the app above this file and writes server/worker.js, which Cloudflare deploys.

   It took over from a Google script. The first time someone opens the app or logs in, this server asks the Google script whether
   the login is right and copies that person's library. After that both are kept in step until the owner switches Google off.
   ============================================================ */
const VERSION = 15, MAX_PEOPLE = 11, OWNER = 'owner', MIN = 6e4, HOUR = 36e5;
const GONE = 'This helper link is no longer valid.'; // the app logs a device out when it reads "no longer valid"
const LATER = 'Google did not answer just now, so nothing was changed. Try again in a few minutes.';
const WAIT_MAX = 400, WAIT_WARN = 300;
const ASKS = 30, ASKS_MAX = 42; // the free plan allows 50 outside requests in one run; the rest is left for sending notifications

/* ---------- small tools ---------- */
const enc = new TextEncoder(), utf8 = s => enc.encode(s);
const b64u = b => { let s = ''; for (const x of new Uint8Array(b)) s += String.fromCharCode(x); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
const unb64u = s => Uint8Array.from(atob(String(s).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const join8 = (...l) => { const o = new Uint8Array(l.reduce((n, x) => n + x.length, 0)); let at = 0; for (const x of l) { o.set(x, at); at += x.length; } return o; };
const hex = n => Array.from(crypto.getRandomValues(new Uint8Array(n)), x => x.toString(16).padStart(2, '0')).join('');
const sha = async s => b64u(await crypto.subtle.digest('SHA-256', utf8(s)));
const nap = ms => new Promise(r => setTimeout(r, ms));
const HEAD = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer' };
const text = (t, type) => new Response(t, { headers: { ...HEAD, 'Content-Type': (type || 'text/plain') + '; charset=utf-8' } });
const json = o => text(JSON.stringify(o), 'application/json');
const page = (title, body) => text('<!doctype html><meta name="viewport" content="width=device-width,initial-scale=1"><title>Reelmark server</title><body style="font:17px/1.5 system-ui;max-width:560px;margin:40px auto;padding:0 20px"><h2>' + lib.xml(title) + '</h2><p>' + body + '</p></body>', 'text/html');

/* ---------- notifications: Web Push (RFC 8291 and 8292) ---------- */
const hkdf = async (salt, key, info, n) => new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, await crypto.subtle.importKey('raw', key, 'HKDF', false, ['deriveBits']), n * 8));
async function sealed(sub, note) {
  const ua = unb64u(sub.keys.p256dh), EC = { name: 'ECDH', namedCurve: 'P-256' }, theirs = await crypto.subtle.importKey('raw', ua, EC, false, []);
  const mine = await crypto.subtle.generateKey(EC, true, ['deriveBits']), pub = new Uint8Array(await crypto.subtle.exportKey('raw', mine.publicKey));
  const secret = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: theirs }, mine.privateKey, 256)), salt = crypto.getRandomValues(new Uint8Array(16));
  const ikm = await hkdf(unb64u(sub.keys.auth), secret, join8(utf8('WebPush: info\0'), ua, pub), 32);
  const key = await hkdf(salt, ikm, utf8('Content-Encoding: aes128gcm\0'), 16), iv = await hkdf(salt, ikm, utf8('Content-Encoding: nonce\0'), 12);
  const body = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, await crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt']), join8(utf8(note), new Uint8Array([2]))));
  return join8(salt, new Uint8Array([0, 0, 16, 0, 65]), pub, body);
}
/* Several notes at once go as one message, because Apple keeps only one waiting for a phone that is offline. What does not fit, the phone asks for. */
function bundle(list) {
  const one = { ...list[0] }, also = list.slice(1); if (also.length) one.also = also;
  while (one.also && one.also.length && utf8(JSON.stringify(one)).length > 3000) { one.also = one.also.slice(0, -1); one.more = true; } return one;
}

export class House {
  constructor(ctx, env) {
    this.ctx = ctx; this.sql = ctx.storage.sql; this.google = env.GOOGLE || ''; this.asked = {}; this.pages = new Map(); this.asks = 0;
    this.sql.exec('CREATE TABLE IF NOT EXISTS kv (k TEXT PRIMARY KEY, v TEXT) WITHOUT ROWID');
    this.sql.exec('CREATE TABLE IF NOT EXISTS doc (k TEXT, n INTEGER, v TEXT, PRIMARY KEY (k, n)) WITHOUT ROWID');
  }

  /* ---------- storage: small values in kv, whole libraries in doc, cut into pieces ---------- */
  get(k, or) { const r = this.sql.exec('SELECT v FROM kv WHERE k = ?', k).toArray()[0]; return r ? JSON.parse(r.v) : or === undefined ? null : or; }
  set(k, v) { if (v === null || v === undefined) this.sql.exec('DELETE FROM kv WHERE k = ?', k); else this.sql.exec('INSERT INTO kv VALUES (?, ?) ON CONFLICT (k) DO UPDATE SET v = excluded.v', k, JSON.stringify(v)); }
  doc(k) { const l = this.sql.exec('SELECT v FROM doc WHERE k = ? ORDER BY n', k).toArray(); return l.length ? JSON.parse(l.map(x => x.v).join('')) : null; }
  setDoc(k, o) { const t = JSON.stringify(o); this.ctx.storage.transactionSync(() => { this.sql.exec('DELETE FROM doc WHERE k = ?', k); for (let n = 0; n * 5e5 < t.length; n++) this.sql.exec('INSERT INTO doc VALUES (?, ?, ?)', k, n, t.slice(n * 5e5, (n + 1) * 5e5)); }); }
  // Everything of one person starts with their id.
  my(id) { return { get: (k, or) => this.get(id + ':' + k, or), set: (k, v) => this.set(id + ':' + k, v) }; }
  library(id) { return this.doc(id + ':library'); }
  save(id, s) { const r = this.my(id).get('rev', 0) + 1; this.setDoc(id + ':library', s); this.my(id).set('rev', r); this.setNext(id, s); return r; }

  /* ---------- people ---------- */
  people() { return this.get('people', []); }
  person(id) { return this.people().find(p => p.id === id); }
  setPerson(id, o) { const l = this.people(); let p = l.find(x => x.id === id); if (!p) l.push(p = { id }); Object.assign(p, o); this.set('people', l); return p; }
  newToken(id) { const t = hex(32); this.my(id).set('token', t); return t; }
  who(k) { return typeof k === 'string' && k.length >= 32 ? (this.people().find(p => this.my(p.id).get('token') === k) || {}).id : undefined; }
  about(id) { const p = this.person(id) || {}; return { v: VERSION, name: p.name || '', owner: id === OWNER, email: '', cloud: true, google: !!this.my(id).get('google'), tracked: !!this.my(id).get('direct'), links: !!this.get('links key') }; }
  tmdb(id) { return this.my(id).get('tmdb') || this.my(OWNER).get('tmdb') || ''; }
  zone(id) { setZone(this.my(id).get('tz') || this.my(OWNER).get('tz') || 'Asia/Kolkata'); } // call before anything that works with days or hours
  async opened(id) { const m = this.my(id); return { token: m.get('token') || this.newToken(id), me: this.about(id), cfg: { tmdb: this.tmdb(id), country: m.get('country') || '' }, pushKey: (await this.keys()).pub }; }
  start(id) { const now = Date.now(), m = this.my(id); if (!m.get('since')) { m.set('since', now); m.set('toldUntil', now); m.set('nextSweep', now + 5 * MIN); } }

  cleanLogin(b, id) {
    const name = String(b.name || '').trim().toLowerCase(); if (!/^[a-z0-9][a-z0-9._-]{2,19}$/.test(name)) throw new Error('Choose a username of 3 to 20 letters or numbers.');
    if (!/^[\w-]{43}$/.test(b.pass || '')) throw new Error('That password could not be used.');
    if (this.people().some(p => p.id !== id && (p.name === name || p.gname === name))) throw new Error('That username is taken. Choose another one.'); return name;
  }
  // The app stretches the password before sending it, so this server never sees the password itself.
  async setPass(id, name, pass) { const salt = hex(16), check = await sha(salt + ':' + pass); this.setPerson(id, { name, salt, check }); this.set('fail ' + name, null); }
  async login(b) {
    const no = 'That username and password do not match. After 5 wrong tries, wait 15 minutes.', name = String(b.name || '').trim().toLowerCase(), pass = String(b.pass || ''), now = Date.now();
    if (!/^[a-z0-9][a-z0-9._-]{2,19}$/.test(name) || !/^[\w-]{43}$/.test(pass)) throw new Error(no);
    const f = this.get('fail ' + name) || { n: 0, t: 0 }; if (now - f.t > 15 * MIN) f.n = 0; if (f.n >= 5) throw new Error(no);
    // Counted before the check, so many tries at the same moment cannot slip past the limit.
    const p = this.people().find(p => p.name === name), here = p && p.check; if (here) this.set('fail ' + name, { n: f.n + 1, t: now });
    if (here) { if (await sha(p.salt + ':' + pass) !== p.check) throw new Error(no); this.set('fail ' + name, null); return this.opened(p.id); }
    // Not known here yet: the Google script may know them. It has the same limit on wrong tries.
    if (!this.google || !p && this.people().some(p => p.gname === name) || this.get('removed', []).includes(name)) throw new Error(no);
    const r = await this.askGoogle({ do: 'login', name, pass }); if (r.error || !r.token || !r.me) throw new Error(r.error || no);
    const id = await this.adopt(r.token); if (!(this.person(id) || {}).check) await this.setPass(id, name, pass); return this.opened(id);
  }
  async join(b) {
    const l = this.get('invites', []).filter(x => x.until > Date.now()), v = l.find(x => x.code === b.code); if (!v) throw new Error('This invite was already used or is too old. Ask for a new one.');
    if (v.id && !this.person(v.id)) throw new Error('This account was removed.'); if (!v.id && this.people().length >= MAX_PEOPLE) throw new Error('This library is full.');
    const id = v.id || 'p' + hex(4), name = this.cleanLogin(b, id); this.set('invites', l.filter(x => x !== v)); this.setPerson(id, { name });
    this.newToken(id); if (v.id) this.setPerson(id, { from: '' }); this.start(id); await this.setPass(id, name, b.pass); return this.opened(id);
  }
  /* A short code that connects the Scriptable file to an account: typed once, good for 10 minutes. 32^8 possibilities, so it cannot be guessed in that time. */
  pairCode(id) {
    const code = Array.from(crypto.getRandomValues(new Uint8Array(8)), x => 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[x % 32]).join(''), now = Date.now();
    this.set('pairs', [...this.get('pairs', []).filter(x => x.until > now && x.id !== id), { code, id, until: now + 10 * MIN }]); return { code: code.slice(0, 4) + '-' + code.slice(4) };
  }
  pair(b) {
    const code = String(b.code || '').toUpperCase().replace(/[^A-Z0-9]/g, ''), l = this.get('pairs', []).filter(x => x.until > Date.now()), v = l.find(x => x.code === code);
    if (!v || !this.person(v.id)) throw new Error('That code is wrong or too old. Get a new one in Reelmark.'); this.set('pairs', l.filter(x => x !== v)); return { token: this.my(v.id).get('token') || this.newToken(v.id) };
  }
  ownerOnly(id) { if (id !== OWNER) throw new Error('Only the owner can do this.'); }
  async listPeople(id) {
    this.ownerOnly(id); const here = this.people(), out = here.filter(p => p.id !== OWNER).map(p => ({ id: p.id, name: p.name })), k = this.my(OWNER).get('google');
    if (k) try { const r = await this.askGoogle({ do: 'listPeople', k }), gone = this.get('removed', []); for (const p of r.people || []) if (p.name && !gone.includes(p.name) && !here.some(x => x.gname === p.name)) out.push({ id: '', name: p.name }); } catch (e) { }
    return { people: out, max: MAX_PEOPLE };
  }

  /* ---------- the Google script: taking over from it, and keeping it in step ---------- */
  async askGoogle(b) {
    if (!this.google) throw new Error('There is no Google script to copy from.'); let t;
    try { const r = await fetch(this.google, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify(b), signal: AbortSignal.timeout(60000) }); t = await r.text(); } catch (e) { throw new Error('The Google script did not answer. Try again in a minute.'); }
    try { return JSON.parse(t); } catch (e) { throw new Error('The Google script gave an answer that could not be read. Try again in a minute.'); }
  }
  /* Like one more device of this person: reads what Google has, joins it with s, and saves the result there. */
  async meetGoogle(k, mine) {
    for (let n = 0; n < 4; n++) {
      const r = await this.askGoogle({ do: 'pull', k }); if (r.error) throw new Error(r.error);
      const s = mine(r.state), w = await this.askGoogle({ do: 'push', k, rev: r.rev, state: s, cfg: {} }); if (w.error) throw new Error(w.error); if (w.conflict) continue;
      return { me: w.me, inbox: w.inbox || [], beats: r.beats || {}, notes: (r.missed && r.missed.notes) || [], state: s };
    }
    throw new Error('Another device was saving at the same time. Try again.');
  }
  async adopt(k) {
    if (typeof k !== 'string' || k.length < 32 || k.length > 200) throw new Error(GONE);
    const from = await sha(k), had = this.people().find(p => p.from === from); if (had) return had.id;
    if (this.get('googleOff')) throw new Error(GONE);
    const r = await this.meetGoogle(k, s => s || lib.newState()), g = r.me; if (!g) throw new Error('The Google script is too old to copy from. Update it once more first.');
    // From here on nothing waits, so two devices that arrive together become one person.
    const l = this.people(), known = l.find(p => g.owner ? p.id === OWNER : g.name && p.gname === g.name); if (!g.owner && !g.name) throw new Error('Create your login first.');
    if (known && known.from === '' || !g.owner && this.get('removed', []).includes(g.name)) throw new Error(GONE);
    if (!known && l.length >= MAX_PEOPLE) throw new Error('This library is full.');
    const id = known ? known.id : g.owner ? OWNER : 'p' + hex(4), m = this.my(id), old = this.library(id);
    this.setPerson(id, known ? { from } : { from, name: g.name || '', gname: g.name || '' }); m.set('google', k); if (!m.get('token')) this.newToken(id); this.start(id);
    m.set('beats', { ...r.beats, ...m.get('beats', {}) }); this.zone(id); this.save(id, old ? lib.mergeStates(old, r.state) : r.state); m.set('googleNotes', Date.now()); this.collect(id, r.inbox); m.set('nextGoogle', Date.now() + 30 * MIN); return id;
  }
  // Viewings that wait on the Google side come here.
  collect(id, inbox) {
    const m = this.my(id), wait = m.get('inbox', []), have = new Set(wait.map(x => x.ts + '|' + x.title)); let s = null, n = 0;
    for (const q of inbox) { if (have.has(q.ts + '|' + q.title)) continue; s = s || this.library(id); if (lib.applyScrobble(s, q, q.ts)) n++; else wait.push(q); }
    m.set('inbox', wait.slice(-WAIT_MAX)); if (n) this.save(id, s);
  }
  async bridge(id) {
    const m = this.my(id), k = m.get('google'); m.set('nextGoogle', Date.now() + 30 * MIN); if (!k) return;
    try {
      const r = await this.meetGoogle(k, s => { this.zone(id); const mine = this.library(id) || lib.newState(); return s ? lib.mergeStates(mine, s) : mine; });
      this.zone(id); const mine = this.library(id) || lib.newState(), both = lib.mergeStates(mine, r.state); if (JSON.stringify(both) !== JSON.stringify(mine)) this.save(id, both);
      this.collect(id, r.inbox); if (r.inbox.length) await this.askGoogle({ do: 'clearInbox', k, ts: r.inbox.map(x => x.ts) });
      const b = m.get('beats', {}); for (const n in r.beats) if (!b[n] || (r.beats[n].at || 0) > (b[n].at || 0)) b[n] = r.beats[n]; m.set('beats', b); m.set('googleBad', null);
      // A new season that Google found first was told to nobody, because the phones listen to this server now.
      const last = m.get('googleNotes', 0), mineNotes = this.notes(id), news = r.notes.filter(n => n.t > last && /^(Added to Plan to watch|New season announced|\d+ new seasons and sequels)$/.test(n.title) && !mineNotes.some(x => x.title === n.title && x.body === n.body));
      if (r.notes.length) m.set('googleNotes', Math.max(last, ...r.notes.map(n => n.t))); if (news.length) await this.notify(id, news);
    } catch (e) {
      const bad = m.get('googleBad', 0) + 1; m.set('googleBad', bad); m.set('nextGoogle', Date.now() + Math.min(12, bad) * HOUR);
      if (/no longer valid/.test(e.message)) { m.set('google', null); m.set('googleBad', null); } // that login was renewed or the script reset: nothing left to follow
      console.warn('Google: ' + e.message);
    }
  }
  async leaveGoogle(id) { // one last look, then this server stands alone
    this.ownerOnly(id); const k = this.my(OWNER).get('google'), gone = this.get('removed', []);
    if (k) { // nobody's library may be only there
      const r = await this.askGoogle({ do: 'listPeople', k }).catch(e => ({ error: e.message })); if (r.error && !/no longer valid/.test(r.error)) throw new Error(LATER);
      const left = (r.people || []).map(p => p.name).filter(n => n && !gone.includes(n) && !this.people().some(p => p.gname === n)); if (left.length) throw new Error('Wait until ' + left.join(' and ') + ' opened Reelmark once. Their library is still only on Google.');
    }
    for (const p of this.people()) if (this.my(p.id).get('google')) await this.bridge(p.id);
    if (this.people().some(p => this.my(p.id).get('googleBad'))) throw new Error(LATER);
    this.set('googleOff', true); for (const p of this.people()) this.my(p.id).set('google', null); return { me: this.about(id) };
  }

  /* ---------- what the app asks for ---------- */
  actions() {
    return {
      ping: () => ({ ok: true }), pairCode: id => this.pairCode(id), linkKey: (id, b) => this.linkKey(id, b), links: (id, b) => this.links(b),
      pull: id => ({ rev: this.my(id).get('rev', 0), state: this.library(id), beats: this.my(id).get('beats', {}), missed: this.missed(id) }),
      push: async (id, b) => {
        const m = this.my(id), pub = (await this.keys()).pub; if (b.rev !== m.get('rev', 0)) return { conflict: true, rev: m.get('rev', 0), state: this.library(id) };
        if (!b.state || b.state.v !== 1 || !b.state.items) throw new Error('That library could not be read.');
        const c = b.cfg || {}; for (const k of ['tmdb', 'country', 'site', 'tz']) if (typeof c[k] === 'string' && c[k].length < 400 && c[k] !== m.get(k, '') && (k !== 'tz' || goodZone(c[k]))) m.set(k, c[k]);
        this.zone(id); return { rev: this.save(id, b.state), inbox: m.get('inbox', []), pushKey: pub, me: this.about(id) };
      },
      missed: id => this.missed(id), note: id => this.my(id).get('note', {}),
      clearInbox: (id, b) => { const m = this.my(id), ts = Array.isArray(b.ts) ? b.ts : []; m.set('inbox', m.get('inbox', []).filter(x => !ts.includes(x.ts))); return { ok: true }; },
      pushSave: (id, b) => {
        const s = b.sub || {}, k = s.keys || {}; if (!/^https:\/\/([\w-]+\.)*(push\.apple\.com|googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)\//.test(s.endpoint || '') || !k.p256dh || !k.auth) throw new Error('This browser gave an address for notifications that is not known.');
        const m = this.my(id); m.set('subs', [...m.get('subs', []).filter(x => x.endpoint !== s.endpoint), { endpoint: s.endpoint, keys: { p256dh: String(k.p256dh), auth: String(k.auth) } }].slice(-4)); return { ok: true };
      },
      pushDrop: (id, b) => { const m = this.my(id); m.set('subs', m.get('subs', []).filter(x => x.endpoint !== b.endpoint)); return { ok: true }; },
      pushTest: async id => { const r = await this.notify(id, { id: '', title: 'Notifications are on', body: 'Reelmark will tell you here when something on your lists is out.' }); if (!r.ok) throw new Error('The test was not delivered. ' + (r.why || 'Turn notifications off and on again.')); return { ok: true, why: r.why }; },
      account: async (id, b) => { await this.setPass(id, this.cleanLogin(b, id), b.pass); return { me: this.about(id) }; },
      setEmail: id => ({ me: this.about(id) }), // this server cannot send email
      logoutOthers: id => { this.setPerson(id, { from: '' }); return { token: this.newToken(id) }; },
      listPeople: id => this.listPeople(id),
      invite: (id, b) => {
        this.ownerOnly(id); if (b.id ? !this.person(b.id) : this.people().length >= MAX_PEOPLE) throw new Error(b.id ? 'This account was removed.' : 'You can have up to ' + (MAX_PEOPLE - 1) + ' other people.');
        const code = hex(16); this.set('invites', [...this.get('invites', []).filter(x => x.until > Date.now() && (!b.id || x.id !== b.id)).slice(-9), { code, id: b.id || '', until: Date.now() + 7 * lib.DAY }]); return { code };
      },
      removePerson: (id, b) => {
        this.ownerOnly(id); const p = this.person(b.id); if (!p || p.id === OWNER) throw new Error('This account was already removed.');
        this.ctx.storage.transactionSync(() => {
          for (const t of ['kv', 'doc']) this.sql.exec('DELETE FROM ' + t + ' WHERE substr(k, 1, ?) = ?', p.id.length + 1, p.id + ':'); this.set('fail ' + p.name, null);
          this.set('people', this.people().filter(x => x.id !== p.id)); this.set('invites', this.get('invites', []).filter(x => x.id !== p.id)); this.set('shares', this.get('shares', []).filter(x => x.who !== p.id)); if (p.gname) this.set('removed', [...this.get('removed', []), p.gname]);
        });
        this.pages.clear(); return this.listPeople(id);
      },
      share: async (id, b) => {
        const list = String(b.list || '').slice(0, 60), s = this.library(id); if (!s || !lib.sharedList(s, list)) throw new Error('This list is not in your account yet. Tap Sync now in Setup, then share it again.');
        const mine = x => x.who === id && x.list === list, had = this.get('shares', []).find(mine); if (had) return { id: had.id };
        // Links given out while Google kept the lists stay the same.
        let code = '', k = this.my(id).get('google'); if (k) try { code = (await this.askGoogle({ do: 'share', k, list })).id || ''; } catch (e) { }
        const l = this.get('shares', []), now = l.find(mine); if (now) return { id: now.id }; if (l.filter(x => x.who === id).length >= 60) throw new Error('You have 60 shared lists. Stop sharing one first.');
        if (!/^[0-9a-f]{20}$/.test(code) || l.some(x => x.id === code)) code = hex(10); this.set('shares', [...l, { id: code, who: id, list }]); return { id: code };
      },
      unshare: async (id, b) => {
        for (const x of this.get('shares', [])) if (x.who === id && x.list === b.list) this.pages.delete(x.id); this.set('shares', this.get('shares', []).filter(x => x.who !== id || x.list !== b.list));
        const k = this.my(id).get('google'); if (k) { const r = await this.askGoogle({ do: 'unshare', k, list: b.list }); if (r.error) throw new Error(r.error); } this.pages.clear(); return { ok: true };
      },
      widget: (id, b) => this.widget(id, b),
      shelf: (id, b) => /^[A-Z]{2}$/.test(b.c || '') ? this.get('shelf ' + b.c, { at: 0, titles: [] }) : { at: 0, titles: [] },
      forgetBeat: (id, b) => { const m = this.my(id), l = m.get('beats', {}); delete l[b.name]; m.set('beats', l); return { beats: l }; },
      dailies: id => ({ days: Object.entries(this.my(id).get('copies', {})).map(([slot, x]) => ({ slot, day: x.day, n: x.n })).sort((a, b) => (a.day < b.day ? 1 : -1)) }),
      daily: (id, b) => { const s = this.doc(id + ':copy' + String(b.slot)); if (!s) throw new Error('That copy is no longer there.'); return { state: s }; },
      together: (id, b) => this.together(id, b), leaveGoogle: id => this.leaveGoogle(id),
      malLogin: (id, b) => this.malLogin(id, b), malList: id => this.malList(id), malUpdate: (id, b) => this.malUpdate(id, b),
    };
  }
  async shared(b) { // anyone may ask this, without logging in
    const gone = 'This list is no longer shared.', code = String(b.id || ''); if (!/^[0-9a-f]{20}$/.test(code)) throw new Error(gone);
    const old = this.pages.get(code); if (old && old.until > Date.now()) return old.l; let l; const x = this.get('shares', []).find(x => x.id === code);
    if (x) { const s = this.library(x.who); l = s && lib.sharedList(s, x.list); }
    else if (this.my(OWNER).get('google')) { const r = await this.askGoogle({ do: 'shared', id: code }); if (r.error) throw new Error(r.error); l = r; } // shared before the move
    if (!l) throw new Error(gone); if (this.pages.size > 50) this.pages.clear(); this.pages.set(code, { l, until: Date.now() + 2 * MIN }); return l;
  }

  /* ---------- the web address ---------- */
  async fetch(req) {
    const u = new URL(req.url), q = Object.fromEntries(u.searchParams); if (this.get('home') !== u.origin + '/') this.set('home', u.origin + '/');
    try { return await (req.method === 'POST' ? this.post(req, q) : this.read(q)); }
    catch (e) { return json({ error: String(e.message || e) }); } finally { await this.arm(); }
  }
  async read(q) {
    if (q.state && (q.code || q.error)) return this.malReturn(q);
    if (!q.k) return page('Your Reelmark server is running', 'You can close this page and open Reelmark. Version ' + VERSION + '.');
    const id = this.who(q.k); if (!id) return json({ error: GONE }); this.zone(id);
    if (q.f === 'scrobble') return json(await this.scrobble(id, q)); if (q.f === 'say') return text(this.say(id, q.q));
    const s = this.library(id) || lib.newState(), now = Date.now();
    if (q.f === 'ical') return text(lib.makeICS(s, now), 'text/calendar'); if (q.f === 'rss') return text(lib.makeRSS(s, now), 'application/rss+xml'); if (q.f === 'csv') return text(lib.makeHistoryCSV(s), 'text/csv');
    if (q.f === 'json') return json({ items: Object.values(s.items).filter(i => i.list && (!q.list || i.list === q.list) && (!q.kind || i.kind === q.kind)).map(i => { const p = lib.progress(i, now); return { id: i.id, title: i.title, kind: i.kind, year: i.year, list: i.list, rating: i.rating || null, favourite: !!i.fav, watched: p.seen, aired: p.aired, ids: i.ids, watchedAt: i.seen }; }) });
    return page('Your Reelmark server is running', 'This link works.');
  }
  async post(req, q) {
    let t = await req.text();
    if (q.f === 'scrobble') {
      const id = this.who(q.k); if (!id) return json({ error: GONE }); this.zone(id);
      if (/name="payload"/.test(t)) t = t.split('name="payload"')[1].replace(/^[\s\S]*?\r?\n\r?\n/, '').split(/\r?\n--/)[0]; // Plex sends a form with a "payload" part
      else if (/^payload=/.test(t)) t = new URLSearchParams(t).get('payload'); return json(await this.scrobble(id, JSON.parse(t)));
    }
    const b = JSON.parse(t); if (b.do === 'login') return json(await this.login(b)); if (b.do === 'join') return json(await this.join(b)); if (b.do === 'shared') return json(await this.shared(b)); if (b.do === 'pair') return json(this.pair(b)); if (b.do === 'adopt') return json(await this.opened(await this.adopt(b.k)));
    const id = this.who(b.k); if (!id) return json({ error: GONE }); this.zone(id); const l = this.actions(); return json(Object.hasOwn(l, b.do) ? await l[b.do](id, b) : { error: 'Unknown request.' });
  }

  /* ---------- viewings that players and the iPhone script report ---------- */
  async scrobble(id, b) {
    if (b.shelf) return this.stock(b.shelf); if (b.beat) return this.beat(id, b.beat); if (b.items) return { items: await this.report(id, b.items.slice(0, 40)) };
    const q = lib.readScrobble(b); if (!q) return { ignored: true }; return (await this.report(id, [b]))[0] === 'waiting' ? { ok: true, waiting: q.title } : { ok: true, marked: q.title };
  }
  /* Marks what was waiting for an episode that is listed now. */
  settle(id, s) { const m = this.my(id), l = m.get('inbox', []), rest = l.filter(q => !lib.applyScrobble(s, q, q.ts)); if (rest.length < l.length) m.set('inbox', rest); return l.length - rest.length; }
  /* Says for each viewing: marked, known (marked before), waiting (the app looks it up next time it opens) or none. */
  async report(id, list) {
    const DAY = lib.DAY, s = this.library(id) || lib.newState(), now = Date.now(); let changed = this.settle(id, s) > 0; const wait = this.my(id).get('inbox', []), had = wait.length;
    if (had + list.length > WAIT_MAX) { if (changed) this.save(id, s); throw new Error('Too much is waiting to be added. Open Reelmark once, then run this again. Nothing is lost.'); }
    const out = list.map(b => {
      const q = lib.readScrobble(b); if (!q) return 'none';
      const at = +b.at > now - 400 * DAY && +b.at < now ? +b.at : now, it = lib.findItem(s, q), old = it && JSON.stringify([it.seen, it.rewatches]), via = it && JSON.stringify(it.via);
      if (it && lib.applyScrobble(s, q, at)) { if (JSON.stringify([it.seen, it.rewatches]) === old) { if (JSON.stringify(it.via) !== via) changed = true; return 'known'; } changed = true; return 'marked'; }
      if (it && (at < now - 14 * DAY || lib.isMovie(it)) && b.service) return 'none'; // too long ago to be an episode that is not listed yet
      q.ts = at; while (wait.some(x => x.ts === q.ts)) q.ts++; wait.push(q); return 'waiting';
    });
    if (changed) this.save(id, s); if (wait.length !== had) this.my(id).set('inbox', wait);
    if (had < WAIT_WARN && wait.length >= WAIT_WARN) await this.notify(id, { id: '', title: wait.length + ' viewings are waiting', body: 'Open Reelmark so it can add them.' });
    return out;
  }
  // Crunchyroll's catalogue as the iPhone script saw it from its own country: the names only, the same for everybody here.
  stock(x) {
    const titles = [...new Set((Array.isArray(x.titles) ? x.titles : []).slice(0, 8000).map(t => lib.plainTitle(String(t).slice(0, 200))).filter(Boolean))]; if (!/^[A-Z]{2}$/.test(x.country || '') || titles.length < 50) return { error: 'That catalogue was not complete.' };
    this.set('shelf ' + x.country, { at: Date.now(), titles }); return { ok: true, n: titles.length };
  }
  /* Direct links into the streaming services, from Movie of the Night (TMDB passes on none). Its free plan answers 1,000 questions a month and then stops,
     so an answer is kept for two weeks and shared by everyone here, and after a refusal nothing is asked for some hours. */
  async askLinks(path, k) {
    let r; try { r = await fetch('https://api.movieofthenight.com/v4/' + path, { headers: { 'X-API-Key': k, 'User-Agent': 'Reelmark' }, signal: AbortSignal.timeout(8000) }); } catch (e) { throw Object.assign(new Error('Movie of the Night could not be reached.'), { status: 0 }); }
    if (r.status === 404) return null; if (!r.ok) throw Object.assign(new Error('Movie of the Night answered with error ' + r.status + '.'), { status: r.status }); return r.json();
  }
  async linkKey(id, b) {
    this.ownerOnly(id); const k = String(b.key || '').trim(); if (k && !/^[\w.-]{16,200}$/.test(k)) throw new Error('That does not look like a key.');
    if (k) try { await this.askLinks('countries/in', k); } catch (e) { throw e.status === 401 || e.status === 403 ? new Error('Movie of the Night did not accept this key.') : e; }
    this.set('links key', k || null); this.set('links pause', null); return { me: this.about(id) };
  }
  async links(b) {
    const k = this.get('links key'), c = String(b.c || ''), what = (b.movie ? 'movie/' : 'tv/') + (+b.id || 0); if (!k || !+b.id || !/^[A-Z]{2}$/.test(c)) return { list: [] };
    const at = 'link ' + what + ' ' + c, old = this.get(at), now = Date.now(); if (old && old.at > now - 14 * lib.DAY || this.get('links pause', 0) > now) return { list: old ? old.list : [] };
    try {
      const r = await this.askLinks('shows/' + what + '?country=' + c.toLowerCase() + '&series_granularity=show', k), best = { subscription: 0, free: 1, addon: 2, rent: 3, buy: 4 }, list = [];
      ((r && r.streamingOptions && r.streamingOptions[c.toLowerCase()]) || []).filter(o => o.service && o.type in best && /^https:\/\/[^\s"<>]+$/.test(o.link || '')).sort((a, z) => best[a.type] - best[z.type]).forEach(o => { const name = String(o.type === 'addon' && o.addon ? o.addon.name : o.service.name).slice(0, 60); if (!list.some(x => x.name === name)) list.push({ name, on: String(o.service.name).slice(0, 60), type: o.type, url: o.link.slice(0, 600) }); });
      this.set(at, { at: now, list: list.slice(0, 20) }); return { list };
    } catch (e) { this.set('links pause', now + (e.status ? 6 * HOUR : 5 * MIN)); return { list: old ? old.list : [] }; }
  }
  // The iPhone script says how each service went, every time.
  beat(id, l) {
    const m = this.my(id), b = m.get('beats', {}), now = Date.now();
    (Array.isArray(l) ? l : []).slice(0, 5).forEach(x => { if (!/^(Crunchyroll|Netflix|Prime)$/.test(x.name)) return; const o = b[x.name] || { ok: 0 }; o.at = now; if (x.ok) { o.ok = now; o.why = ''; delete o.told; } else { if (!o.ok && !o.since) o.since = now; o.why = String(x.why || '').slice(0, 200); } b[x.name] = o; });
    m.set('beats', b); m.set('direct', now); return { ok: true }; // the script talks to this server, not to Google
  }

  /* ---------- the widget, Siri and watching together ---------- */
  widgetList(id, s) { const now = Date.now(), last = this.my(id).get('did'); return { rows: lib.nextRows(s, now, 8), undo: last && now - last.at < 6e5 ? last.say : '', site: this.my(id).get('site') || '' }; }
  remember(id, did, say) { did.keys = did.keys.slice(-600); this.my(id).set('did', { at: Date.now(), did, say }); }
  undo(id, s) { const l = this.my(id).get('did'); if (!l || Date.now() - l.at > HOUR) return ['There is nothing to undo.', false]; const it = lib.unmarkAll(s, l.did, Date.now()); this.my(id).set('did', null); return [it ? 'Undone. ' + it.title + ' is back to how it was.' : 'That title is no longer in your library.', true]; }
  widget(id, b) {
    const s = this.library(id) || lib.newState(), m = /^mark\|([\w-]+)\|(\d+x\d+|m)$/.exec(b.tap || ''), it = m && Object.hasOwn(s.items, m[1]) && s.items[m[1]];
    if (it && !(m[2] in lib.currentSeen(it))) { this.remember(id, lib.markThrough(it, m[2], Date.now()), it.title); this.save(id, s); }
    if (b.tap === 'undo' && this.undo(id, s)[1]) this.save(id, s); return this.widgetList(id, s);
  }
  say(id, t) {
    const s = this.library(id); if (!s) return 'Your library is empty.'; const r = lib.answer(s, t, Date.now());
    if (r.undo) { const [say, did] = this.undo(id, s); if (did) this.save(id, s); return say; } if (r.did) { this.remember(id, r.did, r.say); this.save(id, s); } return r.say;
  }
  // Everyone swipes on their own, and only titles that two or more people like are shown with names.
  together(my, b) {
    const r = this.doc('together') || {}, votes = (b.votes || []).slice(0, 60), names = Object.fromEntries(this.people().map(p => [p.id, p.name || (p.id === OWNER ? 'The owner' : 'Someone')])), active = Object.keys(names);
    const clean = c => ({ id: c.id, title: String(c.title || '').slice(0, 120), kind: Object.hasOwn(lib.KINDS, c.kind) ? c.kind : 'tv', year: +c.year || 0, img: /^https:\/\/(image\.tmdb\.org|static\.tvmaze\.com|cdn\.myanimelist\.net)\//.test(c.img || '') ? String(c.img).slice(0, 300) : '' });
    for (const v of votes) { if (!/^(tv|mv|x)\d+$/.test(v.id || '')) continue; const c = r[v.id] = r[v.id] || { c: clean(v), v: {}, t: 0 }; if (v.v === null) delete c.v[my]; else c.v[my] = v.v ? 1 : 0; c.t = Date.now(); if (!Object.keys(c.v).length) delete r[v.id]; }
    if (votes.length) { const ids = Object.keys(r); if (ids.length > 3000) ids.sort((a, b) => r[a].t - r[b].t).slice(0, ids.length - 3000).forEach(k => { delete r[k]; }); this.setDoc('together', r); }
    const out = { people: active.filter(p => p !== my).map(p => names[p]), deck: [], matches: [], voted: [] };
    for (const [id, x] of Object.entries(r)) { const l = active.filter(p => x.v[p] === 1), mine = x.v[my]; if (mine !== undefined) out.voted.push(id); if (mine === 1 && l.length > 1) out.matches.push({ who: l.filter(p => p !== my).map(p => names[p]), t: x.t, ...x.c }); if (mine === undefined && l.length) out.deck.push(x.c); }
    out.matches.sort((a, b) => b.t - a.t); out.deck = out.deck.slice(0, 40); return out;
  }

  /* ---------- sending notifications ---------- */
  async keys() {
    const k = this.get('push'); if (k) return k; const p = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const made = { priv: await crypto.subtle.exportKey('jwk', p.privateKey), pub: b64u(await crypto.subtle.exportKey('raw', p.publicKey)) }; if (!this.get('push')) this.set('push', made); return this.get('push');
  }
  async pass(origin) { // Apple asks for the same signed pass to be reused, not made anew each time
    const old = this.get('jwt ' + origin), t = Math.floor(Date.now() / 1000); if (old && old.exp - t > 3600) return old.h;
    const k = await this.keys(), exp = t + 12 * 3600, body = b64u(utf8('{"typ":"JWT","alg":"ES256"}')) + '.' + b64u(utf8(JSON.stringify({ aud: origin, exp, sub: this.my(OWNER).get('site') || this.get('home') || 'https://github.com' })));
    const key = await crypto.subtle.importKey('jwk', k.priv, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']), h = 'vapid t=' + body + '.' + b64u(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, utf8(body))) + ', k=' + k.pub; this.set('jwt ' + origin, { exp, h }); return h;
  }
  async send(sub, note, plain) {
    try {
      const headers = { Authorization: await this.pass(new URL(sub.endpoint).origin), TTL: '604800', Urgency: 'high' }, o = { method: 'POST', headers, signal: AbortSignal.timeout(20000) };
      if (!plain) { headers['Content-Encoding'] = 'aes128gcm'; headers['Content-Type'] = 'application/octet-stream'; o.body = await sealed(sub, JSON.stringify(note)); }
      const r = await fetch(sub.endpoint, o); return { code: r.status, text: (await r.text()).slice(0, 200) };
    } catch (e) { return { code: 0, text: String(e.message || e) }; }
  }
  /* What was sent in the last week, so a phone that was offline can ask for what it missed. */
  notes(id) { return this.my(id).get('notes', []).filter(n => n.t > Date.now() - 7 * lib.DAY); }
  missed(id) { return { now: Date.now(), notes: this.notes(id) }; }
  /* Sends one note, or a few that belong together, to every phone that asked. If the sealed form is refused, it sends an empty one and the phone asks this server for the text. */
  async notify(id, what) {
    let list = [].concat(what), ok = 0, why = ''; const m = this.my(id), gone = []; if (!list.length) return { ok, why };
    const l = this.notes(id), t = Math.max(Date.now(), l.length ? l[l.length - 1].t + 1 : 0); list = list.map((n, i) => ({ id: n.id || '', title: String(n.title).slice(0, 150), body: String(n.body || '').slice(0, 300), t: t + i }));
    m.set('notes', [...l, ...list].slice(-60)); m.set('note', list[0]); const note = bundle(list), good = c => c >= 200 && c < 300, dead = c => c === 404 || c === 410;
    await Promise.all(m.get('subs', []).map(async s => { let r = await this.send(s, note); if (!good(r.code) && !dead(r.code)) { why = r.code + ' ' + r.text; r = await this.send(s, note, true); } if (dead(r.code)) gone.push(s.endpoint); else if (good(r.code)) ok++; else why = r.code + ' ' + r.text; }));
    if (gone.length) m.set('subs', m.get('subs', []).filter(s => !gone.includes(s.endpoint))); if (why) console.warn('Notification problem: ' + why); return { ok, why };
  }

  /* ---------- the clock: one alarm, set to whatever comes first ---------- */
  // Counts from the last time you were told, so something that came out moments ago is not skipped when the app saves.
  // An episode that is listed only after it came out is due at once.
  setNext(id, s) {
    this.zone(id); const m = this.my(id), now = Date.now(), told = m.get('told', []); let n = lib.nextOut(s, m.get('toldUntil', now));
    if (lib.newlyOut(s, Math.max(m.get('since', now), now - lib.DAY), now).some(x => x.keys.some(k => !told.includes(k)))) n = Math.min(n, now); m.set('nextOut', n === Infinity ? 0 : n);
  }
  due(at) { return this.people().filter(p => { const t = this.my(p.id).get('nextOut', 0); return t && t <= at; }).map(p => p.id); }
  jobs() { // the slower work, one piece per alarm
    const l = []; for (const { id } of this.people()) { const m = this.my(id); if (m.get('google')) l.push([m.get('nextGoogle', 0), () => this.bridge(id)]); l.push([m.get('nextSweep', 0), () => this.check(id)]); l.push([m.get('nextDay', 0), () => this.newDay(id)]); }
    if (l.length) l.push([this.get('nextNews', 0), () => this.news()]); return l.sort((a, b) => a[0] - b[0]);
  }
  async arm() {
    const outs = this.people().map(p => this.my(p.id).get('nextOut', 0)).filter(Boolean).map(t => t + 1000), first = this.jobs()[0]; if (first) outs.push(first[0]); if (!outs.length) return;
    const at = Math.max(Date.now() + 1000, Math.min(...outs)), now = await this.ctx.storage.getAlarm(); if (now === null || Math.abs(now - at) > 500) await this.ctx.storage.setAlarm(at);
  }
  async alarm() {
    this.asks = 0;
    try {
      for (const id of this.due(Date.now())) try { await this.tellNew(id); } catch (e) { this.my(id).set('nextOut', Date.now() + 5 * MIN); console.warn('Problem: ' + e.message); }
      const j = this.jobs()[0]; if (j && j[0] <= Date.now()) await j[1]();
    } catch (e) { console.warn('Problem: ' + (e.message || e)); } finally { await this.arm(); } // whatever went wrong, the clock keeps running
  }
  async tellNew(id) {
    const s = this.library(id), m = this.my(id); if (!s) { m.set('nextOut', 0); return; } this.zone(id); // chosen and recorded without waiting, so nothing is told twice
    const now = Date.now(), told = m.get('told', []), l = lib.newlyOut(s, Math.max(m.get('since', now), now - lib.DAY), now).map(n => ({ ...n, keys: n.keys.filter(k => !told.includes(k)) })).filter(n => n.keys.length);
    m.set('told', told.concat(...l.map(n => n.keys)).slice(-2000)); m.set('toldUntil', now); this.setNext(id, s);
    let list = l; if (l.length > 6) { const rest = l.slice(5); list = [...l.slice(0, 5), { id: '', title: rest.length + ' more titles are out', body: rest.map(n => n.title).join(', ').slice(0, 300) }]; } await this.notify(id, list);
  }
  // At 8 in the morning: a copy for each of the last 7 days and the first of each month, and a look at whether tracking still works.
  async newDay(id) {
    this.zone(id); const m = this.my(id), DAY = lib.DAY, eight = new LocalDate(); eight.setHours(8, 0, 0, 0); m.set('nextDay', +eight > Date.now() ? +eight : +eight + DAY);
    const s = this.library(id), d = new LocalDate(), day = lib.localDay(Date.now()), l = m.get('copies', {});
    if (s) { const slots = [String(d.getDay())]; if (d.getDate() === 1) slots.push('m' + d.getMonth() % 6); for (const k of slots) { this.setDoc(id + ':copy' + k, s); l[k] = { day, n: Object.keys(s.items).length }; } m.set('copies', l); }
    const b = m.get('beats', {}), now = Date.now(), stale = Object.keys(b).filter(k => !b[k].told && now - (b[k].ok || b[k].since || now) > 2 * DAY); if (!stale.length) return;
    stale.forEach(k => { b[k].told = now; }); m.set('beats', b); await this.notify(id, { id: '', title: 'Tracking has stopped for ' + stale.join(' and '), body: 'Nothing has arrived for 2 days. Open Scriptable and run Reelmark.' });
  }

  /* ---------- new dates, seasons and sequels ---------- */
  more() { return this.asks < ASKS && !this.due(Date.now() + 5000).length; } // stops in time for a notification that is due
  async run(id, opt) { // the zone is set again after each wait, because someone else may have been served meanwhile
    const go = x => { this.zone(id); return g.next(x); }, g = lib.sweep(this.library(id), Date.now(), { tmdb: !!this.tmdb(id), country: this.my(id).get('country') || 'US', more: () => this.more(), ...opt });
    let r = go(); while (!r.done) r = go(await this.ask(r.value, id)); return r.value;
  }
  async check(id) {
    const m = this.my(id); m.set('nextSweep', Date.now() + 6 * HOUR); if (!this.library(id)) return; // set first, so a crash cannot make it run again and again
    const r = await this.run(id, {}); if (!r.done) m.set('nextSweep', Date.now() + 3 * MIN); await this.announce(id, r); // a big library is checked in many small pieces
  }
  /* Every hour: has MyAnimeList listed something new that belongs to an anime of yours? */
  async news() {
    this.set('nextNews', Date.now() + HOUR); let list = []; for (const p of [1, 2]) { const a = await this.ask(lib.NEWEST(p)); if (a && a.data) list = list.concat(a.data); }
    const had = this.get('newsSeen', []), fresh = list.filter(x => !had.includes(x.mal_id)); if (!fresh.length) return; let ok = true;
    for (const { id } of this.people()) try { this.zone(id); const s = this.library(id); if (!s || !lib.newsFor(s, fresh).length) continue; const r = await this.run(id, { news: fresh }); if (!r.done) ok = false; delete r.done; await this.announce(id, r); } catch (e) { ok = false; console.warn('Problem: ' + e.message); }
    if (ok) this.set('newsSeen', [...fresh.map(x => x.mal_id), ...had].slice(0, 300)); else this.set('nextNews', Date.now() + 3 * MIN);
  }
  /* Saves what a check found, and tells you. */
  async announce(id, found) {
    this.zone(id); const s = this.library(id); if (!s) return; const a = lib.applySweep(s, found, Date.now()); this.settle(id, s); this.save(id, s);
    const name = i => lib.titleOf(i, i.kind === 'anime' ? s.settings.titleLang : 'en'), when = (w, or) => (w ? ', expected ' + w : or || ''), row = (i, body, title) => ({ id: i.id, name: name(i), title: title || 'Added to Plan to watch', body });
    const l = [...a.map(i => row(i, name(i) + ', the sequel to ' + lib.titleOf(s.items[i.from], 'en') + when(i.coming && i.coming.when))), ...(found.news || []).map(m => row(m.it, m.name + when(m.when, ', no date yet') + '. It goes to Plan to watch when you have caught up.', 'New season announced')), ...found.moved.map(m => row(m.it, name(m.it) + ': ' + m.name + when(m.when, ', no date yet')))];
    await this.notify(id, l.length > 3 ? { id: '', title: l.length + ' new seasons and sequels', body: l.map(x => x.name).join(', ').slice(0, 300) } : l);
  }
  async ask(q, id) {
    const gap = { TVmaze: 600, Tenrai: 1100, TMDB: 100, Wikidata: 1000 }[q.svc], headers = { 'User-Agent': 'Reelmark' }; let url;
    if (q.svc === 'TVmaze') url = 'https://api.tvmaze.com' + q.path; if (q.svc === 'Tenrai') url = 'https://api.tenrai.org/v1' + q.path;
    if (q.svc === 'Wikidata') { url = 'https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(q.q); headers.Accept = 'application/sparql-results+json'; }
    if (q.svc === 'TMDB') { const k = this.tmdb(id), p = { ...q.q }; if (k.length > 40) headers.Authorization = 'Bearer ' + k; else p.api_key = k; url = 'https://api.themoviedb.org/3' + q.path + '?' + new URLSearchParams(p); }
    for (let n = 0; n < 2; n++) {
      if (this.asks >= ASKS_MAX) return undefined; this.asks++;
      const wait = (this.asked[q.svc] || 0) + gap - Date.now(); if (wait > 0) await nap(wait); this.asked[q.svc] = Date.now();
      try { const r = await fetch(url, { headers, signal: AbortSignal.timeout(25000) }); if (r.status === 200) return await r.json(); if (r.body) await r.body.cancel(); if (r.status === 404) return null; if (r.status !== 429 && r.status < 500) return undefined; } catch (e) { }
      if (!n) await nap(3000);
    }
    return undefined;
  }

  /* ---------- MyAnimeList, through its official API ---------- */
  malLogin(id, b) {
    if (id === OWNER && /^[\w-]{20,80}$/.test(b.client || '')) this.set('malClient', b.client); const c = this.get('malClient'); if (!c) return { need: true, back: this.get('home') };
    const m = this.my(id), v = hex(32), n = id + '.' + hex(16); m.set('malVerifier', v); m.set('malNonce', n);
    return { url: 'https://myanimelist.net/v1/oauth2/authorize?' + new URLSearchParams({ response_type: 'code', client_id: c, state: n, code_challenge: v, code_challenge_method: 'plain', redirect_uri: this.get('home') }) };
  }
  async malReturn(q) {
    const id = String(q.state).split('.')[0], m = this.my(id); if (!this.person(id) || q.state !== m.get('malNonce')) return page('That sign-in has expired', 'Go back to Reelmark and connect again.'); m.set('malNonce', null);
    if (q.error) return page('MyAnimeList was not connected', 'Access was not allowed.');
    try { await this.malToken(id, { grant_type: 'authorization_code', code: q.code, code_verifier: m.get('malVerifier'), redirect_uri: this.get('home') }); } catch (e) { return page('MyAnimeList was not connected', lib.xml(e.message)); }
    return page('MyAnimeList is connected', 'Go back to Reelmark and tap Sync MyAnimeList now.');
  }
  async malToken(id, p) {
    const r = await fetch('https://myanimelist.net/v1/oauth2/token', { method: 'POST', body: new URLSearchParams({ ...p, client_id: this.get('malClient') || '' }) }); if (!r.ok) throw new Error('MyAnimeList did not accept the sign-in. Connect it again.');
    const t = await r.json(); this.my(id).set('mal', { access: t.access_token, refresh: t.refresh_token, until: Date.now() + (t.expires_in - 300) * 1000 });
  }
  async malFetch(id, path, o) {
    const m = this.my(id); if (!m.get('mal')) throw new Error('Connect MyAnimeList first.'); if (Date.now() > m.get('mal').until) await this.malToken(id, { grant_type: 'refresh_token', refresh_token: m.get('mal').refresh });
    const r = await fetch('https://api.myanimelist.net/v2' + path, { ...o, headers: { Authorization: 'Bearer ' + m.get('mal').access } }); if (r.status === 401) throw new Error('MyAnimeList signed you out. Connect it again.'); if (!r.ok) throw new Error('MyAnimeList answered with error ' + r.status + '.'); return r.json();
  }
  async malList(id) {
    const list = {}; for (let at = 0; at < 20000; at += 1000) { const r = await this.malFetch(id, '/users/@me/animelist?fields=list_status,media_type&nsfw=true&limit=1000&offset=' + at); for (const x of r.data) { const l = x.list_status; list[x.node.id] = { title: x.node.title, movie: x.node.media_type === 'movie', eps: l.num_episodes_watched, score: l.score, status: l.status }; } if (!(r.paging && r.paging.next)) break; }
    return { list };
  }
  async malUpdate(id, b) { for (const x of b.items.slice(0, 40)) { await this.malFetch(id, '/anime/' + Number(x.id) + '/my_list_status', { method: 'PATCH', body: new URLSearchParams({ status: x.status, score: String(x.score), num_watched_episodes: String(x.eps) }) }); await nap(250); } return { ok: true }; }
}

export default {
  async fetch(req, env) {
    if (req.method === 'OPTIONS') return new Response(null, { headers: { ...HEAD, 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Content-Type' } });
    if (new URL(req.url).pathname !== '/') return new Response('Not found', { status: 404 });
    return env.HOUSE.get(env.HOUSE.idFromName('reelmark')).fetch(req);
  },
};
