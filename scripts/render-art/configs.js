// Art to render. x and y are 0..1 from the top-left; s is the shape size as a fraction of the image height.
const stops = [[0, '#161b24'], [.55, '#1b1e36'], [1, '#2a2145']];
const glows = [[.82, .15, .45, 'rgba(111,208,232,.30)'], [.55, .95, .4, 'rgba(224,122,184,.20)'], [.1, .1, .35, 'rgba(90,82,213,.34)']];
const dark = [
  { name: 'hero', w: 1680, h: 1080, stops, glows, shapes: [
    // Staggered on purpose: different heights along the top, bottom and both sides, plus the gap between text and chat.
    { t: 'cube', x: .50, y: .10, s: .17, r: [.6, .7, .1], c: '#e07ab8' }, { t: 'torus', x: .88, y: .10, s: .26, r: [1.0, .4, .2], c: '#6fd0e8' },
    { t: 'gem', x: .12, y: .15, s: .13, r: [.3, .5, .2], c: '#b48bf0' }, { t: 'pill', x: .30, y: .12, s: .11, r: [0, 0, .6], c: '#6fd0e8' },
    { t: 'octa', x: .22, y: .03, s: .07, r: [.4, .5, .2], c: '#6fd0e8' }, { t: 'ico', x: .70, y: .05, s: .07, r: [.3, .4, .2], c: '#b48bf0' },
    { t: 'sphere', x: .50, y: .42, s: .05, c: '#9b8cff' }, { t: 'octa', x: .52, y: .64, s: .07, r: [.3, .6, .2], c: '#6fd0e8' },
    { t: 'sphere', x: .79, y: .30, s: .05, c: '#e07ab8' }, { t: 'tetra', x: .93, y: .22, s: .07, r: [.5, .3, .6], c: '#e07ab8' },
    { t: 'gem', x: .95, y: .38, s: .1, r: [.2, .7, .3], c: '#e07ab8' }, { t: 'cube', x: .985, y: .58, s: .12, r: [.4, .6, .2], c: '#b48bf0' },
    { t: 'pill', x: .90, y: .70, s: .12, r: [0, 0, -.7], c: '#b48bf0' }, { t: 'hexbar', x: .985, y: .82, s: .09, r: [.4, .3, .6], c: '#b48bf0' },
    { t: 'torus', x: .07, y: .86, s: .20, r: [1.0, -.3, .5], c: '#e07ab8' }, { t: 'pyramid', x: .22, y: .90, s: .09, r: [.3, .6, .2], c: '#b48bf0' },
    { t: 'tprism', x: .14, y: .98, s: .08, r: [.5, .4, .3], c: '#e07ab8' }, { t: 'sphere', x: .31, y: .96, s: .05, c: '#e07ab8' },
    { t: 'gem', x: .40, y: .91, s: .07, r: [.4, .3, .2], c: '#6fd0e8' }, { t: 'pyramid', x: .48, y: .95, s: .17, r: [.2, .8, .3], c: '#6fd0e8' },
    { t: 'cube', x: .61, y: .96, s: .09, r: [.7, .2, .5], c: '#e07ab8' }, { t: 'sphere', x: .68, y: .88, s: .06, c: '#6fd0e8' },
    { t: 'ico', x: .84, y: .97, s: .07, r: [.5, .2, .4], c: '#6fd0e8' }, { t: 'gem', x: .95, y: .94, s: .10, r: [.4, .2, .5], c: '#6fd0e8' } ] },
  { name: 'hero-m', w: 780, h: 1040, stops, glows, shapes: [
    { t: 'cube', x: .80, y: .10, s: .12, r: [.6, .7, .1], c: '#e07ab8' }, { t: 'gem', x: .20, y: .06, s: .07, r: [.3, .5, .2], c: '#b48bf0' },
    { t: 'sphere', x: .93, y: .27, s: .04, c: '#9b8cff' }, { t: 'torus', x: .55, y: .035, s: .09, r: [1.0, .4, .2], c: '#6fd0e8' }, { t: 'sphere', x: .94, y: .52, s: .035, c: '#e07ab8' }, { t: 'sphere', x: .68, y: .95, s: .035, c: '#9b8cff' }, { t: 'ico', x: .96, y: .40, s: .04, r: [.4, .3, .2], c: '#6fd0e8' }, { t: 'tetra', x: .04, y: .05, s: .05, r: [.5, .3, .6], c: '#e07ab8' } ] },
  { name: 'banner', w: 2144, h: 420, stops, glows, shapes: [
    { t: 'gem', x: .09, y: .5, s: .36, r: [.3, .5, .2], c: '#b48bf0' }, { t: 'cube', x: .26, y: .48, s: .46, r: [.6, .7, .1], c: '#e07ab8' },
    { t: 'sphere', x: .38, y: .3, s: .2, c: '#9b8cff' }, { t: 'pyramid', x: .5, y: .56, s: .55, r: [.2, .8, .3], c: '#6fd0e8' },
    { t: 'torus', x: .7, y: .46, s: .78, r: [1.0, .4, .2], c: '#6fd0e8' }, { t: 'gem', x: .85, y: .68, s: .3, r: [.4, .2, .5], c: '#e07ab8' },
    { t: 'pill', x: .94, y: .35, s: .3, r: [0, 0, .6], c: '#b48bf0' }, { t: 'sphere', x: .61, y: .2, s: .1, c: '#e07ab8' }, { t: 'gem', x: .42, y: .8, s: .2, r: [.5, .3, .3], c: '#6fd0e8' }, { t: 'cube', x: .985, y: .8, s: .24, r: [.5, .4, .3], c: '#6fd0e8' }, { t: 'pill', x: .02, y: .2, s: .28, r: [0, 0, -.5], c: '#e07ab8' }, { t: 'octa', x: .79, y: .2, s: .15, r: [.4, .5, .2], c: '#b48bf0' }, { t: 'tprism', x: .56, y: .1, s: .2, r: [.4, .5, .3], c: '#e07ab8' },  ] },
  { name: 'cta', w: 2144, h: 700, stops, glows, shapes: [
    { t: 'pyramid', x: .10, y: .52, s: .42, r: [.2, .8, .3], c: '#6fd0e8' }, { t: 'gem', x: .25, y: .22, s: .2, r: [.3, .5, .2], c: '#b48bf0' },
    { t: 'sphere', x: .2, y: .82, s: .1, c: '#e07ab8' }, { t: 'torus', x: .9, y: .4, s: .52, r: [1.0, .4, .2], c: '#e07ab8' },
    { t: 'cube', x: .78, y: .78, s: .26, r: [.6, .7, .1], c: '#6fd0e8' }, { t: 'gem', x: .975, y: .88, s: .16, r: [.4, .2, .5], c: '#b48bf0' }, { t: 'pill', x: .04, y: .15, s: .2, r: [0, 0, .7], c: '#e07ab8' }, { t: 'sphere', x: .40, y: .92, s: .08, c: '#b48bf0' }, { t: 'sphere', x: .62, y: .13, s: .07, c: '#6fd0e8' }, { t: 'pyramid', x: .95, y: .12, s: .22, r: [.3, .6, .3], c: '#b48bf0' }, { t: 'pill', x: .6, y: .92, s: .15, r: [0, 0, -.6], c: '#6fd0e8' }, { t: 'cube', x: .02, y: .86, s: .14, r: [.4, .5, .3], c: '#b48bf0' }, { t: 'ico', x: .30, y: .12, s: .12, r: [.3, .4, .2], c: '#e07ab8' }, { t: 'tprism', x: .96, y: .62, s: .14, r: [.4, .5, .3], c: '#e07ab8' }, { t: 'octa', x: .72, y: .1, s: .12, r: [.4, .5, .2], c: '#6fd0e8' }, { t: 'tetra', x: .22, y: .93, s: .1, r: [.5, .3, .6], c: '#6fd0e8' } ] },
];

// Light variants: same shapes on a pale prism backdrop (used when the page is in light mode).
const lstops = [[0, '#eceaf5'], [.55, '#eef0f5'], [1, '#f1efea']];
const lglows = [[.82, .15, .45, 'rgba(111,208,232,.35)'], [.55, .95, .4, 'rgba(224,122,184,.28)'], [.1, .1, .35, 'rgba(140,134,238,.35)']];
// Small shapes are scaled up so they stay visible: [size below which a shape counts as small, scale].
const grow = { hero: [.13, 1.7], 'hero-m': [.08, 1.7], banner: [.25, 1.45], cta: [.17, 1.6] };
for (const c of dark) { const [lim, k] = grow[c.name]; c.shapes = c.shapes.map(s => s.s < lim ? Object.assign({}, s, { s: +(s.s * k).toFixed(3) }) : s); }
// Spacing: nudge shapes apart so none overlap (gap is a fraction of image height); hero also keeps clear of the text block.
const GAP = .05, KEEP = { hero: [.04, .26, .47, .84], cta: [.2, .16, .84, .84] };
function relax(c) {
  const A = c.w / c.h, S = c.shapes, r = s => s.s * .6;
  for (let it = 0; it < 120; it++) {
    let moved = false;
    for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++) {
      const a = S[i], b = S[j]; let dx = (b.x - a.x) * A, dy = b.y - a.y; const d = Math.hypot(dx, dy) || .001, need = r(a) + r(b) + GAP;
      if (d < need) { const k = (need - d) / 2 / d; a.x -= dx * k / A; a.y -= dy * k; b.x += dx * k / A; b.y += dy * k; moved = true; }
    }
    const z = KEEP[c.name];
    if (z) for (const s of S) { const rx = r(s) / A, ry = r(s); if (s.x + rx > z[0] && s.x - rx < z[2] && s.y + ry > z[1] && s.y - ry < z[3]) {
      const d = [[s.x + rx - z[0], -1, 0], [z[2] - (s.x - rx), 1, 0], [s.y + ry - z[1], 0, -1], [z[3] - (s.y - ry), 0, 1]].sort((a, b) => a[0] - b[0])[0];
      s.x += d[1] * (d[0] + .005); s.y += d[2] * (d[0] + .005); moved = true; } }
    for (const s of S) { s.x = Math.min(1.03, Math.max(-.03, s.x)); s.y = Math.min(1.03, Math.max(-.03, s.y)); }
    if (!moved) break;
  }
  for (const s of S) { s.x = +s.x.toFixed(3); s.y = +s.y.toFixed(3); }
}
for (const c of dark) { c.shapes = c.shapes.map(s => Object.assign({}, s)); relax(c); }
module.exports = dark.concat(dark.map(c => Object.assign({}, c, { name: c.name + '-light', light: true, stops: lstops, glows: lglows })));
