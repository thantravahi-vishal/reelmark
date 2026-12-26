/* How the app looks on this device: theme, colour, font, text size, zoom and animations. Loaded in the head, so the first thing drawn is already right.
   Kept apart from the library, so it is not sent anywhere and logging out does not reset it. */
const Look = (() => {
  const KEY = 'reelmark-look', root = document.documentElement, START = { theme: 'midnight', accent: 'gold', font: 'open', size: 1, zoom: 1, move: 'simple', intro: true };
  // [name, page colour]; the rest of each theme is in app.css
  const THEMES = { midnight: ['Midnight', '#0c1112'], black: ['Black', '#000000'], ocean: ['Ocean', '#0a1424'], forest: ['Forest', '#0b1712'], light: ['Light', '#f5f4f1'] };
  // [name, on dark pages, on light pages]
  const ACCENTS = { gold: ['Gold', '#e6ad5e', '#865008'], coral: ['Coral', '#ff9d85', '#a93a20'], pink: ['Pink', '#f79ac0', '#a52c66'], violet: ['Violet', '#bda6ff', '#6440c4'], blue: ['Blue', '#86baff', '#1c5cb8'], teal: ['Teal', '#5fd3c4', '#0b6a60'], green: ['Green', '#8fd67f', '#2d6c20'] };
  // [name, font list, name at Google Fonts]
  const FONTS = { open: ['Open Sans', '"Open Sans",system-ui,sans-serif'], phone: ["Your phone's own", 'system-ui,-apple-system,sans-serif'], inter: ['Inter', 'Inter,system-ui,sans-serif', 'Inter'], poppins: ['Poppins', 'Poppins,system-ui,sans-serif', 'Poppins'], nunito: ['Nunito', 'Nunito,system-ui,sans-serif', 'Nunito'], lora: ['Lora', 'Lora,Georgia,serif', 'Lora'] };
  const SIZES = [['Small', .92], ['Normal', 1], ['Large', 1.12], ['Extra large', 1.25]], ZOOMS = [1, 1.1, 1.2, 1.3];
  const MOVES = { off: 'Off', simple: 'Simple', fade: 'Fade', slide: 'Slide', zoom: 'Zoom' };
  let v = { ...START };
  const clean = o => ({ theme: THEMES[o.theme] ? o.theme : START.theme, accent: ACCENTS[o.accent] ? o.accent : START.accent, font: FONTS[o.font] ? o.font : START.font, size: SIZES.some(s => s[1] === +o.size) ? +o.size : 1, zoom: ZOOMS.includes(+o.zoom) ? +o.zoom : 1, move: MOVES[o.move] ? o.move : START.move, intro: o.intro !== false });
  try { v = clean({ ...START, ...JSON.parse(localStorage.getItem(KEY) || '{}') }); } catch (e) { }

  function loadFont(k) {
    const g = FONTS[k][2]; if (!g || document.getElementById('font-' + k)) return;
    const l = document.createElement('link'); l.id = 'font-' + k; l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?family=' + g + ':wght@400;500;600;700&display=swap'; document.head.append(l);
  }
  const canZoom = () => matchMedia('(pointer:coarse)').matches; // laptops have their own zoom in the browser
  // Zoom tells the phone that its screen is narrower, so everything grows and still fits across.
  function fit() {
    const m = document.querySelector('meta[name=viewport]'); if (!m) return;
    const a = Math.min(screen.width, screen.height), b = Math.max(screen.width, screen.height), wide = matchMedia('(orientation:landscape)').matches ? b : a;
    const c = v.zoom > 1 && canZoom() ? 'width=' + Math.round(wide / v.zoom) + ', viewport-fit=cover' : 'width=device-width, initial-scale=1, viewport-fit=cover';
    if (m.content !== c) m.content = c;
  }
  function apply() {
    const light = v.theme === 'light', a = ACCENTS[v.accent], s = root.style;
    root.dataset.theme = v.theme; root.classList.toggle('calm', v.move === 'off');
    s.setProperty('--accent', a[light ? 2 : 1]); s.setProperty('--art', a[1]); s.setProperty('--font', FONTS[v.font][1]); s.setProperty('--fs', v.size);
    const t = document.querySelector('meta[name=theme-color]'); if (t) t.content = THEMES[v.theme][1];
    loadFont(v.font); fit();
  }
  apply(); addEventListener('resize', fit); addEventListener('orientationchange', () => setTimeout(fit, 250));
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(v)); } catch (e) { } apply(); };
  const still = () => v.move === 'off' || matchMedia('(prefers-reduced-motion:reduce)').matches;
  const ENTER = { fade: { opacity: [0, 1] }, slide: { opacity: [.2, 1], transform: ['translateX(44px)', 'none'] }, zoom: { opacity: [0, 1], transform: ['scale(.94)', 'none'] } };
  return {
    THEMES, ACCENTS, FONTS, SIZES, ZOOMS, MOVES, canZoom, loadFont, still, get: () => v,
    intro: () => v.intro && !still(),
    set(k, x) { v = clean({ ...v, [k]: x }); save(); }, reset() { v = { ...START }; save(); },
    enter(el) { const e = ENTER[v.move]; if (e && el && el.animate && !still()) el.animate(e, { duration: 260, easing: 'cubic-bezier(.2,.7,.2,1)' }); },
  };
})();
