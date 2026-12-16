// Landing page glass art: pre-rendered images (scripts/render-art -> images/landing) show in dark,
// are never used in light, stay small, load without errors, and nothing scrolls sideways on a phone.
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path'); const s = require('./serve');
let bad = 0; const t = (n, ok, d) => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : '  ' + d)); if (!ok) bad++; };
const dir = path.join(__dirname, '..', '..', 'images', 'landing');
for (const f of ['hero', 'hero-m', 'banner', 'cta']) { const p = path.join(dir, f + '.webp'); const ok = fs.existsSync(p); t('image ' + f + '.webp exists and is under 150 KB', ok && fs.statSync(p).size < 150 * 1024, ok ? fs.statSync(p).size + ' bytes' : 'missing'); }
(async () => {
  const b = await chromium.launch();
  for (const [name, vp, scheme] of [['desktop dark', { width: 1280, height: 800 }, 'dark'], ['desktop light', { width: 1280, height: 800 }, 'light'], ['phone dark', { width: 390, height: 844 }, 'dark']]) {
    const ctx = await b.newContext({ viewport: vp, colorScheme: scheme }); const p = await ctx.newPage(); const art = [];
    p.on('response', r => { if (/\/images\/landing\//.test(r.url())) art.push(r.url().split('/').pop() + ':' + r.status()); });
    await p.addInitScript(() => { try { localStorage.setItem('scb_storage_consent', '1'); localStorage.setItem('scb_cookie_consent', '1'); } catch (e) {} });
    await s.install(p, { 'firebase-app-compat': fs.readFileSync(__dirname + '/fake-firebase.js', 'utf8'), 'firebase-(database|auth|storage)-compat': '/*stub*/' });
    await p.goto(s.ORIGIN + '/SoCloudyBro.html', { waitUntil: 'load' }); await p.waitForTimeout(1500);
    const r = await p.evaluate(() => { const l = document.getElementById('landing-page'), sky = document.querySelector('.lp-sky'), ban = document.querySelector('.lp-banner');
      return { hero: getComputedStyle(sky, '::before').backgroundImage, heroDisplay: getComputedStyle(sky, '::before').display, banner: getComputedStyle(ban).display, shapes: document.querySelectorAll('.lp-cube,.lp-pyr,.lp-ring,.lp-orb,.lp-gem,.lp-torus,.lp-pill,.lp-deco').length, sw: l.scrollWidth, cw: l.clientWidth }; });
    const dark = scheme === 'dark';
    t(name + ': hero art ' + (dark ? 'shown' : 'hidden'), dark ? (/hero/.test(r.hero) && r.heroDisplay !== 'none') : r.heroDisplay === 'none', JSON.stringify(r));
    t(name + ': banner ' + (dark ? 'shown' : 'hidden'), dark ? r.banner === 'block' : r.banner === 'none', JSON.stringify(r));
    t(name + ': images ' + (dark ? 'load with 200' : 'are not fetched'), dark ? (art.length > 0 && art.every(x => /:200$/.test(x))) : art.length === 0, art.join(','));
    t(name + ': no leftover CSS shapes, no sideways scroll', r.shapes === 0 && r.sw <= r.cw, JSON.stringify(r));
    await ctx.close();
  }
  await b.close(); process.exit(bad ? 1 : 0);
})();
