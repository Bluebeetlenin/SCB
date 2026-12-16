// Art to render. x and y are 0..1 from the top-left; s is the shape size as a fraction of the image height.
const stops = [[0, '#222b3f'], [.55, '#2a2d55'], [1, '#41346a']];
const glows = [[.82, .15, .45, 'rgba(111,208,232,.30)'], [.55, .95, .4, 'rgba(224,122,184,.20)'], [.1, .1, .35, 'rgba(90,82,213,.34)']];
// Every image uses each shape type at most once, each at its own angle and colour, and bigger than before.
const PAL = ['#e07ab8', '#6fd0e8', '#b48bf0', '#f0b8a0', '#8ab4ff'];
const mk = list => list.map(([t, x, y, s], i) => ({ t, x, y, s, r: [(i * 1.37 + .4) % 3.1, (i * 2.11 + .9) % 3.1, (i * .83 + .2) % 1.6], c: PAL[(i * 2 + (i > 4 ? 1 : 0)) % PAL.length] }));
const dark = [
  { name: 'hero', w: 1680, h: 1080, stops, glows, shapes: mk([
    ['cube', .50, .11, .21], ['torus', .88, .12, .32], ['gem', .12, .16, .18], ['pill', .30, .10, .17], ['sphere', .50, .42, .11],
    ['octa', .52, .66, .13], ['tetra', .94, .32, .14], ['hexbar', .985, .60, .16], ['pyramid', .47, .93, .23], ['ico', .84, .95, .14], ['tprism', .08, .90, .15] ]) },
  { name: 'hero-m', w: 780, h: 1040, stops, glows, shapes: mk([
    ['cube', .80, .09, .14], ['gem', .17, .06, .10], ['torus', .50, .03, .11], ['sphere', .94, .27, .055], ['ico', .96, .42, .065],
    ['pill', .94, .55, .09], ['octa', .68, .96, .06], ['tetra', .05, .94, .08] ]) },
  { name: 'banner', w: 2144, h: 420, stops, glows, shapes: mk([
    ['gem', .08, .5, .44], ['cube', .25, .5, .52], ['sphere', .38, .28, .24], ['pyramid', .50, .58, .62], ['torus', .72, .46, .86],
    ['octa', .87, .72, .36], ['pill', .95, .28, .36], ['ico', .60, .18, .24], ['tetra', .42, .86, .24], ['tprism', .15, .12, .28], ['hexbar', .99, .86, .26] ]) },
  { name: 'cta', w: 2144, h: 700, stops, glows, shapes: mk([
    ['pyramid', .09, .55, .48], ['gem', .06, .12, .26], ['torus', .91, .40, .58], ['cube', .93, .88, .32], ['pill', .50, .95, .24],
    ['sphere', .20, .92, .16], ['octa', .72, .06, .18], ['ico', .38, .06, .16], ['tetra', .64, .95, .18], ['tprism', .97, .08, .24], ['hexbar', .03, .93, .22] ]) },
];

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
    for (const s of S) { const rx = r(s) / A * .85, ry = r(s) * .85; s.x = Math.min(1 - rx, Math.max(rx, s.x)); s.y = Math.min(1 - ry, Math.max(ry, s.y)); }
    if (!moved) break;
  }
  for (const s of S) { s.x = +s.x.toFixed(3); s.y = +s.y.toFixed(3); }
}
for (const c of dark) relax(c);
// Light variants: same shapes on a pale prism backdrop (used when the page is in light mode).
const lstops = [[0, '#eceaf5'], [.55, '#eef0f5'], [1, '#f1efea']];
const lglows = [[.82, .15, .45, 'rgba(111,208,232,.35)'], [.55, .95, .4, 'rgba(224,122,184,.28)'], [.1, .1, .35, 'rgba(140,134,238,.35)']];
module.exports = dark.concat(dark.map(c => Object.assign({}, c, { name: c.name + '-light', light: true, stops: lstops, glows: lglows })));
