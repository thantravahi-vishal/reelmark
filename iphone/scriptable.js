// Reelmark for the Scriptable app. Keep this script to yourself: the line below opens your Reelmark library.
const ACCOUNT = __ACCOUNT__;
/* Opens Crunchyroll or Netflix in a hidden page of its own, reads your watch history there, and marks what is new in Reelmark.
   The first time it shows the login page. Your password goes only to that page; this script never sees it. */
const PAGE = __SERVICES__;
const SITES = { Crunchyroll: ['https://www.crunchyroll.com/', 'https://www.crunchyroll.com/login'], Netflix: ['https://www.netflix.com/settings/viewed', 'https://www.netflix.com/login'] };
const asked = JSON.stringify([args.shortcutParameter, args.plainTexts]).toLowerCase(), byItself = /crunchyroll|netflix/.test(asked), tapped = !!(args.queryParameters || {}).tap, LAST = 'reelmark last', inApp = config.runsInApp || config.runsFromHomeScreen;
let names = Object.keys(SITES).filter(n => asked.includes(n.toLowerCase())); const said = []; let name, KEY, bad = false; // both can be asked for in one run

// iPhone gives a widget no way to show a login page, so the widget only shows how it went last time. Tapping it does the update in the app.
function widget() {
  let last = null; try { last = JSON.parse(Keychain.get(LAST)); } catch (e) { }
  const w = new ListWidget(), text = (t, f, c) => { const x = w.addText(t); x.font = f; x.textColor = new Color(c); x.minimumScaleFactor = .7; };
  w.backgroundColor = new Color('#14151c'); const go = URLScheme.forRunningScript(); w.url = go + (go.includes('?') ? '&' : '?') + 'tap=1';
  text('Reelmark', Font.boldSystemFont(16), '#ffffff'); w.addSpacer(6);
  text(last ? last.text : 'Tap to update', Font.systemFont(14), last && last.bad ? '#ff9d85' : '#f4f4f8');
  if (last) { w.addSpacer(6); const d = new DateFormatter(); d.useShortDateStyle(); d.useShortTimeStyle(); text(d.string(new Date(last.at)), Font.systemFont(12), '#a6a9b8'); }
  return w;
}
const remember = (text, bad) => { try { Keychain.set(LAST, JSON.stringify({ at: Date.now(), text, bad: !!bad })); } catch (e) { } };
async function tell(title, body) { console.log(title + '. ' + body); const n = new Notification(); n.title = title; n.body = body; await n.schedule(); }
// A plain text page of the same site is enough to ask from. The full page runs the site's own scripts, and Scriptable lists their errors as if they were ours.
async function history(web, since) { const r = await readFrom(web, SITES[name][0].match(/^https:\/\/[^\/]+/)[0] + '/robots.txt', since); return r.error ? readFrom(web, SITES[name][0], since) : r; }
async function readFrom(web, page, since) {
  try { await web.loadURL(page); } catch (e) { return { error: String(e.message || e) }; }
  return JSON.parse(await web.evaluateJavaScript('(() => {' + PAGE + '\n' + name + '.history(' + since + ').then(l => completion(JSON.stringify({ list: l })), e => completion(JSON.stringify({ error: String(e.message || e) }))); })(); 0', true));
}
async function send(items) {
  const r = new Request(ACCOUNT.url + '?f=scrobble&k=' + encodeURIComponent(ACCOUNT.k)); r.method = 'POST'; r.headers = { 'Content-Type': 'text/plain' }; r.body = JSON.stringify({ items });
  let j; try { j = JSON.parse(await r.loadString()); } catch (e) { throw new Error('Your library could not be reached. It will try again next time.'); }
  if (j.error) throw new Error(/no longer valid/.test(j.error) ? 'Copy the script from Reelmark again, because its login has ended.' : j.error); if (!j.items) throw new Error('Your Google script needs its newest version.'); return j.items;
}
// Run by hand it asks which one. A tap on the widget updates what has worked here before.
async function choose() {
  if (tapped || !inApp) return ['Crunchyroll'].concat(Keychain.contains('reelmark since Netflix') ? ['Netflix'] : []);
  const a = new Alert(); a.title = 'Update Reelmark'; a.message = 'Which history should it read?'; a.addAction('Crunchyroll'); a.addAction('Netflix'); a.addAction('Both'); a.addCancelAction('Cancel');
  return [['Crunchyroll'], ['Netflix'], ['Crunchyroll', 'Netflix']][await a.presentAlert()] || [];
}
async function run() {
  KEY = 'reelmark since ' + name;
  const web = new WebView(), since = Keychain.contains(KEY) ? +Keychain.get(KEY) : Date.now() - 14 * 864e5; let r = await history(web, since);
  const out = () => /answer 40[013]/.test(r.error || '');
  if (out() || (r.error && inApp && name === 'Netflix' && !Keychain.contains(KEY))) { // not logged in here yet. Netflix may say so in other ways the first time
    if (!inApp) throw new Error('Log in to ' + name + ' first: open Scriptable and run Reelmark there. In a shortcut, turn on Open When Run (Run In App in older versions).');
    await web.loadURL(SITES[name][1]); await web.present(true); r = await history(web, since);
    if (out()) throw new Error('You are not logged in to ' + name + ' yet (' + r.error + '). Run this again and log in.');
  }
  if (r.error) throw new Error('The ' + name + ' history could not be read (' + r.error + ').');
  const list = r.list.map(i => ({ ...i, service: name })).sort((a, b) => a.at - b.at), n = { marked: 0, known: 0, waiting: 0, none: 0 }, done = [];
  for (let i = 0; i < list.length; i += 20) {
    const some = list.slice(i, i + 20); (await send(some)).forEach((x, k) => { n[x in n ? x : 'none']++; if (x === 'marked') done.push(some[k].type === 'movie' ? some[k].title : some[k].title + ' S' + some[k].season + ' E' + some[k].episode); });
    Keychain.set(KEY, String(some[some.length - 1].at)); // only what has arrived counts as done
  }
  if (!Keychain.contains(KEY)) Keychain.set(KEY, String(since)); // it worked, even with nothing to read
  const more = [n.waiting ? n.waiting + ' more will be added when you open Reelmark.' : '', n.none ? n.none + ' not found in your library.' : ''].filter(Boolean).join(' ');
  said.push(done.length ? done.length + ' marked from ' + name + ': ' + done[done.length - 1] : 'Up to date with ' + name);
  if (done.length || more) await tell(done.length ? done.length + ' marked from ' + name : name + ' history read', [done.slice(-5).join(', '), more].filter(Boolean).join('. '));
  else if (byItself) console.log('Up to date.'); else await tell('Up to date', 'Nothing new on ' + name + '.');
}
if (config.runsInWidget) Script.setWidget(widget());
else {
  if (!names.length) names = await choose();
  for (name of names) try { await run(); } catch (e) { const t = String(e.message || e); bad = true; said.push(t); await tell('Reelmark could not update', t); } // trouble with one does not stop the other
  if (said.length) remember(said.join('. '), bad);
}
Script.complete();
if ((byItself || tapped) && inApp) App.close(); // started from the widget, a shortcut or an automation, so go back to where you were
