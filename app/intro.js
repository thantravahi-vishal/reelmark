/* The opening, drawn like the first shot of an anime film: a hill at dusk, someone looking up, a shooting star crosses the sky, and the
   dust it leaves gathers into the name, which then moves up into its place on the page. All drawn here; no artwork or character is borrowed.
   Once per opening, not on reloads. A tap skips to the page. People who ask their device for less motion go straight in.
   A tap on the big name of the login page plays it again. */
const playIntro = again => {
  const root = document.documentElement; let el = document.getElementById('intro');
  if (again) { if (el || !Look.intro()) return; el = document.createElement('div'); el.id = 'intro'; el.setAttribute('aria-hidden', 'true'); el.innerHTML = '<b></b><i></i><div class="name">Reel<span>mark</span></div>'; document.body.append(el); }
  else { let seen = false; try { seen = !!sessionStorage.getItem('reelmark-intro'); sessionStorage.setItem('reelmark-intro', '1'); } catch (e) { } if (!el) return; if (seen || !el.animate || !Look.intro()) return el.remove(); }
  const word = el.querySelector('.name'), STAR = 900, FALL = 1300, JOIN = 3000, HOLD = 4300, OUT = 800, EASE = 'cubic-bezier(.65,0,.15,1)'; let t0 = 0, left = 0, over = false;
  // An iPhone sometimes redraws only the coloured half of a name that was hidden, so a new copy takes its place and is drawn whole.
  const home = () => [...document.querySelectorAll('.login .name,#bar .name')].find(n => n.getBoundingClientRect().width), end = () => { if (!over) { over = true; root.classList.remove('landing'); el.remove(); const n = home(); if (n) n.replaceWith(n.cloneNode(true)); } };
  setTimeout(end, 9000); // never in the way, whatever happens

  const cv = document.createElement('canvas'), g = cv.getContext('2d'), W = innerWidth, H = innerHeight, k = Math.min(2, devicePixelRatio || 1), U = Math.min(W, H * .6) / 390; cv.width = W * k; cv.height = H * k; word.before(cv);
  const rnd = (a, b) => a + Math.random() * (b - a), part = (t, a, b) => Math.max(0, Math.min(1, (t - a) / (b - a))), soft = p => p * p * (3 - 2 * p), slow = p => 1 - (1 - p) ** 3;
  const sheet = (w, h, paint) => { const c = document.createElement('canvas'); c.width = Math.ceil(w * k); c.height = Math.ceil(h * k); const x = c.getContext('2d'); x.scale(k, k); paint(x); return c; };
  // Painted once, then only moved: the sky, the clouds, two rows of far hills and the near one.
  const TALL = H * 1.12, sky = g && sheet(W, TALL, x => {
    const c = x.createLinearGradient(0, 0, 0, TALL); [[0, '#070b24'], [.32, '#17195a'], [.55, '#4a2b86'], [.7, '#a5437f'], [.81, '#f0795f'], [.9, '#ffc27a']].forEach(([a, b]) => c.addColorStop(a, b)); x.fillStyle = c; x.fillRect(0, 0, W, TALL);
    x.save(); x.translate(W * .5, H * .28); x.rotate(-.7); for (let n = 0; n < 420; n++) { const y = (rnd(-1, 1) + rnd(-1, 1)) * H * .07; x.globalAlpha = rnd(.08, .4); x.fillStyle = '#dfe3ff'; x.fillRect(rnd(-H * .6, H * .6), y, rnd(.5, 1.3), rnd(.5, 1.3)); } x.restore(); // the milky way
    for (let n = 0; n < 150; n++) { const y = rnd(0, .62); x.globalAlpha = (1 - y / .66) * rnd(.4, 1); x.fillStyle = '#fff'; x.beginPath(); x.arc(rnd(0, W), y * H, rnd(.4, 1.2), 0, 7); x.fill(); }
  });
  const cloud = (x, cx, cy, w, top, low) => { const h = w * .16, c = x.createLinearGradient(0, cy - h * 1.6, 0, cy + h * .5); c.addColorStop(0, top); c.addColorStop(1, low); x.fillStyle = c; x.beginPath(); for (let n = 0; n < 9; n++) { const a = n / 8, r = h * (.35 + .85 * Math.sin(a * 3.14) * rnd(.7, 1.15)); x.moveTo(cx + (a - .5) * w + r, cy); x.arc(cx + (a - .5) * w, cy, r, 0, 7); } x.fill(); };
  const clouds = g && sheet(W * 1.5, H, x => { x.globalAlpha = .5; for (const [a, y, w] of [[.12, .72, .5], [.5, .765, .7], [.86, .7, .55]]) cloud(x, W * 1.5 * a, H * y, W * w, '#ffb79a', '#a5437f00'); x.globalAlpha = .75; for (const [a, y, w] of [[.3, .8, .6], [.72, .815, .7]]) cloud(x, W * 1.5 * a, H * y, W * w, '#ffd9a8', '#f0795f00'); });
  const ridge = (x, base, rise, colour, seed) => { x.fillStyle = colour; x.beginPath(); x.moveTo(0, H * 1.2); for (let a = 0; a <= W * 1.2 + 8; a += 8) x.lineTo(a, base - rise * (Math.sin(a / W * 5 + seed) * .5 + Math.sin(a / W * 11 + seed * 2) * .25 + .5)); x.lineTo(W * 1.2 + 8, H * 1.2); x.fill(); };
  const far = g && sheet(W * 1.2, H * 1.2, x => { ridge(x, H * .86, H * .05, '#7c3b78', 1); ridge(x, H * .895, H * .045, '#472763', 3.2); });
  const FX = W * .7, hill = x => H * .955 - H * .05 * Math.exp(-(((x - FX) / (W * .42)) ** 2)), near = g && sheet(W, H * 1.2, x => { x.fillStyle = '#0d0a26'; x.beginPath(); x.moveTo(0, H * 1.2); for (let a = 0; a <= W + 4; a += 4) x.lineTo(a, hill(a)); x.lineTo(W + 4, H * 1.2); x.fill(); });
  const grass = Array.from({ length: Math.round(W / 5) }, (_, n) => ({ x: n * 5 + rnd(0, 5), h: rnd(5, 15) * U, w: rnd(.9, 1.9) * U, r: rnd(0, 6) })), twinkle = Array.from({ length: 16 }, () => ({ x: rnd(0, W), y: rnd(.02, .5) * H, r: rnd(2.5, 6) * U, p: rnd(0, 6.3), v: rnd(1.5, 3) }));

  /* Someone on the hill, seen from behind, looking up: spiky hair, a long coat and a scarf in the wind. 78 units tall, feet at 0,0. */
  const someone = t => {
    const w = Math.sin(t / 420), w2 = Math.sin(t / 310 + 1); g.save(); g.translate(FX, hill(FX) + 2 * U); g.scale(U * 1.15, U * 1.15); g.lineJoin = g.lineCap = 'round';
    g.fillStyle = '#0d0a26'; g.beginPath(); g.moveTo(-8, -30); g.lineTo(-9, 0); g.lineTo(-3, 0); g.lineTo(-.5, -26); g.lineTo(3, 0); g.lineTo(9, 0); g.lineTo(7, -30); g.fill(); // legs
    g.beginPath(); g.moveTo(-9, -57); g.quadraticCurveTo(0, -61, 9, -57); g.quadraticCurveTo(12, -46, 10, -36); g.quadraticCurveTo(11, -26, 9 + w, -17); g.quadraticCurveTo(-4, -14, -17 + w * 3, -17 + w2 * 2); g.quadraticCurveTo(-11, -32, -11, -44); g.quadraticCurveTo(-11, -52, -9, -57); g.fill(); // coat
    g.beginPath(); g.arc(.5, -67, 7.6, 0, 7); g.fill(); g.beginPath(); g.moveTo(7, -63); [[13, -67], [8.5, -70], [12, -77], [5.5, -75], [4, -83], [-1, -76], [-7, -81 + w * .6], [-6.5, -74], [-15, -74 + w], [-9, -68], [-15, -64 + w2], [-7.500, -62], [-4, -59]].forEach(([a, b]) => g.lineTo(a, b)); g.fill(); // hair
    g.fillStyle = '#ff6b5e'; g.beginPath(); g.moveTo(8, -60); g.quadraticCurveTo(0, -56, -8, -60); g.lineTo(-8, -55); g.quadraticCurveTo(0, -52, 8, -55); g.fill(); // scarf
    g.beginPath(); g.moveTo(-6, -59); g.bezierCurveTo(-18, -64 + w * 4, -26, -52 + w2 * 5, -42, -60 + w * 7); g.lineTo(-40, -53 + w * 7); g.bezierCurveTo(-26, -45 + w2 * 5, -17, -56 + w * 4, -6, -54); g.fill();
    g.strokeStyle = '#ffb38a'; g.lineWidth = .9; g.globalAlpha *= .8; g.beginPath(); g.moveTo(9.400, -56); g.quadraticCurveTo(12.300, -46, 10.300, -36); g.quadraticCurveTo(11.300, -26, 9.300 + w, -17.500); g.stroke(); g.restore(); // the last light on one side
  };

  /* The star's way across, and the dust: every grain has a place in the name to end in. */
  const NY = H * .4, way = p => [W * 1.12 - p * W * 1.35, H * .06 + p * H * .3 + Math.sin(p * 3.14) * -H * .03]; let dust = [];
  const grains = () => {
    const a = word.getBoundingClientRect(), f = getComputedStyle(word), w = Math.ceil(a.width), h = Math.ceil(a.height), c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d', { willReadFrequently: true }); x.font = f.fontWeight + ' ' + f.fontSize + ' ' + f.fontFamily; x.textBaseline = 'middle';
    const m = x.measureText('Reelmark').width, part1 = x.measureText('Reel').width / m * w; x.save(); x.scale(w / m, 1); x.fillText('Reelmark', 0, h / 2); x.restore(); const d = x.getImageData(0, 0, w, h).data, all = [];
    for (let y = 0; y < h; y += 2) for (let q = 0; q < w; q += 2) if (d[(y * w + q) * 4 + 3] > 130) all.push([q, y]);
    const step = Math.max(1, all.length / 1100); for (let n = 0; n < all.length; n += step) { const [q, y] = all[Math.floor(n)], p = 1 - (a.left + q) / W, from = way((W * 1.12 - (a.left + q) * .9 - W * .05) / (W * 1.35)); dust.push({ x: from[0] + rnd(-14, 14), y: from[1] + rnd(-8, 8), to: [a.left + q, a.top + y], at: STAR + 150 + p * 700 + rnd(0, 350), long: rnd(900, 1350), bend: rnd(-46, 46), z: rnd(1.1, 2.1), gold: q > part1 }); }
  };

  function draw() {
    if (over || !g) return; requestAnimationFrame(draw); if (!t0) return; const t = performance.now() - t0, fade = left ? 1 - soft(part(performance.now() - left, 0, OUT * .7)) : 1, pan = soft(part(t, 0, HOLD)), show = soft(part(t, 0, 800)); g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, W, H); if (!fade) return;
    const all = fade * show; g.globalAlpha = all; // the view sinks slowly from the sky to the hill
    g.drawImage(sky, 0, -H * .1 * pan, W, TALL);
    for (const s of twinkle) { const b = Math.max(0, Math.sin(t / 1000 * s.v + s.p)); if (!b) continue; g.globalAlpha = all * b * .9; g.fillStyle = '#fff'; const y = s.y - H * .1 * pan, r = s.r * b; g.beginPath(); g.moveTo(s.x, y - r); g.quadraticCurveTo(s.x, y, s.x + r, y); g.quadraticCurveTo(s.x, y, s.x, y + r); g.quadraticCurveTo(s.x, y, s.x - r, y); g.quadraticCurveTo(s.x, y, s.x, y - r); g.fill(); }
    g.globalAlpha = all; g.drawImage(clouds, -W * .12 - W * .1 * t / HOLD, H * .06 * (1 - pan), W * 1.5, H); g.drawImage(far, -W * .1, H * .09 * (1 - pan), W * 1.2, H * 1.2);
    g.save(); g.translate(0, H * .16 * (1 - pan)); g.drawImage(near, 0, 0, W, H * 1.2); g.strokeStyle = '#0d0a26'; for (const b of grass) { const y = hill(b.x) + 2, s = (Math.sin(t / 500 + b.x / 60 + b.r * .2) - .8) * b.h * .35; g.lineWidth = b.w; g.beginPath(); g.moveTo(b.x, y); g.quadraticCurveTo(b.x, y - b.h * .6, b.x + s, y - b.h); g.stroke(); } someone(t); g.restore();
    // the shooting star
    const p = part(t, STAR, STAR + FALL); if (p > 0 && p < 1) {
      const [x, y] = way(p), glow = Math.min(1, p * 6, (1 - p) * 8); g.globalAlpha = all * glow; g.globalCompositeOperation = 'lighter';
      for (let n = 0; n < 26; n++) { const q = p - n * .011; if (q < 0) break; const [a, b] = way(q), [c, d] = way(q - .012), f = 1 - n / 26; g.strokeStyle = n < 7 ? '#ffffff' : '#ffc98a'; g.globalAlpha = all * glow * f * f * .8; g.lineWidth = 5 * U * f; g.lineCap = 'round'; g.beginPath(); g.moveTo(a, b); g.lineTo(c, d); g.stroke(); }
      const c = g.createRadialGradient(x, y, 0, x, y, 46 * U); c.addColorStop(0, '#ffffff'); c.addColorStop(.12, '#ffe9c8cc'); c.addColorStop(.4, '#ff9f7a33'); c.addColorStop(1, '#ff9f7a00'); g.globalAlpha = all * glow; g.fillStyle = c; g.fillRect(x - 46 * U, y - 46 * U, 92 * U, 92 * U); g.globalCompositeOperation = 'source-over';
    }
    // its dust becomes the name
    const done = 1 - part(t, JOIN - 100, JOIN + 500); if (done) for (const d of dust) { const u = (t - d.at) / d.long; if (u <= 0) continue; const q = soft(Math.min(1, u)), side = Math.sin(q * 3.14) * d.bend, z = d.z * (u < 1 ? 1 + .5 * Math.sin(u * 14 + d.bend) : 1); g.globalAlpha = fade * done * Math.min(1, u * 5); g.fillStyle = d.gold ? '#ffcf86' : '#ffffff'; g.fillRect(d.x + (d.to[0] - d.x) * q + side, d.y + (d.to[1] - d.y) * q + side * .3, z, z); }
  }

  function leave() {
    if (left || over) return; left = performance.now(); el.classList.add('whole', 'out'); const was = getComputedStyle(word).opacity; word.style.animation = 'none'; word.style.opacity = 1; if (was < .95) word.animate({ opacity: [was, 1] }, 250);
    try {
      const to = home(), a = word.getBoundingClientRect(), b = to && to.getBoundingClientRect(), o = { duration: OUT, easing: EASE, fill: 'forwards' };
      el.querySelectorAll('i,.kana').forEach(x => x.animate({ opacity: [0] }, { ...o, duration: OUT * .4 })); el.querySelector('b').animate({ opacity: [1, 0] }, { ...o, easing: 'ease-out', delay: OUT * .5, duration: OUT * .5 });
      if (b && b.width && b.top >= 0) { // the last frame lies exactly on the real name, so nothing jumps
        root.classList.add('landing'); const r = document.createRange(); r.selectNodeContents(to); const c = r.getBoundingClientRect(), k = c.width / a.width;
        word.animate({ transform: ['none', `translate(${c.left - a.left}px,${c.top + c.height / 2 - a.top - a.height * k / 2}px) scale(${k})`] }, o);
      } else word.animate({ opacity: [1, 0], transform: ['none', 'scale(.97)'] }, { ...o, duration: OUT * .6 });
      const main = document.getElementById('view'); if (main && !again) main.animate({ opacity: [0, 1], transform: ['translateY(14px)', 'none'] }, { duration: OUT * .9, delay: OUT * .5, easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'backwards' });
      setTimeout(end, OUT + 30);
    } catch (e) { end(); }
  }
  // Leaves when the name has been seen and the library is there, or after a while without it.
  const wait = () => { if (over || left) return; const t = performance.now() - t0; if (t > JOIN - 350) el.classList.add('whole'); if (t > HOLD && (!document.querySelector('#view > .wait') || t > 6000)) leave(); else setTimeout(wait, 40); };
  const go = () => {
    if (t0 || over) return; t0 = performance.now();
    try { const n = document.createElement('div'); n.className = 'kana'; [...'リールマーク'].forEach((c, i) => { const s = document.createElement('span'); s.textContent = c; s.style.animationDelay = JOIN + 250 + i * 110 + 'ms'; n.append(s); }); el.append(n); grains(); draw(); } catch (e) { el.classList.add('whole'); }
    el.classList.add('go'); wait();
  };
  el.addEventListener('pointerdown', e => { e.preventDefault(); go(); leave(); });
  (document.fonts && document.fonts.load ? document.fonts.load('700 48px Outfit').catch(() => { }) : Promise.resolve()).then(() => requestAnimationFrame(go)); setTimeout(go, 500); // start without the font when the network is slow
};
playIntro();
