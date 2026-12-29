// ==UserScript==
// @name        Reelmark
// @description Marks what you finished on Crunchyroll and Netflix in your Reelmark library, whenever you open them in Safari.
// @version     1.0
// @match       https://thantravahi-vishal.github.io/reelmark/*
// @match       https://www.crunchyroll.com/*
// @match       https://www.netflix.com/*
// @updateURL   https://thantravahi-vishal.github.io/reelmark/reelmark.meta.js
// @downloadURL https://thantravahi-vishal.github.io/reelmark/reelmark.user.js
// @grant       GM.getValue
// @grant       GM.setValue
// @grant       GM.xmlHttpRequest
// @inject-into content
// @run-at      document-idle
// @noframes
// ==/UserScript==
(() => {
/* What is playing, and what was watched before. Used by the page script and by the worker.
   Netflix and Crunchyroll are asked with your own login, only for the title and the episode numbers. These are not official services for other apps, so they can change. */
const num = v => v === '' || v == null || isNaN(v) ? null : +v;
const getJson = async (url, o) => { const r = await fetch(url, { credentials: 'include', ...o }); if (!r.ok) throw new Error('answer ' + r.status); return r.json(); };

const Netflix = {
  known: {}, far: {}, mine: '', // mine: the id of one chosen profile, or empty for the active one
  async info(id) {
    if (this.known[id]) return this.known[id];
    const v = (await getJson('https://www.netflix.com/nq/website/memberapi/release/metadata?movieid=' + id)).video; if (!v) return null;
    const at = x => ({ long: num(x.runtime) || 0, left: x.bookmark || {} }); // the whole length, and where the profile that is open now stopped
    if (v.type !== 'show') { this.far[id] = at(v); return this.known[id] = { type: 'movie', title: v.title, year: num(v.year) }; }
    for (const s of v.seasons || []) for (const e of s.episodes || []) this.far[e.id || e.episodeId] = at(e), this.known[e.id || e.episodeId] = { type: 'episode', title: v.title, season: num(s.seq), episode: num(e.seq), name: e.title || '' };
    return this.known[id] || (this.known[v.currentEpisode] && String(v.id) === String(id) ? this.known[v.currentEpisode] : null);
  },
  // The history page's own request. It needs the profile's id, which the page names.
  async part(pg) {
    if (!this.guid) { const m = /"userInfo":\{"data":\{[^}]*"userGuid":"(.*?)"/.exec(await (await fetch('https://www.netflix.com/settings/viewed/' + this.mine, { credentials: 'include' })).text()); if (!m) throw new Error('answer 401'); this.guid = this.mine || m[1]; }
    const j = await getJson('https://www.netflix.com/api/aui/pathEvaluator/web/%5E2.0.0?method=call&callPath=' + encodeURIComponent('["aui","viewingActivity",' + pg + ',20]') + '&falcor_server=0.1.0', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'x-netflix.request.routing': '{"path":"/nq/aui/endpoint/%5E1.0.0-web/pathEvaluator","control_tag":"auinqweb"}' }, body: 'param=' + encodeURIComponent(JSON.stringify({ guid: this.guid })) });
    return j.jsonGraph.aui.viewingActivity.value.viewedItems || [];
  },
  /* How much of one history row was watched, from 0 to 1, or null when Netflix does not say. A film you only started is in the history too.
     The length in the row is not trusted alone: the title's own length counts when it is longer. */
  share(x) {
    const f = this.far[x.movieID] || { long: 0, left: {} }, long = Math.max(num(x.duration) || 0, f.long), w = num(f.left.watchedDate) || 0, when = w < 1e11 ? w * 1000 : w;
    const at = x.bookmark > 0 ? +x.bookmark : f.left.offset > 0 && Math.abs(when - x.date) < 72e5 ? +f.left.offset : 0; // the second one only if it is about this same viewing, not another profile's
    return at && long ? at / long : null;
  },
  // `unsure` collects what may not be finished, for whoever wants to say so.
  async history(since, mine, unsure = []) {
    const out = [], later = {}; this.guid = ''; this.mine = mine || ''; this.known = {}; this.far = {};
    for (let pg = 0; pg < 5; pg++) {
      const l = await this.part(pg);
      for (const x of l) { if (!(x.date > since)) return out; if (x.duration > 0 && x.bookmark > 0 && x.bookmark < x.duration * .85) continue; const i = await this.info(x.movieID); if (!i) continue;
        const p = this.share(x), n = i.season * 1e4 + i.episode, next = i.type === 'episode' && later[i.title] > n; if (i.type === 'episode') later[i.title] = Math.max(later[i.title] || 0, n); // newest first: a later episode was started after this one
        if (p === null ? next : p >= .85) out.push({ ...i, at: x.date }); else if (p === null) unsure.push({ ...i, at: x.date }); }
      if (l.length < 20) break;
    }
    return out;
  },
};
const Crunchyroll = {
  async token() { // the same request the site makes for itself when you are logged in
    if (this.t && this.t.until > Date.now()) return this.t;
    const id = (/"accountAuthClientId"\s*:\s*"([^"]+)"/.exec(await (await fetch('https://www.crunchyroll.com/', { credentials: 'include' })).text()) || [])[1]; if (!id) throw new Error('Crunchyroll changed its page');
    const ask = more => getJson('https://www.crunchyroll.com/auth/v1/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: 'Basic ' + btoa(id + ':') }, body: 'grant_type=etp_rt_cookie' + more });
    const r = await ask('').catch(() => ask('&device_id=' + crypto.randomUUID() + '&device_type=' + encodeURIComponent('Reelmark')));
    return this.t = { a: r.access_token, id: r.account_id, country: r.country || '', until: Date.now() + (r.expires_in - 60) * 1000 };
  },
  async ask(path) { const t = await this.token(); return getJson('https://www.crunchyroll.com/content/v2/' + path.replace('{me}', t.id), { headers: { Authorization: 'Bearer ' + t.a } }); },
  read(p) { const m = p && p.episode_metadata; if (m) { const e = num(m.episode_number) || num(m.sequence_number); return e && m.series_title ? { type: 'episode', title: m.series_title, season: num(m.season_number) || 1, seasonName: m.season_title || '', episode: e, name: p.title || '' } : null; } return p && p.type === 'movie' ? { type: 'movie', title: p.title } : null; },
  async info(id) { return this.read(((await this.ask('cms/objects/' + id + '?locale=en-US')).data || [])[0]); },
  async history(since) {
    const out = [];
    for (let pg = 1; pg < 6; pg++) {
      const l = (await this.ask('{me}/watch-history?page_size=50&page=' + pg + '&locale=en-US')).data || [];
      for (const x of l) { const at = Date.parse(x.date_played); if (!(at > since)) return out; const d = x.panel && x.panel.episode_metadata && x.panel.episode_metadata.duration_ms; if (!x.fully_watched && !(d && x.playhead * 1000 > d * .85)) continue; const i = this.read(x.panel); if (i) out.push({ ...i, at }); }
      if (l.length < 50) break;
    }
    return out;
  },
  // Every series Crunchyroll offers where you are. It has no list of countries, but it only shows what you can play.
  async catalogue() {
    const part = n => this.ask('discover/browse?type=series&sort_by=alphabetical&n=100&start=' + n + '&locale=en-US'), first = await part(0), total = +first.total || 0, got = [...(first.data || [])], from = []; for (let n = 100; n < Math.min(total, 6000); n += 100) from.push(n);
    while (from.length) (await Promise.all(from.splice(0, 4).map(part))).forEach(r => got.push(...(r.data || [])));
    if (got.length < total * .95) throw new Error('only ' + got.length + ' of ' + total); return { country: this.t.country, titles: [...new Set(got.flatMap(x => [x.title, String(x.slug_title || '').replace(/-/g, ' ')]).filter(Boolean))] };
  },
};

// Prime Video, for the iPhone script. The page names the part of the world your account belongs to.
const Prime = {
  async get(path) { const r = await fetch('https://www.primevideo.com/region/' + this.region + '/api/' + path, { credentials: 'include', headers: { 'x-requested-with': 'XMLHttpRequest' } }); if (!r.ok) throw new Error('answer ' + r.status); try { return await r.json(); } catch (e) { throw new Error('answer 401'); } }, // the login page instead of an answer
  async part(token) { const j = await this.get('getWatchHistorySettingsPage?widgetArgs=' + encodeURIComponent(JSON.stringify(token ? { nextToken: token } : {}))), w = (j.widgets || []).find(x => x.widgetType === 'watch-history'); if (!w) throw new Error('answer 401'); return (w.content || {}).content || {}; },
  async history(since) {
    const home = await (await fetch('https://www.primevideo.com/settings/watch-history', { credentials: 'include' })).text(), clean = t => new DOMParser().parseFromString(String((t && t.text) || ''), 'text/html').documentElement.textContent.trim(); let c, bad;
    for (const g of new Set([(/\/region\/(\w+)\//.exec(home) || [])[1], 'eu', 'na', 'fe'].filter(Boolean))) { this.region = g; try { c = await this.part(); break; } catch (e) { bad = bad || e; } }
    if (!c) throw bad;
    const all = [];
    for (let pg = 0; pg < 5; pg++) {
      let old = false; const add = (id, at, x) => { if (at > since) all.push([id, { ...x, at }]); else old = true; };
      for (const x of (c.titles || []).flatMap(d => d.titles || [])) {
        const title = clean(x.title); if (!title) continue; if (!(x.children || []).length) { add(x.gti, x.time, { type: 'movie', title }); continue; }
        const m = /^(.*?)\s*[-\u2013:,(]*\s*\b(?:season|series)\s+(\d+)\)?$/i.exec(title);
        for (const e of x.children) { const t = clean(e.title), p = /^(?:episode|ep\.?)\s*(\d+)\s*[:.\-\u2013]?\s*(.*)$/i.exec(t); add(e.gti, e.time, { type: 'episode', title: m && m[1] || title, season: m ? +m[2] : 1, episode: p ? +p[1] : 0, name: (p ? p[2] : t).replace(/^["\u201c]+|["\u201d]+$/g, '') }); }
      }
      if (old || !c.nextToken) break; c = await this.part(c.nextToken);
    }
    let done = {}; const ids = all.map(x => x[0]).filter(Boolean); // how far each one was watched; without an answer, being in the history counts
    try { if (ids.length) done = (await this.get('enrichItemMetadata?metadataToEnrich=' + encodeURIComponent('{"playback":true}') + '&titleIDsToEnrich=' + encodeURIComponent(JSON.stringify(ids)))).enrichments || {}; } catch (e) { }
    return all.filter(([id]) => { const p = done[id] && done[id].progress; return !p || !(p.percentage < 85); }).map(x => x[1]);
  },
};

/* Every other service: read the words the page itself shows about what is playing. */
const SE = [/\bS(?:eason)?\s*(\d{1,3})\s*[,:;|·•\-–]*\s*E(?:p(?:isode)?)?\.?\s*(\d{1,4})\b/i];
const numbers = t => { for (const r of SE) { const m = String(t || '').match(r); if (m) return { season: +m[1], episode: +m[2] }; } return null; };
const tidy = t => String(t || '').replace(/^\s*(watch|stream)\s+/i, '').replace(/\s*[|–-]\s*(prime video|jiohotstar|disney\+ hotstar|disney\+|hotstar|sonyliv|sony liv|zee5|apple tv\+?|netflix|crunchyroll).*$/i, '').replace(/\s+(online|full (movie|episode).*|all (seasons|episodes).*)$/i, '').replace(/\s*[,:|·•\-–(]*\s*(season\s*\d+|s\d+\s*e\d+|s\d+).*$/i, '').trim();
function readPage(doc, media) {
  const text = s => { const e = doc.querySelector(s); return e ? e.textContent.replace(/\s+/g, ' ').trim() : ''; };
  for (const s of doc.querySelectorAll('script[type="application/ld+json"]')) { // facts written for search engines
    let l; try { l = JSON.parse(s.textContent); } catch (e) { continue; }
    for (const x of [].concat(l['@graph'] || l)) { if (!x) continue; const season = x.partOfSeason && num(x.partOfSeason.seasonNumber), show = (x.partOfSeries || (x.partOfSeason && x.partOfSeason.partOfSeries) || {}).name; if (x['@type'] === 'TVEpisode' && show && num(x.episodeNumber)) return { type: 'episode', title: show, season: season || 1, episode: +x.episodeNumber, name: x.name || '' }; }
  }
  const prime = text('.atvwebplayersdk-title-text'); // Prime Video's player
  if (prime) { const sub = text('.atvwebplayersdk-subtitle-text'), n = numbers(sub); return n ? { type: 'episode', title: prime, ...n, name: sub.replace(SE[0], '').trim() } : sub ? null : { type: 'movie', title: prime }; }
  const lines = []; if (media && media.title) lines.push(media.title, media.artist, media.album);
  lines.push(doc.title, (doc.querySelector('meta[property="og:title"]') || {}).content);
  let n = null; for (const l of lines) if (n = numbers(l)) break;
  if (!n) { const w = doc.createTreeWalker(doc.body, 4); let seen = 0; for (let t; !n && seen < 1500 && (t = w.nextNode());) { const p = t.parentElement; if (t.data.trim().length < 3 || t.data.length > 80 || !p || /^(SCRIPT|STYLE|NOSCRIPT)$/.test(p.tagName) || p.closest('li,ul,[role=list],[class*=episode-list i],[class*=tray i]')) continue; seen++; n = numbers(t.data); } }
  const path = doc.location.pathname, slug = (path.match(/\/(?:shows|tv-shows|web-series|show|movies|movie)\/(?:details\/)?([a-z0-9-]{2,})/i) || [])[1], show = /\/(shows|tv-shows|web-series|show|episode)\//i.test(path);
  const word = slug && !/^\d+$/.test(slug) ? slug.replace(/-\d{4,}$/, '').replace(/-/g, ' ') : '';
  if (n) { const own = [media && media.artist, media && media.album, media && media.title].map(tidy).find(x => x && !numbers(x) && x.length > 1 && !(media && x === tidy(media.title) && (media.artist || media.album))); const t = show && word || own || tidy(doc.title); return t ? { type: 'episode', title: t, ...n, name: '' } : null; }
  if (show) return { type: 'episode', title: word || tidy(doc.title), season: null, episode: null };
  const t = tidy((media && media.title) || doc.title); return t && /\/movies?\//i.test(path) ? { type: 'movie', title: t } : null;
}
/* For the free Userscripts app in Safari. It uses the logins that are already in this browser: Reelmark's to know where to save, the service's to read its history. */
const DAYS = 864e5, HOST = location.hostname;
function say(text, bad) {
  let b = document.getElementById('reelmark-note'); if (!b) { b = document.createElement('div'); b.id = 'reelmark-note'; Object.assign(b.style, { position: 'fixed', top: '12px', left: '12px', right: '12px', zIndex: 2147483647, padding: '14px 18px', borderRadius: '16px', color: '#fff', font: '600 16px/1.4 -apple-system, sans-serif' }); b.onclick = () => b.remove(); document.documentElement.append(b); }
  b.textContent = 'Reelmark: ' + text; b.style.background = bad ? '#c0341d' : '#2f4dff'; clearTimeout(say.t); say.t = setTimeout(() => b.remove(), bad ? 15000 : 6000);
}
const send = (a, items) => new Promise((ok, no) => GM.xmlHttpRequest({ method: 'POST', url: a.url + '?f=scrobble&k=' + encodeURIComponent(a.k), headers: { 'Content-Type': 'text/plain' }, data: JSON.stringify({ items }), onload: r => { try { ok(JSON.parse(r.responseText)); } catch (e) { no(new Error('Your Google script gave no clear answer. Try again later.')); } }, onerror: () => no(new Error('Your library could not be reached. Check your internet.')) }));

async function connect() { // on the Reelmark page
  let last; const look = async () => {
    let l = {}; try { l = JSON.parse(localStorage.getItem('reelmark-local') || '{}'); } catch (e) { }
    const a = /^https:\/\/script\.google\.com\/\S+\/exec$/.test(l.helper || '') && l.token && !l.expired ? { url: l.helper, k: l.token } : null, now = JSON.stringify(a); if (now === last) return;
    await GM.setValue('account', a); last = now; document.documentElement.dataset.auto = a ? 'on' : 'waiting'; dispatchEvent(new Event('tracker'));
  }; await look(); setInterval(look, 3000);
}
async function update(name, service) {
  const a = await GM.getValue('account'), checked = await GM.getValue('checked ' + name) || 0; if (Date.now() - checked < 6e5) return;
  if (!a) return say('open Reelmark in Safari and log in once, so I know where to save.', true);
  let l; try { l = await service.history(await GM.getValue('since ' + name) || Date.now() - 14 * DAYS); }
  catch (e) { return /answer 40/.test(e.message) ? say('log in on ' + name + ' in Safari, then reload this page.', true) : say('the ' + name + ' history could not be read (' + e.message + ').', true); }
  l = l.map(i => ({ ...i, service: name })).sort((x, y) => x.at - y.at); const n = { marked: 0, known: 0, waiting: 0, none: 0 };
  for (let i = 0; i < l.length; i += 20) {
    const some = l.slice(i, i + 20), r = await send(a, some);
    if (r.error) throw new Error(/no longer valid/.test(r.error) ? 'Open Reelmark in Safari and log in again.' : r.error); if (!r.items) throw new Error('Your Google script needs its newest version.');
    r.items.forEach(x => { n[x in n ? x : 'none']++; }); await GM.setValue('since ' + name, some[some.length - 1].at); // only what has arrived counts as done
  }
  await GM.setValue('checked ' + name, Date.now());
  say([n.marked ? n.marked + ' newly marked' : '', n.waiting ? n.waiting + ' more will be added when you open Reelmark' : '', n.none ? n.none + ' not found in your library' : ''].filter(Boolean).join(', ') || 'up to date with ' + name);
}
(HOST === 'thantravahi-vishal.github.io' ? connect() : /netflix/.test(HOST) ? update('Netflix', Netflix) : update('Crunchyroll', Crunchyroll)).catch(e => say(e.message, true));
})();
