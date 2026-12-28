/* A shared list as a web page. Anyone with the link can open it, without Reelmark or an account.
   The address ends in #<short code> (kept by the helper, always up to date) or #RM1.<the whole list, packed>. */
const el = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; e.append(...kids.filter(k => k != null && k !== '')); return e; };
const link = (href, cls, ...kids) => { const a = el('a', cls, ...kids); a.href = href; return a; };
async function readList(code) {
  code = code.split('/')[0];
  if (/^RM1\.[\w-]+$/.test(code)) { const bin = Uint8Array.from(atob(code.slice(4).replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0)); return JSON.parse(await new Response(new Blob([bin]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text()); }
  if (!/^[0-9a-f]{20}$/.test(code)) throw new Error('This link is cut short. Ask for it again.');
  const r = await fetch(SERVER, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ do: 'shared', id: code }) }), j = await r.json(); if (j.error) throw new Error(j.error); return j;
}
const more = id => { const n = String(id).slice(id[0] === 'x' ? 1 : 2); return !/^\d+$/.test(n) ? '' : /^tv/.test(id) ? 'https://www.tvmaze.com/shows/' + n : /^mv/.test(id) ? 'https://www.themoviedb.org/movie/' + n : /^x/.test(id) ? 'https://www.themoviedb.org/tv/' + n : ''; };
function art(img, title) { const box = el('span', 'poster'), src = fullImg(img), blank = () => box.replaceChildren(el('b', 'blank', title)); if (!src) blank(); else { const i = new Image(); i.loading = 'lazy'; i.alt = ''; i.onerror = blank; i.src = src; box.append(i); } return box; }
const card = i => { const kids = [art(i.img, i.title), el('b', '', i.title), el('small', '', [i.year, i.kind === 'movie' ? 'Movie' : KINDS[i.kind]].filter(Boolean).join(' · '))], to = more(i.id), c = to ? link(to, 'pc', ...kids) : el('div', 'pc', ...kids); if (to) { c.target = '_blank'; c.rel = 'noopener'; } return c; };
const read = l => (Array.isArray(l) ? l : []).filter(Array.isArray).map(i => ({ id: String(i[0]), title: String(i[1]), kind: KINDS[i[2]] ? i[2] : 'tv', year: +i[3] || '', img: i[4] }));
const signedIn = () => { try { return !!localStorage.getItem('reelmark-local'); } catch (e) { return false; } };
/* Someone's watchlists. The address remembers the open list: #code/watching/anime */
function showProfile(p) {
  const NAMES = { ...STATUS, fav: 'Favourites' }, all = Object.fromEntries(Object.keys(NAMES).filter(k => p.lists && p.lists[k]).map(k => [k, read(p.lists[k])])), who = String(p.name || '').slice(0, 40), [code, a, b] = location.hash.slice(1).split('/'), keys = Object.keys(all), full = keys.filter(k => all[k].length);
  let list = all[a] ? a : full[0] || keys[0], kind = KINDS[b] ? b : '', shown = 90; document.title = who ? who + ' on Reelmark' : 'Watchlists on Reelmark';
  const every = [...new Map(keys.flatMap(k => all[k]).map(i => [i.id, i])).values()], pics = every.filter(i => fullImg(i.img)), glow = el('span', 'glow'); if (pics[0]) glow.append(art(pics[0].img, ''));
  const tabs = el('div', 'chips'), kinds = el('div', 'chips'), grid = el('div', 'grid'), rest = el('button', 'btn soft', 'Show more'); rest.onclick = () => { shown += 90; draw(); };
  const chip = (text, on, act) => { const c = el('button', 'chip', text); c.setAttribute('aria-pressed', on); c.onclick = () => { act(); shown = 90; history.replaceState(null, '', '#' + [code, list, kind].filter(Boolean).join('/')); draw(); }; return c; };
  function draw() {
    const l = all[list] || [], has = Object.keys(KINDS).filter(k => l.some(i => i.kind === k)), use = has.includes(kind) ? kind : '', some = l.filter(i => !use || i.kind === use);
    tabs.replaceChildren(...keys.map(k => chip(NAMES[k] + ' ' + all[k].length, k === list, () => { list = k; })));
    kinds.replaceChildren(...(has.length > 1 ? [['', 'All'], ...has.map(k => [k, { movie: 'Movies' }[k] || KINDS[k]])].map(([k, n]) => chip(n, k === use, () => { kind = k; })) : []));
    grid.replaceChildren(...(some.length ? some.slice(0, shown).map(card) : [el('p', 'dim', 'Nothing here yet.')])); rest.hidden = some.length <= shown;
  }
  draw(); document.getElementById('page').replaceChildren(el('header', 'detail', glow, el('div', '', el('h1', '', who ? who + "'s watchlists" : 'Watchlists'), el('p', '', every.length + (every.length === 1 ? ' title' : ' titles')), link('./', 'btn gold', signedIn() ? 'Open my Reelmark' : 'Make your own')), el('div', 'fan', ...pics.slice(0, 3).map(i => art(i.img, i.title)))),
    tabs, kinds, grid, el('p', 'morebtn', rest), el('p', 'foot', 'Made with ', link('./', '', 'Reelmark'), '. Posters and titles from TVmaze and TMDB.'));
}
function show(l) {
  const items = (l.items || []).filter(Array.isArray).map(i => ({ id: String(i[0]), title: String(i[1]), kind: KINDS[i[2]] ? i[2] : 'tv', year: +i[3] || '', img: i[4] })), name = String(l.name || 'A list'), groups = Object.keys(KINDS).map(k => [k, items.filter(i => i.kind === k)]).filter(g => g[1].length);
  document.title = name; const lit = items.find(i => fullImg(i.img)), glow = el('span', 'glow'); if (lit) glow.append(art(lit.img, ''));
  const has = (() => { try { return !!localStorage.getItem('reelmark-local'); } catch (e) { return false; } })(), fan = el('div', 'fan', ...items.filter(i => fullImg(i.img)).slice(0, 3).map(i => art(i.img, i.title)));
  const go = has ? link('./#add=' + location.hash.slice(1), 'btn gold', 'Add to my lists') : link('./', 'btn gold', 'Make your own list');
  document.getElementById('page').replaceChildren(
    el('header', 'detail', glow, el('div', '', el('h1', '', name), el('p', '', [items.length + (items.length === 1 ? ' title' : ' titles'), l.by && 'by ' + l.by].filter(Boolean).join(', ')), l.note ? el('p', '', String(l.note)) : null, go), fan),
    ...(groups.length ? groups.flatMap(([k, g]) => [groups.length > 1 ? el('h2', '', KINDS[k]) : null, el('div', 'grid', ...g.map(card))]).filter(Boolean) : [el('p', 'dim', 'This list is empty right now.')]),
    el('p', 'foot', 'Made with ', link('./', '', 'Reelmark'), '. Posters and titles from TVmaze and TMDB.'));
}
readList(location.hash.slice(1)).then(l => l.t === 'profile' ? showProfile(l) : show(l)).catch(e => document.getElementById('page').replaceChildren(el('div', 'empty', el('h3', '', 'This list did not open'), el('p', '', /fetch|network|load failed|JSON|token/i.test(e.message) ? 'Check your connection and try again.' : e.message), link('./', 'btn', 'Go to Reelmark'))));
addEventListener('hashchange', () => location.reload());
