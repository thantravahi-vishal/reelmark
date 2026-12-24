// Reelmark: reads your own Crunchyroll watch history on the page you are logged in to, and hands it to the shortcut. It sends nothing anywhere.
(async () => {
  try {
    if (!/(^|\.)crunchyroll\.com$/.test(location.hostname)) throw new Error('Open crunchyroll.com in Safari first, then run this again.');
    const ask = async (path, o) => { const r = await fetch('https://www.crunchyroll.com/' + path, { credentials: 'include', ...o }); if (!r.ok) throw new Error(r.status === 400 || r.status === 401 ? 'Log in on crunchyroll.com in Safari first, then run this again.' : 'Crunchyroll answered with error ' + r.status + '.'); return r.json(); };
    const t = await ask('auth/v1/token', { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: 'Basic ' + btoa('cr_web:') }, body: 'grant_type=etp_rt_cookie' });
    const page = n => ask('content/v2/' + t.account_id + '/watch-history?page_size=100&page=' + n + '&locale=en-US', { headers: { Authorization: 'Bearer ' + t.access_token } });
    // iPhones stop a script after a few seconds, so a very long history is read in parts. The next run carries on from there.
    const began = Date.now(), KEY = 'reelmark-page', from = Math.max(1, +localStorage.getItem(KEY) || 1), first = await page(from), all = [...(first.data || [])], pages = Math.min(200, Math.ceil((first.total || 0) / 100)); let n = from + 1;
    while (n <= pages && Date.now() - began < 3000) { const some = await Promise.all(Array.from({ length: Math.min(8, pages - n + 1) }, (_, i) => page(n + i))); some.forEach(p => all.push(...(p.data || []))); n += some.length; }
    const more = n <= pages; more ? localStorage.setItem(KEY, n) : localStorage.removeItem(KEY);
    const items = [];
    for (const x of all) {
      const p = x.panel || {}, m = p.episode_metadata, at = Date.parse(x.date_played) || 0, d = (m || p.movie_metadata || {}).duration_ms; if (!x.fully_watched && !(d && x.playhead * 1000 > d * .85)) continue;
      if (m && m.series_title) items.push([m.series_title, m.season_number || 1, m.episode_number || m.sequence_number || 0, p.title || '', at]); else if (p.type === 'movie' && p.title) items.push([p.title, 0, 0, '', at]);
    }
    completion(JSON.stringify({ crunchyroll: 1, more, items }));
  } catch (e) { completion('Reelmark: ' + (e.message || e)); }
})();
