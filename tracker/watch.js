/* On a streaming page: notices when you have really watched to the end (85%), then tells the worker once. */
const host = location.hostname, top_ = window === top, service = /netflix/.test(host) ? 'Netflix' : /crunchyroll/.test(host) ? 'Crunchyroll' : /primevideo|amazon/.test(host) ? 'Prime Video' : /hotstar/.test(host) ? 'JioHotstar' : /sonyliv/.test(host) ? 'SonyLIV' : /zee5/.test(host) ? 'ZEE5' : /apple/.test(host) ? 'Apple TV' : 'Disney+';
const send = m => { try { return chrome.runtime.sendMessage(m).catch(() => { }); } catch (e) { clearInterval(timer); } };
let inner = null, cur = { key: '', played: 0, done: false }, pos = null, busy = false;
async function what() {
  const id = (location.pathname.match(/\/watch\/([\w-]+)/) || [])[1];
  if (service === 'Netflix') return id ? Netflix.info(id) : null;
  if (service === 'Crunchyroll') return id ? Crunchyroll.info(id) : null;
  return readPage(document, navigator.mediaSession && navigator.mediaSession.metadata);
}
function player() {
  const v = [...document.querySelectorAll('video')].filter(v => v.readyState > 0 && isFinite(v.duration) && v.duration > 240).sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0]; // short ones are adverts and trailers
  return v ? { t: v.currentTime, d: v.duration, rate: v.playbackRate, on: !v.paused, src: v.currentSrc } : null;
}
async function step() {
  const p = player(); if (!top_) { if (p) send({ do: 'frame', p }); return; }
  const v = p || (inner && Date.now() - inner.when < 90e3 ? inner.p : null); if (!v || busy) return;
  const old = pos; pos = { ...v, when: Date.now() }; let add = 0;
  if (old && old.src === v.src && old.d === v.d) { const gone = v.t - old.t, wall = (pos.when - old.when) / 1000; if (gone > 0 && gone <= wall * Math.max(1, v.rate) * 1.3 + 2) add = gone; } // jumping ahead does not count as watching
  const place = location.pathname + '|' + Math.round(v.d); if (cur.place !== place) cur = { place, played: 0, done: false };
  cur.played += add; if (cur.done || v.t < v.d * .85 || cur.played < 120) return;
  busy = true; try { const i = await what(); if (i || cur.tries > 5) { cur.done = true; if (i) send({ do: 'watched', item: { ...i, service, at: Date.now() } }); } else cur.tries = (cur.tries || 0) + 1; } catch (e) { cur.tries = (cur.tries || 0) + 1; if (cur.tries > 5) { cur.done = true; send({ do: 'problem', service, text: 'Could not read what was playing.' }); } } finally { busy = false; }
}
const timer = setInterval(step, 5000);
chrome.runtime.onMessage.addListener(m => { if (m.do === 'frame' && top_) inner = { p: m.p, when: Date.now() }; });
if (top_ && (service === 'Netflix' || service === 'Crunchyroll')) send({ do: 'visit', service });
