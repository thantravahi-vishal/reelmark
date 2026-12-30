// __HEAD__
const ACCOUNT = __ACCOUNT__;
/* Opens Crunchyroll, Netflix or Prime Video in a hidden page of its own, reads your watch history there, and marks what is new in Reelmark.
   The first time it shows the login page. Your password goes only to that page; this script never sees it. */
const PAGE = __SERVICES__;
const SITES = { Crunchyroll: ['https://www.crunchyroll.com/', 'https://www.crunchyroll.com/login'], Netflix: ['https://www.netflix.com/settings/viewed', 'https://www.netflix.com/account'], Prime: ['https://www.primevideo.com/settings/watch-history', 'https://www.primevideo.com/settings/watch-history'] };
const asked = JSON.stringify([args.shortcutParameter, args.plainTexts, Script.name()]).toLowerCase(), tapped = !!(args.queryParameters || {}).tap, LAST = 'reelmark last', inApp = config.runsInApp || config.runsFromHomeScreen;
// A shortcut's text says what to read, or the script's own name does: a copy named Reelmark Netflix reads Netflix.
let names = Object.keys(SITES).filter(n => asked.includes(n.toLowerCase())); const said = [], beats = []; const MINE = 'reelmark Netflix profile', PRIME = 'reelmark since Prime'; let name, KEY, bad = false, shown = false, old = false; const extra = []; // both can be asked for in one run

/* The downloaded file has no login in it. The first run asks for a code from Reelmark, and the login it brings stays in this iPhone's Keychain,
   where every copy of the script finds it. So the file itself can be given to anyone. */
const LOGIN = 'reelmark login', shared = !ACCOUNT.k; if (shared && Keychain.contains(LOGIN)) ACCOUNT.k = Keychain.get(LOGIN);
const forget = () => { ACCOUNT.k = ''; if (Keychain.contains(LOGIN)) Keychain.remove(LOGIN); };
async function connect() {
  if (!inApp) { await tell('Reelmark needs a code', 'Open Scriptable and run Reelmark there once.'); return false; }
  for (let why = ''; ;) {
    const a = new Alert(); a.title = 'Connect to Reelmark'; a.message = (why ? why + '\n\n' : '') + 'Open Reelmark and log in. In Setup, under Watch history, tap Get a code. Then type the code here.'; a.addTextField('Code', ''); a.addAction('Connect'); a.addCancelAction('Cancel'); if (await a.presentAlert() < 0) return false;
    const r = new Request(ACCOUNT.url); r.method = 'POST'; r.timeoutInterval = 20; r.headers = { 'Content-Type': 'text/plain' }; r.body = JSON.stringify({ do: 'pair', code: a.textFieldValue(0) });
    try { const j = JSON.parse(await r.loadString()); if (j.token) { Keychain.set(LOGIN, j.token); ACCOUNT.k = j.token; return true; } why = j.error || 'That did not work.'; } catch (e) { why = 'Reelmark could not be reached.'; }
  }
}

/* The widget: what to watch next, with a button to mark each episode. iPhone gives a widget no way to show a login page, so reading your
   history happens in the app: tap the widget anywhere else for that. */
const ROWS = 'reelmark next', action = String((args.widgetAction && args.widgetAction.id) || ''), marking = String((args.queryParameters || {}).mark || ''), HERE = URLScheme.forRunningScript(), link = q => HERE + (HERE.includes('?') ? '&' : '?') + q;
async function rows(tap) { // says what was tapped, and gets the list as it is after that
  const r = new Request(ACCOUNT.url); r.method = 'POST'; r.timeoutInterval = 20; r.headers = { 'Content-Type': 'text/plain' }; r.body = JSON.stringify({ k: ACCOUNT.k, do: 'widget', tap });
  const j = JSON.parse(await r.loadString()); if (shared && /no longer valid/.test(j.error)) forget(); if (!j.rows) throw new Error(j.error || 'No answer.'); j.at = Date.now(); try { Keychain.set(ROWS, JSON.stringify(j)); } catch (e) { } return j;
}
const style = (o, l) => { for (const k in l) try { o[k] = l[k]; } catch (e) { } return o; }, quietly = f => { try { return f(); } catch (e) { return null; } };
async function widget(tap) {
  let list = null, stale = false, last = quietly(() => JSON.parse(Keychain.get(LAST)));
  try { list = await rows(tap); } catch (e) { stale = true; list = quietly(() => JSON.parse(Keychain.get(ROWS))); }
  const w = new ListWidget(), size = config.widgetFamily || 'medium', small = size === 'small', big = /large/i.test(size), room = small ? 1 : big ? 6 : 3;
  const text = (on, t, f, c, lines) => style(on.addText(t), { font: f, textColor: new Color(c), minimumScaleFactor: .75, lineLimit: lines || 1 });
  const button = (on, title, id, gold) => quietly(() => style(on.addButton(title, { id }), { font: Font.boldSystemFont(gold ? 15 : 12), textColor: new Color(gold ? '#1d1407' : '#e6ad5e'), titleColor: new Color(gold ? '#1d1407' : '#e6ad5e'), tintColor: new Color('#e6ad5e'), backgroundColor: new Color(gold ? '#e6ad5e' : '#2a2d30'), cornerRadius: 14 }));
  w.backgroundColor = new Color('#0c1112'); w.url = link('tap=1'); w.refreshAfterDate = new Date(Date.now() + 18e5); quietly(() => w.setPadding(12, 14, 10, 14));
  const time = t => { const d = new DateFormatter(); d.useNoDateStyle(); d.useShortTimeStyle(); return d.string(new Date(t)); };
  if (!list) { text(w, 'Reelmark', Font.boldSystemFont(16), '#ffffff'); w.addSpacer(6); text(w, shared && !ACCOUNT.k ? 'Tap to connect' : last ? last.text : 'Tap to update', Font.systemFont(14), last && last.bad ? '#ff9d85' : '#f3f3f4', 4); return w; } // no list yet, or an older Google script
  const some = list.rows.slice(0, room), pics = await Promise.all(some.map(x => /^https:/.test(x.img) ? new Request(x.img.replace('/w342/', '/w154/')).loadImage().catch(() => null) : null));
  if (big) { text(w, 'Watch next', Font.boldSystemFont(16), '#e6ad5e'); w.addSpacer(8); }
  if (!some.length) { w.addSpacer(); text(w, 'All caught up', Font.boldSystemFont(16), '#ffffff'); w.addSpacer(); }
  some.forEach((x, i) => {
    const tapId = 'mark|' + x.id + '|' + x.key, label = x.label + (x.left > 1 ? ' · ' + x.left + ' left' : '');
    if (small) { text(w, x.title, Font.boldSystemFont(15), '#ffffff', 2); w.addSpacer(3); text(w, label, Font.systemFont(13), '#a3a6ab'); w.addSpacer(); button(w, '✓ Watched', tapId, true); return; }
    const row = w.addStack(); quietly(() => row.centerAlignContent()); if (pics[i]) { const p = style(row.addImage(pics[i]), { cornerRadius: 5 }); quietly(() => { p.imageSize = new Size(24, 36); }); quietly(() => p.applyFillingContentMode()); row.addSpacer(10); }
    const col = row.addStack(); quietly(() => col.layoutVertically()); text(col, x.title, Font.boldSystemFont(14), '#ffffff'); text(col, label + (x.name ? ' · ' + x.name : ''), Font.systemFont(12), '#a3a6ab'); row.addSpacer();
    if (!button(row, '✓', tapId, true)) { row.url = link('mark=' + encodeURIComponent(tapId)); text(row, '✓', Font.boldSystemFont(20), '#e6ad5e'); } // before iOS 17 or Scriptable 1.8, the row itself marks it
    if (i < some.length - 1 || big) w.addSpacer(big ? 9 : 5);
  });
  w.addSpacer(); if (small && !list.undo) return w;
  const foot = w.addStack(); quietly(() => foot.centerAlignContent()); if (list.undo) { if (!small) { text(foot, list.undo + ' is marked', Font.systemFont(11), '#a3a6ab'); foot.addSpacer(); } button(foot, 'Undo', 'undo', false); }
  else text(foot, stale ? 'Offline. List from ' + time(list.at) : last && last.bad ? 'Tracking needs you. Tap here.' : last ? 'History read ' + time(last.at) : 'Tap to read your history', Font.systemFont(11), last && last.bad && !stale ? '#ff9d85' : '#a3a6ab');
  return w;
}
const remember = (text, bad) => { try { Keychain.set(LAST, JSON.stringify({ at: Date.now(), text, bad: !!bad })); } catch (e) { } };
async function tell(title, body) { console.log(title + '. ' + body); const n = new Notification(); n.title = title; n.body = body; await n.schedule(); }
// A plain text page of the same site is enough to ask from. The full page runs the site's own scripts, and Scriptable lists their errors as if they were ours.
async function history(web, since, mine = '') { const r = await readFrom(web, SITES[name][0].match(/^https:\/\/[^\/]+/)[0] + '/robots.txt', since, mine); return r.error ? readFrom(web, SITES[name][0], since, mine) : r; }
async function readFrom(web, page, since, mine) {
  try { await web.loadURL(page); } catch (e) { return { error: String(e.message || e) }; }
  return JSON.parse(await web.evaluateJavaScript('(() => {' + PAGE + '\n' + 'const unsure = []; ' + name + '.history(' + since + ', ' + JSON.stringify(mine) + ', unsure).then(l => completion(JSON.stringify({ list: l, unsure })), e => completion(JSON.stringify({ error: String(e.message || e) }))); })(); 0', true));
}
// Once a week: what Crunchyroll offers in your country, so Reelmark can say where a title streams without guessing. It never gets in the way of your history.
async function stock() {
  const AT = 'reelmark shelf', due = Keychain.contains(AT) ? +Keychain.get(AT) : 0; if (Date.now() < due) return; Keychain.set(AT, String(Date.now() + 864e5)); // after trouble, again tomorrow
  try {
    const web = new WebView(); await web.loadURL('https://www.crunchyroll.com/robots.txt');
    const r = JSON.parse(await web.evaluateJavaScript('(() => {' + PAGE + '\n' + 'Crunchyroll.catalogue().then(x => completion(JSON.stringify(x)), e => completion(JSON.stringify({ error: String(e.message || e) }))); })(); 0', true)); if (r.error) throw new Error(r.error);
    const j = JSON.parse(await post({ shelf: r })); if (!j.ok) throw new Error(j.error || 'not saved'); Keychain.set(AT, String(Date.now() + 7 * 864e5)); console.log('Crunchyroll catalogue for ' + r.country + ': ' + j.n + ' names.');
  } catch (e) { console.log('Crunchyroll catalogue: ' + (e.message || e)); }
}
const post = body => { const r = new Request(ACCOUNT.url + '?f=scrobble&k=' + encodeURIComponent(ACCOUNT.k)); r.method = 'POST'; r.headers = { 'Content-Type': 'text/plain' }; r.body = JSON.stringify(body); return r.loadString(); };
async function send(items) {
  let j; try { j = JSON.parse(await post({ items })); } catch (e) { throw new Error('Your library could not be reached. It will try again next time.'); }
  if (shared && /no longer valid/.test(j.error)) { forget(); throw new Error('Its login has ended. Run Reelmark in Scriptable once more and type a new code.'); }
  if (j.error) throw new Error(/no longer valid/.test(j.error) ? 'Copy the script from Reelmark again, because its login has ended.' : j.error); if (!j.items) { old = true; throw new Error('It read your history, but your Google script is an older version that cannot save it. Open Reelmark, Setup, and follow the steps at the top. Then run this again. Nothing is lost.'); } return j.items;
}
// A Netflix account is shared, so only the profile whose history page was open when the page was closed is ever read.
const ask = (title, message, ...buttons) => { const a = new Alert(); a.title = title; a.message = message; for (const b of buttons) a.addAction(b); return a.presentAlert(); };
async function profile(web) {
  const x = JSON.parse(await web.evaluateJavaScript('completion(JSON.stringify({ url: location.pathname + location.search, rows: !!document.querySelector(".retableRow, [data-uia=activity-row]"), html: (/"userInfo":\\{"data":\\{[^}]*"userGuid":"(.*?)"/.exec(document.documentElement.innerHTML) || [])[1] || "" })); 0', true));
  const id = (/[A-Z0-9]{20,}/.exec(x.url) || [])[0] || (x.rows ? x.html : '');
  if (!id) throw new Error('No Netflix profile was chosen, so nothing was read. Run it again, open Manage Account, Profiles, your profile, Viewing activity, and close the page there.');
  return id;
}
async function run() {
  KEY = 'reelmark since ' + name; const SURE = 'reelmark ' + name + ' profile checked';
  const web = new WebView(), shared = name === 'Netflix', recent = Date.now() - 14 * 864e5; let since = Keychain.contains(KEY) ? +Keychain.get(KEY) : recent, mine = shared && Keychain.contains(MINE) ? Keychain.get(MINE) : '', r = (shared && !mine) || (name === 'Prime' && !Keychain.contains(KEY) && inApp) ? { error: 'answer 401' } : await history(web, since, mine);
  const out = () => /answer 40[013]/.test(r.error || '');
  if (out()) { // not logged in here yet, or no profile chosen
    if (!inApp) throw new Error('Log in to ' + name + ' first: open Scriptable and run Reelmark there. In a shortcut, turn on Open When Run (Run In App in older versions).');
    if (shared && !mine) await ask('Choose your Netflix profile', 'On the next page, log in if it asks. Open Profiles, your own profile, then Viewing activity. When you see your own history, close the page.', 'Continue');
    if (name === 'Prime' && !Keychain.contains(KEY)) await ask('Choose your Prime Video profile', 'On the next page, log in if it asks and switch to your own profile. When you see your own watch history, close the page.', 'Continue');
    shown = true; await web.loadURL(SITES[name][1]); await web.present(true);
    if (name === 'Prime' && Keychain.contains(SURE)) Keychain.remove(SURE); // a new login may be another profile
    if (shared && !mine) { mine = await profile(web); since = recent; Keychain.set(KEY, String(since)); if (Keychain.contains(SURE)) Keychain.remove(SURE); }
    r = await history(web, since, mine);
    if (out()) throw new Error('You are not logged in to ' + name + ' yet (' + r.error + '). Run this again and log in.');
  }
  if (r.error) throw new Error('The ' + name + ' history could not be read (' + r.error + ').');
  if (name !== 'Crunchyroll') {
    const seen = r.list.concat(r.unsure || []); if (seen.length && !Keychain.contains(SURE)) { // nothing is marked until the person has seen whose history it is
      if (!inApp) throw new Error('Open Scriptable and run Reelmark there once, to confirm your ' + name + ' profile.');
      const some = seen.slice(0, 6).map(i => i.type === 'movie' ? i.title : i.title + ' S' + i.season + ' E' + i.episode).join('\n');
      if (await ask('Did you watch these?', some, 'Yes, mark them', 'No, wrong profile') !== 0) { if (shared && Keychain.contains(MINE)) Keychain.remove(MINE); if (!shared && Keychain.contains(KEY)) Keychain.remove(KEY); throw new Error('Nothing was marked. Run it again and choose your own ' + name + ' profile.'); }
      Keychain.set(SURE, '1'); shown = true;
    }
    if (shared) Keychain.set(MINE, mine);
  }
  const label = i => i.type === 'movie' ? i.title : i.title + ' S' + i.season + ' E' + i.episode, doubt = (r.unsure || []).filter(i => i.at > recent), hold = Math.min(Infinity, ...doubt.map(i => i.at - 1));
  const SENT = 'reelmark sent ' + name, sent = Keychain.contains(SENT) ? JSON.parse(Keychain.get(SENT)) : [];
  const list = r.list.filter(i => !sent.includes(i.at)).map(i => ({ ...i, service: name })).sort((a, b) => a.at - b.at), n = { marked: 0, known: 0, waiting: 0, none: 0 }, done = [];
  for (let i = 0; i < list.length; i += 20) {
    const some = list.slice(i, i + 20); (await send(some)).forEach((x, k) => { n[x in n ? x : 'none']++; if (x === 'marked') done.push(some[k].type === 'movie' ? some[k].title : some[k].title + ' S' + some[k].season + ' E' + some[k].episode); });
    Keychain.set(KEY, String(Math.max(since, Math.min(hold, some[some.length - 1].at)))); // only what has arrived counts as done, and a title that may not be finished is looked at again next time
    if (hold < Infinity) { sent.push(...some.map(i => i.at)); Keychain.set(SENT, JSON.stringify(sent.slice(-200))); } // without sending the others twice
  }
  if (!Keychain.contains(KEY)) Keychain.set(KEY, String(since)); // it worked, even with nothing to read
  const TOLD = 'reelmark unsure ' + name, told = Keychain.contains(TOLD) ? JSON.parse(Keychain.get(TOLD)) : [], fresh = doubt.filter(i => !told.includes(label(i))).map(label); if (fresh.length) Keychain.set(TOLD, JSON.stringify(told.concat(fresh).slice(-60))); // said once for each
  const more = [fresh.length ? name + ' does not say how far you got in ' + fresh.slice(0, 5).join(', ') + '. Mark it in Reelmark if you finished it.' : '', n.waiting ? n.waiting + ' more will be added when you open Reelmark.' : '', n.none ? n.none + ' not found in your library.' : ''].filter(Boolean).join(' ');
  said.push(done.length ? done.length + ' marked from ' + name + ': ' + done[done.length - 1] : 'Up to date with ' + name);
  if (n.known) extra.push(n.known + ' from ' + name + ' were marked before.'); if (more) extra.push(name + ': ' + more);
  if (done.length || more) await tell(done.length ? done.length + ' marked from ' + name : name + ' history read', [done.slice(-5).join(', '), more].filter(Boolean).join('. '));
  else if (!tapped && !shown) console.log('Up to date.'); else await tell('Up to date', 'Nothing new on ' + name + '.');
}
if (config.runsInWidget || action) Script.setWidget(await widget(action));
else if (!ACCOUNT.k && !await connect()) console.log('Not connected.');
else if (marking) { try { const j = await rows(marking); await tell('Marked as watched', j.undo || ''); } catch (e) { await tell('Not marked', 'Your library could not be reached. Try again.'); } }
else {
  if (!names.length) names = ['Crunchyroll'].concat(Keychain.contains(MINE) ? ['Netflix'] : [], Keychain.contains(PRIME) ? ['Prime'] : []); // never a question, because an automation has nobody to answer it
  for (name of names) try { await run(); beats.push({ name, ok: true }); } catch (e) { const t = String(e.message || e); bad = true; beats.push({ name, ok: false, why: t }); said.push(t); await tell('Reelmark could not update', t); } // trouble with one does not stop the other
  try { await post({ beat: beats }); } catch (e) { } // so Reelmark can tell you when a service has gone quiet
  if (beats.some(b => b.name === 'Crunchyroll' && b.ok)) await stock();
  if (said.length) remember(said.join('. '), bad);
  if (inApp && (shown || old || !asked.includes('"reelmark"'))) await ask(bad ? 'Reelmark could not update' : 'Reelmark is updated', [...new Set([...said, ...extra])].join('\n\n'), 'OK'); // someone is looking, and a notification is easy to miss
}
Script.complete();
if (inApp) App.close(); // mostly started by the widget, a shortcut or an automation, so get out of the way
