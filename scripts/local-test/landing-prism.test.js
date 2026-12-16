// Landing page glass art: pre-rendered images (scripts/render-art -> images/landing): dark set in dark, *-light set in light, stay small, load without errors, and nothing scrolls sideways on a phone.
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path'); const s = require('./serve');
let bad = 0; const t = (n, ok, d) => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : '  ' + d)); if (!ok) bad++; };
const dir = path.join(__dirname, '..', '..', 'images', 'landing');
for (const f of ['hero', 'hero-m', 'banner', 'cta', 'hero-light', 'hero-m-light', 'banner-light', 'cta-light']) { const p = path.join(dir, f + '.webp'); const ok = fs.existsSync(p); t('image ' + f + '.webp exists and is under 150 KB', ok && fs.statSync(p).size < 150 * 1024, ok ? fs.statSync(p).size + ' bytes' : 'missing'); }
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
    const dark = scheme === 'dark', want = dark ? /hero\.webp|hero-m\.webp/ : /hero-light\.webp|hero-m-light\.webp/;
    t(name + ': ' + scheme + ' hero art shown', want.test(r.hero) && r.heroDisplay !== 'none', JSON.stringify(r));
    t(name + ': banner shown', r.banner === 'block', JSON.stringify(r));
    t(name + ': only the ' + scheme + ' images load, all 200', art.length > 0 && art.every(x => /:200$/.test(x)) && art.every(x => dark ? !/light/.test(x) : /light/.test(x)), art.join(','));
    const an = await p.evaluate(() => [getComputedStyle(document.querySelector('.lp-sky'), '::before').animationName, getComputedStyle(document.querySelector('.lp-cta'), '::before').animationName, getComputedStyle(document.querySelector('.lp-banner')).animationName]);
    t(name + ': the glass art drifts slowly', an.every(x => x && x !== 'none'), an.join(','));
    t(name + ': no leftover CSS shapes, no sideways scroll', r.shapes === 0 && r.sw <= r.cw, JSON.stringify(r));
    await ctx.close();
  }
  { const ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, reducedMotion: 'reduce' }); const p = await ctx.newPage();
    await p.addInitScript(() => { try { localStorage.setItem('scb_storage_consent', '1'); localStorage.setItem('scb_cookie_consent', '1'); } catch (e) {} });
    await s.install(p, { 'firebase-app-compat': fs.readFileSync(__dirname + '/fake-firebase.js', 'utf8'), 'firebase-(database|auth|storage)-compat': '/*stub*/' });
    await p.goto(s.ORIGIN + '/SoCloudyBro.html', { waitUntil: 'load' }); await p.waitForTimeout(1200);
    const an = await p.evaluate(() => [getComputedStyle(document.querySelector('.lp-sky'), '::before').animationName, getComputedStyle(document.querySelector('.lp-banner')).animationName]);
    t('reduced motion: the art stays still', an.every(x => x === 'none'), an.join(','));
    await ctx.close(); }
  await b.close(); process.exit(bad ? 1 : 0);
})();
