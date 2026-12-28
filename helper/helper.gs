/* ============================================================
   REELMARK GOOGLE HELPER
   1. Go to script.google.com, make a new project, and paste this whole file over what is there.
   2. Deploy, New deployment, type "Web app". Execute as: Me. Who has access: Anyone. Then allow access.
   3. Open the web app link it gives you. It shows your private helper link, once. Paste that in Reelmark, Setup.
   For MyAnimeList: make a free app at myanimelist.net/apiconfig (type "other", redirect URL = your web app link),
   paste its Client ID between the quotes below, then Deploy, Manage deployments, Edit, New version.
   Updating later? Paste the new script over the old one, save, choose startEmails above and press Run.
   Then Deploy, Manage deployments, Edit, Version: New version, Deploy. Your link and your data stay the same.
   Lost your link? Choose resetLink above, press Run, then open the web app link again within 15 minutes.
   ============================================================ */
var MAL_CLIENT_ID = '';

function resetLink() { who = ''; props().deleteProperty('token'); props().setProperty('resetUntil', String(Date.now() + 9e5)); }
function json(o) { return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON); }
function page(title, body) { return HtmlService.createHtmlOutput('<meta name="viewport" content="width=device-width,initial-scale=1"><body style="font:17px/1.5 system-ui;max-width:560px;margin:40px auto;padding:0 20px"><h2>' + xml(title) + '</h2>' + body + '</body>').addMetaTag('viewport', 'width=device-width,initial-scale=1').setTitle('Reelmark helper'); }
function folder() { var id = props().getProperty('folder'); if (id) { try { return DriveApp.getFolderById(id); } catch (e) { } } var f = DriveApp.createFolder('Reelmark'); props().setProperty('folder', f.getId()); return f; }
function file() { var f = folder(), id = props().getProperty('file'); if (id) { try { return DriveApp.getFileById(id); } catch (e) { } } var x = f.createFile('reelmark-library' + (who ? '-' + person().name : '') + '.json', '', 'application/json'); props().setProperty('file', x.getId()); return x; }
function readLibrary() { var t = file().getBlob().getDataAsString('UTF-8'); return t ? JSON.parse(t) : null; }
function writeLibrary(s) { file().setContent(JSON.stringify(s)); var r = rev() + 1; props().setProperty('rev', String(r)); return r; }
function rev() { return +(props().getProperty('rev') || 0); }
function locked(f) { var l = LockService.getScriptLock(); l.waitLock(25000); try { return f(); } finally { l.releaseLock(); } }

function startTimers() {
  ScriptApp.getProjectTriggers().forEach(function (x) { ScriptApp.deleteTrigger(x); });
  ScriptApp.newTrigger('dailyEmail').timeBased().everyDays(1).atHour(8).create();
  ScriptApp.newTrigger('monthlyBackup').timeBased().onMonthDay(1).atHour(6).create();
  ScriptApp.newTrigger('tick').timeBased().everyMinutes(5).create();
}
function firstOpen() {
  return locked(function () {
    // Only a brand new script, or one just reset by its owner, gives out the link.
    if (props().getProperty('token') || (props().getProperty('file') && Date.now() > +(props().getProperty('resetUntil') || 0))) return page('This helper is already connected', '<p>To get a new link, open the script, choose <b>resetLink</b>, press Run, and open this page again within 15 minutes.</p>');
    var t = newToken(), n = String(Date.now()); file(); props().deleteProperty('resetUntil');
    startTimers(); if (!props().getProperty('since')) props().setProperties({ since: n, toldUntil: n }); pushKeys();
    return page('Your helper is ready', '<p>Copy this private link and paste it in Reelmark, under You, Setup, Google helper. It is shown only this once.</p><textarea rows="5" style="width:100%;font:15px monospace" readonly>' + xml(ScriptApp.getService().getUrl() + '?k=' + t) + '</textarea>');
  });
}

function doGet(e) {
  var q = e.parameter || {}; who = '';
  if (q.state && (q.code || q.error)) return malReturn(q);
  if (!q.k) return firstOpen();
  if (!allowed(q.k)) return json({ error: 'This helper link is no longer valid.' });
  if (q.f === 'scrobble') return json(scrobble(q));
  if (q.f === 'say') return ContentService.createTextOutput(say(q.q)).setMimeType(ContentService.MimeType.TEXT);
  var s = readLibrary() || newState(), now = Date.now();
  if (q.f === 'ical') return ContentService.createTextOutput(makeICS(s, now)).setMimeType(ContentService.MimeType.ICAL);
  if (q.f === 'rss') return ContentService.createTextOutput(makeRSS(s, now)).setMimeType(ContentService.MimeType.RSS);
  if (q.f === 'csv') return ContentService.createTextOutput(makeHistoryCSV(s)).setMimeType(ContentService.MimeType.CSV);
  if (q.f === 'json') return json({ items: Object.keys(s.items).map(function (i) { return s.items[i]; }).filter(function (i) { return i.list && (!q.list || i.list === q.list) && (!q.kind || i.kind === q.kind); }).map(function (i) {
    var p = progress(i, now); return { id: i.id, title: i.title, kind: i.kind, year: i.year, list: i.list, rating: i.rating || null, favourite: !!i.fav, watched: p.seen, aired: p.aired, ids: i.ids, watchedAt: i.seen }; }) });
  return page('Reelmark helper', '<p>Working. Paste this link in Reelmark to connect.</p>');
}
function doPost(e) {
  try {
    var q = e.parameter || {}, text = (e.postData && e.postData.contents) || '';
    if (q.f === 'scrobble') {
      if (!allowed(q.k)) return json({ error: 'This helper link is no longer valid.' });
      if (q.payload) text = q.payload; // Plex sends a form with a "payload" part
      else if (/name="payload"/.test(text)) text = text.split('name="payload"')[1].replace(/^[\s\S]*?\r?\n\r?\n/, '').split(/\r?\n--/)[0];
      return json(scrobble(JSON.parse(text)));
    }
    var b = JSON.parse(text); who = ''; if (b.do === 'login') return json(login(b)); if (b.do === 'join') return json(join(b)); if (b.do === 'shared') return json(shared(b));
    if (!allowed(b.k)) return json({ error: 'This helper link is no longer valid.' });
    var f = { ping: function () { return { ok: true }; }, pull: function () { return locked(function () { return { rev: rev(), state: readLibrary(), beats: beats(), missed: missed() }; }); }, missed: missed, push: push, clearInbox: function (b) { return locked(function () { inbox(inbox().filter(function (x) { return b.ts.indexOf(x.ts) < 0; })); return { ok: true }; }); },
      backup: function () { saveBackup(); return { ok: true }; }, note: function () { return JSON.parse(props().getProperty('note') || '{}'); }, pushSave: pushSave, pushDrop: pushDrop, pushTest: pushTest, malLogin: malLogin, malList: malList, malUpdate: malUpdate,
      account: account, setEmail: setEmail, logoutOthers: logoutOthers, listPeople: listPeople, invite: invite, removePerson: removePerson, share: share, unshare: unshare,
      widget: widget, forgetBeat: forgetBeat, dailies: dailies, daily: daily, together: together }[b.do];
    return json(f ? f(b) : { error: 'Unknown request.' });
  } catch (x) { return json({ error: String(x.message || x) }); }
}
function push(b) {
  return locked(function () {
    if (b.rev !== rev()) return { conflict: true, rev: rev(), state: readLibrary() };
    if (!b.state || b.state.v !== 1 || !b.state.items) throw new Error('That library could not be read.');
    var c = b.cfg || {}; ['tmdb', 'country', 'site'].forEach(function (k) { if (typeof c[k] === 'string' && c[k] !== (props().getProperty(k) || '')) props().setProperty(k, c[k]); });
    var r = writeLibrary(b.state); setNext(b.state); return { rev: r, inbox: inbox(), pushKey: b64u(pushKeys().pub), me: about() };
  });
}
function scrobble(b) {
  if (b.beat) return beat(b.beat);
  if (b.items) return { items: report(b.items.slice(0, 40)) }; // the browser tracker sends several at once
  var q = readScrobble(b); if (!q) return { ignored: true };
  var r = report([b])[0]; return r === 'waiting' ? { ok: true, waiting: q.title } : { ok: true, marked: q.title };
}
/* Says for each viewing: marked, known (marked before), waiting (the app looks it up next time it opens) or none. */
function report(list) {
  return locked(function () {
    var s = readLibrary() || newState(), now = Date.now(), changed = settle(s) > 0, wait = inbox(), had = wait.length;
    if (had + list.length > WAIT_MAX) { if (changed) { writeLibrary(s); setNext(s); } throw new Error('Too much is waiting to be added. Open Reelmark once, then run this again. Nothing is lost.'); }
    var out = list.map(function (b) {
      var q = readScrobble(b); if (!q) return 'none';
      var at = +b.at > now - 400 * DAY && +b.at < now ? +b.at : now, it = findItem(s, q), old = it && JSON.stringify([it.seen, it.rewatches]);
      if (it && applyScrobble(s, q, at)) { if (JSON.stringify([it.seen, it.rewatches]) === old) return 'known'; changed = true; return 'marked'; }
      if (it && (at < now - 14 * DAY || isMovie(it))) { if (b.service) return 'none'; } // too long ago to be an episode that is not listed yet
      q.ts = at; while (wait.some(function (x) { return x.ts === q.ts; })) q.ts++; wait.push(q); return 'waiting';
    });
    if (changed) { writeLibrary(s); setNext(s); } if (wait.length !== had) inbox(wait);
    if (had < WAIT_WARN && wait.length >= WAIT_WARN) notify({ id: '', title: wait.length + ' viewings are waiting', body: 'Open Reelmark so it can add them.' }, true);
    return out;
  });
}

function dailyEmail() { each(dayBackup); each(watchBeats); each(dayMail); }
function monthlyBackup() { each(function () { if (readLibrary()) saveBackup(); }); }
function dayMail() {
  var s = readLibrary(); if (!s || s.settings.dailyEmail === false) return;
  var a = new Date(); a.setHours(0, 0, 0, 0); var list = schedule(s, +a, +a + DAY, ['watching', 'plan', 'done']); if (!list.length) return;
  email({ subject: 'Airing today: ' + titleOf(list[0].it, s.settings.titleLang) + (list.length > 1 ? ' and ' + (list.length - 1) + ' more' : ''), htmlBody: '<div style="font:16px/1.6 sans-serif">' + list.map(function (x) {
    return '<p><b>' + xml(titleOf(x.it, s.settings.titleLang)) + '</b> ' + (x.ep ? xml(epLabel(x.ep) + (x.ep.name ? ': ' + x.ep.name : '')) : 'is released') + '<br>' + (x.allDay ? '' : Utilities.formatDate(new Date(x.t), Session.getScriptTimeZone(), 'h:mm a')) + (x.it.network ? ' ' + xml(x.it.network) : '') + '</p>'; }).join('') + '</div>' });
}
function saveBackup() {
  var s = readLibrary(); if (!s) throw new Error('There is nothing to back up yet.');
  var name = 'reelmark-backup-' + (who ? person().name + '-' : '') + localDay(Date.now()) + '.json', blob = Utilities.newBlob(JSON.stringify(s), 'application/json', name);
  folder().createFile(blob);
  var small = blob.getBytes().length > 15e6 ? Utilities.zip([blob], name + '.zip') : blob;
  email({ subject: 'Your Reelmark backup', body: 'Your library is attached' + (who ? '' : ', and a copy is in the Reelmark folder in your Google Drive') + '. To restore it, open Reelmark, You, Setup, and choose the file.', attachments: [small] });
}

/* MyAnimeList, through its official API */
var MAL = 'https://api.myanimelist.net/v2', MAL_AUTH = 'https://myanimelist.net/v1/oauth2/';
function malLogin() {
  if (!MAL_CLIENT_ID) throw new Error('Add your MyAnimeList Client ID at the top of the helper script first.');
  var v = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, ''), n = who + '.' + Utilities.getUuid(); props().setProperties({ malVerifier: v, malNonce: n });
  return { url: MAL_AUTH + 'authorize?response_type=code&client_id=' + encodeURIComponent(MAL_CLIENT_ID) + '&state=' + n + '&code_challenge=' + v + '&code_challenge_method=plain&redirect_uri=' + encodeURIComponent(ScriptApp.getService().getUrl()) };
}
function malReturn(q) {
  var id = String(q.state).split('.')[0]; who = everyone().indexOf(id) < 0 ? '' : id;
  if (q.state !== props().getProperty('malNonce')) return page('That sign-in has expired', '<p>Go back to Reelmark and connect again.</p>');
  props().deleteProperty('malNonce');
  if (q.error) return page('MyAnimeList was not connected', '<p>Access was not allowed.</p>');
  malToken({ grant_type: 'authorization_code', code: q.code, code_verifier: props().getProperty('malVerifier'), redirect_uri: ScriptApp.getService().getUrl() });
  return page('MyAnimeList is connected', '<p>Go back to Reelmark and tap Sync MyAnimeList now.</p>');
}
function malToken(p) {
  p.client_id = MAL_CLIENT_ID; var r = UrlFetchApp.fetch(MAL_AUTH + 'token', { method: 'post', payload: p, muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('MyAnimeList did not accept the sign-in. Connect it again.');
  var t = JSON.parse(r.getContentText()); props().setProperties({ malAccess: t.access_token, malRefresh: t.refresh_token, malUntil: String(Date.now() + (t.expires_in - 300) * 1000) });
}
function malFetch(url, opt) {
  if (!props().getProperty('malRefresh')) throw new Error('Connect MyAnimeList first.');
  if (Date.now() > +props().getProperty('malUntil')) malToken({ grant_type: 'refresh_token', refresh_token: props().getProperty('malRefresh') });
  opt = opt || {}; opt.headers = { Authorization: 'Bearer ' + props().getProperty('malAccess') }; opt.muteHttpExceptions = true;
  var r = UrlFetchApp.fetch(url, opt), c = r.getResponseCode();
  if (c === 401) throw new Error('MyAnimeList signed you out. Connect it again.');
  if (c >= 400) throw new Error('MyAnimeList answered with error ' + c + '.');
  return JSON.parse(r.getContentText());
}
function malList() {
  var out = {}, url = MAL + '/users/@me/animelist?fields=list_status,media_type&nsfw=true&limit=1000';
  while (url) { var r = malFetch(url); r.data.forEach(function (x) { var l = x.list_status; out[x.node.id] = { title: x.node.title, movie: x.node.media_type === 'movie', eps: l.num_episodes_watched, score: l.score, status: l.status }; }); url = r.paging && r.paging.next; }
  return { list: out };
}
function malUpdate(b) {
  b.items.forEach(function (x) { malFetch(MAL + '/anime/' + Number(x.id) + '/my_list_status', { method: 'patch', payload: { status: x.status, score: String(x.score), num_watched_episodes: String(x.eps) } }); Utilities.sleep(250); });
  return { ok: true };
}
