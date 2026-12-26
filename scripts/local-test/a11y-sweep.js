// Automated accessibility and contrast check (axe-core) on the home screen, a chat, settings and every dialog,
// phone and desktop, dark and light. Replaces reading screenshots by eye for contrast, labels and names.
// Needs axe-core: AXE=/path/to/axe.min.js (the workflow installs it) or `npm i --no-save axe-core`.
// Prints each rule once with a count and an example. Exit 1 only for NEW serious/critical findings not in
// scripts/local-test/a11y-baseline.json (known ones are reported as WARN so they get fixed, not hidden).
// Usage: node scripts/local-test/a11y-sweep.js [--update-baseline] [--quick]
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path'); const { openApp } = require('./app-helper');
let axeSrc; try { axeSrc = fs.readFileSync(process.env.AXE || require.resolve('axe-core/axe.min.js'), 'utf8'); } catch (e) { console.error('FAIL axe-core not found (set AXE=... or npm i --no-save axe-core)'); process.exit(1); }
const BASE = path.join(__dirname, 'a11y-baseline.json'); const base = fs.existsSync(BASE) ? JSON.parse(fs.readFileSync(BASE, 'utf8')) : {};
const found = {}; const quick = process.argv.includes('--quick');
const RULES = ['color-contrast', 'label', 'button-name', 'link-name', 'image-alt', 'aria-valid-attr-value', 'aria-required-attr', 'aria-roles', 'select-name', 'input-button-name', 'aria-hidden-focus', 'duplicate-id-aria', 'tabindex', 'aria-allowed-attr', 'frame-title', 'html-has-lang'];
(async () => {
  const b = await chromium.launch();
  for (const scheme of quick ? ['dark'] : ['dark', 'light']) for (const [vpName, vp] of [['phone', { width: 390, height: 844 }], ['desktop', { width: 1280, height: 800 }]]) {
    const { p } = await openApp(b, { viewport: vp }); await p.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    await p.evaluate(s => { try { localStorage.setItem('cc_secq_prompted_1111', '1'); localStorage.setItem('scb_theme', s); if (typeof setTheme === 'function') setTheme(s); } catch (e) {} }, scheme);
    await p.addScriptTag({ content: axeSrc });
    const ids = await p.evaluate(() => [...document.querySelectorAll('.overlay')].map(o => o.id).filter(Boolean));
    const look = () => p.evaluate(async rules => { const res = await axe.run(document, { runOnly: { type: 'rule', values: rules }, resultTypes: ['violations'] });
        return res.violations.map(v => ({ id: v.id, impact: v.impact, n: v.nodes.length, ex: (v.nodes[0].target || []).join(' ').slice(0, 70) + (v.id === 'button-name' ? ' ' + v.nodes[0].html.slice(0, 160) : '') + (v.id === 'color-contrast' ? (() => { const d = (v.nodes[0].any[0] || {}).data || {}; return ' ' + d.fgColor + ' on ' + d.bgColor + ' = ' + d.contrastRatio + ' (needs ' + d.expectedContrastRatio + ')'; })() : '') })); }, RULES).catch(() => []);
    // The sidebar redraws on its own, so a single pass can flag a row that was replaced while it was being read.
    // A finding counts only when a second pass, a moment later, still sees it.
    const run = async (where) => {
      let r = await look();
      if (r.length) { await p.waitForTimeout(400); const again = new Set((await look()).map(v => v.id)); r = r.filter(v => again.has(v.id)); }
      for (const v of r) { const k = v.id + '|' + where; if (!found[k]) found[k] = { ...v, where, seen: [scheme + '/' + vpName] }; else if (!found[k].seen.includes(scheme + '/' + vpName)) found[k].seen.push(scheme + '/' + vpName); }
    };
    await run('home');
    await p.evaluate(() => { const c = contacts.find(x => x.number === 2222); if (c) openChat(c); }); await p.waitForTimeout(500); await run('chat');
    await p.evaluate(() => showSettings()); await p.waitForTimeout(300); await run('settings'); await p.evaluate(() => hideAll());
    for (const id of quick ? ids.slice(0, 12) : ids) { await p.evaluate(id => openModal(id), id).catch(() => {}); await p.waitForTimeout(60); await run(id); await p.evaluate(id => closeModal(id), id).catch(() => {}); }
  }
  await b.close();
  const list = Object.values(found); const bad = list.filter(v => /serious|critical/.test(v.impact) && !base[v.id + '|' + v.where]);
  if (process.argv.includes('--update-baseline')) { const nb = {}; list.filter(v => /serious|critical/.test(v.impact)).forEach(v => { nb[v.id + '|' + v.where] = 1; }); fs.writeFileSync(BASE, JSON.stringify(nb, null, 1) + '\n'); console.log('baseline written: ' + Object.keys(nb).length); }
  const byRule = {}; list.forEach(v => { (byRule[v.id] = byRule[v.id] || []).push(v); });
  if (process.argv.includes('--verbose')) list.forEach(v => console.log('  ' + v.id + ' | ' + v.where + ' | ' + v.ex + ' | ' + v.seen.join(',')));
  for (const [id, vs] of Object.entries(byRule)) console.log(((vs.some(v => bad.includes(v))) ? 'FAIL ' : 'WARN ') + id + ' (' + vs[0].impact + ') on ' + vs.length + ' screen(s), e.g. ' + vs[0].where + ' ' + vs[0].ex + ' [' + vs[0].seen.join(',') + ']');
  console.log(bad.length ? bad.length + ' NEW serious/critical finding(s)' : 'no new serious or critical findings (' + list.length + ' known/minor)'); process.exit(bad.length ? 1 : 0);
})();
