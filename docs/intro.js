/* The opening, after the name: a reel of your posters spins up and folds into a disc, the disc gets its mark,
   and then opens up onto the page.
   Once per opening, not on reloads. A tap skips to the page. People who ask their device for less motion go straight in. */
(() => {
  let seen = false; try { seen = !!sessionStorage.getItem('reelmark-intro'); sessionStorage.setItem('reelmark-intro', '1'); } catch (e) { }
  const cv = document.getElementById('intro'); if (!cv) return;
  if (seen || matchMedia('(prefers-reduced-motion: reduce)').matches) return cv.remove();
  const W = innerWidth, H = innerHeight, D = Math.min(devicePixelRatio || 1, 2), g = cv.getContext('2d'); cv.width = W * D; cv.height = H * D; g.scale(D, D);
  const BG = '#0c1112', OPEN = 2050, WIPE = 620, ease = x => 1 - (1 - x) ** 3, clamp = x => Math.max(0, Math.min(1, x));
  g.fillStyle = BG; g.fillRect(0, 0, W, H); cv.style.background = 'none';
  let over = false, t0 = 0, open = 0; const end = () => { if (!over) { over = true; cv.remove(); } }; setTimeout(end, 7000); // never in the way, whatever happens

  // Twelve posters from your own library when they are at hand, drawn ones until then.
  const N = 12, CW = Math.min(W * .185, 96), CH = CW * 1.5, PAIR = [['#12355b', '#f2b84b'], ['#3d0e2c', '#f58a9c'], ['#0f4c4a', '#ee7d45'], ['#46237a', '#ffcf56'], ['#8a1c2b', '#ffd9a0'], ['#0b5d8a', '#ffe28a']];
  const cards = Array.from({ length: N }, (_, i) => {
    const c = document.createElement('canvas'), x = c.getContext('2d'), [a, b] = PAIR[i % PAIR.length]; c.width = CW * D; c.height = CH * D; x.scale(D, D);
    const shape = () => { x.beginPath(); if (x.roundRect) x.roundRect(0, 0, CW, CH, CW * .14); else x.rect(0, 0, CW, CH); }; shape(); x.save(); x.clip(); x.fillStyle = a; x.fillRect(0, 0, CW, CH); x.fillStyle = b; x.beginPath(); x.arc(CW * (.3 + (i % 3) * .2), CH * .42, CW * .3, 0, 7); x.fill(); x.restore();
    c.pic = src => { const m = new Image(); m.onload = () => { x.save(); shape(); x.clip(); const k = Math.max(CW / m.width, CH / m.height); x.drawImage(m, (CW - m.width * k) / 2, (CH - m.height * k) / 2, m.width * k, m.height * k); x.restore(); }; m.src = src; }; return c;
  });
  try { const own = JSON.parse(localStorage.getItem('reelmark-reel')) || []; if (own.length) cards.forEach((c, i) => c.pic(own[i % own.length])); } catch (e) { }

  const cx = W / 2, cy = H * .47, DISC = Math.min(W * .092, 44), R = Math.min(W * .36, 210), AMBER = '#e6ad5e', io = x => x < .5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2, back = x => 1 + 2.7 * (x - 1) ** 3 + 1.7 * (x - 1) ** 2, part = (t, a, b) => clamp((t - a) / (b - a)); let word = null;
  function letters() { const size = Math.min(58, W * .135); g.font = `700 ${size}px Outfit, system-ui, sans-serif`; const a = g.measureText('Reel').width - size * .02; word = { font: g.font, a, w: a + g.measureText('mark').width, size }; }
  // The reel: it opens out of the centre lying flat, spins up to face you, then folds in on itself.
  function reel(t) {
    const out = ease(part(t, 0, 520)), fold = part(t, 880, 1160) ** 2.2, stand = io(part(t, 80, 800)), r = R * out * (1 - fold), tilt = (1 - stand) * 1.25, spin = 5.6 * ease(part(t, 0, 1160)) + fold * 1.5; if (fold >= 1) return;
    const l = cards.map((c, i) => { const a = i / N * Math.PI * 2 + spin, z = Math.sin(a) * r * Math.sin(tilt); return { c, z, a, x: Math.cos(a) * r, y: Math.sin(a) * r * Math.cos(tilt), k: 760 / (760 - z * 1.7) }; }).sort((p, q) => p.z - q.z);
    for (const p of l) { const s = p.k * (.35 + .65 * out) * (1 - fold * .8) * .86; g.save(); g.translate(cx + p.x * p.k, cy + p.y * p.k); g.rotate((p.a + Math.PI / 2) * stand + (1 - stand) * Math.cos(p.a) * .12); g.globalAlpha = Math.min(1, out * 2) * (tilt > .1 ? .55 + .45 * clamp((p.z / R + 1) / 1.4) : 1); g.drawImage(p.c, -CW * s / 2, -CH * s / 2, CW * s, CH * s); g.restore(); }
  }
  // The mark: a disc pops where the reel closed, gets its tick, and the name slides out from behind it.
  function mark(t, left) {
    if (t < 1080) return; const pop = back(part(t, 1080, 1330)), move = io(part(t, 1480, 1800)), gap = word.size * .24, total = DISC * 2 + gap + word.w, x = cx - (total / 2 - DISC) * move, tick = ease(part(t, 1230, 1470)), burst = part(t, 1130, 1520);
    if (burst > 0 && burst < 1) { g.strokeStyle = AMBER; g.lineWidth = 3 * (1 - burst); g.lineCap = 'round'; for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2 + .2, q = DISC * (1.25 + 1.5 * ease(burst)), e = DISC * .5 * (1 - burst); g.beginPath(); g.moveTo(cx + Math.cos(a) * q, cy + Math.sin(a) * q); g.lineTo(cx + Math.cos(a) * (q + e), cy + Math.sin(a) * (q + e)); g.stroke(); } }
    if (move > 0 && left > 0) { const from = x + DISC + gap; g.save(); g.beginPath(); g.rect(x, cy - word.size, W, word.size * 2); g.clip(); g.globalAlpha = clamp(move * 1.6 - .3) * left; g.font = word.font; g.textBaseline = 'middle'; const slide = (1 - move) * -word.w * .35, y = cy + word.size * .04; g.fillStyle = '#f3f3f4'; g.fillText('Reel', from + slide, y); g.fillStyle = AMBER; g.fillText('mark', from + word.a + slide, y); g.restore(); }
    g.fillStyle = AMBER; g.beginPath(); g.arc(x, cy, Math.max(0, DISC * pop), 0, 7); g.fill();
    if (tick > 0 && left > 0) { const p = [[-.4, .04], [-.1, .33], [.42, -.28]].map(([a, b]) => [x + a * DISC, cy + b * DISC]), l1 = part(tick, 0, .38), l2 = part(tick, .38, 1), mix = (a, b, k) => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]; g.globalAlpha = left; g.strokeStyle = '#1d1407'; g.lineWidth = DISC * .2; g.lineCap = g.lineJoin = 'round'; g.beginPath(); g.moveTo(...p[0]); g.lineTo(...mix(p[0], p[1], l1)); if (l2) g.lineTo(...mix(p[1], p[2], l2)); g.stroke(); g.globalAlpha = 1; }
    return x;
  }
  function frame(now) {
    if (over) return; t0 = t0 || now; const t = now - t0;
    if (!open && t >= OPEN && (!document.querySelector('#view > .wait') || t > OPEN + 2000)) open = now; // wait a little for the library
    const p = open ? (now - open) / WIPE : 0; if (p >= 1) return end();
    try {
      g.fillStyle = BG; g.fillRect(0, 0, W, H); const at = open ? Math.max(t, 1800) : t; reel(at); const x = mark(at, 1 - clamp(p * 4));
      if (p > 0) { // the disc becomes an opening: an amber ring runs outwards with the app inside it
        const far = Math.hypot(Math.max(x, W - x), Math.max(cy, H - cy)) + 20, big = DISC + (far * 1.25 - DISC) * p ** 1.9, hole = far * 1.02 * clamp((p - .16) / .84) ** 1.7;
        g.fillStyle = AMBER; g.beginPath(); g.arc(x, cy, big, 0, 7); g.fill(); g.globalCompositeOperation = 'destination-out'; g.beginPath(); g.arc(x, cy, hole, 0, 7); g.fill(); g.globalCompositeOperation = 'source-over';
      }
    } catch (e) { return end(); }
    requestAnimationFrame(frame);
  }
  cv.addEventListener('pointerdown', e => { e.preventDefault(); if (!open) open = performance.now(); });
  const go = () => { if (word || over) return; letters(); requestAnimationFrame(frame); }, font = document.fonts && document.fonts.load ? document.fonts.load('700 48px Outfit').catch(() => { }) : Promise.resolve();
  font.then(go); setTimeout(go, 500); // start without the font when the network is slow
})();
