// Draws the app icon: a leaning test tube of layered water on a splat, over the swimming pool.
// Run `node tools/icon.mjs` after a change; it rewrites the three icon_*.xml files in android/res/drawable.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const INK = '#04191f', LINE = '#f6fffd', RED = '#e03e26', GOLD = '#ffc531';
const num = (v) => +v.toFixed(2);

// The canvas is 108 square; launchers crop it to a circle or rounded square about 72 across.
const turn = (cx, cy, degrees, scale = 1) => {
  const a = (degrees * Math.PI) / 180, c = Math.cos(a) * scale, s = Math.sin(a) * scale;
  return ([x, y]) => [num(cx + x * c - y * s), num(cy + x * s + y * c)];
};
const polygon = (points, at) => `M${points.map((p) => at(p).join(',')).join('L')}z`;
function rounded(points, radius, at) {
  const toward = (p, q) => { const d = Math.hypot(q[0] - p[0], q[1] - p[1]), k = Math.min(radius, d / 2) / d; return at([p[0] + (q[0] - p[0]) * k, p[1] + (q[1] - p[1]) * k]).join(','); };
  return points.map((p, i) => `${i ? 'L' : 'M'}${toward(p, points.at(i - 1))}Q${at(p).join(',')} ${toward(p, points[(i + 1) % points.length])}`).join('') + 'z';
}
// Rows of dots whose size depends on how far down they are
function halftone([x0, y0, x1, y1], step, strength, at) {
  let d = '';
  for (let row = 0, y = y0; y <= y1; row++, y += step * 0.6) for (let x = x0 + (row % 2) * step * 0.5; x <= x1; x += step) {
    const r = num(step * 0.62 * Math.min(1, strength(y)));
    if (r > 0.3) { const [cx, cy] = at([x, y]); d += `M${num(cx - r)},${cy}a${r},${r} 0 1,0 ${num(2 * r)},0a${r},${r} 0 1,0 ${num(-2 * r)},0`; }
  }
  return d;
}

const page = turn(0, 0, 0);
// A closed curve that passes smoothly between points
function smooth(points) {
  const mid = (a, b) => [num((a[0] + b[0]) / 2), num((a[1] + b[1]) / 2)];
  return `M${mid(points.at(-1), points[0])}` + points.map((q, i) => `Q${q.map(num)} ${mid(q, points[(i + 1) % points.length])}`).join('') + 'z';
}
// The same net of sunlight as the game's background
function back() {
  const s = 15, corner = (x, y) => { const n = Math.sin(Math.round(x * 2) * 12.9898 + Math.round(y * 2) * 78.233) * 43758.5453, a = (n - Math.floor(n)) * 6.283; return [x * 1.25 + Math.cos(a) * s * 0.28, y + Math.sin(a) * s * 0.28]; };
  let net = '';
  for (let row = -1, y = -s; y < 108 + s; row++, y += s * 1.5) for (let x = (row & 1 ? s * 0.866 : 0) - s; x * 1.25 < 108 + s * 1.4; x += s * 1.732) {
    const points = Array.from({ length: 6 }, (_, i) => corner(x + Math.cos((i + 0.5) * Math.PI / 3) * s, y + Math.sin((i + 0.5) * Math.PI / 3) * s));
    const cx = points.reduce((sum, q) => sum + q[0], 0) / 6, cy = points.reduce((sum, q) => sum + q[1], 0) / 6;
    net += smooth(points.flatMap(([a, b], i) => { const [e, f] = points[(i + 1) % 6], at = (t) => [cx + (a + (e - a) * t - cx) * 0.93, cy + (b + (f - b) * t - cy) * 0.93]; return [at(0.12), at(0.88)]; }));
  }
  return [
    { d: 'M0,0h108v108h-108z', fill: '#a5f5ec' },
    { d: net, fill: '#1ab3bd' },
    { d: halftone([4, 50, 104, 106], 6.4, (y) => (y - 58) / 42, page), fill: '#044a5c', alpha: 0.45 },
  ];
}
function splat(at) {
  const lobes = 9, step = (Math.PI * 2) / lobes, on = (a, k) => at([Math.cos(a) * 33 * k, Math.sin(a) * 31 * k]), points = [];
  for (let i = 0; i < lobes; i++) { const a = i * step - 0.2, k = [1.1, 0.98, 1.15, 1.02, 1.08][i % 5]; points.push(on(a - step * 0.5, 0.78), on(a - step * 0.3, k), on(a + step * 0.3, k)); }
  return smooth(points);
}

// A test tube standing on (0, 0) at its middle: straight sides, round bottom
const W = 11.5, TOP = -25, END = 26;
const tube = (at, inset = 0) => {
  const x = W - inset, bottom = END - inset, points = [[-x, TOP + inset], [x, TOP + inset]];
  for (let i = 0; i <= 14; i++) { const a = (i / 14) * Math.PI; points.push([Math.cos(a) * x, bottom - x + Math.sin(a) * x]); }
  return polygon(points, at);
};
const box = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
const LAYERS = [[-15, '#ffe48f'], [-12.4, GOLD], [-3.4, '#cf8a0c'], [-0.4, '#ff74b1'], [8.4, '#c03f7d'], [11.4, '#2a7bf0'], [22, '#1650a8']];

function front() {
  const out = [{ d: splat(turn(56.2, 56.8, 0)), fill: INK, stroke: INK, width: 2.2 }, { d: splat(turn(54, 54, 0)), fill: RED, stroke: LINE, width: 2.4 }];
  const at = turn(54, 54, 14, 0.98), low = turn(56.4, 57, 14, 0.98), lip = rounded(box(-15, -28, 15, -22.5), 2, at), body = tube(at);
  out.push({ d: tube(low), fill: INK, stroke: INK, width: 6 }, { d: rounded(box(-15, -28, 15, -22.5), 2, low), fill: INK, stroke: INK, width: 6 });
  out.push({ d: body, fill: '#06303a', stroke: INK, width: 7 }, { d: lip, fill: INK, stroke: INK, width: 7 });
  // The water stays level while the tube leans, so its layers are cut square to the page
  const level = turn(54, 54, 0, 0.98);
  for (const [y, color] of LAYERS) out.push({ clip: body, d: polygon(box(-40, y, 40, 40), level), fill: color });
  for (const y of [-0.4, 11.4]) out.push({ clip: body, d: polygon(box(-40, y - 0.5, 40, y + 0.5), level), fill: INK });
  out.push({ clip: body, d: rounded(box(-8, -18, -5.2, 6), 1.3, at), fill: '#ffffff', alpha: 0.5 }, { clip: body, d: rounded(box(-8, 9, -5.2, 13), 1.3, at), fill: '#ffffff', alpha: 0.5 });
  out.push({ d: body, stroke: LINE, width: 2.6 }, { d: lip, fill: '#12586a', stroke: LINE, width: 2.6 });
  return out;
}
// One flat colour, for launchers that tint every icon to match the wallpaper
const mono = () => { const at = turn(54, 54, 14, 0.94); return [{ d: tube(at), stroke: '#ffffff', width: 4 }, { d: rounded(box(-15, -28, 15, -22.5), 2, at), fill: '#ffffff' }, { clip: tube(at, 4), d: polygon(box(-40, -4, 40, 40), turn(54, 54, 0)), fill: '#ffffff' }]; };

function vector(note, paths) {
  const one = ({ d, fill, stroke, width, alpha, clip }) => {
    const path = `<path${fill ? ` android:fillColor="${fill}"` : ''}${alpha ? ` android:fillAlpha="${alpha}"` : ''}${stroke ? ` android:strokeColor="${stroke}" android:strokeWidth="${num(width)}" android:strokeLineJoin="round"` : ''} android:pathData="${d}" />`;
    return clip ? `    <group>\n        <clip-path android:pathData="${clip}" />\n        ${path}\n    </group>` : `    ${path}`;
  };
  return `<?xml version="1.0" encoding="utf-8"?>\n<!-- ${note} Made by tools/icon.mjs. -->\n<vector xmlns:android="http://schemas.android.com/apk/res/android" android:width="108dp" android:height="108dp" android:viewportWidth="108" android:viewportHeight="108">\n${paths.map(one).join('\n')}\n</vector>\n`;
}
const folder = fileURLToPath(new URL('../android/res/drawable/', import.meta.url));
writeFileSync(`${folder}icon_back.xml`, vector('Pool water behind the icon.', back()));
writeFileSync(`${folder}icon_front.xml`, vector('A test tube of layered water on a splat.', front()));
writeFileSync(`${folder}icon_mono.xml`, vector('Single-colour version for tinted icons.', mono()));

// `node tools/icon.mjs preview.svg` also writes a picture of the result
if (process.argv[2]) {
  const svg = [...back(), ...front()].map(({ d, fill, stroke, width, alpha, clip }, i) => `${clip ? `<clipPath id="c${i}"><path d="${clip}"/></clipPath>` : ''}<path d="${d}" fill="${fill || 'none'}" fill-opacity="${alpha ?? 1}" ${stroke ? `stroke="${stroke}" stroke-width="${width}" stroke-linejoin="round"` : ''} ${clip ? `clip-path="url(#c${i})"` : ''}/>`).join('');
  writeFileSync(process.argv[2], `<svg xmlns="http://www.w3.org/2000/svg" viewBox="18 18 72 72" width="432" height="432">${svg}</svg>`);
}
