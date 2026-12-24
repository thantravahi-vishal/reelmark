/* Logging in: one page for coming back, one for people who were invited, and the account part of Setup. */
const HOME = ''; // the owner's helper address, ending in /exec. Leave empty to need a login link on each new device.
const EXEC = /^https:\/\/script\.google\.com\/(?:a\/)?macros\/(?:[\w.-]+\/)?s\/([\w-]{3,200})\/exec/;
const address = id => 'https://script.google.com/macros/s/' + id + '/exec', site = () => location.origin + location.pathname;
let gate = { mode: 'login', code: '', busy: false }; // code: an invite, kept only until it is used

/* Login links look like #login=<address> and invites like #join=<address>.<code>. */
function readLink(text) {
  const t = String(text || '').trim(), m = t.match(/#?(login|join)=([\w-]{3,200})(?:\.([0-9a-f]{32}))?/), x = t.match(EXEC);
  if (m && (m[1] === 'login' || m[3])) return { mode: m[1], base: address(m[2]), code: m[3] || '' };
  return x ? { mode: 'login', base: address(x[1]), code: '' } : null;
}
const loginLink = () => { const m = (local.helper || '').match(EXEC); return m ? site() + '#login=' + m[1] : ''; };
const homeAddress = () => local.base || ((local.helper || '').match(EXEC) || [])[0] || HOME;
const connected = () => !!local.helper && !local.expired;
const emptyLibrary = () => !Object.keys(S.items).length;
// The login page stands in front of the app only on a device that has nothing on it yet.
const gated = () => !DEMO && !connected() && !local.solo && emptyLibrary();
/* Takes a login or invite link out of the address bar, so the invite does not stay in the history. */
function takeLink() {
  const l = !DEMO && readLink(/^#(login|join)=/.test(location.hash) ? location.hash : ''); if (!l) { if (connected() && location.hash === '#login') history.replaceState(null, '', '#home'); return; }
  if (!connected()) { local.base = l.base; saveLocal(); } gate = { mode: l.mode, code: l.code, base: l.base, busy: false }; history.replaceState(null, '', '#login');
}

const passField = (label, auto) => h`<label class="field">${label}<input id="a-pass" type="password" autocomplete="${auto}" minlength="8" maxlength="200" required></label><label class="tick"><input type="checkbox" data-show="a-pass">Show password</label>`;
const nameField = value => h`<label class="field">Username<input id="a-name" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="20" value="${value || ''}" required></label>`;
function viewLogin() {
  if (connected()) return h`<div class="panel"><h3>You are logged in${local.me && local.me.name ? ' as ' + local.me.name : ''}</h3><p>${gate.mode === 'join' ? 'This invite is for someone else. Send it to them, or log out here first to use it on this device.' : 'Your library is already on this device.'}</p><a class="btn" href="#home">Open my library</a></div>`;
  const joining = gate.mode === 'join', known = homeAddress();
  return h`<div class="login"><h1>${joining ? 'Create your account' : 'Log in to Reelmark'}</h1><p>${joining ? 'You were invited. Your library, notifications and history are your own.' : 'Your library follows you to every device you log in on.'}</p>
  <form data-form="${joining ? 'join' : 'login'}">${known ? '' : h`<label class="field">Login link or invite link<input id="a-link" type="url" autocomplete="off" placeholder="https://…#login=…" required></label><p class="hint">Needed once on each device. On a device where you are logged in, open You, Setup and tap Copy login link.</p>`}
  ${nameField(joining ? '' : local.me && local.me.name)}${passField(joining ? 'Password, 8 characters or more' : 'Password', joining ? 'new-password' : 'current-password')}
  ${joining ? h`<label class="field">Email for new anime episodes (optional)<input id="a-mail" type="email" autocomplete="email"></label>` : ''}<p class="error" id="a-err" role="alert"></p><button class="btn gold">${joining ? 'Create account' : 'Log in'}</button></form>
  <div class="alt">${joining ? h`<button data-do="mode" data-v="login">I already have an account</button>` : ''}<button data-do="solo">Use without an account</button></div></div>`;
}
function accountPanel() {
  if (DEMO) return '';
  if (!connected()) return h`<div class="panel"><h3>Your account</h3><p>${local.expired ? 'You were logged out on this device. Log in again to keep it in step.' : 'Log in to see the same library on every device.'}</p><a class="btn" href="#login">Log in</a></div>`;
  const me = local.me; if (!me) return h`<div class="panel"><h3>Your account</h3><p>To log in on other devices and invite people, your Google helper needs the newest script.</p><ol class="steps"><li><button class="btn soft" data-do="copyscript">Copy the latest helper script</button></li><li>Open your project at <a href="https://script.google.com/home" target="_blank" rel="noopener">script.google.com</a>, paste it over the old script and save.</li><li>Choose startEmails at the top and press Run.</li><li>Choose Deploy, Manage deployments, the pencil, Version: New version, Deploy.</li><li><button class="btn soft" data-do="sync">Check again</button></li></ol></div>`;
  if (!me.name) return h`<div class="panel"><h3>Create your login</h3><p>Choose a username and password. Then you can log in on your laptop and see this library there.</p><form data-form="account">${nameField()}${passField('Password, 8 characters or more', 'new-password')}<button class="btn">Create my login</button></form></div>`;
  return h`<div class="panel"><h3>Logged in as ${me.name}</h3><div class="row"><button class="btn soft" data-do="copylogin">Copy login link</button><button class="btn soft" data-do="logout">Log out</button></div>
  ${me.owner ? '' : h`<label class="field" style="margin-top:14px">Email for new anime episodes<input id="a-mail" type="email" autocomplete="email" data-mail="1" value="${me.email}"></label>`}
  <details><summary>Change username or password</summary><form data-form="account">${nameField(me.name)}${passField('New password, 8 characters or more', 'new-password')}<button class="btn soft">Save</button></form></details>
  <button class="btn soft" data-do="logoutothers">Log out my other devices</button></div>
  ${me.owner ? h`<div class="panel"><h3>People</h3><p>Everyone you invite has their own username, password and library. Nobody sees another person's titles in the app.</p><div id="people">${peopleRows()}</div><button class="btn" data-do="invite">${icon('plus')}Invite someone</button></div>` : ''}`;
}
let folks = null;
const peopleRows = () => !folks ? h`<p class="dim">Loading…</p>` : folks.length ? h`${folks.map(p => h`<div class="person"><b>${p.name}</b><button class="btn soft" data-do="resetperson" data-id="${p.id}" data-v="${p.name}">New password</button><button class="btn soft" data-do="removeperson" data-id="${p.id}" data-v="${p.name}">Remove</button></div>`)}` : h`<p class="dim">Nobody else yet.</p>`;
async function loadPeople() { try { folks = (await helper('listPeople')).people; if ($('#people')) $('#people').innerHTML = put(peopleRows()); } catch (e) { if ($('#people')) $('#people').textContent = e.message; } }

/* The password never leaves this device: the helper only gets this stretched form of it. */
async function stretch(name, pass) {
  const e = new TextEncoder(), key = await crypto.subtle.importKey('raw', e.encode(pass.normalize('NFKC')), 'PBKDF2', false, ['deriveBits']);
  return b64(new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: e.encode('reelmark:' + name), iterations: 600000 }, key, 256)));
}
async function credentials() {
  const name = $('#a-name').value.trim().toLowerCase(), pass = $('#a-pass').value; if (pass.length < 8) throw new Error('Use a password of 8 characters or more.');
  return { name, pass: await stretch(name, pass) };
}
/* Starts using an account on this device. */
async function enter(base, r, was) {
  local.helper = base; local.base = base; local.token = r.token; local.me = r.me; local.pushKey = r.pushKey; delete local.expired; delete local.solo;
  if (!local.tmdb && r.cfg.tmdb) local.tmdb = r.cfg.tmdb; if (r.cfg.country) local.country = r.cfg.country;
  folks = null; gate = { mode: 'login', code: '' }; saveLocal(); linkWorker();
  // Titles already here belong to this account only if it was logged in here before. Otherwise ask.
  if (!emptyLibrary() && was !== r.me.name) { const n = Object.keys(S.items).length, add = await choose('Add the titles on this device?', plural(n, 'title') + ' saved on this device can be added to ' + r.me.name + '\'s library. If not, they are deleted from this device.', 'Delete them', 'Add them'); if (!add) S = newState(); }
  location.hash = '#home'; $('#view').innerHTML = '<p class="wait">Getting your library…</p>'; const ok = await syncNow(true); render(); if (!ok) toast('Logged in, but your library did not load yet. Tap Sync now in Setup.'); runSweep();
}
let chosen = null; // answers choose(); closing the box counts as keeping the titles
function choose(title, body, no, yes) { dialog(h`<h2>${title}</h2><p>${body}</p><div class="row end"><button class="btn soft" data-do="choice" data-v="">${no}</button><button class="btn" data-do="choice" data-v="1">${yes}</button></div>`); return new Promise(ok => { chosen = v => { chosen = null; $('#dlg').close(); ok(v); }; $('#dlg').addEventListener('close', () => chosen && chosen(true), { once: true }); }); }
async function signIn(kind) {
  if (gate.busy) return; const err = $('#a-err'), b = document.querySelector('form[data-form=' + kind + '] .btn'), label = b.textContent; err.textContent = '';
  try {
    if ($('#a-link')) { const l = readLink($('#a-link').value); if (!l) throw new Error('That is not a login link. It contains #login= and a long code.'); local.base = l.base; saveLocal(); if (l.mode === 'join') { gate = { ...l, busy: false }; return render(); } }
    gate.busy = true; b.disabled = true; b.textContent = 'One moment…'; const base = kind === 'join' && gate.base || homeAddress(), was = local.me && local.me.name, c = await credentials(), mail = $('#a-mail') ? $('#a-mail').value.trim() : '';
    const r = await call(base, kind === 'join' ? { do: 'join', code: gate.code, email: mail, ...c } : { do: 'login', ...c }); if (!r.token) throw new Error('This login is not set up yet. Update the Google helper first.');
    await enter(base, r, was); if (kind === 'join') welcome();
  } catch (e) { gate.busy = false; if ($('#a-err')) { $('#a-err').textContent = e.message; b.disabled = false; b.textContent = label; } else toast(e.message); }
}
// An iPhone keeps the Home Screen app apart from Safari, so it needs its own login there.
function welcome() {
  if (!/iPhone|iPad/.test(navigator.userAgent) || navigator.standalone) return toast('Your account is ready');
  dialog(h`<h2>Your account is ready</h2><p>For notifications, put Reelmark on your Home Screen:</p><ol class="steps">${HOME ? '' : h`<li><button class="btn soft" data-do="copylogin">Copy login link</button></li>`}<li>Tap Safari's Share button, then Add to Home Screen.</li><li>Open Reelmark from the Home Screen${HOME ? '' : ', paste the link'} and log in.</li></ol><div class="row end" style="margin-top:14px"><button class="btn" data-do="close">Done</button></div>`);
}
async function sendInvite(id, text) { const m = local.helper.match(EXEC); if (!m) throw new Error('Connect the Google helper again first.'); const r = await helper('invite', { id: id || '' }); await share(text + '\n' + site() + '#join=' + m[1] + '.' + r.code); }
async function logout() {
  if (importing) throw new Error('Wait until the import is finished.');
  for (let n = 0; syncing && n < 200; n++) await new Promise(r => setTimeout(r, 100));
  if (!local.expired && !await syncNow(true)) throw new Error('Your latest changes could not be saved to your account, so you are still logged in. Try again when you are online.');
  if (local.push) { try { await helper('pushDrop', { endpoint: local.push }); const s = await (await navigator.serviceWorker.ready).pushManager.getSubscription(); if (s) await s.unsubscribe(); } catch (e) { } }
  await forget();
}
/* Clears this device. The login address stays, so logging in again needs only a name and password. */
async function forget() { clearTimeout(syncT); S = newState(); local = { country: local.country, base: homeAddress() }; saveLocal(); await linkWorker(); await flush(); location.hash = '#home'; location.reload(); }

Object.assign(DO, {
  mode(d) { gate.mode = d.v; render(); }, solo() { local.solo = true; saveLocal(); location.hash = '#home'; render(); }, choice(d) { if (chosen) chosen(!!d.v); },
  copylogin() { copy(loginLink(), 'Login link copied. Open it on your other device.'); },
  logout() { ask('Log out?', 'Your library stays in your account and is removed from this device.', 'Log out', async () => { $('#dlg').close(); toast('Saving your latest changes…'); try { await logout(); } catch (e) { toast(e.message); } }); },
  logoutothers() { ask('Log out your other devices?', 'They will need your password again. Calendar, RSS and auto-tracking links you copied before stop working, so copy them again.', 'Log them out', async () => { $('#dlg').close(); try { local.token = (await helper('logoutOthers')).token; saveLocal(); linkWorker(); toast('Your other devices are logged out'); } catch (e) { toast(e.message); } }); },
  async invite(d, el) { el.disabled = true; try { await sendInvite('', 'Join me on Reelmark. This link works once, for 7 days:'); } finally { el.disabled = false; } },
  resetperson(d) { ask('New password for ' + d.v + '?', 'You will get a link to send them. They choose a new password with it, and their other devices are logged out.', 'Make the link', async () => { $('#dlg').close(); try { await sendInvite(d.id, 'Choose a new Reelmark password for ' + d.v + '. This link works once, for 7 days:'); } catch (e) { toast(e.message); } }); },
  removeperson(d) { ask('Remove ' + d.v + '?', 'They can no longer log in. Their library stays as a file in the Reelmark folder of your Google Drive.', 'Remove', async () => { $('#dlg').close(); try { folks = (await helper('removePerson', { id: d.id })).people; render(); } catch (e) { toast(e.message); } }); },
});
document.addEventListener('change', async e => {
  const t = e.target; if (t.dataset.show) $('#' + t.dataset.show).type = t.checked ? 'text' : 'password';
  if (t.dataset.mail) try { local.me = (await helper('setEmail', { email: t.value.trim() })).me; saveLocal(); toast(local.me.email ? 'Emails will go to ' + local.me.email : 'Emails are off'); } catch (x) { toast(x.message); }
});
document.addEventListener('submit', async e => {
  const f = e.target.dataset.form; if (f === 'login' || f === 'join') return signIn(f); if (f !== 'account') return;
  const b = e.target.querySelector('.btn'); b.disabled = true; try { const c = await credentials(), first = !local.me.name; local.me = (await helper('account', c)).me; saveLocal(); render(); toast(first ? 'Your login is ready' : 'Saved'); } catch (x) { b.disabled = false; toast(x.message); }
});
VIEWS.login = [viewLogin, 'Reelmark'];

/* ---------- opening the app ---------- */
(async () => {
  try { local = JSON.parse(localStorage.getItem('reelmark-local') || '{}'); } catch (e) { }
  if (!local.country) local.country = (navigator.language.split('-')[1] || 'US').toUpperCase();
  try { const s = await store('readonly', s => s.get('state')); if (s) S = Object.assign(newState(), s, { settings: Object.assign(newState().settings, s.settings) }); else if (DEMO) S = window.DemoApi.seed(); } catch (e) { if (DEMO) S = window.DemoApi.seed(); }
  takeLink(); render();
  if (!DEMO) { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { }); if (local.helper) { await syncNow(true); keepPush(); } runSweep(); }
})();
