/* Slosh: drawing, touch and saving. The rules live in core.js. */
(() => {
  'use strict';
  const { CAP } = Core;
  const $ = (id) => document.getElementById(id);
  const canvas = $('stage'), g = canvas.getContext('2d');
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const TITLE = 'Bangers, Impact, sans-serif';

  // Grout is the tiled wall at night; Slosh is the tiled pool by day. Same ink, different place.
  const INK = '#04191f', LINE = '#f6fffd', RED = '#e03e26', GOLD = '#ffd23f', FOAM = '#a5f5ec', DEEP = '#06303a', SHADE = '#053c49';
  // Each colour: flat paint, a darker one for lower edges, a lighter one for the surface, and its name
  const PAINT = [null,
    ['#2a7bf0', '#1650a8', '#7fb6ff', 'blue'], ['#e5484d', '#9f2833', '#ff8d8a', 'red'], ['#ffc531', '#cf8a0c', '#ffe48f', 'yellow'],
    ['#2fb866', '#1b7a43', '#7fe3a4', 'green'], ['#8a4fe0', '#5a2ea0', '#bd95f7', 'purple'], ['#ff74b1', '#c03f7d', '#ffb5d6', 'pink'],
    ['#dfe8f8', '#a3b5d6', '#ffffff', 'white'], ['#ff7a1a', '#b84a05', '#ffb27a', 'orange'], ['#35d3e6', '#1590a5', '#a3f1f8', 'cyan'],
    ['#93593a', '#5f3320', '#c98d69', 'brown'], ['#b5e82f', '#7aa510', '#dcf993', 'lime'], ['#66728c', '#414a60', '#9aa6bf', 'gray'],
  ];
  // One symbol per colour, in a 24-unit square, for anyone who finds some of the colours hard to tell apart
  const MARKS = [null,
    'M12 3a9 9 0 1 0 .01 0z', 'M12 3 22 20H2z', 'M12 1l3.200 7.200 7.800.8-5.900 5.200 1.700 7.700L12 17.900 5.200 21.900l1.700-7.700L1 9l7.800-.8z',
    'M4 4h16v16H4z', 'M12 1 21 12 12 23 3 12z', 'M12 21C-4 11 4 1 12 7.500 20 1 28 11 12 21z',
    'M12 2a10 10 0 1 0 .01 0zM12 7.500a4.500 4.500 0 1 1-.01 0z', 'M9 2h6v7h7v6h-7v7H9v-7H2V9h7z', 'M2 4h20L12 21z',
    'M2 5h20v5H2zM2 14h20v5H2z', 'M7 2h10l5 10-5 10H7L2 12z', 'M5 1l7 7 7-7 4 4-7 7 7 7-4 4-7-7-7 7-4-4 7-7-7-7z',
  ].map((d) => d && new Path2D(d));

  // ---- Saving: the Android app supplies `Phone`; a browser uses localStorage. ----
  const phone = window.Phone;
  const KEY = 'slosh';
  let saved = null;
  try { saved = JSON.parse((phone ? phone.load() : localStorage.getItem(KEY)) || 'null'); } catch { saved = null; }
  const settings = { sound: true, music: true, voice: true, buzz: true, marks: false };
  for (const name in settings) if (typeof saved?.settings?.[name] === 'boolean') settings[name] = saved.settings[name];
  let state = Core.restore(saved?.game), streak = Number.isSafeInteger(saved?.streak) && saved.streak > 0 ? saved.streak : 0;
  let learned = !!saved?.learned || state.level > 1;
  Sound.on = settings.sound; Sound.voiceOn = settings.voice;
  // The app may play straight away; browsers only allow it from the first touch.
  const startMusic = () => { if (settings.music) Sound.music(true); };
  if (phone) startMusic();
  else for (const touch of ['pointerdown', 'pointerup', 'keydown']) addEventListener(touch, startMusic, { once: true, capture: true });

  function save() {
    // A finished level is saved as the start of the next one, so closing the app here loses nothing
    const game = Core.isWon(state.bottles) ? { level: state.level + 1, history: [] } : Core.pack(state);
    const text = JSON.stringify({ game, streak, settings, learned });
    try { phone ? phone.save(text) : localStorage.setItem(KEY, text); } catch { /* play on unsaved */ }
  }
  const buzz = (ms) => { if (settings.buzz) phone ? phone.buzz(ms) : navigator.vibrate?.(ms); };

  // ---- Layout ----
  const HEAD = 128, TOOLS = 62, HEADROOM = 0.55; // headroom: empty glass above a full bottle, in layers
  let W, H, L, dpr = 1, pool, scene, glyphs = new Map();
  const snap = (v) => Math.round(v * dpr) / dpr;

  function layout() {
    dpr = Math.min(window.devicePixelRatio || 1, 3);
    W = innerWidth; H = innerHeight;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    glyphs = new Map();
    const size = Math.min(W, 560) - 36, x = snap((W - size) / 2), headY = 14, y = headY + HEAD + 14, toolsY = H - TOOLS - 26, gap = 17;
    const room = toolsY - 24 - y, count = state.bottles.length;
    // Try one, two and three shelves, and keep whichever gives the biggest bottles
    let best = null;
    for (let rows = 1; rows <= 3; rows++) {
      const cols = Math.ceil(count / rows), pitch = size / cols, tall = Math.min(size * 0.82, 400, (room - (rows - 1) * gap) / rows); // short enough to lie sideways on screen
      const u = Math.max(8, (tall - 34) / (CAP + HEADROOM + 0.45)), w = Math.min(64, pitch * 0.68, u * 1.15);
      if (!best || w > best.w * 1.04) best = { rows, cols, w, u: Math.min(u, w * 1.18) };
    }
    const { rows, w, u } = best, h = u * (CAP + HEADROOM), rowH = h + u * 0.45 + 34, total = rows * rowH + (rows - 1) * gap, y0 = snap(y + Math.max(0, room - total) * 0.42);
    const shelves = [], spots = [];
    for (let r = 0, i = 0; r < rows; r++) {
      const n = Math.ceil((count - i) / (rows - r)), top = snap(y0 + r * (rowH + gap)), pitch = Math.min(size / n, w * 2.1);
      shelves.push({ y: top, h: rowH });
      for (let c = 0; c < n; c++, i++) spots.push({ x: snap(W / 2 + (c - (n - 1) / 2) * pitch), y: snap(top + rowH - 17 - h), wide: pitch, top, tall: rowH });
    }
    L = { size, x, y, headY, w, u, h, shelves, spots, lift: u * 0.42, noteY: y0 + total };
    Object.assign($('menuButton').style, { visibility: 'visible', left: `${x + size + 8 - 54}px`, top: `${headY + 18}px` });
    Object.assign($('tools').style, { visibility: 'visible', left: `${x - 8}px`, top: `${toolsY}px`, width: `${size + 11}px` });
    placeButtons();
    pool = paintPool(); scene = paintScene();
    draw();
  }

  // One real, see-through button per bottle
  function placeButtons() {
    const box = $('bottles');
    while (box.children.length > L.spots.length) box.lastChild.remove();
    while (box.children.length < L.spots.length) {
      const b = document.createElement('button'), i = box.children.length;
      // Touch reacts on the way down; `click` is left for keyboards and screen readers
      b.addEventListener('pointerdown', (e) => { if (!e.button) tap(i); });
      b.addEventListener('click', (e) => { if (!e.detail) tap(i); });
      box.append(b);
    }
    L.spots.forEach((s, i) => Object.assign(box.children[i].style, { left: `${s.x - s.wide / 2}px`, top: `${s.top}px`, width: `${s.wide}px`, height: `${s.tall}px` }));
  }

  // ---- Ink helpers, the same family as Grout's (each draws on the context it is given) ----
  // Where Grout's panels are cut from card, these are worn smooth by water
  function frame(p, x, y, w, h, lean) {
    const r = Math.min(20, h / 2.4);
    p.beginPath();
    p.moveTo(x + r, y + lean); p.quadraticCurveTo(x + w / 2, y - 2, x + w - r, y - lean);
    p.quadraticCurveTo(x + w, y - lean, x + w, y + r); p.quadraticCurveTo(x + w + 2, y + h / 2, x + w - lean, y + h - r);
    p.quadraticCurveTo(x + w - lean, y + h, x + w - r, y + h); p.quadraticCurveTo(x + w / 2, y + h + 2, x + r, y + h - lean);
    p.quadraticCurveTo(x, y + h - lean, x, y + h - r); p.quadraticCurveTo(x - 2, y + h / 2, x + lean, y + r);
    p.quadraticCurveTo(x + lean, y + lean, x + r, y + lean); p.closePath();
  }
  // A comic panel: hard offset shadow, fill, optional artwork clipped inside, white ink line on top.
  function panel(p, x, y, w, h, { fill, shadow = SHADE, lean = 1.5, drop = 6, art }) {
    p.save(); p.translate(drop, drop + 1); frame(p, x, y, w, h, lean); p.fillStyle = shadow; p.fill(); p.restore();
    p.save(); frame(p, x, y, w, h, lean); p.fillStyle = fill; p.fill();
    if (art) { p.clip(); art(); }
    p.restore();
    frame(p, x, y, w, h, lean); p.lineWidth = 3; p.strokeStyle = LINE; p.stroke();
  }
  // Dots that grow along a direction
  function halftone(p, x, y, w, h, step, color, strength) {
    p.fillStyle = color; p.beginPath();
    for (let j = 0, dy = 0; dy <= h + step; j++, dy += step * 0.6) for (let dx = (j % 2) * step * 0.5; dx <= w + step; dx += step) {
      const r = step * 0.62 * Math.min(1, strength(dx / w, dy / h));
      if (r > 0.25) { p.moveTo(x + dx + r, y + dy); p.arc(x + dx, y + dy, r, 0, 7); }
    }
    p.fill();
  }
  // A closed curve that passes smoothly between points
  function smooth(p, points) {
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], n = points.length;
    p.moveTo(...mid(points[n - 1], points[0]));
    for (let i = 0; i < n; i++) p.quadraticCurveTo(...points[i], ...mid(points[i], points[(i + 1) % n]));
    p.closePath();
  }
  // Grout goes off in spikes. Slosh lands in a splat: fat lobes, and drops that got away.
  function splat(p, rx, ry, lobes, fill) {
    const shape = () => {
      const points = [], step = (Math.PI * 2) / lobes, on = (a, k) => [Math.cos(a) * rx * k, Math.sin(a) * ry * k];
      for (let i = 0; i < lobes; i++) {
        const a = i * step - 0.2, k = [1.12, 0.98, 1.2, 1.02, 1.1][i % 5];
        points.push(on(a - step * 0.5, 0.78), on(a - step * 0.3, k), on(a + step * 0.3, k));
      }
      p.beginPath(); smooth(p, points);
      for (let i = 0; i < lobes; i += 3) {
        const [x, y] = on(i * step - 0.2 + step * 0.5, 1.14), r = Math.min(rx, ry) * [0.1, 0.07, 0.085][(i / 3) % 3];
        p.moveTo(x + r, y); p.arc(x, y, r, 0, 7);
      }
    };
    p.save(); p.translate(4, 5); shape(); p.fillStyle = INK; p.fill(); p.lineWidth = 3; p.strokeStyle = INK; p.stroke(); p.restore();
    shape(); p.lineWidth = 6; p.strokeStyle = LINE; p.stroke(); p.fillStyle = fill; p.fill();
  }
  // A row of pool tiles with the grout showing between them
  function tiles(p, x, y, w, h) {
    p.fillStyle = '#0b5563'; p.fillRect(x, y, w, h);
    const n = Math.round(w / (h * 1.25)), step = w / n;
    for (let i = 0; i < n; i++) { p.fillStyle = i % 4 === 1 ? '#2bb8bd' : i % 4 === 3 ? '#7fdcd8' : '#d8f7f3'; p.fillRect(x + i * step + 1, y + 1.5, step - 2, h - 3); }
  }
  function lettering(p, text, x, y, size, fill = '#ffffff', ink = size * 0.2) {
    p.font = `400 ${size}px ${TITLE}`; p.textAlign = 'center'; p.textBaseline = 'middle'; p.lineJoin = 'round';
    p.lineWidth = ink; p.strokeStyle = INK; p.strokeText(text, x, y); p.fillStyle = fill; p.fillText(text, x, y);
  }
  // A white caption box, slightly tilted
  function caption(p, text, x, y, size, tilt, fill = '#ffffff') {
    p.save(); p.translate(x, y); p.rotate(tilt);
    p.font = `400 ${size}px ${TITLE}`; p.textAlign = 'center'; p.textBaseline = 'middle';
    const w = p.measureText(text).width + size * 1.1, h = size * 1.45;
    p.fillStyle = INK; p.fillRect(-w / 2 + 3, -h / 2 + 4, w, h);
    p.fillStyle = fill; p.fillRect(-w / 2, -h / 2, w, h); p.lineWidth = 2.5; p.strokeStyle = INK; p.strokeRect(-w / 2, -h / 2, w, h);
    p.fillStyle = INK; p.fillText(text, 0, size * 0.06);
    p.restore();
  }
  function sheet(w, h) {
    const c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(w * dpr)); c.height = Math.max(1, Math.round(h * dpr));
    const p = c.getContext('2d'); p.scale(dpr, dpr);
    return [c, p];
  }

  // The pool, seen from above: sunlight gathers into a bright net near the top and fades with depth.
  function paintPool() {
    const [c, p] = sheet(W, H), shade = (...stops) => { const f = p.createLinearGradient(0, 0, 0, H); stops.forEach((color, i) => f.addColorStop(i / (stops.length - 1), color)); return f; };
    p.fillStyle = shade(FOAM, '#4fd6d2', '#1799a8', '#0b7287'); p.fillRect(0, 0, W, H);
    // Hexagons with every corner nudged. Neighbours share corners, so the light between them stays an even net.
    const s = 38, wide = s * 1.35, corner = (x, y) => {
      const n = Math.sin(Math.round(x * 2) * 12.9898 + Math.round(y * 2) * 78.233) * 43758.5453, a = (n - Math.floor(n)) * 6.283;
      return [x * 1.35 + Math.cos(a) * s * 0.3, y + Math.sin(a) * s * 0.3];
    };
    p.fillStyle = shade('#27c6c6', '#17aab5', '#0e879a', '#0a6d82'); p.beginPath();
    for (let row = -1, y = -s; y < H + s * 2; row++, y += s * 1.5) for (let x = (row & 1 ? s * 0.866 : 0) - s; x * 1.35 < W + wide; x += s * 1.732) {
      const points = Array.from({ length: 6 }, (_, i) => corner(x + Math.cos((i + 0.5) * Math.PI / 3) * s, y + Math.sin((i + 0.5) * Math.PI / 3) * s));
      const cx = points.reduce((sum, q) => sum + q[0], 0) / 6, cy = points.reduce((sum, q) => sum + q[1], 0) / 6, k = 0.95 + 0.035 * Math.min(1, Math.max(0, y / H));
      // Doubled corners keep the cells full, with only the tips rounded off
      smooth(p, points.flatMap(([a, b], i) => { const [e, f] = points[(i + 1) % 6], at = (t) => [cx + (a + (e - a) * t - cx) * k, cy + (b + (f - b) * t - cy) * k]; return [at(0.12), at(0.88)]; }));
    }
    p.fill();
    halftone(p, 0, H * 0.5, W, H * 0.5, 12, 'rgb(4 74 92 / .42)', (u, v) => v * 0.95 - 0.22);
    return c;
  }

  // Everything that never moves, painted once per screen size.
  function paintScene() {
    const { size, x, headY, shelves } = L, [c, p] = sheet(W, H), plateW = size + 16 - 68;
    p.drawImage(pool, 0, 0, W, H);
    panel(p, x - 8, headY + 12, plateW, 82, { fill: RED, lean: 2.5, art: () => {
      // Filled to the same line as the number, so the number stands in it
      const left = x - 8, line = headY + 58, water = (lift, color) => { p.beginPath(); p.moveTo(left, headY + 100); for (let d = 0; d <= plateW + 6; d += 6) p.lineTo(left + d, line - lift + Math.sin(d / 17) * 3.2 + Math.sin(d / 41) * 2); p.lineTo(left + plateW + 6, headY + 100); p.fillStyle = color; p.fill(); };
      halftone(p, left, headY + 12, plateW, 50, 8, 'rgb(95 8 4 / .38)', (u, v) => 0.62 - v * 1.1 + u * 0.1);
      water(6, INK); water(3.5, FOAM); water(-2, '#0f93a3');
      halftone(p, left, headY + 64, plateW, 32, 8, 'rgb(3 62 78 / .5)', (u, v) => v * 1.1 - 0.15);
    } });
    caption(p, 'LEVEL', x + 30, headY + 13, 17, -0.05);
    shelves.forEach((s, i) => panel(p, x - 8, s.y, size + 16, s.h, { fill: DEEP, lean: [2, -2, 2][i], art: () => {
      halftone(p, x - 8, s.y, size + 16, s.h, 9, 'rgb(43 184 189 / .3)', (u, v) => v * 0.95 - 0.5 + (i % 2 ? 0.5 - u : u - 0.5) * 0.25);
      tiles(p, x - 8, s.y + s.h - 14.5, size + 16, 14.5); // the pool edge they stand on
    } }));
    return c;
  }

  // ---- Level number: Grout's chunky white digits, but standing in water up to the waist ----
  function glyph(ch, size) {
    const id = ch + size;
    if (glyphs.has(id)) return glyphs.get(id);
    const font = `400 ${size}px ${TITLE}`, pad = size * 0.24, deep = Math.round(size * 0.11);
    g.font = font;
    const wide = g.measureText(ch).width, w = wide + pad * 2, h = size * 1.4;
    const [c, p] = sheet(w, h), [face, f] = sheet(w, h);
    for (const q of [p, f]) { q.font = font; q.textBaseline = 'middle'; q.textAlign = 'left'; q.lineJoin = 'round'; }
    p.strokeStyle = INK; p.lineWidth = size * 0.15;
    for (let i = deep; i >= 0; i--) p.strokeText(ch, pad + i * 0.8, h / 2 + i);
    f.fillStyle = '#ffffff'; f.fillText(ch, pad, h / 2);
    f.globalCompositeOperation = 'source-atop';
    const surface = (top) => { f.beginPath(); f.moveTo(0, h); for (let i = 0; i <= 20; i++) f.lineTo((w * i) / 20, h * top + Math.sin(((i / 20) * w - pad) / (size * 0.075)) * size * 0.032); f.lineTo(w, h); f.fill(); };
    f.fillStyle = FOAM; surface(0.49); f.fillStyle = '#1fbcc4'; surface(0.545);
    halftone(f, 0, h * 0.6, w, h * 0.26, Math.max(4, size * 0.09), '#0b7f94', (u, v) => v * 1.3 - 0.2);
    p.drawImage(face, 0, 0, w, h);
    const made = { c, wide, w, h, pad };
    glyphs.set(id, made);
    return made;
  }
  function number(text, x, y, size, lift) {
    [...text].forEach((ch, i) => {
      const made = glyph(ch, size);
      g.save();
      g.translate(x + made.wide / 2, y + [1.5, -2, 0.5, -1][i % 4] - lift * size * 0.2);
      g.rotate([-0.05, 0.035, -0.02, 0.05][i % 4]); g.scale(1 + lift * 0.14, 1 + lift * 0.14);
      g.drawImage(made.c, -made.wide / 2 - made.pad, -made.h / 2, made.w, made.h);
      g.restore();
      x += made.wide + size * 0.02;
    });
  }

  // ---- Water ----
  // The part of a polygon at least `c` deep, where depth is measured along (dx, dy). Also returns the cut line.
  function submerge(poly, dx, dy, c) {
    const out = [], cut = [];
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i], b = poly[(i + 1) % poly.length], da = a[0] * dx + a[1] * dy - c, db = b[0] * dx + b[1] * dy - c;
      if (da >= 0) out.push(a);
      if ((da >= 0) !== (db >= 0)) { const t = da / (da - db), q = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; out.push(q); cut.push(q); }
    }
    return { out, cut };
  }
  const area = (poly) => { let sum = 0; for (let i = 0; i < poly.length; i++) { const a = poly[i], b = poly[(i + 1) % poly.length]; sum += a[0] * b[1] - b[0] * a[1]; } return Math.abs(sum) / 2; };
  // Water keeps its volume and a level surface however the bottle leans. `amount` is in layers.
  function waterline(w, u, h, dx, dy, amount) {
    const poly = [[-w / 2, 0], [w / 2, 0], [w / 2, h], [-w / 2, h]];
    if (amount <= 0) return { out: [], cut: [] };
    if (Math.abs(dx) < 1e-3) return submerge(poly, 0, 1, h - amount * u);
    const depths = poly.map(([x, y]) => x * dx + y * dy), want = amount * u * w;
    let lo = Math.min(...depths), hi = Math.max(...depths);
    for (let i = 0; i < 16; i++) { const mid = (lo + hi) / 2; if (area(submerge(poly, dx, dy, mid).out) > want) lo = mid; else hi = mid; }
    return submerge(poly, dx, dy, (lo + hi) / 2);
  }
  // How far a bottle must lean for this much water to reach its lip
  function leanFor(amount) {
    const { w, u, h } = L, water = Math.max(0.001, amount * u * w);
    return water >= (w * h) / 2 ? Math.atan((2 * (w * h - water)) / (w * w)) : Math.atan((h * h) / (2 * water));
  }

  const trace = (p, poly) => { p.beginPath(); for (const [x, y] of poly) p.lineTo(x, y); p.closePath(); };
  // Draws a bottle whose mouth is centred on (x, y). `runs` is its water from the bottom up, as [colour, layers].
  function bottle(p, x, y, { w, u, h, runs, lean = 0, slosh = 0, raised = false, marks = null, stream = null, cork = 0, glow = null }) {
    const r = w * 0.44, ink = Math.max(2, Math.min(3, w * 0.06));
    const body = () => { p.beginPath(); p.roundRect(-w / 2, 0, w, h, [0, 0, r, r]); };
    const lip = () => { p.beginPath(); p.roundRect(-w * 0.61, -w * 0.1, w * 1.22, w * 0.2, w * 0.08); };
    p.save(); p.translate(x, y); p.rotate(lean);
    if (raised) { p.save(); p.rotate(-lean); p.translate(6, 7); p.rotate(lean); p.fillStyle = 'rgb(2 20 26 / .7)'; body(); p.fill(); lip(); p.fill(); p.restore(); }
    // Ink around the outside keeps bottles apart where they overlap
    p.lineJoin = 'round'; p.strokeStyle = glow || INK; p.lineWidth = ink * (glow ? 4.2 : 3); body(); p.stroke(); lip(); p.stroke();
    body(); p.fillStyle = '#041f27'; p.fill();

    p.save(); body(); p.clip();
    p.fillStyle = 'rgb(165 245 236 / .1)'; p.fillRect(-w / 2, 0, w, h);
    const down = lean + slosh, dx = Math.sin(down), dy = Math.cos(down), pool = (amount) => waterline(w, u, h, dx, dy, amount);
    const fill = (amount, color) => { const { out } = pool(amount); if (out.length > 2) { trace(p, out); p.fillStyle = color; p.fill(); } };
    let level = runs.reduce((sum, [, n]) => sum + n, 0);
    if (stream) { // falls through the neck onto the surface
      p.fillStyle = PAINT[stream][0]; p.fillRect(-w * 0.09, 0, w * 0.18, h - level * u + 1);
    }
    const seams = [];
    for (let i = runs.length - 1; i >= 0; i--) {
      const [color, n] = runs[i], [paint, shade, light] = PAINT[color], from = level - n;
      if (i === runs.length - 1) { fill(level, light); fill(level - Math.min(0.13, n * 0.5), paint); } else fill(level, paint);
      fill(from + Math.min(n * 0.6, from ? 0.17 : 0.26), shade);
      for (let k = 1; k < n - 0.01; k++) seams.push([from + k, shade, 1.2, 0.6]);
      if (i) seams.push([from, INK, 2, 0.85]);
      level = from;
    }
    // Faint lines keep joined layers countable; ink divides the colours
    for (const [at, color, width, alpha] of seams) {
      const { cut } = pool(at);
      if (cut.length < 2) continue;
      p.globalAlpha = alpha; p.strokeStyle = color; p.lineWidth = width; p.beginPath(); p.moveTo(...cut[0]); p.lineTo(...cut[1]); p.stroke();
    }
    p.globalAlpha = 1;
    if (marks) marks.forEach((color, i) => {
      const s = Math.min(w, u) * 0.5 / 24;
      p.save(); p.translate(-12 * s, h - (i + 0.52) * u - 12 * s); p.scale(s, s);
      p.fillStyle = PAINT[color][1]; p.fill(MARKS[color], 'evenodd'); p.restore();
    });
    // Two flat strokes of shine on the glass
    p.fillStyle = 'rgb(255 255 255 / .34)'; p.beginPath();
    p.roundRect(-w * 0.35, u * 0.4, w * 0.11, h * 0.42, w * 0.06); p.roundRect(-w * 0.35, u * 0.4 + h * 0.46, w * 0.11, h * 0.07, w * 0.06); p.fill();
    p.restore();

    body(); p.lineWidth = ink; p.strokeStyle = LINE; p.stroke();
    if (cork > 0) {
      const drop = (1 - cork) * u * 1.1;
      p.save(); p.translate(0, -drop); p.globalAlpha = Math.min(1, cork * 2);
      p.beginPath(); p.roundRect(-w * 0.4, -w * 0.42, w * 0.8, w * 0.62, w * 0.1); p.lineWidth = ink * 2.4; p.strokeStyle = INK; p.stroke(); p.fillStyle = GOLD; p.fill();
      p.fillStyle = '#cf8a0c'; p.fillRect(-w * 0.4, -w * 0.17, w * 0.8, w * 0.1); p.fillStyle = '#fff3c4'; p.fillRect(-w * 0.28, -w * 0.33, w * 0.3, w * 0.07);
      p.restore();
    }
    lip(); p.fillStyle = '#12586a'; p.fill(); p.lineWidth = ink; p.strokeStyle = LINE; p.stroke();
    p.restore();
  }
  const runsOf = (layers) => layers.reduce((out, c) => { const last = out.at(-1); if (last?.[0] === c) last[1]++; else out.push([c, 1]); return out; }, []);

  // ---- Animation ----
  // `state` is always up to date. `shown` trails behind it: it is what the pours finished so far add up to.
  let shown = state.bottles, pours = [], busy = [], lifts = [], sloshes = [], corks = [], shakes = [];
  let chosen = -1, hinted = null, notes = [], chips = [], frameId = 0, lastTick = 0, levelAt = -1e9, streakAt = -1e9, flood = null;
  const ease = (t) => 1 - (1 - Math.min(1, Math.max(0, t))) ** 3;
  const swing = (t) => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
  const redraw = () => { if (!frameId) frameId = requestAnimationFrame(tick); };
  function resetMotion() {
    shown = state.bottles; pours = []; busy = []; lifts = []; sloshes = []; shakes = []; chosen = -1; hinted = null;
    corks = shown.map((b) => (Core.isDone(b) ? -1e9 : 0));
  }
  resetMotion();

  // Works a pour through its stages: over to the other bottle, tip, and home again.
  function startPour([a, b, n], quick) {
    const now = performance.now(), k = calm ? 0.45 : quick ? 0.6 : 1, color = state.bottles[b].at(-1);
    const t0 = Math.max(now, busy[a] || 0, busy[b] || 0), t1 = t0 + 230 * k, t2 = t1 + (170 + 130 * n) * k, t3 = t2 + 210 * k;
    // The bottle lies on the side it came from, unless noticeably more of it would hang off the screen there
    const from = L.spots[a].x, to = L.spots[b].x, off = (d) => { const end = to - d * L.h; return Math.max(0, -end, end - W); };
    let dir = from === to ? (to > W / 2 ? 1 : -1) : from < to ? 1 : -1;
    if (off(-dir) + 12 < off(dir)) dir = -dir;
    pours.push({ a, b, n, color, dir, t0, t1, t2, t3, back: quick, before: 0 });
    busy[a] = t3; busy[b] = t2;
    const depth = state.bottles[b].length;
    Sound.play('pour', { delay: (t1 - now) / 1000, length: (t2 - t1) / 1000, from: depth - n, to: depth });
    redraw();
  }
  function land(p) {
    p.done = true;
    shown = Core.shift(shown, p.a, p.b, p.n);
    if (!calm) { sloshes[p.b] = { at: p.t2, power: 0.1 }; }
    if (p.back) { corks = corks.map((at, i) => (Core.isDone(shown[i]) ? at : 0)); return; }
    buzz(10);
    if (Core.isDone(shown[p.b])) celebrate(p.b);
  }
  // Skips to the end of anything still moving
  function flush() {
    pours = []; busy = []; shown = state.bottles; lifts = []; sloshes = [];
    corks = shown.map((b, i) => (Core.isDone(b) ? corks[i] || -1e9 : 0));
  }

  function tick(now) {
    const beat = Math.min(3, (now - lastTick) / (1000 / 60));
    frameId = 0; lastTick = now;
    for (const p of pours) if (!p.done && now >= p.t2) land(p);
    for (const p of pours) if (now >= p.t3) { lifts[p.a] = 0; if (!calm) sloshes[p.a] = { at: p.t3, power: 0.08 * p.dir }; }
    pours = pours.filter((p) => now < p.t3);
    chips = chips.filter((c) => now < c.at + 760);
    notes = notes.filter((n) => now < n.at + n.life);
    let moving = pours.length || chips.length || notes.length || now < levelAt + 700 || now < streakAt + 320 || hinted;
    // A picked bottle rises, and stays up while its pour waits for its turn
    for (let i = 0; i < shown.length; i++) {
      const goal = chosen === i || pours.some((p) => p.a === i && now < p.t0) ? 1 : 0, was = lifts[i] || 0;
      lifts[i] = Math.abs(goal - was) < 0.01 ? goal : goal + (was - goal) * 0.68 ** beat;
      if (lifts[i] !== goal || (sloshes[i] && now < sloshes[i].at + 900) || (corks[i] && now < corks[i] + 300) || (shakes[i] && now < shakes[i] + 300)) moving = true;
    }
    if (flood && !flood.rising && now > flood.at + DRAIN) flood = null;
    draw(now);
    if (moving || (flood && now < flood.at + FILL)) redraw();
  }

  function drawHeader(now) {
    const { x, size, headY } = L, plateW = size + 16 - 68, right = x - 8 + plateW;
    number(state.level.toLocaleString('en-US'), x + 10, headY + 56, 74, calm ? 0 : 1 - ease((now - levelAt) / 320));
    if (streak > 1) {
      const pop = calm ? 1 : 1 + 0.35 * (1 - ease((now - streakAt) / 300));
      g.save(); g.translate(right - 40, headY + 52); g.rotate(0.09); g.scale(pop, pop);
      splat(g, 48, 43, 9, streak > 4 ? '#8a4fe0' : '#f0b400');
      lettering(g, 'CLEAN', 0, -16, 16, '#ffffff', 4); lettering(g, `×${streak}`, 0, 11, 36, '#ffffff', 7);
      g.restore();
    }
    // A lane rope: one float per colour, each painted to match the bottle that earned it, in the order they came
    const total = Core.colorsFor(state.level), won = shown.map((_, i) => i).filter((i) => Core.isDone(shown[i])).sort((a, b) => corks[a] - corks[b]);
    const y = headY + 118, left = x - 8, full = size + 16;
    lettering(g, `SORTED ${won.length}/${total}`, 0, -99, 21); // sets the font so the label can be measured
    const wide = g.measureText(`SORTED ${total}/${total}`).width, w = full - wide - 20, step = w / total, fw = Math.min(30, step - 9);
    g.save(); g.translate(left + full - wide / 2 - 2, y + 1); lettering(g, `SORTED ${won.length}/${total}`, 0, 0, 21, won.length === total ? GOLD : '#ffffff', 5); g.restore();
    for (const [color, thick] of [[INK, 7], [LINE, 3]]) { g.beginPath(); g.moveTo(left + 2, y); g.quadraticCurveTo(left + w / 2, y + 3, left + w - 2, y); g.lineCap = 'round'; g.lineWidth = thick; g.strokeStyle = color; g.stroke(); }
    g.lineCap = 'butt';
    for (let i = 0; i < total; i++) {
      const at = won[i], pop = at === undefined || calm ? 0 : 1 - ease((now - corks[at]) / 420), sag = 4 * (i + 0.5) / total * (1 - (i + 0.5) / total) * 1.5;
      g.save(); g.translate(left + step * (i + 0.5), y + sag); g.scale(1 + pop * 0.5, 1 + pop * 0.5);
      g.beginPath(); g.roundRect(-fw / 2, -8, fw, 16, 7); g.lineWidth = 6.5; g.strokeStyle = INK; g.stroke(); g.lineWidth = 3; g.strokeStyle = LINE; g.stroke();
      const paint = at === undefined ? null : PAINT[shown[at][0]];
      g.fillStyle = paint ? paint[0] : DEEP; g.fill();
      if (paint) { g.save(); g.clip(); g.fillStyle = paint[1]; g.fillRect(-fw / 2, 4, fw, 5); g.restore(); }
      g.restore();
    }
  }

  // ---- The flood: the pool comes up over a finished level and drains to show the next one ----
  const FILL = 1700, HOLD = 650, DRAIN = 800; // it starts to rise at HOLD and covers everything by FILL
  function drawFlood(now) {
    if (!flood) return;
    const t = flood.rising ? swing((now - flood.at - HOLD) / (FILL - HOLD)) : 1 - swing((now - flood.at) / DRAIN);
    if (t <= 0) return;
    const top = H + 46 - t * (H + 100), crest = (y, shift, high) => { g.beginPath(); g.moveTo(-10, H + 10); for (let x = -10; x <= W + 12; x += 12) g.lineTo(x, y + Math.sin(x / 38 + shift + now / 170) * high + Math.sin(x / 71 - now / 240) * high * 0.7); g.lineTo(W + 12, H + 10); g.closePath(); };
    crest(top - 24, 2, 12); g.fillStyle = FOAM; g.fill(); g.lineWidth = 3; g.strokeStyle = INK; g.stroke();
    g.save(); crest(top, 0, 13); g.clip(); g.drawImage(pool, 0, 0, W, H); g.restore();
    crest(top, 0, 13); g.lineWidth = 9; g.strokeStyle = INK; g.stroke(); g.lineWidth = 4.5; g.strokeStyle = LINE; g.stroke();
  }

  const sloshOf = (i, now) => { const s = sloshes[i], t = s ? (now - s.at) / 900 : 1; return t >= 1 || t < 0 ? 0 : Math.sin(t * 19) * s.power * (1 - t) ** 2; };
  function draw(now = performance.now()) {
    const { w, u, h, spots, lift } = L;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, canvas.width, canvas.height);
    g.drawImage(scene, 0, 0);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    drawHeader(now);

    const live = pours.filter((p) => now >= p.t0), flying = new Set(live.map((p) => p.a));
    const mouthY = (i) => spots[i].y - (lifts[i] || 0) * lift;
    const flowing = live.filter((p) => !p.done && now >= p.t1);
    const doneShare = (p) => Math.min(1, (now - p.t1) / (p.t2 - p.t1));

    shown.forEach((layers, i) => {
      if (flying.has(i)) return;
      const into = flowing.find((p) => p.b === i), runs = runsOf(layers);
      if (into) { const more = into.n * doneShare(into), last = runs.at(-1); if (last?.[0] === into.color) last[1] += more; else runs.push([into.color, more]); }
      const shaking = shakes[i] && now < shakes[i] + 300 && !calm ? Math.sin((now - shakes[i]) / 18) * 4 * (1 - (now - shakes[i]) / 300) : 0;
      const rise = calm ? 1 : ease((now - levelAt - i * 28) / 300);
      g.globalAlpha = rise;
      bottle(g, spots[i].x + shaking, mouthY(i) + (1 - rise) * 26, {
        w, u, h, runs, slosh: sloshOf(i, now), raised: lifts[i] > 0.05, marks: settings.marks && !into ? layers : null, stream: into?.color,
        cork: corks[i] ? ease((now - corks[i]) / 240) : 0, glow: hinted && (hinted[0] === i || hinted[1] === i) ? GOLD : null,
      });
      g.globalAlpha = 1;
    });

    for (const p of live) {
      const at = spots[p.b], share = now < p.t1 ? 0 : p.done ? 1 : doneShare(p), layers = shown[p.a], held = layers.length;
      const left = p.done ? held : held - p.n * share, tipped = leanFor(p.done ? held : left);
      // Where the mouth has to be for the pouring side of the lip to sit just above the other bottle
      const pivotX = at.x - p.dir * w * 0.04, pivotY = mouthY(p.b) - u * 0.42 - w * 0.1;
      const pourX = pivotX - p.dir * Math.cos(tipped) * (w / 2), pourY = pivotY - Math.sin(tipped) * (w / 2);
      if (!p.begun) { p.begun = true; p.before = lifts[p.a] || 0; }
      const go = now < p.t1 ? swing((now - p.t0) / (p.t1 - p.t0)) : p.done ? 1 - swing((now - p.t2) / (p.t3 - p.t2)) : 1;
      const homeY = spots[p.a].y - (p.done ? 0 : p.before * lift), lean = tipped * go * p.dir;
      const runs = runsOf(layers);
      if (!p.done) { runs.at(-1)[1] -= p.n * share; if (runs.at(-1)[1] < 0.005) runs.pop(); }
      if (share > 0 && share < 1) {
        const topY = pivotY + w * 0.02, half = w * 0.09;
        g.beginPath(); g.roundRect(at.x - half, topY, half * 2, mouthY(p.b) - topY + 2, [half, half, 0, 0]);
        g.lineWidth = 4; g.strokeStyle = INK; g.stroke(); g.fillStyle = PAINT[p.color][0]; g.fill();
      }
      bottle(g, spots[p.a].x + (pourX - spots[p.a].x) * go, homeY + (pourY - homeY) * go, { w, u, h, runs, lean, raised: go > 0.05 });
    }

    if (hinted && !live.length) {
      const bob = calm ? 0 : Math.sin(now / 160) * 4, [a, b] = hinted, size = Math.max(15, Math.min(20, w * 0.42));
      for (const [i, text] of [[a, 'THIS'], [b, 'INTO HERE']]) {
        g.font = `400 ${size}px ${TITLE}`;
        const half = g.measureText(text).width / 2 + size * 0.7;
        caption(g, text, Math.min(W - half - 4, Math.max(half + 4, spots[i].x)), mouthY(i) - size * 0.95 + bob, size, -0.05, GOLD);
      }
    }
    if (!learned && !live.length) caption(g, chosen < 0 ? 'TAP A BOTTLE' : 'NOW TAP WHERE TO POUR', W / 2, L.noteY + 34, 23, -0.04);

    drawFlood(now);
    for (const c of chips) {
      const t = (now - c.at) / 760;
      if (t < 0) continue;
      g.save(); g.globalAlpha = 1 - t; g.translate(c.x + c.vx * t, c.y + c.vy * t + 260 * t * t); g.rotate(Math.atan2(c.vy + 520 * t, c.vx) - Math.PI / 2); g.scale(c.s, c.s);
      // A drop with its tail pointing back the way it came
      g.fillStyle = c.color; g.beginPath(); g.moveTo(0, -1.5); g.quadraticCurveTo(0.8, -0.2, 0.7, 0.3); g.arc(0, 0.3, 0.7, 0, Math.PI); g.quadraticCurveTo(-0.8, -0.2, 0, -1.5); g.fill(); g.restore();
    }
    for (const n of notes) drawNote(n, (now - n.at) / n.life);
    g.globalAlpha = 1;
  }
  function drawNote(n, t) {
    if (t < 0) return;
    const pop = calm ? 1 : Math.min(1, t * 10) * (1 + 0.22 * Math.sin(Math.PI * Math.min(1, t * 5)));
    if (pop < 0.001) return;
    g.font = `400 ${n.size}px ${TITLE}`;
    const reach = g.measureText(n.word).width / 2 + n.size * 0.95, edge = reach * 1.12, x = edge * 2 > W ? W / 2 : Math.min(W - edge, Math.max(edge, n.x));
    g.save(); g.globalAlpha = t < 0.78 ? 1 : Math.max(0, (1 - t) / 0.22);
    g.translate(x, n.y - ease(t) * 14); g.rotate(-0.09); g.scale(pop, pop);
    splat(g, reach, n.size * (n.under ? 1.45 : 1.15), 11, n.fill);
    lettering(g, n.word, 0, n.under ? -n.size * 0.22 : 2, n.size);
    if (n.under) lettering(g, n.under, 0, n.size * 0.6, n.size * 0.5, GOLD);
    if (n.call && t > 0.15) caption(g, n.call, 0, n.size * 1.6, n.size * 0.6, 0.05);
    g.restore();
  }

  // ---- The same information as text, for screen readers ----
  function words(text = '') {
    $('level').textContent = `Level ${state.level}`;
    $('undo').disabled = !state.history.length || Core.isWon(state.bottles);
    $('hint').disabled = Core.isWon(state.bottles);
    $('extra').disabled = state.extra || Core.isWon(state.bottles);
    state.bottles.forEach((b, i) => {
      const holds = !b.length ? 'empty' : Core.isDone(b) ? `finished, ${PAINT[b[0]][3]}` : `${b.slice().reverse().map((c) => PAINT[c][3]).join(', ')} from the top, room for ${CAP - b.length}`;
      const button = $('bottles').children[i];
      button?.setAttribute('aria-label', `Bottle ${i + 1}: ${holds}`); button?.setAttribute('aria-pressed', chosen === i);
    });
    $('status').textContent = text;
    redraw();
  }

  // ---- Playing ----
  function refuse(i) { shakes[i] = performance.now(); Sound.play('nope'); buzz(25); }
  function tap(i) {
    if (Core.isWon(state.bottles)) return;
    const b = state.bottles[i], free = b.length && !Core.isDone(b);
    if (chosen === i) { chosen = -1; Sound.play('down'); }
    else if (chosen >= 0) {
      const next = Core.play(state, chosen, i);
      if (next) return pour(next);
      // Not a place it can go, so take it as picking a different bottle
      if (free) { chosen = i; Sound.play('lift'); buzz(6); } else { chosen = -1; refuse(i); }
    } else if (free) { chosen = i; Sound.play('lift'); buzz(6); } else refuse(i);
    words();
  }
  function pour(next) {
    state = next; learned = true; chosen = -1; hinted = null; $('undo').classList.remove('nudge');
    notes = notes.filter((n) => !n.advice); // it counted pours from the last position
    const move = state.history.at(-1);
    startPour(move);
    if (Core.isWon(state.bottles)) { streak = state.helped ? 0 : streak + 1; }
    save();
    words(`Poured ${move[2]} ${PAINT[state.bottles[move[1]].at(-1)][3]} into bottle ${move[1] + 1}.`);
    checkStuck();
  }
  // Also runs when the menu closes, in case the last pour finished behind it
  function checkStuck() {
    if (Core.isStuck(state)) whenStill(() => { if (!document.querySelector('dialog[open]')) showStuck(); });
  }
  // Runs once the pours on screen have finished, unless the game has moved on by then
  function whenStill(then, extra = 250) {
    const was = state, wait = Math.max(0, ...Object.values(busy)) - performance.now() + extra;
    setTimeout(() => { if (state === was) then(); }, Math.max(0, wait));
  }
  function showStuck() {
    Sound.play('end'); Sound.say('bummer', 0.6);
    $('stuckExtra').hidden = state.extra;
    $('stuck').showModal();
  }

  // How long each popup stays up, in ms. Words are kept short so they don't slow the next pour, and SORTED! is gone
  // before the results open. A dead end has advice to read, so it stays longer.
  const LIFE = { word: 600, won: 1500, advice: 2400 };
  const HITS = ['PLOP!', 'SPLASH!', 'GLUG!', 'SPLOOSH!', 'KERPLUNK!'];
  const PRAISE = ['awesome', 'sick', 'whoa', 'nice', 'gnarly', 'epic', 'radical'];
  let lastSaid = '';
  function praise(delay) {
    const fresh = PRAISE.filter((name) => name !== lastSaid);
    lastSaid = fresh[Math.floor(Math.random() * fresh.length)];
    Sound.say(lastSaid, delay);
  }
  function celebrate(i) {
    const now = performance.now(), { x, y } = L.spots[i], color = shown[i][0], total = Core.colorsFor(state.level), count = Core.sortedCount(shown);
    corks[i] = now;
    if (!calm) for (let k = 0; k < 22; k++) chips.push({ at: now, color: PAINT[color][k % 3], x: x + (Math.random() - 0.5) * L.w, y, vx: (Math.random() - 0.5) * 260, vy: -90 - Math.random() * 190, s: 4 + Math.random() * 6 });
    buzz(45);
    if (Core.isWon(shown)) return win();
    // The splat is made of whatever was just sorted
    notes = [{ word: HITS[count % HITS.length], fill: PAINT[color][0], x, y: y + L.h * 0.4, size: 36, at: now, life: LIFE.word }];
    Sound.play('sorted', { part: count / total });
    if (Math.random() < 0.4) praise(0.35);
  }

  function win() {
    const now = performance.now(), run = state;
    if (!state.helped) streakAt = now;
    notes = [{ word: 'SORTED!', under: `LEVEL ${state.level}`, x: W / 2, y: H * 0.46, size: 58, fill: RED, at: now, life: LIFE.won, call: !state.helped && streak > 1 ? `${streak} CLEAN IN A ROW` : state.helped ? null : 'CLEAN SORT' }];
    if (!calm) for (let i = 0; i < 90; i++) {
      const color = PAINT[1 + Math.floor(Math.random() * 11)][i % 3];
      chips.push({ at: now + Math.random() * 700, color, x: Math.random() * W, y: H * (0.2 + Math.random() * 0.5), vx: (Math.random() - 0.5) * 240, vy: -80 - Math.random() * 200, s: 5 + Math.random() * 7 });
    }
    flood = calm ? null : { at: now, rising: true };
    Sound.play('win'); if (flood) Sound.play('flood', { delay: HOLD / 1000 }); buzz(120);
    if (!state.helped && streak === 3) Sound.say('crushin', 1.3);
    else if (!state.helped && streak >= 5 && streak % 5 === 0) Sound.say('unstoppable', 1.3);
    else if (state.level % 10 === 0) Sound.say('gamer', 1.3);
    else praise(1.3);
    words(`Level ${state.level} sorted.`);
    setTimeout(() => { if (state === run) showEnding(); }, 1900);
  }
  function showEnding() {
    $('menu').close();
    $('endTitle').textContent = `Level ${state.level} sorted!`;
    $('endNote').textContent = state.helped ? 'Sort a level without undo, hints, an extra bottle or starting over to begin a clean streak.'
      : streak > 1 ? `Clean sort! That’s ${streak} levels in a row with no help.` : 'Clean sort! No help needed.';
    $('endPours').textContent = state.history.length; $('endUndos').textContent = state.undos; $('endStreak').textContent = streak ? `×${streak}` : 'None';
    if (!$('ending').open) $('ending').showModal();
    // The whole set, corked and lined up
    const art = $('finalArt'), full = state.bottles.filter((b) => b.length), aw = art.clientWidth, ah = art.clientHeight, p = art.getContext('2d');
    art.width = aw * dpr; art.height = ah * dpr; p.scale(dpr, dpr);
    const w = Math.min(24, (aw / full.length) * 0.66), step = Math.min(aw / full.length, w * 1.75), h = ah - 26, u = h / (CAP + HEADROOM);
    full.forEach((b, i) => bottle(p, aw / 2 + (i - (full.length - 1) / 2) * step, 18 + (i % 2) * 3, { w, u, h, runs: runsOf(b), cork: 1, lean: ((i % 3) - 1) * 0.03 }));
  }

  function begin(next) {
    for (const id of ['menu', 'ending', 'stuck']) $(id).close();
    state = next; notes = []; chips = []; levelAt = performance.now();
    flood = flood && { at: levelAt, rising: false };
    if (flood) { levelAt += DRAIN * 0.35; Sound.play('drain'); }
    $('undo').classList.remove('nudge');
    resetMotion(); save(); layout(); words(`Level ${state.level}. ${state.bottles.length} bottles.`);
  }
  function stepBack() {
    const move = state.history.at(-1), next = Core.isWon(state.bottles) ? null : Core.undo(state);
    if (!next) return;
    flush();
    state = next; notes = []; chosen = -1; hinted = null; $('undo').classList.remove('nudge');
    startPour([move[1], move[0], move[2]], true);
    save(); words('Undone.');
  }
  function addBottle() {
    const next = Core.addBottle(state);
    if (!next) return;
    flush();
    state = next; shown = state.bottles; notes = []; chosen = -1; hinted = null; corks.push(0); $('undo').classList.remove('nudge');
    Sound.play('bottle'); buzz(30);
    if (!calm) sloshes = shown.map(() => ({ at: performance.now(), power: 0.07 }));
    save(); layout(); words('Added an empty bottle.');
  }
  let plan = []; // the rest of the last solution found, so hints that are followed stay on one track
  function hint() {
    if (Core.isWon(state.bottles)) return;
    const key = JSON.stringify(state.bottles);
    if (plan[0]?.key !== key) plan = [];
    while (plan.length && plan[0].key !== key) plan.shift();
    if (!plan.length) {
      const { path } = Core.solve(state.bottles);
      if (path) { let at = state.bottles; for (const [a, b] of path) { plan.push({ key: JSON.stringify(at), pour: [a, b] }); at = Core.shift(at, a, b, Core.pourSize(at, a, b)); } }
    }
    state = { ...state, helped: true };
    chosen = -1;
    if (plan.length) {
      hinted = plan.shift().pour; chosen = hinted[0];
      Sound.play('hint');
      save(); words(`Hint: pour bottle ${hinted[0] + 1} into bottle ${hinted[1] + 1}.`);
      return;
    }
    // Nothing works from here. Find how far back the last good position is.
    let back = 0, at = state;
    do { at = Core.undo(at); back++; } while (at && !Core.solve(at.bottles, 8000).path);
    hinted = null;
    notes = [{ word: 'DEAD END!', under: at ? `UNDO ${back} ${back === 1 ? 'POUR' : 'POURS'}` : 'START OVER', x: W / 2, y: H * 0.46, size: 46, fill: RED, at: performance.now(), life: LIFE.advice, advice: true }];
    $('undo').classList.remove('nudge'); void $('undo').offsetWidth; $('undo').classList.add('nudge');
    Sound.play('lost');
    save(); words(at ? `Dead end. Undo ${back}.` : 'Dead end. Start the level over.');
  }

  // ---- Buttons and menus ----
  let sure = false;
  function labels() {
    $('restart').firstElementChild.textContent = sure ? 'Tap again to start over' : 'Start level over';
    for (const name in settings) $(name).querySelector('[data-value]').textContent = settings[name] ? 'On' : 'Off';
  }
  const restart = () => begin(Core.newGame(state.level, state.helped || state.history.length > 0));
  $('undo').onclick = stepBack; $('hint').onclick = hint; $('extra').onclick = addBottle;
  $('menuButton').onclick = () => { sure = false; labels(); Sound.play('tap'); $('menu').showModal(); };
  $('resume').onclick = () => { Sound.play('tap'); $('menu').close(); };
  $('menu').addEventListener('close', checkStuck);
  $('sound').onclick = () => { Sound.on = settings.sound = !settings.sound; labels(); save(); Sound.play('sorted', { part: 0 }); };
  $('music').onclick = () => { settings.music = !settings.music; Sound.music(settings.music); labels(); save(); Sound.play('tap'); };
  $('voice').onclick = () => { Sound.voiceOn = settings.voice = !settings.voice; labels(); save(); Sound.play('tap'); Sound.say('awesome', 0.05); };
  $('buzz').onclick = () => { settings.buzz = !settings.buzz; labels(); save(); Sound.play('tap'); buzz(20); };
  $('marks').onclick = () => { settings.marks = !settings.marks; labels(); save(); Sound.play('tap'); redraw(); };
  // One stray tap must not throw away a level.
  $('restart').onclick = () => {
    Sound.play('tap');
    if (sure || !state.history.length) return restart();
    sure = true; labels();
  };
  $('next').onclick = () => { Sound.play('tap'); begin(Core.newGame(state.level + 1)); };
  $('stuckUndo').onclick = () => { $('stuck').close(); stepBack(); };
  $('stuckExtra').onclick = () => { $('stuck').close(); addBottle(); };
  $('stuckRestart').onclick = () => { Sound.play('tap'); restart(); };
  // Only its button may leave the level-done screen. Browsers let a second Esc through, so put it back.
  $('ending').addEventListener('cancel', (e) => e.preventDefault());
  $('ending').addEventListener('close', () => { if (Core.isWon(state.bottles) && !$('ending').open) $('ending').showModal(); });

  // Called by the Android back button. Returns true if there was something to close.
  window.goBack = () => { const top = ['menu', 'stuck'].find((id) => $(id).open); if (top) $(top).close(); return !!top; };

  addEventListener('resize', layout);
  layout(); words();
  // Lettering is cached as pictures, so repaint once the real font is ready.
  document.fonts.load('40px Bangers').then(layout, () => {});
  if (Core.isStuck(state)) whenStill(showStuck, 600);
})();
