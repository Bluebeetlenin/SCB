// Cross-browser phone check: loads the landing page from disk in Chrome (Android), Safari (iPhone, WebKit)
// and Firefox (Android look), at phone and desktop sizes. Fails on a script error, a CSP violation, a page that
// scrolls sideways, or a missing Sign in button. Saves screenshots. Not a *.test.js on purpose: full-check only
// has Chromium, this runs in the "Cross-browser" workflow, or locally with ENGINES=chromium,webkit,firefox.
// Usage: node scripts/local-test/cross-browser.js <outDir>
const { chromium, firefox, webkit, devices } = require('playwright'); const fs = require('fs'), path = require('path'); const s = require('./serve');
const out = process.argv[2] || path.join(require('os').tmpdir(), 'scb-cross'); fs.mkdirSync(out, { recursive: true });
const want = (process.env.ENGINES || 'chromium,webkit,firefox').split(',');
const targets = [
  { engine: chromium, name: 'chrome-pixel', opts: { ...devices['Pixel 7'] } },
  { engine: webkit, name: 'safari-iphone', opts: { ...devices['iPhone 15 Pro Max'] } },
  { engine: firefox, name: 'firefox-android', opts: { viewport: { width: 390, height: 844 }, hasTouch: true, deviceScaleFactor: 2,
    userAgent: 'Mozilla/5.0 (Android 15; Mobile; rv:134.0) Gecko/134.0 Firefox/134.0' } },
  { engine: chromium, name: 'chrome-desktop', opts: { viewport: { width: 1280, height: 800 } } },
  { engine: webkit, name: 'safari-desktop', opts: { viewport: { width: 1280, height: 800 } } },
  { engine: firefox, name: 'firefox-desktop', opts: { viewport: { width: 1280, height: 800 } } },
].filter(t => want.includes(t.engine.name()));
let bad = 0; const t = (n, ok, d) => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : '  ' + d)); if (!ok) bad++; };
(async () => {
  const launched = {};
  for (const tg of targets) {
    for (const scheme of ['dark', 'light']) {
      const key = tg.engine.name(); const b = launched[key] || (launched[key] = await tg.engine.launch());
      const ctx = await b.newContext({ ...tg.opts, colorScheme: scheme }); const p = await ctx.newPage(); const errs = [];
      p.on('pageerror', e => errs.push(e.message)); p.on('console', m => { if (/violates|Content Security Policy/i.test(m.text())) errs.push(m.text().slice(0, 140)); });
      await p.addInitScript(() => { try { localStorage.setItem('scb_storage_consent', '1'); localStorage.setItem('scb_cookie_consent', '1'); } catch (e) {} });
      await s.install(p, { 'firebase-app-compat': fs.readFileSync(__dirname + '/fake-firebase.js', 'utf8'), 'firebase-(database|auth|storage)-compat': '/*stub*/' });
      const label = tg.name + ' ' + scheme;
      try {
        await p.goto(s.ORIGIN + '/SoCloudyBro.html', { waitUntil: 'load' }); await p.waitForTimeout(2500);
        const r = await p.evaluate(() => {
          const sign = [...document.querySelectorAll('#landing-page button, #landing-page a')].find(e => /sign in/i.test(e.textContent) && e.offsetParent !== null);
          return { side: document.documentElement.scrollWidth > innerWidth + 1, sign: !!sign, shapes: document.querySelectorAll('#landing-page .lp-s').length,
            h1: !!document.querySelector('#landing-page h1') };
        });
        await p.screenshot({ path: path.join(out, tg.name + '-' + scheme + '.png') });
        t(label + ': no script or CSP errors', errs.length === 0, errs.slice(0, 3).join(' | '));
        t(label + ': no sideways scroll', !r.side, 'page is wider than the screen');
        t(label + ': headline and Sign in are there', r.h1 && r.sign, JSON.stringify(r));
        t(label + ': glass shapes built', r.shapes === 41, r.shapes);
      } catch (e) { t(label + ': loads', false, e.message); }
      await ctx.close();
    }
  }
  for (const b of Object.values(launched)) await b.close();
  console.log(bad ? bad + ' FAILED' : 'all passed', '- screenshots in', out); process.exit(bad ? 1 : 0);
})();
