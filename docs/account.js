/* Logging in: one page for coming back, one for people who were invited, and the account part of Setup. */
const EXEC = /^https:\/\/script\.google\.com\/(?:a\/)?macros\/(?:[\w.-]+\/)?s\/([\w-]{3,200})\/exec/;
const address = id => 'https://script.google.com/macros/s/' + id + '/exec', site = () => location.origin + location.pathname;
let gate = { mode: 'login', code: '', busy: false }; // code: an invite, kept only until it is used

/* Invites look like #join=<address>.<code>. */
function readLink(text) {
  const t = String(text || '').trim(), m = t.match(/#join=([\w-]{3,200})\.([0-9a-f]{32})/);
  return m ? { mode: 'join', base: m[1] === 'cloud' ? CLOUD : address(m[1]), code: m[2] } : null;
}
const connected = () => !!local.helper && !local.expired;
const emptyLibrary = () => !Object.keys(S.items).length;
// The login page stands in front of the app only on a device that has nothing on it yet.
const gated = () => !DEMO && !connected() && !local.solo && emptyLibrary();
/* Takes an invite link out of the address bar, so the invite does not stay in the history. */
function takeLink() {
  const add = !DEMO && location.hash.match(/^#add=([\w.-]+)$/); if (add) { history.replaceState(null, '', '#lists'); if (!gated()) useCode(add[1]).catch(e => toast(e.message)); return; }
  const l = !DEMO && readLink(location.hash); if (!l) { if (connected() && location.hash === '#login') history.replaceState(null, '', '#home'); return; }
  gate = { mode: l.mode, code: l.code, base: l.base, busy: false }; history.replaceState(null, '', '#login');
}

const passField = (label, auto) => h`<label class="field">${label}<input id="a-pass" type="password" autocomplete="${auto}" minlength="8" maxlength="200" required></label><label class="tick"><input type="checkbox" data-show="a-pass">Show password</label>`;
const nameField = value => h`<label class="field">Username<input id="a-name" autocomplete="username" autocapitalize="none" autocorrect="off" spellcheck="false" maxlength="20" value="${value || ''}" required></label>`;
const WALL = [0, 120, 61, 23, 15, 71, 5, 39, 29, 11]; // drawn posters picked to look different from each other
function viewLogin() {
  if (connected()) return h`<div class="panel"><h3>You are logged in${local.me && local.me.name ? ' as ' + local.me.name : ''}</h3><p>${gate.mode === 'join' ? 'This invite is for someone else. Send it to them, or log out here first to use it on this device.' : 'Your library is already on this device.'}</p><a class="btn" href="#home">Open my library</a></div>`;
  const joining = gate.mode === 'join';
  return h`<div class="entry"><div class="wall" aria-hidden="true"><div>${WALL.map(i => drawn({ id: 'w' + i, title: '' }))}</div></div><div class="login"><h1>${joining ? 'Create your account' : 'Log in to Reelmark'}</h1><p>${joining ? 'You were invited. Your library, notifications and history are your own.' : 'Your library follows you to every device you log in on.'}</p>
  <form data-form="${joining ? 'join' : 'login'}">${nameField(joining ? '' : local.me && local.me.name)}${passField(joining ? 'Password, 8 characters or more' : 'Password', joining ? 'new-password' : 'current-password')}
  <p class="error" id="a-err" role="alert"></p><button class="btn gold">${joining ? 'Create account' : 'Log in'}</button></form>
  <div class="alt">${joining ? h`<button data-do="mode" data-v="login">I already have an account</button>` : ''}<button data-do="solo">Use without an account</button></div></div></div>`;
}
function accountPanel() {
  if (DEMO) return '';
  if (!connected()) return h`<div class="panel"><h3>Your account</h3><p>${local.expired ? 'You were logged out on this device. Log in again to keep it in step.' : 'Log in to see the same library on every device.'}</p><a class="btn" href="#login">Log in</a></div>`;
  const me = local.me; if (!me) return h`<div class="panel"><h3>Your account</h3><p>To log in on other devices and invite people, your Google helper needs the newest script.</p><ol class="steps"><li><button class="btn soft" data-do="copyscript">Copy the latest helper script</button></li><li>Open your project at <a href="https://script.google.com/home" target="_blank" rel="noopener">script.google.com</a>, paste it over the old script and save.</li><li>Choose startEmails at the top and press Run.</li><li>Choose Deploy, Manage deployments, the pencil, Version: New version, Deploy.</li><li><button class="btn soft" data-do="sync">Check again</button></li></ol></div>`;
  if (!me.name) return h`<div class="panel"><h3>Create your login</h3><p>Choose a username and password. Then you can log in on your laptop and see this library there.</p><form data-form="account">${nameField()}${passField('Password, 8 characters or more', 'new-password')}<button class="btn">Create my login</button></form></div>`;
  return h`<div class="panel"><h3>Logged in as ${me.name}</h3><p>To use another device, open Reelmark there and log in with your username and password.</p><button class="btn soft" data-do="logout">Log out</button>
  <details><summary>Change username or password</summary><form data-form="account">${nameField(me.name)}${passField('New password, 8 characters or more', 'new-password')}<button class="btn soft">Save</button></form></details>
  <button class="btn soft" data-do="logoutothers">Log out my other devices</button></div>
  ${me.owner ? h`<div class="panel"><h3>People</h3><p>Everyone you invite has their own username, password and library. Nobody sees another person's titles in the app.</p><div id="people">${peopleRows()}</div><button class="btn" data-do="invite">${icon('plus')}Invite someone</button></div>` : ''}`;
}
const onCloud = () => !!CLOUD && local.helper === CLOUD;
/* From the Google script to the Cloudflare server. The login this device already has is enough: the server checks it with Google and copies the library.
   Until that has worked, nothing on this device changes, so Reelmark goes on with Google. */
let moving = null;
const moveServer = () => moving = moving || moveOver().finally(() => { moving = null; });
async function moveOver() {
  if (DEMO || !CLOUD || !local.helper || onCloud() || local.expired) return; const old = [local.helper, local.token], was = local.push; let r;
  try { r = await call(CLOUD, { do: 'adopt', k: old[1] }); } catch (e) { moveErr = e.message; return; } if (!r.token || local.token !== old[1]) return; moveErr = '';
  Object.assign(local, { helper: CLOUD, token: r.token, me: r.me, pushKey: r.pushKey, moved: { tracking: Object.keys(local.beats || {}).length > 0 } }); folks = null; saveLocal(); await linkWorker();
  // The new server signs its notifications with its own key, so this device has to ask for them again.
  if (was) { local.push = ''; try { if (Notification.permission !== 'granted') throw new Error('off'); const s = await Promise.race([subscribe(), new Promise((ok, no) => setTimeout(() => no(new Error('slow')), 8000))]); await helper('pushSave', { sub: s.toJSON() }); local.push = s.endpoint; } catch (e) { local.moved.push = true; } saveLocal(); call(old[0], { k: old[1], do: 'pushDrop', endpoint: was }).catch(() => { }); }
  render();
}
let moveErr = '';
function movedNote() {
  const m = local.moved; if (!m || !onCloud() || !(m.push || m.tracking)) return ''; loadAuto();
  return h`<div class="panel" id="moved"><h3>Reelmark has moved to Cloudflare</h3><p>Your library came along. ${m.push && m.tracking ? 'Two things need you.' : 'One thing needs you.'}</p>${m.push ? h`<h4>Notifications</h4><p>They have to be turned on again.</p><button class="btn" data-do="pushon">Turn on</button>` : ''}${m.tracking ? h`<h4>Watch history</h4><p>In Scriptable, paste the new script over your Reelmark script. Until then, your history arrives up to half an hour late. After that, Reelmark stops using Google by itself.</p><div class="row"><button class="btn" data-do="autocopy">Copy my script</button><button class="btn soft" data-do="movedone">I pasted it</button></div>` : ''}</div>`;
}
/* Emails are gone, and Google only helps with the move. The Google script reads these two settings, so it goes quiet as well.
   Google is dropped by itself once nothing is only there: the watch history comes to the new server and everyone invited has moved. */
let leaveErr = '';
// The history script is on the new server when it was said to be pasted, or when the server has heard from it directly.
const scriptMoved = () => !Object.keys(local.beats || {}).length || !!(local.me && local.me.tracked) || !!(local.moved && local.moved.tracking === undefined);
async function leaveGoogle() {
  const st = S.settings; if (DEMO || !local.helper || local.expired || !local.lastSync || syncErr) return;
  if (st.animeEmail !== false || st.dailyEmail !== false) { st.animeEmail = st.dailyEmail = false; st.updated = now(); save(); }
  if (!onCloud() || !local.me || !local.me.owner || !local.me.google) return;
  if (local.me.tracked && local.moved && local.moved.tracking) { delete local.moved.tracking; saveLocal(); render(); } if (!scriptMoved()) return;
  try { if ((await helper('listPeople')).people.some(p => !p.id)) return; await leaveNow(); leaveErr = ''; } catch (e) { leaveErr = e.message; } // tried again the next time the app opens
}
async function leaveNow() {
  if (!await syncNow(true)) throw new Error('Your latest changes could not be saved just now. Try again in a minute.');
  local.me = (await helper('leaveGoogle')).me; local.lastStep = true; saveLocal(); render();
}
const lastNote = () => !local.lastStep ? '' : h`<div class="panel" id="last"><h3>Reelmark no longer uses Google</h3><p>One last step: delete the old script, which may still send a monthly backup email.</p><ol class="steps"><li>Open <a href="https://script.google.com/home" target="_blank" rel="noopener">script.google.com</a> and find your Reelmark project.</li><li>Tap the three dots beside it, then Remove.</li></ol><p>Calendar, RSS and Siri links you copied before the move stop working then. Copy them again from Setup. The Reelmark folder in your Google Drive only holds old copies.</p><button class="btn soft" data-do="laststep">I removed it</button></div>`;
let folks = null;
/* Setup always says where things stand with Google, and what is holding it. */
function googlePanel() {
  if (!local.me) return ''; if (!local.me.google) return local.lastStep ? '' : h`<div class="panel" id="cloud"><h3>Google is no longer used</h3><p>Your library is on Cloudflare only. If a Reelmark project is still at <a href="https://script.google.com/home" target="_blank" rel="noopener">script.google.com</a>, you can remove it.</p></div>`;
  const left = (folks || []).filter(p => !p.id).map(p => p.name), script = !scriptMoved(); if (script) loadAuto();
  return h`<div class="panel" id="cloud"><h3>Google is still connected</h3><p>Reelmark runs on Cloudflare. Google only stays as a second copy ${script || left.length ? 'until this is done:' : 'and nothing needs it any more.'}</p>${script ? h`<p><b>Your Scriptable script.</b> Copy it, paste it over your Reelmark script in Scriptable, and run it once.</p><div class="row"><button class="btn" data-do="autocopy">Copy my script</button></div>` : ''}${left.length ? h`<p><b>${joinWords(left)}.</b> They have to open Reelmark once, so their library moves too.</p>` : ''}${leaveErr ? h`<p class="dim">${leaveErr}</p>` : ''}${script || left.length ? '' : h`<button class="btn soft" data-do="leavegoogle">Stop using Google</button>`}</div>`;
}
const peopleRows = () => !folks ? h`<p class="dim">Loading…</p>` : folks.length ? h`${folks.map(p => !p.id ? h`<div class="person"><b>${p.name}</b><small>Not moved yet</small></div>` : h`<div class="person"><b>${p.name}</b><button class="btn soft" data-do="resetperson" data-id="${p.id}" data-v="${p.name}">New password</button><button class="btn soft" data-do="removeperson" data-id="${p.id}" data-v="${p.name}">Remove</button></div>`)}` : h`<p class="dim">Nobody else yet.</p>`;
async function loadPeople() { try { folks = (await helper('listPeople')).people; if ($('#people')) $('#people').innerHTML = put(peopleRows()); if ($('#cloud') && onCloud()) $('#cloud').outerHTML = put(googlePanel()); } catch (e) { if ($('#people')) $('#people').textContent = e.message; } }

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
  local.helper = base; delete local.base; local.token = r.token; local.me = r.me; local.pushKey = r.pushKey; delete local.expired; delete local.solo;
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
    gate.busy = true; b.disabled = true; b.textContent = 'One moment…'; const base = kind === 'join' && gate.base || SERVER, was = local.me && local.me.name, c = await credentials();
    const r = await call(base, kind === 'join' ? { do: 'join', code: gate.code, ...c } : { do: 'login', ...c }); if (!r.token) throw new Error('This login is not set up yet. Update the Google helper first.');
    await enter(base, r, was); if (kind === 'join') welcome();
  } catch (e) { gate.busy = false; if ($('#a-err')) { $('#a-err').textContent = /no longer valid/.test(e.message) ? 'Logins are not switched on yet. The owner needs to update the Google script and deploy a new version.' : e.message; // what a script from before logins answers
      b.disabled = false; b.textContent = label; } else toast(e.message); }
}
// An iPhone keeps the Home Screen app apart from Safari, so it needs its own login there.
function welcome() {
  if (!/iPhone|iPad/.test(navigator.userAgent) || navigator.standalone) return toast('Your account is ready');
  dialog(h`<h2>Your account is ready</h2><p>For notifications, put Reelmark on your Home Screen:</p><ol class="steps"><li>Tap Safari's Share button, then Add to Home Screen.</li><li>Open Reelmark from the Home Screen and log in.</li></ol><div class="row end" style="margin-top:14px"><button class="btn" data-do="close">Done</button></div>`);
}
async function sendInvite(id, text) { const m = onCloud() ? [0, 'cloud'] : local.helper.match(EXEC); if (!m) throw new Error('Connect the Google helper again first.'); const r = await helper('invite', { id: id || '' }); await share(text + '\n' + site() + '#join=' + m[1] + '.' + r.code); }
async function logout() {
  if (importing) throw new Error('Wait until the import is finished.');
  for (let n = 0; syncing && n < 200; n++) await new Promise(r => setTimeout(r, 100));
  if (!local.expired && !await syncNow(true)) throw new Error('Your latest changes could not be saved to your account, so you are still logged in. Try again when you are online.');
  if (local.push) { try { await helper('pushDrop', { endpoint: local.push }); const s = await (await navigator.serviceWorker.ready).pushManager.getSubscription(); if (s) await s.unsubscribe(); } catch (e) { } }
  await forget();
}
/* Clears this device. */
async function forget() { clearTimeout(syncT); Object.keys(localStorage).filter(k => /^reelmark-(picks-|reel$|rates$|where$)/.test(k)).forEach(k => localStorage.removeItem(k)); S = newState(); local = { country: local.country }; saveLocal(); await linkWorker(); await flush(); location.hash = '#home'; location.reload(); }

Object.assign(DO, {
  mode(d) { gate.mode = d.v; render(); }, solo() { local.solo = true; saveLocal(); location.hash = '#home'; render(); }, choice(d) { if (chosen) chosen(!!d.v); },
  logout() { ask('Log out?', 'Your library stays in your account and is removed from this device.', 'Log out', async () => { $('#dlg').close(); toast('Saving your latest changes…'); try { await logout(); } catch (e) { toast(e.message); } }); },
  logoutothers() { ask('Log out your other devices?', 'They will need your password again. Calendar, RSS and auto-tracking links you copied before stop working, so copy them again.', 'Log them out', async () => { $('#dlg').close(); try { local.token = (await helper('logoutOthers')).token; saveLocal(); linkWorker(); toast('Your other devices are logged out'); } catch (e) { toast(e.message); } }); },
  movedone() { delete local.moved.tracking; saveLocal(); render(); return leaveGoogle(); },
  async leavegoogle() {
    const left = (await helper('listPeople')).people.filter(p => !p.id).map(p => p.name); if (left.length) return toast('Wait until ' + left.join(' and ') + ' opened Reelmark once. Their library is still only on Google.');
    if (!scriptMoved()) return toast('First paste the new script in Scriptable and run it once.');
    ask('Stop using Google?', 'Reelmark takes one last look for changes there, then never contacts it again. Your lists and history stay as they are.', 'Stop using it', async () => { $('#dlg').close(); toast('Taking a last look…'); await leaveNow(); });
  },
  laststep() { delete local.lastStep; saveLocal(); render(); },
  async invite(d, el) { el.disabled = true; try { await sendInvite('', 'Join me on Reelmark. This link works once, for 7 days:'); } finally { el.disabled = false; } },
  resetperson(d) { ask('New password for ' + d.v + '?', 'You will get a link to send them. They choose a new password with it, and their other devices are logged out.', 'Make the link', async () => { $('#dlg').close(); try { await sendInvite(d.id, 'Choose a new Reelmark password for ' + d.v + '. This link works once, for 7 days:'); } catch (e) { toast(e.message); } }); },
  removeperson(d) { ask('Remove ' + d.v + '?', 'They can no longer log in. ' + (onCloud() ? 'Their library is deleted from the server. Their own devices keep what is on them.' : 'Their library stays as a file in the Reelmark folder of your Google Drive.'), 'Remove', async () => { $('#dlg').close(); try { folks = (await helper('removePerson', { id: d.id })).people; render(); } catch (e) { toast(e.message); } }); },
});
document.addEventListener('change', async e => {
  const t = e.target; if (t.dataset.show) $('#' + t.dataset.show).type = t.checked ? 'text' : 'password';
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
  if (!DEMO) { if (navigator.storage && navigator.storage.persist) navigator.storage.persist(); if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => { }); if (local.helper) { await moveServer(); if (await syncNow(true)) { await leaveGoogle(); fillOnce(); planNow(); } keepPush(); } else if (!gated()) { fillOnce(); planNow(); } runSweep(); }
})();
