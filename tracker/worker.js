/* Keeps a queue, sends it to your own Google helper, and looks through the Netflix and Crunchyroll history now and then, so episodes watched on a phone or TV count too. */
importScripts('services.js');
const SITES = { Netflix, Crunchyroll }, start = { account: null, queue: [], sent: [], log: [], since: {}, checked: {}, state: {} };
let line = Promise.resolve(); const inTurn = f => (line = line.then(f, f)); // one thing at a time, so nothing is lost between reading and saving
const load = async () => ({ ...start, ...await chrome.storage.local.get(Object.keys(start)) }), save = o => chrome.storage.local.set(o);
const keyOf = i => [i.title, i.type === 'movie' ? 'm' : i.season + 'x' + i.episode].join('|').toLowerCase();
const note = (s, i, text) => { s.log = [{ title: i.title, ep: i.type === 'movie' ? '' : 'S' + i.season + ' E' + i.episode, service: i.service, at: i.at, text }, ...s.log.filter(x => x.text !== text || x.at !== i.at || x.title !== i.title)].slice(0, 30); };
function add(s, items) {
  for (const i of items) {
    if (i.type === 'episode' && !i.episode) { note(s, i, 'Episode number not shown on the page'); continue; }
    const k = keyOf(i); if (s.sent.some(x => x.k === k && Math.abs(x.at - i.at) < 432e5) || s.queue.some(x => keyOf(x) === k)) continue; // the page and the history report the same viewing
    s.queue.push(i);
  }
}
async function deliver(s) {
  while (s.account && s.queue.length) {
    const some = s.queue.slice(0, 20); let r;
    try { r = await (await fetch(s.account.url + '?f=scrobble&k=' + s.account.k, { method: 'POST', headers: { 'Content-Type': 'text/plain' }, body: JSON.stringify({ items: some }) })).json(); } catch (e) { s.state.send = 'Reelmark could not be reached. Trying again soon.'; break; }
    if (r.error) { s.state.send = /no longer valid/.test(r.error) ? 'Open Reelmark and log in again.' : r.error; break; }
    if (!r.items) { s.state.send = 'The Google script needs its newest version.'; break; }
    s.state.send = ''; s.queue = s.queue.slice(some.length);
    some.forEach((i, n) => { s.sent = [...s.sent, { k: keyOf(i), at: i.at }].slice(-400); note(s, i, { marked: 'Marked', known: 'Already marked', waiting: 'Added when you next open Reelmark', none: 'Episode not found in Reelmark' }[r.items[n]] || 'Not recognised'); });
  }
  await save(s); chrome.action.setBadgeBackgroundColor({ color: '#ff6d4d' }); chrome.action.setBadgeText({ text: !s.account || s.state.send ? '!' : '' });
}
async function look(s, name, force) {
  if (!s.account || (!force && Date.now() - (s.checked[name] || 0) < 12e5)) return; s.checked[name] = Date.now();
  try { const l = (await SITES[name].history(s.since[name] || s.since.all)).map(i => ({ ...i, service: name })); if (l.length) s.since[name] = Math.max(...l.map(i => i.at)); add(s, l.reverse()); s.state[name] = 'ok'; } catch (e) { s.state[name] = /answer 40/.test(e.message) ? 'Log in on ' + name + ' in this browser' : 'History could not be read'; }
}
const run = f => inTurn(async () => { const s = await load(); await f(s); await deliver(s); });
chrome.runtime.onMessage.addListener((m, from, answer) => {
  if (m.do === 'frame') { if (from.tab) chrome.tabs.sendMessage(from.tab.id, { do: 'frame', p: m.p }, { frameId: 0 }).catch(() => { }); return; }
  if (m.do === 'account') run(async s => { if (m.account && !s.since.all) s.since = { all: Date.now() }; s.account = m.account; if (m.account) s.state.send = ''; }).then(() => answer(true));
  else if (m.do === 'watched') run(async s => add(s, [m.item])).then(() => answer(true));
  else if (m.do === 'problem') run(async s => { s.state[m.service] = m.text; }).then(() => answer(true));
  else if (m.do === 'visit') run(s => look(s, m.service)).then(() => answer(true));
  else if (m.do === 'now') run(async s => { for (const n in SITES) await look(s, n, true); }).then(() => answer(true));
  else return; return true;
});
chrome.runtime.onInstalled.addListener(() => { chrome.alarms.create('look', { periodInMinutes: 30, delayInMinutes: 1 }); chrome.action.setBadgeText({ text: '!' }); });
chrome.alarms.onAlarm.addListener(() => run(async s => { for (const n in SITES) await look(s, n); }));
