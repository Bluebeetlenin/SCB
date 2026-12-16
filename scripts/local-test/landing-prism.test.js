// Landing page dark prism: three glass cubes have 6 faces, the pyramid 4, and is 3D, shows in dark, hides in light,
// the clouds keep their sizes, and nothing scrolls sideways on a phone.
const { chromium } = require('playwright'); const fs = require('fs'); const s = require('./serve');
let bad = 0; const t = (n, ok, d) => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : '  ' + d)); if (!ok) bad++; };
(async () => {
  const b = await chromium.launch();
  for (const [name, vp, scheme] of [['desktop dark', { width: 1280, height: 800 }, 'dark'], ['desktop light', { width: 1280, height: 800 }, 'light'], ['phone dark', { width: 390, height: 844 }, 'dark']]) {
    const ctx = await b.newContext({ viewport: vp, colorScheme: scheme }); const p = await ctx.newPage();
    await p.addInitScript(() => { try { localStorage.setItem('scb_storage_consent', '1'); localStorage.setItem('scb_cookie_consent', '1'); } catch (e) {} });
    await s.install(p, { 'firebase-app-compat': fs.readFileSync(__dirname + '/fake-firebase.js', 'utf8'), 'firebase-(database|auth|storage)-compat': '/*stub*/' });
    await p.goto(s.ORIGIN + '/SoCloudyBro.html', { waitUntil: 'load' }); await p.waitForTimeout(1500);
    const r = await p.evaluate(() => { const c = document.querySelector('.lp-cube'), l = document.getElementById('landing-page');
      const big = [...document.querySelectorAll('.lp-clouds svg')].filter(e => e.getBoundingClientRect().width > 400).length;
      return { cubes: document.querySelectorAll('.lp-clouds .lp-cube').length, pyr: document.querySelectorAll('.lp-clouds .lp-pyr i').length, banner: document.querySelector('.lp-banner') ? getComputedStyle(document.querySelector('.lp-banner')).display : 'none', bshapes: document.querySelectorAll('.lp-banner > *').length, decos: document.querySelectorAll('.lp-deco').length, faces: c ? c.children.length : 0, op: c ? getComputedStyle(c).opacity : null, style: c ? getComputedStyle(c).transformStyle : null, big, sw: l.scrollWidth, cw: l.clientWidth }; });
    t(name + ': cube has 6 faces and keeps 3D', r.faces === 6 && r.style === 'preserve-3d' && r.cubes === 3 && r.pyr === 4, JSON.stringify(r));
    t(name + ': cube ' + (scheme === 'dark' ? 'visible' : 'hidden'), scheme === 'dark' ? r.op === '1' : r.op === '0', JSON.stringify(r));
    t(name + ': banner and section shapes ' + (scheme === 'dark' ? 'present' : 'hidden'), r.decos === 3 && r.bshapes === 7 && (scheme === 'dark' ? r.banner === 'block' : r.banner === 'none'), JSON.stringify(r));
    t(name + ': no cloud blown up, no sideways scroll', r.big === 0 && r.sw <= r.cw, JSON.stringify(r));
    await ctx.close();
  }
  await b.close(); process.exit(bad ? 1 : 0);
})();
