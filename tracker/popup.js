const $ = id => document.getElementById(id);
async function draw() {
  const s = { log: [], queue: [], state: {}, checked: {}, ...await chrome.storage.local.get(null) }; $('who').textContent = s.account ? 'Tracking for ' + (s.account.name || 'your library') : 'Not connected yet';
  $('state').textContent = !s.account ? 'Open Reelmark in this browser and log in. The tracker connects by itself.' : (s.queue.length ? s.queue.length + ' waiting to be sent. ' : '') + ['Netflix', 'Crunchyroll'].map(n => n + ': ' + (!s.state[n] ? 'not checked yet' : s.state[n] === 'ok' ? 'history checked ' + new Date(s.checked[n]).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : s.state[n])).join('. ') + '.';
  $('problem').textContent = s.account ? s.state.send || '' : ''; $('now').hidden = !s.account;
  $('log').replaceChildren(...s.log.map(x => { const li = document.createElement('li'), b = document.createElement('b'), m = document.createElement('small'); b.textContent = [x.title, x.ep].filter(Boolean).join(' '); m.textContent = [x.text, x.service, new Date(x.at).toLocaleDateString([], { day: 'numeric', month: 'short' })].join(' · '); li.append(b, m); return li; }));
}
$('now').onclick = async () => { $('now').disabled = true; $('now').textContent = 'Checking…'; await chrome.runtime.sendMessage({ do: 'now' }); $('now').disabled = false; $('now').textContent = 'Check now'; };
chrome.storage.onChanged.addListener(draw); draw();
