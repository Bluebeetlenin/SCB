// Every language x phone/desktop x every dialog and main screen: no sideways scroll, right direction (ar, ur, arz are
// right-to-left), and no text cut off inside its box. Findings are printed per language; exit 1 on a FAIL.
// Usage: node scripts/local-test/lang-sweep.js [--langs=de,ru] [--quick]
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path'); const { openApp } = require('./app-helper');
const arg = n => (process.argv.find(a => a.startsWith('--' + n + '=')) || '').split('=')[1];
const all = ['en', ...fs.readdirSync(path.join(__dirname, '..', '..', 'i18n')).filter(f => /^[a-z]+\.json$/.test(f) && f !== '_source.json').map(f => f.replace('.json', ''))];
const langs = arg('langs') ? arg('langs').split(',') : (process.argv.includes('--quick') ? ['en', 'ar', 'de', 'ru', 'zh', 'hi'] : all);
const RTL = new Set(['ar', 'ur', 'arz']);
// Cut-off text: a leaf element whose content is wider/taller than its box and whose style hides the rest.
const probe = () => {
  const vis = el => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none'; };
  const out = [];
  for (const el of document.querySelectorAll('.overlay.visible *, #shell button, #shell label, #shell .btn, #shell h1, #shell h2, #shell h3')) {
    if (!vis(el) || el.closest('[aria-hidden="true"]') || el.closest('.scb-u-hidden')) continue;
    if (el.children.length > 0 && !el.matches('button,.btn,label')) continue;
    const txt = (el.textContent || '').trim(); if (!txt) continue;
    const cs = getComputedStyle(el);
    if (!/(hidden|clip)/.test(cs.overflowX + cs.overflowY) && cs.textOverflow !== 'ellipsis') continue;
    if (cs.textOverflow === 'ellipsis') continue;          // designed truncation
    if (el.scrollWidth > el.clientWidth + 2 && el.clientWidth > 0) out.push((el.id ? '#' + el.id : el.tagName.toLowerCase() + '.' + String(el.className).split(' ')[0]) + ' "' + txt.slice(0, 24) + '"');
  }
  return out.slice(0, 5);
};
(async () => {
  const b = await chromium.launch(); const problems = {}; let fails = 0;
  const add = (lang, vpName, kind, what, hard) => { (problems[lang] = problems[lang] || []).push((hard ? 'FAIL ' : 'WARN ') + vpName + ' ' + kind + ': ' + what); if (hard) fails++; };
  for (const [vpName, vp] of [['phone', { width: 390, height: 844 }], ['desktop', { width: 1280, height: 800 }]]) {
    const { p, errs } = await openApp(b, { viewport: vp });
    await p.evaluate(() => { try { localStorage.setItem('cc_secq_prompted_1111', '1'); } catch (e) {} });
    const ids = await p.evaluate(() => [...document.querySelectorAll('.overlay')].map(o => o.id).filter(Boolean));
    for (const lang of langs) {
      await p.evaluate(c => setLanguage(c), lang).catch(e => add(lang, vpName, 'setLanguage', e.message, true)); await p.waitForTimeout(500);
      const dir = await p.evaluate(() => document.documentElement.dir || getComputedStyle(document.body).direction);
      if ((RTL.has(lang)) !== (dir === 'rtl')) add(lang, vpName, 'direction', 'expected ' + (RTL.has(lang) ? 'rtl' : 'ltr') + ' got ' + dir, true);
      const screens = [['home', () => { try { hideAll(); } catch (e) {} }], ['settings', () => showSettings()]];
      for (const [nm, fn] of screens) {
        await p.evaluate(fn).catch(() => {}); await p.waitForTimeout(200);
        const r = await p.evaluate(() => ({ side: document.documentElement.scrollWidth > innerWidth + 1, cut: null }));
        if (r.side) add(lang, vpName, nm, 'page scrolls sideways', true);
        const cut = await p.evaluate(probe); if (cut.length) add(lang, vpName, nm, 'text cut off: ' + cut.join('; '), false);
      }
      for (const id of ids) {
        const r = await p.evaluate(async ([id, probeSrc]) => {
          try { openModal(id); } catch (e) { return { err: e.message }; }
          await new Promise(r => setTimeout(r, 40));
          const side = document.documentElement.scrollWidth > innerWidth + 1; const cut = (new Function('return (' + probeSrc + ')')())();
          const box = document.getElementById(id).querySelector('.modal'); let off = false;
          if (box) { const q = box.getBoundingClientRect(); off = q.left < -1 || q.right > innerWidth + 1; }
          closeModal(id); return { side, cut, off };
        }, [id, probe.toString()]);
        if (r.err) continue;
        if (r.side) add(lang, vpName, id, 'page scrolls sideways', true);
        if (r.off) add(lang, vpName, id, 'dialog sticks out of the screen', true);
        if (r.cut && r.cut.length) add(lang, vpName, id, 'text cut off: ' + r.cut.join('; '), false);
      }
      await p.evaluate(() => { try { hideAll(); } catch (e) {} });
    }
    if (errs.length) add('all', vpName, 'errors', errs.slice(0, 2).join(' | '), true);
  }
  await b.close();
  for (const l of langs) { const ps = problems[l] || []; console.log((ps.some(x => x.startsWith('FAIL')) ? 'FAIL ' : ps.length ? 'WARN ' : 'PASS ') + l + (ps.length ? '  (' + ps.length + ')' : '')); ps.slice(0, 6).forEach(x => console.log('     ' + x)); }
  if (problems.all) problems.all.forEach(x => console.log(x));
  console.log(fails ? fails + ' FAILED' : 'no hard failures'); process.exit(fails ? 1 : 0);
})();
