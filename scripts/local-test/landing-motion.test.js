// Landing glass shapes drift and tilt: one element per shape (counts match scripts/render-art/configs.js),
// each has its own image, they animate, nothing scrolls sideways, and reduced-motion stops the movement.
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path'); const s = require('./serve');
let bad = 0; const t = (n, ok, d) => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : '  ' + d)); if (!ok) bad++; };
const cfgs = require('../render-art/configs').filter(c => !c.light), want = { hero: 11, 'hero-m': 8, banner: 11, cta: 11 };
for (const c of cfgs) t('config ' + c.name + ' has ' + want[c.name] + ' shapes', c.shapes.length === want[c.name], c.shapes.length);
for (const c of require('../render-art/configs')) for (let i = 0; i < c.shapes.length; i++) if (!fs.existsSync(path.join(__dirname, '..', '..', 'images', 'landing', 's', c.name + '-' + i + '.webp'))) t('image ' + c.name + '-' + i, false, 'missing');
(async () => {
  const b = await chromium.launch();
  for (const [name, vp, reduce] of [['desktop', { width: 1280, height: 800 }, 'no-preference'], ['phone', { width: 390, height: 844 }, 'no-preference'], ['desktop reduced motion', { width: 1280, height: 800 }, 'reduce']]) {
    const ctx = await b.newContext({ viewport: vp, colorScheme: 'dark', reducedMotion: reduce }); const p = await ctx.newPage(); const errs = [];
    p.on('pageerror', e => errs.push(e.message));
    await p.addInitScript(() => { try { localStorage.setItem('scb_storage_consent', '1'); localStorage.setItem('scb_cookie_consent', '1'); } catch (e) {} });
    await s.install(p, { 'firebase-app-compat': fs.readFileSync(__dirname + '/fake-firebase.js', 'utf8'), 'firebase-(database|auth|storage)-compat': '/*stub*/' });
    await p.goto(s.ORIGIN + '/SoCloudyBro.html', { waitUntil: 'load' }); await p.waitForTimeout(2000);
    const r = await p.evaluate(() => {
      const vis = [...document.querySelectorAll('#landing-page .lp-s')].filter(e => e.offsetParent !== null && getComputedStyle(e).backgroundImage !== 'none');
      return { total: document.querySelectorAll('#landing-page .lp-s').length, vis: vis.length, anim: vis.filter(e => getComputedStyle(e).animationName === 'lp-drift').length, w: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth };
    });
    t(name + ': 41 shape elements are built', r.total === 41, r.total);
    t(name + ': visible shapes have an image', r.vis > 0, r.vis);
    t(name + ': ' + (reduce === 'reduce' ? 'shapes stand still' : 'shapes drift'), reduce === 'reduce' ? r.anim === 0 : r.anim === r.vis, JSON.stringify(r));
    t(name + ': no sideways scroll', r.w <= r.cw + 1, r.w + '>' + r.cw);
    if (reduce !== 'reduce') { const a = await p.evaluate(() => getComputedStyle([...document.querySelectorAll('#landing-page .lp-s')].find(e => e.offsetParent !== null)).transform); await p.waitForTimeout(1500);
      const c2 = await p.evaluate(() => getComputedStyle([...document.querySelectorAll('#landing-page .lp-s')].find(e => e.offsetParent !== null)).transform); t(name + ': a shape moves over time', a !== c2, a + ' ' + c2); }
    t(name + ': no script errors', errs.length === 0, errs[0]); await ctx.close();
  }
  await b.close(); console.log(bad + ' FAIL'); process.exit(bad ? 1 : 0);
})();
