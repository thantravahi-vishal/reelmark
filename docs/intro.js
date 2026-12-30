/* The opening: the logo and the name come in behind a soft edge of light, then the name moves up into its place at the top of the page.
   Once per opening, not on reloads. A tap skips to the page. People who ask their device for less motion go straight in. */
(() => {
  let seen = false; try { seen = !!sessionStorage.getItem('reelmark-intro'); sessionStorage.setItem('reelmark-intro', '1'); } catch (e) { }
  const el = document.getElementById('intro'), root = document.documentElement; if (!el) return;
  if (seen || !el.animate || !Look.intro()) return el.remove();
  const word = el.querySelector('.name'), HOLD = 1350, OUT = 620, EASE = 'cubic-bezier(.65,0,.15,1)'; let t0 = 0, left = false, over = false;
  // An iPhone sometimes redraws only the coloured half of a name that was hidden, so a new copy takes its place and is drawn whole.
  const end = () => { if (!over) { over = true; root.classList.remove('landing'); el.remove(); const n = document.querySelector('#bar .name'); if (n) n.replaceWith(n.cloneNode(true)); } };
  setTimeout(end, 7000); // never in the way, whatever happens
  function leave() {
    if (left || over) return; left = true;
    try {
      const to = document.querySelector('#bar .name'), a = word.getBoundingClientRect(), b = to && to.getBoundingClientRect(), o = { duration: OUT, easing: EASE, fill: 'forwards' };
      el.querySelector('i').animate({ opacity: [0] }, { ...o, duration: OUT * .5 }); el.querySelector('.mark').animate({ opacity: [0] }, { ...o, easing: 'ease-out', duration: OUT * .25 }); // gone before the name passes it el.querySelector('b').animate({ opacity: [1, 0] }, { ...o, easing: 'ease-out', delay: OUT * .5, duration: OUT * .5 });
      if (b && b.width && b.top >= 0) { // the last frame lies exactly on the real name, so nothing jumps
        root.classList.add('landing'); const r = document.createRange(); r.selectNodeContents(to); const c = r.getBoundingClientRect(), k = c.width / a.width;
        word.animate({ transform: ['none', `translate(${c.left - a.left}px,${c.top + c.height / 2 - a.top - a.height * k / 2}px) scale(${k})`] }, o);
      } else word.animate({ opacity: [1, 0], transform: ['none', 'scale(.97)'] }, { ...o, duration: OUT * .6 });
      const main = document.getElementById('view'); if (main) main.animate({ opacity: [0, 1], transform: ['translateY(14px)', 'none'] }, { duration: OUT * .9, delay: OUT * .5, easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'backwards' });
      setTimeout(end, OUT + 30);
    } catch (e) { end(); }
  }
  // Leaves when the name has been seen and the library is there, or after a while without it.
  const wait = () => { if (over || left) return; const t = performance.now() - t0; if (t > HOLD && (!document.querySelector('#view > .wait') || t > 3600)) leave(); else setTimeout(wait, 60); };
  const go = () => { if (t0 || over) return; t0 = performance.now(); el.classList.add('go'); wait(); };
  el.addEventListener('pointerdown', e => { e.preventDefault(); go(); leave(); });
  (document.fonts && document.fonts.load ? document.fonts.load('700 48px Outfit').catch(() => { }) : Promise.resolve()).then(() => requestAnimationFrame(go)); setTimeout(go, 500); // start without the font when the network is slow
})();
