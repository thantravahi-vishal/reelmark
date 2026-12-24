/* The opening: the name comes into focus through a lens, amber dots rain down, and the page is uncovered from the top.
   Once per opening, not on reloads. A tap skips to the page. People who ask their device for less motion go straight in. */
(() => {
  let seen = false; try { seen = !!sessionStorage.getItem('reelmark-intro'); sessionStorage.setItem('reelmark-intro', '1'); } catch (e) { }
  const cv = document.getElementById('intro'); if (!cv) return;
  if (seen || matchMedia('(prefers-reduced-motion: reduce)').matches) return cv.remove();
  const W = innerWidth, H = innerHeight, D = Math.min(devicePixelRatio || 1, 2), g = cv.getContext('2d'); cv.width = W * D; cv.height = H * D; g.scale(D, D);
  const BG = '#0c1112', LENS = 850, RAIN = 300, OPEN = 1300, WIPE = 850, ease = x => 1 - (1 - x) ** 3, clamp = x => Math.max(0, Math.min(1, x));
  g.fillStyle = BG; g.fillRect(0, 0, W, H); cv.style.background = 'none';
  let over = false, t0 = 0, open = 0; const end = () => { if (!over) { over = true; cv.remove(); } }; setTimeout(end, 7000); // never in the way, whatever happens

  // The name, split into its red, green and blue light. Together they add up to the real colours; apart they give the lens its fringe.
  let word = null;
  function letters() {
    const size = Math.min(64, W * .145), c = document.createElement('canvas'), x = c.getContext('2d'), font = `700 ${size}px Outfit, system-ui, sans-serif`; x.font = font;
    const a = x.measureText('Reel').width - size * .02, w = a + x.measureText('mark').width, pad = size * .5, tw = w + pad * 2, th = size * 1.7; c.width = tw * D; c.height = th * D;
    x.scale(D, D); x.font = font; x.textBaseline = 'middle'; x.fillStyle = '#f3f3f4'; x.fillText('Reel', pad, th / 2); x.fillStyle = '#e6ad5e'; x.fillText('mark', pad + a, th / 2);
    const light = ['#f00', '#0f0', '#00f'].map(col => { const k = document.createElement('canvas'), y = k.getContext('2d'); k.width = c.width; k.height = c.height; y.drawImage(c, 0, 0); y.globalCompositeOperation = 'multiply'; y.fillStyle = col; y.fillRect(0, 0, k.width, k.height); y.globalCompositeOperation = 'destination-in'; y.drawImage(c, 0, 0); return k; });
    return { c, light, w: tw, h: th };
  }
  function lens(p) {
    const { c, light, w, h } = word, cx = Math.round(W / 2), cy = Math.round(H * .46); if (p >= 1) return g.drawImage(c, cx - w / 2, cy - h / 2, w, h);
    const R = 20 + (w * .62 - 20) * ease(p), fade = 1 - clamp((p - .55) / .45), step = 2;
    const glow = g.createRadialGradient(cx, cy, R * .72, cx, cy, R * 1.12); glow.addColorStop(0, '#0000'); glow.addColorStop(.6, `rgba(120,150,255,${.16 * fade})`); glow.addColorStop(1, '#0000'); g.fillStyle = glow; g.fillRect(cx - R * 1.2, cy - R * 1.2, R * 2.4, R * 2.4);
    g.globalCompositeOperation = 'lighter';
    g.save(); g.beginPath(); g.arc(cx, cy, R, 0, 7); g.clip();
    for (let x = Math.ceil(Math.max(-R, -w / 2)); x < Math.min(R, w / 2); x += step) {
      const u = x / R, bend = Math.abs(u) ** 5, tall = h * (1 + .5 * bend * fade), from = x * (1 - .28 * bend * fade);
      light.forEach((l, i) => { const sx = from + w / 2 + (i - 1) * 9 * bend * Math.sign(u) * (fade + .15); if (sx >= 0 && sx + step <= w) g.drawImage(l, sx * D, 0, step * D, l.height, cx + x, cy - tall / 2, step, tall); });
    }
    g.restore(); g.globalCompositeOperation = 'source-over';
  }

  const CELL = Math.max(8, Math.sqrt(W * H / 5200)), cols = Math.ceil(W / CELL), rows = Math.ceil(H / CELL), rnd = (a, b) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
  const drops = Array.from({ length: cols }, (_, i) => ({ late: rnd(i, 1) * 420, speed: .75 + rnd(i, 2) * .6, thick: rnd(i, 3) })), edge = i => (rnd(i, 7) - .5) * 70 + Math.sin(i * .9) * 14;
  function rain(t, wipe) {
    for (let i = 0; i < cols; i++) {
      const d = drops[i], head = (t - RAIN - d.late) * d.speed * H / 900, cut = wipe < 0 ? -1 : wipe + edge(i); if (head < 0) continue;
      for (let j = Math.max(0, Math.floor(cut / CELL)); j < rows && j * CELL < head; j++) {
        const y = j * CELL, near = cut >= 0 ? clamp(1 - (y - cut) / 90) : 0, n = rnd(i + Math.floor(t / 90 + rnd(i, j) * 9) * .013, j); if (n > .2 + d.thick * .3 + near * .5) continue;
        const tip = clamp(1 - (head - y) / 60); g.globalAlpha = Math.min(1, .14 + n * .9 + tip * .6 + near * .5); g.fillStyle = tip > .7 || near > .8 ? '#ffe3b3' : '#d98f3a'; const s = 2 + n * 2.4; g.fillRect(i * CELL + CELL / 2 - s / 2, y, s, s * 1.35);
      }
    }
    g.globalAlpha = 1;
  }
  function frame(now) {
    if (over) return; t0 = t0 || now; const t = now - t0;
    if (!open && t >= OPEN && (!document.querySelector('#view > .wait') || t > OPEN + 2000)) open = now; // wait a little for the library
    const p = open ? (now - open) / WIPE : -1, wipe = p < 0 ? -1 : -60 + (H + 130) * p * (.45 + .55 * p); if (p >= 1) return end();
    try {
      g.fillStyle = BG; g.fillRect(0, 0, W, H); rain(t, wipe); lens(clamp(t / LENS));
      if (wipe >= 0 || p >= 0) for (let i = 0; i < cols; i++) { const cut = wipe + edge(i); if (cut > 0) g.clearRect(i * CELL, 0, CELL + .5, cut); }
    } catch (e) { return end(); }
    requestAnimationFrame(frame);
  }
  cv.addEventListener('pointerdown', e => { e.preventDefault(); if (!open) { open = performance.now(); } });
  const go = () => { if (word || over) return; word = letters(); requestAnimationFrame(frame); }, font = document.fonts && document.fonts.load ? document.fonts.load('700 48px Outfit').catch(() => { }) : Promise.resolve();
  font.then(go); setTimeout(go, 500); // start without the font when the network is slow
})();
