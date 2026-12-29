/* The opening, drawn like the big moment of an anime: speed lines, one sword stroke, the name slides apart along the cut and snaps
   back together, petals drift past, and the name moves up into its place on the page. All drawn here; no artwork or character is borrowed.
   Once per opening, not on reloads. A tap skips to the page. People who ask their device for less motion go straight in.
   A tap on the big name of the login page plays it again. */
const playIntro = again => {
  const root = document.documentElement; let el = document.getElementById('intro');
  if (again) { if (el || !Look.intro()) return; el = document.createElement('div'); el.id = 'intro'; el.setAttribute('aria-hidden', 'true'); el.innerHTML = '<b></b><i></i><div class="name">Reel<span>mark</span></div>'; document.body.append(el); }
  else { let seen = false; try { seen = !!sessionStorage.getItem('reelmark-intro'); sessionStorage.setItem('reelmark-intro', '1'); } catch (e) { } if (!el) return; if (seen || !el.animate || !Look.intro()) return el.remove(); }
  const word = el.querySelector('.name'), CUT = 420, JOIN = 900, HOLD = 1850, OUT = 620, EASE = 'cubic-bezier(.65,0,.15,1)', TILT = -9 * Math.PI / 180; let t0 = 0, left = 0, over = false;
  // An iPhone sometimes redraws only the coloured half of a name that was hidden, so a new copy takes its place and is drawn whole.
  const home = () => [...document.querySelectorAll('.login .name,#bar .name')].find(n => n.getBoundingClientRect().width), end = () => { if (!over) { over = true; root.classList.remove('landing'); el.remove(); const n = home(); if (n) n.replaceWith(n.cloneNode(true)); } };
  setTimeout(end, 7000); // never in the way, whatever happens

  /* Two copies of the name, each showing one side of the cut. */
  const halves = () => {
    const w = word.offsetWidth, h = word.offsetHeight, y = x => (h / 2 + (x - w / 2) * Math.tan(TILT)).toFixed(1), far = h * 2, slip = Math.min(46, w * .12), dx = Math.cos(TILT) * slip, dy = Math.sin(TILT) * slip;
    return [[`polygon(-40px ${-far}px,${w + 40}px ${-far}px,${w + 40}px ${y(w + 40)}px,-40px ${y(-40)}px)`, 1], [`polygon(-40px ${far}px,${w + 40}px ${far}px,${w + 40}px ${y(w + 40)}px,-40px ${y(-40)}px)`, -1]].map(([clip, way]) => {
      const n = word.cloneNode(true); n.className = 'name half'; n.style.clipPath = n.style.webkitClipPath = clip; el.append(n); const at = (k, gap) => `translate(${(dx * k * way).toFixed(1)}px,${(dy * k * way - gap * way).toFixed(1)}px)`;
      n.animate([{ opacity: 0, transform: at(.15, 0) }, { opacity: 1, transform: at(.15, 0), offset: .02, easing: 'cubic-bezier(.05,.9,.2,1)' }, { opacity: 1, transform: at(1, 5), offset: .55, easing: 'cubic-bezier(.8,0,.9,.5)' }, { opacity: 1, transform: 'none' }], { duration: JOIN - CUT, delay: CUT, fill: 'both' }); return n;
    });
  };

  /* Everything that is not the name. Colours come from the chosen theme; only the petals have their own. */
  const css = getComputedStyle(root), INK = css.getPropertyValue('--ink').trim() || '#fff', GOLD = css.getPropertyValue('--accent').trim() || '#e6ad5e', cv = document.createElement('canvas'), g = cv.getContext('2d'); word.before(cv);
  const W = innerWidth, H = innerHeight, k = Math.min(2, devicePixelRatio || 1), cx = W / 2, cy = H * .47, R = Math.hypot(W, H) / 2 + 40, S = Math.min(W, 520); cv.width = W * k; cv.height = H * k; if (g) g.scale(k, k);
  const rnd = (a, b) => a + Math.random() * (b - a), part = (t, a, b) => Math.max(0, Math.min(1, (t - a) / (b - a))), slow = p => 1 - (1 - p) ** 3;
  const lines = Array.from({ length: 64 }, (_, i) => ({ a: (i + Math.random() * .8) / 64 * 6.283, w: rnd(.004, .016), r: rnd(.34, .72), gold: Math.random() < .3 })), sparks = Array.from({ length: 34 }, () => ({ s: rnd(-.5, .5), v: rnd(60, 300), a: TILT + (Math.random() < .5 ? -1 : 1) * rnd(.3, 1.5), l: rnd(.35, .8), z: rnd(.8, 2.2) }));
  const petals = Array.from({ length: 22 }, () => ({ x: rnd(-.5, 1), y: rnd(-.15, .95), v: rnd(.1, .26), f: rnd(.03, .12), z: rnd(5, 12), r: rnd(0, 6.3), q: rnd(1.4, 3.4), c: ['#ffc2d4', '#f79ab8', '#ffdce6'][Math.floor(rnd(0, 3))], d: rnd(0, 300) }));
  const blade = (from, to, thick, colour, alpha) => { // a stroke that is thin at both ends, a little curved like a swing
    if (to <= from) return; g.save(); g.translate(cx, cy); g.rotate(TILT); g.globalAlpha = alpha; g.fillStyle = colour; const a = (from * 2 - 1) * R, b = (to * 2 - 1) * R, m = (a + b) / 2; g.beginPath(); g.moveTo(a, 0); g.quadraticCurveTo(m, -thick, b, 0); g.quadraticCurveTo(m, thick * .55, a, 0); g.fill(); g.restore();
  };
  function draw() {
    if (over || !g) return; requestAnimationFrame(draw); if (!t0) return; const t = performance.now() - t0, fade = left ? 1 - part(performance.now() - left, 0, OUT * .55) : 1; g.clearRect(0, 0, W, H); if (!fade) return;
    // speed lines: closing in on the name, then thrown outwards by the cut
    const near = part(t, 0, CUT), gone = part(t, CUT, CUT + 520); if (gone < 1) for (const l of lines) { const r = R * (1.25 - (1.25 - l.r) * slow(near) + gone * .7); g.globalAlpha = fade * (l.gold ? .75 : .42) * near * (1 - gone); g.fillStyle = l.gold ? GOLD : INK; g.beginPath(); g.moveTo(cx + Math.cos(l.a) * r, cy + Math.sin(l.a) * r); g.lineTo(cx + Math.cos(l.a - l.w) * R * 1.6, cy + Math.sin(l.a - l.w) * R * 1.6); g.lineTo(cx + Math.cos(l.a + l.w) * R * 1.6, cy + Math.sin(l.a + l.w) * R * 1.6); g.fill(); }
    // the stroke
    if (t > CUT - 130) { const head = slow(part(t, CUT - 130, CUT + 40)), tail = part(t, CUT, CUT + 330) ** 2; blade(tail, head, S * .05, GOLD, fade * .55); blade(tail, head, S * .02, INK, fade); }
    // when the halves meet: light along the cut and sparks from it
    const hit = part(t, JOIN - 20, JOIN + 380); if (hit > 0 && hit < 1) blade(.5 - .34 * slow(hit), .5 + .34 * slow(hit), S * .022 * (1 - hit), GOLD, fade * (1 - hit));
    const s = (t - JOIN) / 1000; if (s > 0 && s < .9) for (const p of sparks) { const q = s / p.l; if (q >= 1) continue; const d = p.v * slow(q), x = cx + p.s * S * .72 + Math.cos(p.a) * d * .6, y = cy + p.s * S * .72 * Math.tan(TILT) + Math.sin(p.a) * d + 130 * s * s; g.globalAlpha = fade * (1 - q); g.fillStyle = GOLD; g.beginPath(); g.arc(x, y, p.z * (1 - q * .6), 0, 7); g.fill(); }
    // petals, carried by the wind of the stroke
    for (const p of petals) { const u = (t - CUT - p.d) / 1000; if (u < 0) continue; const gust = .3 * (1 - Math.exp(-u * 3)), x = (p.x + p.v * u + gust) * W, y = (p.y + p.f * u) * H + Math.sin(u * p.q + p.r) * 12, turn = p.r + u * p.q; g.save(); g.translate(x, y); g.rotate(turn); g.scale(1, .45 + .55 * Math.abs(Math.cos(turn * 1.3))); g.globalAlpha = fade * Math.min(1, u * 4) * .9; g.fillStyle = p.c; const z = p.z; g.beginPath(); g.moveTo(0, z); g.bezierCurveTo(-z, z * .3, -z * .7, -z * .9, -z * .18, -z); g.lineTo(0, -z * .72); g.lineTo(z * .18, -z); g.bezierCurveTo(z * .7, -z * .9, z, z * .3, 0, z); g.fill(); g.restore(); }
  }

  function leave() {
    if (left || over) return; left = performance.now(); el.classList.add('whole');
    try {
      const to = home(), a = word.getBoundingClientRect(), b = to && to.getBoundingClientRect(), o = { duration: OUT, easing: EASE, fill: 'forwards' };
      el.querySelectorAll('i,.kana').forEach(x => x.animate({ opacity: [0] }, { ...o, duration: OUT * .4 })); el.querySelector('b').animate({ opacity: [1, 0] }, { ...o, easing: 'ease-out', delay: OUT * .5, duration: OUT * .5 });
      if (b && b.width && b.top >= 0) { // the last frame lies exactly on the real name, so nothing jumps
        root.classList.add('landing'); const r = document.createRange(); r.selectNodeContents(to); const c = r.getBoundingClientRect(), k = c.width / a.width;
        word.animate({ transform: ['none', `translate(${c.left - a.left}px,${c.top + c.height / 2 - a.top - a.height * k / 2}px) scale(${k})`] }, o);
      } else word.animate({ opacity: [1, 0], transform: ['none', 'scale(.97)'] }, { ...o, duration: OUT * .6 });
      const main = document.getElementById('view'); if (main) main.animate({ opacity: [0, 1], transform: ['translateY(14px)', 'none'] }, { duration: OUT * .9, delay: OUT * .5, easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'backwards' });
      setTimeout(end, OUT + 30);
    } catch (e) { end(); }
  }
  // Leaves when the name has been seen and the library is there, or after a while without it.
  const wait = () => { if (over || left) return; const t = performance.now() - t0; if (t > JOIN) el.classList.add('whole'); if (t > HOLD && (!document.querySelector('#view > .wait') || t > 3600)) leave(); else setTimeout(wait, 16); };
  const go = () => {
    if (t0 || over) return; t0 = performance.now();
    try { const n = document.createElement('div'); n.className = 'kana'; [...'リールマーク'].forEach((c, i) => { const s = document.createElement('span'); s.textContent = c; s.style.animationDelay = JOIN + 60 + i * 55 + 'ms'; n.append(s); }); el.append(n); halves(); el.animate({ transform: ['none', 'translate(-5px,3px)', 'translate(4px,-2px)', 'translate(-2px,1px)', 'none'] }, { duration: 200, delay: JOIN - 10 }); draw(); } catch (e) { el.classList.add('whole'); }
    el.classList.add('go'); wait();
  };
  el.addEventListener('pointerdown', e => { e.preventDefault(); go(); leave(); });
  (document.fonts && document.fonts.load ? document.fonts.load('700 48px Outfit').catch(() => { }) : Promise.resolve()).then(() => requestAnimationFrame(go)); setTimeout(go, 500); // start without the font when the network is slow
};
playIntro();
