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
