/* The opening: a slim line of light, like the playhead of a film, writes "Reel", rests for a beat, then finishes "mark" and goes out.
   The name then moves up into its place on the page. Nothing else: vikas prefers it simple.
   Once per opening, not on reloads. A tap skips to the page. People who ask their device for less motion go straight in.
   A tap on the big name of the login page plays it again. */
const playIntro = again => {
  const root = document.documentElement; let el = document.getElementById('intro');
  if (again) { if (el || !Look.intro()) return; el = document.createElement('div'); el.id = 'intro'; el.setAttribute('aria-hidden', 'true'); el.innerHTML = '<b></b><i></i><div class="name">Reel<span>mark</span></div>'; document.body.append(el); }
  else { let seen = false; try { seen = !!sessionStorage.getItem('reelmark-intro'); sessionStorage.setItem('reelmark-intro', '1'); } catch (e) { } if (!el) return; if (seen || !el.animate || !Look.intro()) return el.remove(); }
  const word = el.querySelector('.name'), HOLD = 2600, OUT = 700, EASE = 'cubic-bezier(.65,0,.15,1)'; let t0 = 0, left = false, over = false;
  // An iPhone sometimes redraws only the coloured half of a name that was hidden, so a new copy takes its place and is drawn whole.
  const home = () => [...document.querySelectorAll('.login .name,#bar .name')].find(n => n.getBoundingClientRect().width);
  const end = () => { if (!over) { over = true; root.classList.remove('landing'); el.remove(); const n = home(); if (n) n.replaceWith(n.cloneNode(true)); } };
  setTimeout(end, 7000); // never in the way, whatever happens
  /* The line and the edge of the name move as one, so both follow the same steps. */
  let writing = [];
  function write() {
    const w = word.offsetWidth, h = word.offsetHeight, mid = w - word.querySelector('span').offsetWidth, line = document.createElement('u'); el.append(line); line.style.height = h * .86 + 'px'; line.style.top = word.offsetTop + h * .07 + 'px'; line.style.left = word.offsetLeft + 'px';
    const T = 2000, A = .16, B = .47, C = .6, D = .88, go = 'cubic-bezier(.5,0,.15,1)', snap = 'cubic-bezier(.6,0,.1,1)', far = w + 7, cut = x => `inset(-20% ${w - x}px -20% -10px)`, at = (x, y) => `translateX(${x}px) scaleY(${y})`, o = { duration: T, fill: 'both' };
    word.style.visibility = 'visible';
    writing = [word.animate([{ clipPath: cut(-10), offset: 0 }, { clipPath: cut(-10), offset: A, easing: go }, { clipPath: cut(mid), offset: B }, { clipPath: cut(mid), offset: C, easing: snap }, { clipPath: cut(far + 6), offset: D }, { clipPath: cut(far + 6), offset: 1 }], o),
      line.animate([{ transform: at(-7, 0), opacity: 1, offset: 0, easing: 'cubic-bezier(.2,1.3,.4,1)' }, { transform: at(-7, 1), opacity: 1, offset: A, easing: go }, { transform: at(mid, 1), opacity: 1, offset: B }, { transform: at(mid, .8), opacity: 1, offset: (B + C) / 2 }, { transform: at(mid, 1), opacity: 1, offset: C, easing: snap }, { transform: at(far, 1), opacity: 1, offset: D, easing: 'cubic-bezier(.5,0,.8,.4)' }, { transform: at(far, 0), opacity: 1, offset: 1 }], o)];
  }
  function leave() {
    if (left || over) return; left = true; writing.forEach(a => a.finish());
    try {
      const to = home(), a = word.getBoundingClientRect(), b = to && to.getBoundingClientRect(), o = { duration: OUT, easing: EASE, fill: 'forwards' };
      el.querySelector('i').animate({ opacity: [0] }, { ...o, duration: OUT * .5 }); el.querySelector('b').animate({ opacity: [1, 0] }, { ...o, easing: 'ease-out', delay: OUT * .5, duration: OUT * .5 });
      if (b && b.width && b.top >= 0) { // the last frame lies exactly on the real name, so nothing jumps
        root.classList.add('landing'); const r = document.createRange(); r.selectNodeContents(to); const c = r.getBoundingClientRect(), k = c.width / a.width;
        word.animate({ transform: ['none', `translate(${c.left - a.left}px,${c.top + c.height / 2 - a.top - a.height * k / 2}px) scale(${k})`] }, o);
      } else word.animate({ opacity: [1, 0], transform: ['none', 'scale(.97)'] }, { ...o, duration: OUT * .6 });
      const main = document.getElementById('view'); if (main && !again) main.animate({ opacity: [0, 1], transform: ['translateY(14px)', 'none'] }, { duration: OUT * .9, delay: OUT * .5, easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'backwards' });
      setTimeout(end, OUT + 30);
    } catch (e) { end(); }
  }
  // Leaves when the name has been seen and the library is there, or after a while without it.
  const wait = () => { if (over || left) return; const t = performance.now() - t0; if (t > HOLD && (!document.querySelector('#view > .wait') || t > 3600)) leave(); else setTimeout(wait, 60); };
  const go = () => { if (t0 || over) return; t0 = performance.now(); write(); el.classList.add('go'); wait(); };
  el.addEventListener('pointerdown', e => { e.preventDefault(); go(); leave(); });
  (document.fonts && document.fonts.load ? document.fonts.load('700 48px Outfit').catch(() => { }) : Promise.resolve()).then(() => requestAnimationFrame(go)); setTimeout(go, 500); // start without the font when the network is slow
};
playIntro();
