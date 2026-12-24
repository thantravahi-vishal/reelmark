// Reelmark: reads your own watch history on the Crunchyroll, Netflix or Prime Video page you are logged in to, and hands it to the shortcut. It sends nothing anywhere else.
(async () => {
  const began = Date.now(), KEY = 'reelmark-page', host = location.hostname, DONE = .85;
  const call = (path, o) => fetch('https://' + (/primevideo/.test(host) ? 'www.primevideo.com' : /netflix/.test(host) ? 'www.netflix.com' : 'www.crunchyroll.com') + '/' + path, { credentials: 'include', ...o });
  const why = async r => { let c = ''; try { const j = await r.json(); c = j.code || j.error || ''; } catch (e) { } return r.status + (typeof c === 'string' && c ? ' ' + c : ''); };
  const many = (n, f) => Promise.all(Array.from({ length: n }, (_, i) => f(i)));
  const inPage = find => find([...document.scripts].map(s => s.textContent).join('\n'));
  const digits = t => +(/\d+/.exec(t || '') || [0])[0];

  // Each service: start() signs in, read(from) returns one part as { items: [title, season, episode, name, time], next }. Season 0 is a film.
  const Crunchyroll = {
    async start() {
      // The page names the id its own sign-in uses. Logged-in visitors have a different one from guests.
      const find = t => (/"accountAuthClientId"\s*:\s*"([^"]+)"/.exec(t) || [])[1], id = inPage(find) || find(await (await call('')).text());
      if (!id) throw new Error('Crunchyroll changed its page, so the sign-in was not found (step 1).');
      const sign = extra => call('auth/v1/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: 'Basic ' + btoa(id + ':') }, body: 'grant_type=etp_rt_cookie' + extra });
      let r = await sign('');
      if (!r.ok) { const dev = (/(?:^|; )device_id=([^;]+)/.exec(document.cookie) || [])[1] || crypto.randomUUID(); r = await sign('&device_id=' + encodeURIComponent(dev) + '&device_type=' + encodeURIComponent('Safari on iPhone')); }
      if (!r.ok) throw new Error('Crunchyroll did not accept the sign-in (step 2, ' + await why(r) + '). Check that you are logged in on crunchyroll.com in Safari.');
      this.t = await r.json();
    },
    async page(n) { const r = await call('content/v2/' + this.t.account_id + '/watch-history?page_size=100&page=' + n + '&locale=en-US', { headers: { Authorization: 'Bearer ' + this.t.access_token } }); if (!r.ok) throw new Error('Crunchyroll did not hand over the history (step 3, ' + await why(r) + ').'); return r.json(); },
    async read(from) {
      const n = +from || 1, items = []; let got;
      if (this.pages) got = await many(Math.min(8, this.pages - n + 1), i => this.page(n + i)); else { got = [await this.page(n)]; this.pages = Math.min(200, Math.ceil((got[0].total || 0) / 100)); }
      for (const x of got.flatMap(p => p.data || [])) {
        const p = x.panel || {}, m = p.episode_metadata, at = Date.parse(x.date_played) || 0, d = (m || p.movie_metadata || {}).duration_ms; if (!x.fully_watched && !(d && x.playhead * 1000 > d * DONE)) continue;
        if (m && m.series_title) items.push([m.series_title, m.season_number || 1, m.episode_number || m.sequence_number || 0, p.title || '', at]); else if (p.type === 'movie' && p.title) items.push([p.title, 0, 0, '', at]);
      }
      return { items, next: n + got.length <= this.pages ? n + got.length : 0 };
    },
  };

  const Netflix = {
    async start() {
      const find = t => { const m = /"userInfo":\{"data":\{[^}]*"userGuid":"(.*?)"/.exec(t); return m && m[1].replace(/\\x([0-9a-f]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))); };
      this.id = inPage(find) || find(await (await call('settings/viewed/')).text());
      if (!this.id) throw new Error('Netflix did not say which profile this is (step 1). Log in on netflix.com in Safari, choose your profile, then run this again.');
    },
    async page(n) {
      let r;
      for (let i = 0; i < 3; i++) {
        r = await call('api/aui/pathEvaluator/web/%5E2.0.0?method=call&callPath=' + encodeURIComponent('["aui","viewingActivity",' + n + ',50]') + '&falcor_server=0.1.0', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', 'x-netflix.request.routing': '{"path":"/nq/aui/endpoint/%5E1.0.0-web/pathEvaluator","control_tag":"auinqweb"}' }, body: 'param=' + encodeURIComponent(JSON.stringify({ guid: this.id })) });
        if (r.ok) { const v = (((await r.json()).jsonGraph || {}).aui || {}).viewingActivity; if (!v) throw new Error('Netflix changed its history page (step 3).'); return (v.value && v.value.viewedItems) || []; }
      }
      throw new Error('Netflix did not hand over the history (step 2, ' + await why(r) + ').');
    },
    async read(from) {
      const n = +from || 0, got = await many(from ? 6 : 2, i => this.page(n + i)), items = [];
      for (const x of got.flat()) {
        if (x.duration > 0 && x.bookmark > 0 && x.bookmark < x.duration * DONE) continue;
        const show = x.seriesTitle, name = x.episodeTitle || ''; if (!show) { if (x.title) items.push([x.title, 0, 0, '', x.date || 0]); continue; }
        const rest = String(x.title || '').replace(show, ''), season = x.seasonDescriptor || (/(?:season|series|part|volume|book)\s+\d+/i.exec(rest) || [''])[0];
        items.push([show, digits(season) || 1, /^\W*(?:episode|chapter|ep\.?)\s+\d+/i.test(name) ? digits(name) : 0, name, x.date || 0]);
      }
      return { items, next: got.every(l => l.length) ? n + got.length : 0 };
    },
  };

  const Prime = {
    async start() {
      const seen = (/\/region\/(\w+)\//.exec(location.pathname + ' ' + document.documentElement.innerHTML) || [])[1]; let r;
      for (const g of new Set([seen, 'eu', 'na', 'fe'].filter(Boolean))) { this.api = 'region/' + g + '/api/'; r = await this.get('getWatchHistorySettingsPage?widgetArgs=%7B%7D'); if (r.ok) { try { this.first = await r.json(); return; } catch (e) { } } }
      throw new Error('Prime Video did not open the history (step 1, ' + r.status + '). Open primevideo.com/settings/watch-history in Safari, log in, then run this again.');
    },
    get(path) { return call(this.api + path, { headers: { 'x-requested-with': 'XMLHttpRequest' } }); },
    async read(from) {
      let j = from ? null : this.first;
      if (!j) { const r = await this.get('getWatchHistorySettingsPage?widgetArgs=' + encodeURIComponent(JSON.stringify({ nextToken: from }))); if (!r.ok) throw new Error('Prime Video did not hand over the history (step 2, ' + await why(r) + ').'); j = await r.json(); }
      const w = (j.widgets || []).find(x => x.widgetType === 'watch-history'); if (!w) throw new Error('Prime Video changed its history page (step 3). Check that you are logged in.');
      const c = (w.content || {}).content || {}, clean = t => new DOMParser().parseFromString(String((t && t.text) || ''), 'text/html').documentElement.textContent.trim(), all = [];
      for (const x of (c.titles || []).flatMap(d => d.titles || [])) {
        const title = clean(x.title); if (!title) continue; if (!(x.children || []).length) { all.push([x.gti, [title, 0, 0, '', x.time || 0]]); continue; }
        const m = /^(.*?)\s*[-\u2013:,(]*\s*\b(?:season|series)\s+(\d+)\)?$/i.exec(title);
        for (const e of x.children) { const t = clean(e.title), p = /^(?:episode|ep\.?)\s*(\d+)\s*[:.\-\u2013]?\s*(.*)$/i.exec(t); all.push([e.gti, [m && m[1] || title, m ? +m[2] : 1, p ? +p[1] : 0, (p ? p[2] : t).replace(/^["\u201c]+|["\u201d]+$/g, ''), e.time || 0]]); }
      }
      let part = {}; // how far each one was watched; without an answer, being in the history counts
      try { const ids = all.map(x => x[0]).filter(Boolean); if (ids.length) { const r = await this.get('enrichItemMetadata?metadataToEnrich=' + encodeURIComponent('{"playback":true}') + '&titleIDsToEnrich=' + encodeURIComponent(JSON.stringify(ids))); if (r.ok) part = (await r.json()).enrichments || {}; } } catch (e) { }
      return { items: all.filter(([id]) => { const p = part[id] && part[id].progress; return !p || !(p.percentage < DONE * 100); }).map(x => x[1]), next: c.nextToken || 0 };
    },
  };

  try {
    const [from, service] = [['Crunchyroll', Crunchyroll, /(^|\.)crunchyroll\.com$/], ['Netflix', Netflix, /(^|\.)netflix\.com$/], ['Prime Video', Prime, /(^|\.)primevideo\.com$/]].find(x => x[2].test(host)) || [];
    if (!service) throw new Error('Open crunchyroll.com, netflix.com or primevideo.com in Safari first, then run this again.');
    // iPhones stop a script after a few seconds, so a very long history is read in parts. A run within the hour carries on from there.
    let saved = {}; try { saved = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { } let next = saved.at > Date.now() - 36e5 ? saved.next : 0; const items = []; let some = false;
    await service.start();
    do { try { const r = await service.read(next); items.push(...r.items); next = r.next; some = true; } catch (e) { if (!some) { localStorage.removeItem(KEY); throw e; } break; } } while (next && Date.now() - began < 3000);
    next ? localStorage.setItem(KEY, JSON.stringify({ at: Date.now(), next })) : localStorage.removeItem(KEY);
    completion(JSON.stringify({ reelmark: 1, from, more: !!next, items }));
  } catch (e) { completion('Reelmark: ' + (e.message || e)); }
})();
