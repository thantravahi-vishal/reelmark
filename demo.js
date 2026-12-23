/* Preview only: made-up titles, so every screen can be tried without a network. The real app does not include this file. */
window.DemoApi = (() => {
  const D = 864e5, t0 = new Date(); t0.setHours(20, 30, 0, 0); const base = +t0, iso = t => new Date(t).toISOString(), y = t0.getFullYear();
  // id, kind, title, genres, network, country, seasons, episodes per season, days until the next episode (null = finished), public rating, summary, extra titles
  const TV = [
    [1, 'tv', 'Harbour Nine', 'Drama,Crime', 'Channel 6', 'United Kingdom', 3, 8, 2, 8.4, 'A night-shift harbour master notices that one ship has docked every winter without ever leaving.'],
    [2, 'tv', 'The Understudy', 'Comedy,Drama', 'Northlight', 'United States', 2, 10, 0, 7.9, 'An understudy who has never once gone on stage starts living the lead role everywhere else.'],
    [3, 'anime', 'Lantern Express', 'Adventure,Fantasy', 'Tokai TV', 'Japan', 2, 12, 1, 8.8, 'A train that runs only during festivals takes on a stowaway who can hear the tracks.', ['Chōchin Kyūkō', '提灯急行']],
    [4, 'anime', 'My Neighbour Is a Retired Dragon', 'Comedy,Fantasy', 'Sakura Net', 'Japan', 1, 12, 4, 8.1, 'He gave up the hoard for a flat, a kettle and a very patient neighbour.', ['Tonari no Inkyo Ryū', '隣の隠居竜']],
    [5, 'tv', 'Cold Orchard', 'Mystery,Thriller', 'Fjord+', 'Norway', 1, 6, null, 8.6, 'A botanist returns to her family orchard and finds the trees planted in the shape of a map.'],
    [6, 'tv', 'Monsoon Line', 'Drama,Romance', 'Star Coast', 'India', 2, 10, 3, 8.2, 'Three strangers share the last carriage home every evening of the rainy season.'],
    [7, 'tv', 'Salt and Circuitry', 'Science-Fiction,Drama', 'Orbit', 'Canada', 4, 8, 6, 7.7, 'The crew of a tidal power station work out that the sea has been answering them.'],
    [8, 'anime', 'Clockmaker\'s Daughter', 'Mystery,Drama', 'Tokai TV', 'Japan', 1, 13, null, 9.0, 'She can wind back one minute a day, and someone in town is using up the rest.', ['Tokeishi no Musume', '時計師の娘']],
    [9, 'tv', 'Desk Four', 'Comedy', 'Northlight', 'United States', 5, 12, 8, 7.5, 'The lost property office of a very large airport.'],
    [10, 'tv', 'The Long Table', 'Food,Reality', 'Star Coast', 'India', 3, 8, 11, 7.8, 'One cook, one village, one table for everybody.'],
    [11, 'tv', 'Paper Mountains', 'Adventure,Family', 'Channel 6', 'United Kingdom', 1, 10, 5, 8.0, 'Two cousins follow a hand-drawn atlas that keeps gaining pages.'],
    [12, 'anime', 'Ninth Inning, Midnight', 'Sports,Drama', 'Sakura Net', 'Japan', 1, 24, 2, 8.5, 'A school baseball team that is only allowed the field after dark.', ['Mayonaka no Kyūkai', '真夜中の九回']],
    [13, 'tv', 'Signal Hill', 'Science-Fiction,Mystery', 'Orbit', 'Australia', 2, 8, null, 8.7, 'A radio operator logs a distress call dated next week.'],
    [14, 'tv', 'Velvet Rope', 'Crime,Comedy', 'Fjord+', 'Denmark', 1, 8, 9, 7.6, 'The best thief in Copenhagen takes an honest job on the door.'],
  ];
  // id, title, genres, director, runtime, days since release (negative = upcoming), rating, summary
  const MV = [
    [1, 'The Last Projectionist', 'Drama', 'Mira Oduya', 118, 20, 8.3, 'A small-town cinema has one week and one reel left.'], [2, 'Copper Sky', 'Western,Action', 'Tomas Reuel', 131, 35, 7.4, 'A surveyor is paid to draw a border nobody wants.'],
    [3, 'Tidewater', 'Thriller,Mystery', 'Ines Falk', 104, 200, 7.9, 'The lighthouse has been automatic for years. Somebody is still signing the log.'], [4, 'Two Tickets to Vega', 'Science-Fiction,Romance', 'Mira Oduya', 126, 500, 8.6, 'They won the trip separately. It leaves once.'],
    [5, 'Grandmaster Gupta', 'Comedy,Family', 'Ravi Anand', 112, 90, 8.0, 'A retired postman hustles chess to save the park.'], [6, 'Night Bus to Anywhere', 'Drama,Music', 'Lena Voss', 98, 900, 7.7, 'Eleven stops, eleven songs.'],
    [7, 'The Glass Expedition', 'Adventure,Fantasy', 'Tomas Reuel', 142, -16, 0, 'A glacier turns out to have a door.'], [8, 'Red Kite', 'Action,Thriller', 'Ines Falk', 109, -40, 0, 'One courier, one city, no phone signal.'], [9, 'Small Hours', 'Horror', 'Lena Voss', 91, 12, 7.1, 'The baby monitor picks up next door. There is no next door.'], [10, 'A Field Guide to Leaving', 'Romance,Drama', 'Ravi Anand', 107, 8, 7.8, 'A birdwatcher and a removals driver keep meeting at the wrong time.'],
  ];
  const WORD = 'The Arrival,Low Tide,What the Door Said,Second Shift,A Kind of Weather,Paper Cuts,The Visitor,Half Past,Old Friends,Wrong Platform,The Quiet Part,Loose Change,Open Water,The Return,Static,House Rules,Northbound,Small Print,The Long Way,Last Orders,Borrowed Time,Echoes,The Switch,Homecoming'.split(',');
  const make = r => {
    const [id, kind, title, g, net, c, sn, per, next, rate, sum, alt] = r, n = sn * per, ended = next == null, ahead = ended ? 0 : 3, eps = [];
    for (let i = 0; i < n; i++) { const s = Math.floor(i / per) + 1, late = n - ahead - i, at = ended ? base - (60 + (sn - s) * 200 + (n - i) * 7) * D : s === sn ? base + next * D - (late > 0 ? late * 7 : (late) * 7) * D : base - (120 + (sn - s) * 250 + (per - i % per) * 7) * D; eps.push({ s, n: i % per + 1, name: WORD[(i * 5 + id * 3) % 24], at: iso(at), rt: kind === 'anime' ? 24 : g.includes('Comedy') ? 28 : 48 }); }
    return { id: 'tv' + id, kind, title, titles: alt ? { en: title, romaji: alt[0], ja: alt[1] } : undefined, year: new Date(eps[0].at).getFullYear(), premiered: eps[0].at.slice(0, 10), genres: g.split(','), network: net, country: c, runtime: eps[0].rt, img: '', summary: sum, siteRating: rate, ended, ids: { tvmaze: id }, eps, cast: [], fetched: Date.now() };
  };
  const film = ([id, title, g, dir, rt, ago, rate, sum]) => { const d = localDay(base - ago * D); return { id: 'mv' + id, kind: 'movie', title, year: +d.slice(0, 4), premiered: d, genres: g.split(','), directors: [dir], country: '', network: '', runtime: rt, img: '', summary: sum, siteRating: rate, ended: true, ids: { tmdb: id }, eps: [], cast: [], fetched: Date.now() }; };
  const all = [...TV.map(make), ...MV.map(film)], copy = x => JSON.parse(JSON.stringify(x)), wait = v => new Promise(r => setTimeout(() => r(copy(v)), 120));
  const get = id => { const x = all.find(i => i.id === id); return x ? wait(x) : Promise.reject(new Error('That title is not part of this preview.')); };
  function seed() {
    const S = newState(), put = (id, list, upto, every, o) => { const it = copy(all.find(x => x.id === id)); it.list = list; it.seen = {}; const out = it.eps.filter(e => epTime(e) < Date.now()); const n = upto < 0 ? out.length + upto + 1 : upto; for (let i = 0; i < n && i < out.length; i++) { const back = (n - i) * every; it.seen[epKey(out[i])] = Math.max(epTime(out[i]), base - (back + 1) * D - ((i * 37) % 200) * 6e4); } Object.assign(it, o); it.added = base - 200 * D; it.updated = base - D * (+id.slice(2)); S.items[id] = it; return it; };
    put('tv1', 'watching', -2, 3, { rating: 9, fav: true }); put('tv2', 'watching', -3, 2, { rating: 8 }); put('tv3', 'watching', -2, 4, { rating: 10, fav: true, mal: { 1: 0 } }); put('tv12', 'watching', 9, 5, { rating: 8 }); put('tv6', 'watching', -1, 6, { rating: 9 }); put('tv7', 'hold', 12, 9, { rating: 6 });
    put('tv5', 'done', 99, 11, { rating: 9, memo: 'Do not read anything about it first.' }); const c = put('tv8', 'done', 99, 8, { rating: 10, fav: true }); put('tv13', 'done', 99, 13, { rating: 8 }); put('tv4', 'plan', 0, 1); put('tv11', 'plan', 0, 1); put('tv14', 'dropped', 2, 20, { rating: 4 });
    c.rewatches = [{ start: base - 12 * D, end: 0, seen: { '1x1': base - 11 * D, '1x2': base - 10 * D, '1x3': base - 5 * D } }];
    [['mv4', 9, 260], ['mv1', 8, 9], ['mv6', 7, 120], ['mv3', 8, 33]].forEach(([id, r, ago]) => put(id, 'done', 0, 1, { rating: r, seen: { m: base - ago * D } })); S.items.mv4.fav = true; S.items.mv4.rewatches = [{ start: base - 30 * D, end: base - 30 * D, seen: { m: base - 30 * D } }];
    put('mv7', 'plan', 0, 1); put('mv5', 'plan', 0, 1);
    S.lists.l1 = { id: 'l1', name: 'Rainy Sunday', note: 'Slow, warm and a bit sad.', items: ['tv6', 'mv4', 'mv6', 'tv8'], updated: 1 }; S.lists.l2 = { id: 'l2', name: 'Everything I rated 9 or more', auto: true, rules: { minRating: 9 }, updated: 1 };
    S.friends.f1 = { id: 'f1', name: 'Asha', updated: base - 3 * D, items: [['tv4', TV[3][2], 'anime', y, 'plan', 0, 0], ['mv7', MV[6][1], 'movie', y, 'plan', 0, 0], ['mv5', MV[4][1], 'movie', y, 'done', 9, 1], ['tv8', TV[7][2], 'anime', y, 'done', 9, 1], ['mv4', MV[3][1], 'movie', y, 'done', 7, 0], ['tv5', TV[4][2], 'tv', y, 'plan', 0, 0]] };
    return S;
  }
  const genres = [...new Set([].concat(...all.map(i => i.genres)))].sort();
  return { seed, get, genres, hasMovies: () => true, watch: async (it, c, s) => ({ known: true, season: s || 0, other: [], link: 'https://www.themoviedb.org/', list: [{ name: 'Streamly', how: ['Subscription'], logo: '' }, { name: 'Rentbox', how: ['Rent', 'Buy'], logo: '' }] }), search: (q, k) => wait(all.filter(i => (!k || i.kind === k) && [i.title, ...Object.values(i.titles || {})].some(t => plainTitle(t).includes(plainTitle(q))))), fromUrl: async () => undefined, animeTitles: async () => null,
    recs: seeds => wait([].concat(...seeds.slice(0, 8).map(s => all.filter(i => i.id !== s.id && i.genres.some(g => s.genres.includes(g))).map(i => ({ ...copy(i), because: s.title }))))),
    browse: f => wait(f.page > 1 ? [] : all.filter(i => i.kind === f.kind && (!f.genre || i.genres.includes(f.genre)) && (!f.year || i.year === +f.year) && (!f.to || i.premiered <= f.to)).sort((a, b) => f.sort === 'new' ? (a.premiered < b.premiered ? 1 : -1) : b.siteRating - a.siteRating)),
    today: () => wait(all.filter(i => i.eps.length && !i.ended).slice(0, 7).map(i => { const e = i.eps.find(e => epTime(e) > Date.now() - D); return { ...i, airs: iso(base - (i.runtime * 4e4)), ep: e ? epLabel(e) : '' }; })), theatres: () => wait(all.filter(i => i.kind === 'movie' && i.premiered <= localDay(Date.now()) && i.premiered > localDay(base - 60 * D))) };
})();
