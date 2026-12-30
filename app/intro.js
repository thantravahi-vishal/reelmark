/* The opening, made like the logo screen of a game: smoke in the dark, a white-hot line cuts the outline of the name, the metal slams in
   glowing and cools, light sweeps over it, and the name moves up into its place on the page. Drawn live on the graphics chip (WebGL).
   Once per opening, not on reloads. A tap skips to the page. People who ask their device for less motion go straight in.
   A tap on the big name of the login page plays it again. */
const playIntro = again => {
  const root = document.documentElement; let el = document.getElementById('intro');
  if (again) { if (el || !Look.intro()) return; el = document.createElement('div'); el.id = 'intro'; el.setAttribute('aria-hidden', 'true'); el.innerHTML = '<b></b><i></i><div class="name">Reel<span>mark</span></div>'; document.body.append(el); }
  else { let seen = false; try { seen = !!sessionStorage.getItem('reelmark-intro'); sessionStorage.setItem('reelmark-intro', '1'); } catch (e) { } if (!el) return; if (seen || !el.animate || !Look.intro()) return el.remove(); }
  const word = el.querySelector('.name'), JOIN = 1900, HOLD = 4100, OUT = 800, EASE = 'cubic-bezier(.65,0,.15,1)'; let t0 = 0, left = 0, over = false;
  // An iPhone sometimes redraws only the coloured half of a name that was hidden, so a new copy takes its place and is drawn whole.
  const home = () => [...document.querySelectorAll('.login .name,#bar .name')].find(n => n.getBoundingClientRect().width), end = () => { if (!over) { over = true; root.classList.remove('landing'); el.remove(); const n = home(); if (n) n.replaceWith(n.cloneNode(true)); } };
  setTimeout(end, 9000); // never in the way, whatever happens

  const cv = document.createElement('canvas'), W = innerWidth, H = innerHeight; let k = Math.min(2.5, devicePixelRatio || 1), frame = null; word.before(cv);

  /* The name as a picture the graphics chip can light: red and green hold which way the metal faces, blue how far the nearest edge is. */
  const PAD = 30, FAR = 24;
  function relief() {
    const q = devicePixelRatio > 2 ? 3 : 2, w = word.offsetWidth, h = word.offsetHeight, tw = Math.ceil((w + PAD * 2) * q), th = Math.ceil((h + PAD * 2) * q), c = document.createElement('canvas'), f = getComputedStyle(word); c.width = tw; c.height = th; const x = c.getContext('2d', { willReadFrequently: true });
    x.scale(q, q); x.translate(PAD, PAD); x.font = f.fontWeight + ' ' + f.fontSize + ' ' + f.fontFamily; const m = x.measureText('Reelmark'), up = m.fontBoundingBoxAscent || parseFloat(f.fontSize), down = m.fontBoundingBoxDescent || up * .26, gold = PAD + x.measureText('Reel').width / m.width * w; x.scale(w / m.width, 1); x.fillText('Reelmark', 0, h / 2 + (up - down) / 2);
    const a = x.getImageData(0, 0, tw, th).data, N = tw * th, BIG = 1e9, side = inside => { // exact distances, one line at a time (Felzenszwalb)
      const g = new Float32Array(N); for (let n = 0; n < N; n++) { const v = a[n * 4 + 3] / 255, e = inside ? v : 1 - v; g[n] = e >= 1 ? BIG : e <= 0 ? 0 : (e - .5 > 0 ? e - .5 : 0) ** 2; }
      const L = Math.max(tw, th), v = new Int32Array(L), z = new Float32Array(L + 1), s = new Float32Array(L), line = (o, st, len) => { for (let n = 0; n < len; n++) s[n] = g[o + n * st]; let r = 0; v[0] = 0; z[0] = -BIG; z[1] = BIG; for (let n = 1; n < len; n++) { let t; do { const p = v[r]; t = (s[n] + n * n - s[p] - p * p) / (2 * n - 2 * p); } while (t <= z[r] && --r > -1); r++; v[r] = n; z[r] = t; z[r + 1] = BIG; } r = 0; for (let n = 0; n < len; n++) { while (z[r + 1] < n) r++; g[o + n * st] = (n - v[r]) ** 2 + s[v[r]]; } };
      for (let n = 0; n < tw; n++) line(n, tw, th); for (let n = 0; n < th; n++) line(n * tw, 1, tw); return g;
    };
    const di = side(true), dout = side(false), d = new Float32Array(N), out = new Uint8Array(N * 4); for (let n = 0; n < N; n++) d[n] = (Math.sqrt(di[n]) - Math.sqrt(dout[n])) / q;
    const bev = parseFloat(f.fontSize) * .062, ht = new Float32Array(N), tmp = new Float32Array(N); for (let n = 0; n < N; n++) { const u = Math.max(0, Math.min(1, d[n] / bev)); ht[n] = Math.sqrt(1 - (1 - u) ** 2) * bev; } // rounded edges, flat faces
    for (let r = 0; r < 2; r++) { for (let n = 1; n < N - 1; n++) tmp[n] = (ht[n - 1] + 2 * ht[n] + ht[n + 1]) / 4; for (let n = tw; n < N - tw; n++) ht[n] = (tmp[n - tw] + 2 * tmp[n] + tmp[n + tw]) / 4; }
    for (let n = tw; n < N - tw; n++) { const gx = (ht[n - 1] - ht[n + 1]) * q / 2, gy = (ht[n - tw] - ht[n + tw]) * q / 2, l = Math.hypot(gx, gy, 1); out[n * 4] = (gx / l * .5 + .5) * 255; out[n * 4 + 1] = (gy / l * .5 + .5) * 255; }
    for (let n = 0; n < N; n++) { out[n * 4 + 2] = Math.max(0, Math.min(1, .5 + d[n] / FAR / 2)) * 255; out[n * 4 + 3] = 255; } return { out, tw, th, w: w + PAD * 2, h: h + PAD * 2, gold };
  }

  const SCENE = `precision highp float; uniform vec2 R, C, B; uniform float K, t, J, fade, split; uniform vec3 A; uniform sampler2D M;
    float h1(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
    float ns(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f); return mix(mix(h1(i), h1(i + vec2(1, 0)), f.x), mix(h1(i + vec2(0, 1)), h1(i + vec2(1, 1)), f.x), f.y); }
    float fog(vec2 p){ float v = 0., a = .5; for (int i = 0; i < 4; i++) { v += a * ns(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.1; a *= .5; } return v; }
    vec3 T(vec2 p, float z){ vec2 u = (p - C) / z / B + .5; vec2 k = step(vec2(0), u) * step(u, vec2(1)); return mix(vec3(.5, .5, 0), texture2D(M, u).rgb, k.x * k.y); }
    float D(vec3 s){ return (s.b - .5) * 48.; }
    // rising embers, each in a cell of its own
    float ember(vec2 p, float s, float v){ p.y += t * v; p.x += sin(p.y * .02 + s) * 9.; vec2 c = floor(p / s), f = fract(p / s) - .5; float r = h1(c + s); if (r < .8) return 0.; vec2 o = (vec2(h1(c + 1.7), h1(c + 4.3)) - .5) * .7; float d = length((f - o) * vec2(1., .72)) * s; return (exp(-d * d * .55) + .16 * exp(-d * .35)) * (.45 + .55 * sin(t * (3. + r * 9.) + r * 40.)); }
    vec3 metal(vec3 s, vec2 p, float d, float cool){
      vec2 n = (s.rg - .5) * 2.; float nz = sqrt(max(0., 1. - dot(n, n))), y = (p.y - C.y) / B.y; bool g = p.x > split; vec3 tint = g ? A * 1.12 : vec3(.80, .86, .95);
      float e = n.y * .95 + y * 1.5 + .05 * sin(p.x * .025 + t * .9) + .03 * (ns(p * vec2(.05, 1.8)) - .5); // what the metal mirrors: a bright sky, a dark horizon, a lit floor
      float env = e < 0. ? mix(.46, 1.3, smoothstep(0., .75, -e)) : mix(.10, 1.0, smoothstep(0., .7, e)); env = mix(env, .5, (1. - smoothstep(0., .05, abs(e))) * .3);
      vec3 c = tint * env; float a = -2.4 + (t - J) * .75; vec3 L = normalize(vec3(cos(a), -.75, .62)); float sp = pow(max(0., dot(vec3(n, nz), normalize(L + vec3(0, 0, 1)))), 46.); c += sp * mix(vec3(1), tint, .3) * 1.5;
      c += (1. - smoothstep(.5, 1.9, d)) * smoothstep(.1, .75, -n.y) * .7 * mix(vec3(1), tint, .4); // light along the upper edges
      float x = p.x + (p.y - C.y) * .55, w = mix(-.75, .8, clamp((t - J - .75) / .95, 0., 1.)) * B.x + C.x, o = (x - w) / 17., b = exp(-o * o); c += b * (.55 + .8 * length(n)) * mix(vec3(1), tint, .45) * step(J + .75, t); // the sweep
      float hot = cool * (.7 + .6 * ns(p * .06 + t)); return c * (1. - .6 * min(1., hot)) + (vec3(1., .33, .06) * hot * 1.5 + vec3(1., .85, .6) * hot * hot * .8);
    }
    void main(){
      vec2 p = vec2(gl_FragCoord.x, R.y * K - gl_FragCoord.y) / K; float a = t - J, after = step(0., a), kick = after * exp(-a * 5.), cool = after * exp(-a * 1.9), S = min(R.x, 520.);
      p += vec2(sin(t * 91.), cos(t * 77.)) * kick * 7.; float fl = C.y + B.y * .5 - 14., under = step(fl, p.y); vec2 q = p; if (under > 0.) { q.y = 2. * fl - p.y; float u = (p.y - fl); q.x += (ns(vec2(p.x * .05, p.y * .13 - t * .7)) - .5) * u * .16; q.y -= u * .25; }
      // the dark, with smoke lit from behind the name
      vec2 v = (p - C) / S; float f1 = fog(v * 2.6 + vec2(t * .09, t * .05)), f2 = fog(v * 4.2 - vec2(t * .13, -t * .06) + f1 * 1.4), sm = smoothstep(.25, .95, f1 * .55 + f2 * .6), near = exp(-dot(v * vec2(1., 1.5), v * vec2(1., 1.5)) * 1.9), wake = smoothstep(0., 1.1, t);
      vec3 cold = vec3(.10, .22, .34), c = vec3(.010, .014, .019) + sm * near * wake * (mix(cold, A * .5, smoothstep(-.45, .55, v.x + (f2 - .5) * .6)) * (.55 + 1.5 * cool)) + sm * wake * .028 * cold;
      // light streaming out from behind the letters
      float ray = 0.; vec2 src = C + vec2(0, -B.y * .1), st = (src - q) * .063; vec2 r = q + st * ns(gl_FragCoord.xy * .7 + t * 60.); float g = 1.; for (int i = 0; i < 14; i++) { r += st; ray += smoothstep(.47, .53, T(r, 1.).b) * g; g *= .9; } ray /= 7.6; c += ray * mix(vec3(.55, .75, 1.), A, smoothstep(-.3, .3, v.x)) * (after * (.16 + 1.35 * exp(-a * 2.6))) * (.6 + .8 * sm) * (1. - under * .6);
      // the hot line that cuts the outline, from left to right
      float go = clamp((t - .45) / (J - .75), 0., 1.), x0 = C.x - B.x * .5 + 20., fx = x0 + go * go * (3. - 2. * go) * (B.x - 30.), d = D(T(q, 1.)), on = (1. - smoothstep(fx - 3., fx + 3., q.x)) * step(.45, t), hot = exp(-max(0., fx - q.x) * .028), keep = 1. - smoothstep(J + .0, J + .5, t);
      vec3 heat = mix(A * 1.1, vec3(1., .96, .86), clamp(hot * 1.3, 0., 1.)); c += on * keep * heat * (exp(-abs(d) * 1.7) * (1. + hot * 1.2) + exp(-abs(d) * .23) * (.13 + .5 * hot)) * (.85 + .15 * sin(t * 60. + q.x * .2)) * (1. - under * .72);
      float lamp = step(.45, t) * (1. - smoothstep(J - .32, J - .18, t)); vec2 fp = q - vec2(fx, C.y); c += lamp * vec3(1., .72, .42) * (exp(-length(fp * vec2(1., .32)) * .13) * .55 + exp(-abs(fp.y) * .55) * exp(-abs(fp.x) * .022) * .22) * (1. - under * .7);
      // the metal: falls towards the screen, lands, and settles
      float fall = clamp((t - J + .2) / .2, 0., 1.), z = t < J ? mix(2.7, 1., fall * fall * fall) : 1. + .055 * exp(-a * 7.) * cos(a * 26.) + .03 * (1. - smoothstep(0., 2.1, a)); vec3 s = T(q, z); float ds = D(s) * z, m = smoothstep(-.5, .5, ds) * smoothstep(0., .5, fall), body = 0., deep = 0.;
      for (int i = 1; i <= 9; i++) { float o = float(i); float e = smoothstep(-.4, .4, D(T(q - vec2((q.x - C.x) * .0035 * o * -1., o * .62), z))); if (e > body) { body = e; deep = o; } }
      vec3 sidec = (q.x > split ? A : vec3(.55, .66, .8)) * mix(.30, .05, deep / 9.) + vec3(1., .3, .05) * cool * .5; float dim = 1. - under * (.5 + clamp((p.y - fl) / (B.y * .75), 0., .38)); float sh = exp(-max(0., -ds) * .16) * smoothstep(0., .6, fall); c *= 1. - .55 * sh * (1. - under);
      c = mix(c, sidec * dim + c * under * .5, body * smoothstep(.3, .9, fall) * (1. - m)); if (m > .002) c = mix(c, metal(s, C + (q - C) / z, ds, cool) * dim + c * under * .5, m); c += under * exp(-max(0., p.y - fl) * .9) * .06 * vec3(.7, .85, 1.) * near;
      // the blow: a flat flare across the lens
      c += (vec3(.75, .87, 1.) * exp(-abs(p.y - C.y) * .42) + A * exp(-abs(p.y - C.y) * .07) * .4) * exp(-abs(v.x) * (1.6 + a)) * after * exp(-a * 4.2) * 1.15 + vec3(1., .86, .66) * near * after * exp(-a * 9.) * .5;
      float em = ember(p, 46., 34.) + ember(p + 71., 74., 58.) * 1.2 + ember(p * .8 + 19., 60., 92.) * .8; c += em * mix(vec3(1., .42, .1), A, .35) * wake * (.55 + 1.6 * cool) * (.35 + near);
      c *= 1. - .5 * smoothstep(.45, 1.25, length(v * vec2(.9, .55))); c = max(c, 0.); c = c * (2.51 * c + .03) / (c * (2.43 * c + .59) + .14); c = pow(clamp(c, 0., 1.), vec3(.9)); c += (h1(gl_FragCoord.xy + fract(t)) - .5) * .022; gl_FragColor = vec4(c * fade, fade);
    }`;
  // Sparks: thrown by the hot line as it cuts, and in every direction when the metal lands. Each one bounces once on the floor.
  const SPARK = `attribute vec4 a; attribute vec4 b; uniform vec2 R, C, B; uniform float t, J; varying float l; varying vec2 u; vec2 at(float s){ float drag = 1.7, m = (1. - exp(-s * drag)) / drag; vec2 p = a.xy + b.xy * m + vec2(0, 330. * s * s * .5); float fl = C.y + B.y * .5 - 14.; if (p.y > fl && a.y < fl) p.y = fl - (p.y - fl) * .38; return p; }
    void main(){ float s = t - a.z, life = s / a.w; u = vec2(mod(b.w, 2.), floor(b.w / 2.)) * 2. - 1.; l = life > 0. && life < 1. ? (1. - life) : 0.; vec2 p = at(max(s, 0.)), q = at(max(s - .028, 0.)), d = p - q; float n = length(d); d = n > .01 ? d / n : vec2(1, 0); vec2 o = mix(q, p, u.x * .5 + .5) + d * u.x * b.z + vec2(-d.y, d.x) * u.y * b.z; if (l <= 0.) o = vec2(-99); gl_Position = vec4(o.x / R.x * 2. - 1., 1. - o.y / R.y * 2., 0, 1); }`;
  const GLOWS = 'precision mediump float; varying float l; varying vec2 u; uniform vec3 A; uniform float fade; void main(){ float e = (1. - u.y * u.y) * (1. - u.x * u.x * .6); vec3 c = mix(vec3(1., .36, .08), mix(A, vec3(1., .95, .82), .7), l); gl_FragColor = vec4(c * e * min(1., l * 2.2) * fade, 0.); }';

  function stage() {
    const o = { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, powerPreference: 'high-performance' }, g = cv.getContext('webgl', o); if (!g) return null;
    const make = (v, f) => { const p = g.createProgram(); for (const [k, s] of [[g.VERTEX_SHADER, v], [g.FRAGMENT_SHADER, f]]) { const x = g.createShader(k); g.shaderSource(x, s); g.compileShader(x); g.attachShader(p, x); } g.linkProgram(p); if (!g.getProgramParameter(p, g.LINK_STATUS)) throw new Error(g.getProgramInfoLog(p) || 'The opening could not be drawn.'); const u = {}; return { p, u: n => n in u ? u[n] : (u[n] = g.getUniformLocation(p, n)) }; };
    const m = relief(), a = word.getBoundingClientRect(), C = [a.left + a.width / 2, a.top + a.height / 2], dot = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); dot.fillStyle = '#e6ad5e'; dot.fillStyle = getComputedStyle(root).getPropertyValue('--accent').trim(); dot.fillRect(0, 0, 1, 1); const A = [...dot.getImageData(0, 0, 1, 1).data].slice(0, 3).map(x => (x / 255) ** 1.5 * 1.1);
    const scene = make('attribute vec2 a; void main(){ gl_Position = vec4(a, 0, 1); }', SCENE), spark = make(SPARK, GLOWS), quad = g.createBuffer(), rain = g.createBuffer(), rnd = (a, b) => a + Math.random() * (b - a), J = JOIN / 1000, l = [];
    const add = (x, y, at, life, vx, vy, z) => { for (const c of [0, 1, 2, 2, 1, 3]) l.push(x, y, at, life, vx, vy, z, c); }, x0 = C[0] - m.w / 2 + 20, tall = m.h / 2 - PAD - 8;
    for (let n = 0; n < 150; n++) { const go = Math.random(), e = go * go * (3 - 2 * go); add(x0 + e * (m.w - 30), C[1] + rnd(-1, 1) * tall * .7, .45 + go * (J - .75) + rnd(0, .04), rnd(.3, .8), rnd(-190, 60), rnd(-230, 40), rnd(.5, 1.1)); }
    for (let n = 0; n < 230; n++) { const q = rnd(0, 6.283), v = rnd(90, 620) * Math.min(1.5, W / 390); add(C[0] + rnd(-.48, .48) * (m.w - PAD * 2), C[1] + rnd(-.5, .7) * tall, J + rnd(0, .05), rnd(.5, 1.5), Math.cos(q) * v, Math.sin(q) * v * .75 - 60, rnd(.55, 1.5)); }
    g.bindBuffer(g.ARRAY_BUFFER, quad); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW); g.bindBuffer(g.ARRAY_BUFFER, rain); g.bufferData(g.ARRAY_BUFFER, new Float32Array(l), g.STATIC_DRAW);
    g.bindTexture(g.TEXTURE_2D, g.createTexture()); g.pixelStorei(g.UNPACK_ALIGNMENT, 1); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, m.tw, m.th, 0, g.RGBA, g.UNSIGNED_BYTE, m.out); for (const [n, v] of [[g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE], [g.TEXTURE_MIN_FILTER, g.LINEAR], [g.TEXTURE_MAG_FILTER, g.LINEAR]]) g.texParameteri(g.TEXTURE_2D, n, v);
    const set = (s, t, fade) => { g.useProgram(s.p); g.uniform2f(s.u('R'), W, H); g.uniform2f(s.u('C'), ...C); g.uniform2f(s.u('B'), m.w, m.h); g.uniform1f(s.u('K'), k); g.uniform1f(s.u('t'), t); g.uniform1f(s.u('J'), J); g.uniform1f(s.u('fade'), fade); g.uniform1f(s.u('split'), C[0] - m.w / 2 + m.gold); g.uniform3f(s.u('A'), ...A); };
    const size = () => { cv.width = Math.round(W * k); cv.height = Math.round(H * k); g.viewport(0, 0, cv.width, cv.height); }; size();
    const show = (t, fade) => {
      g.disable(g.BLEND); set(scene, t, fade); g.bindBuffer(g.ARRAY_BUFFER, quad); let n = g.getAttribLocation(scene.p, 'a'); g.enableVertexAttribArray(n); g.vertexAttribPointer(n, 2, g.FLOAT, false, 0, 0); g.drawArrays(g.TRIANGLES, 0, 3);
      g.enable(g.BLEND); g.blendFunc(g.ONE, g.ONE); set(spark, t, fade); g.bindBuffer(g.ARRAY_BUFFER, rain); for (const [name, o] of [['a', 0], ['b', 16]]) { n = g.getAttribLocation(spark.p, name); g.enableVertexAttribArray(n); g.vertexAttribPointer(n, 4, g.FLOAT, false, 32, o); } g.drawArrays(g.TRIANGLES, 0, l.length / 8);
    };
    show(0, 1); return { show, size, gone: () => { const x = g.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); } }; // the first picture also warms up the graphics chip
  }
  let last = 0, slowest = 0; // a phone that cannot keep up gets fewer pixels, not fewer pictures
  function draw() {
    if (over) return frame && frame.gone(); requestAnimationFrame(draw); const n = performance.now(), t = (n - t0) / 1000; const gap = last ? n - last : 0; last = n; slowest = gap > 27 ? slowest + Math.min(4, gap / 27) : Math.max(0, slowest - .5); if (slowest > 6 && k > .6) { k = Math.max(.6, k * (gap > 60 ? .5 : .75)); slowest = 0; frame.size(); }
    const f = left ? 1 - Math.min(1, (n - left) / (OUT * .6)) : 1; frame.show(t, f * f * (3 - 2 * f));
  }

  function leave() {
    if (left || over) return; left = performance.now(); el.classList.add('whole', 'out'); word.animate({ opacity: [0, 1] }, { duration: frame ? 260 : 1 });
    try {
      const to = home(), a = word.getBoundingClientRect(), b = to && to.getBoundingClientRect(), o = { duration: OUT, easing: EASE, fill: 'forwards' };
      el.querySelector('b').animate({ opacity: [1, 0] }, { ...o, easing: 'ease-out', delay: OUT * .5, duration: OUT * .5 });
      if (b && b.width && b.top >= 0) { // the last frame lies exactly on the real name, so nothing jumps
        root.classList.add('landing'); const r = document.createRange(); r.selectNodeContents(to); const c = r.getBoundingClientRect(), k = c.width / a.width;
        word.animate({ transform: ['none', `translate(${c.left - a.left}px,${c.top + c.height / 2 - a.top - a.height * k / 2}px) scale(${k})`] }, o);
      } else word.animate({ opacity: [1, 0], transform: ['none', 'scale(.97)'] }, { ...o, duration: OUT * .6 });
      const main = document.getElementById('view'); if (main && !again) main.animate({ opacity: [0, 1], transform: ['translateY(14px)', 'none'] }, { duration: OUT * .9, delay: OUT * .5, easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'backwards' });
      setTimeout(end, OUT + 30);
    } catch (e) { end(); }
  }
  // Leaves when the name has been seen and the library is there, or after a while without it.
  const wait = () => { if (over || left) return; const t = performance.now() - t0; if (t > (frame ? HOLD : 1300) && (!document.querySelector('#view > .wait') || t > 6000)) leave(); else setTimeout(wait, 40); };
  const go = () => {
    if (t0 || over) return; t0 = performance.now();
    try { frame = stage(); } catch (e) { console.warn(e.message); frame = null; } t0 = performance.now(); if (frame) draw(); else el.classList.add('whole', 'plain'); // no graphics chip: the name alone
    el.classList.add('go'); wait();
  };
  el.addEventListener('pointerdown', e => { e.preventDefault(); go(); leave(); });
  (document.fonts && document.fonts.load ? document.fonts.load('700 48px Outfit').catch(() => { }) : Promise.resolve()).then(() => requestAnimationFrame(go)); setTimeout(go, 500); // start without the font when the network is slow
};
playIntro();
