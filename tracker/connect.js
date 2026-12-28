/* On the Reelmark page: uses the login that is already there, so nothing has to be copied. */
let last = '';
function check() {
  let l = {}; try { l = JSON.parse(localStorage.getItem('reelmark-local') || '{}'); } catch (e) { }
  const a = /^https:\/\/(script\.google\.com\/\S+\/exec|[\w.-]+\.workers\.dev\/)$/.test(l.helper || '') && l.token && !l.expired ? { url: l.helper, k: l.token, name: (l.me && l.me.name) || '' } : null, now = JSON.stringify(a);
  if (now === last) return;
  try { chrome.runtime.sendMessage({ do: 'account', account: a }, () => { if (!chrome.runtime.lastError) { last = now; document.documentElement.dataset.tracker = a ? 'on' : 'waiting'; dispatchEvent(new Event('tracker')); } }); } catch (e) { clearInterval(timer); } // the extension was updated or removed
}
const timer = setInterval(check, 3000); check();
