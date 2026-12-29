// Visual regression without stored images: render the same screens from two checkouts and compare.
//   git worktree add /tmp/base origin/scb/main
//   node scripts/local-test/visual-diff.js /tmp/base . <outDir> [--quick] [--max=0.5]
// Screens: home, a chat, a group, settings and a set of dialogs; phone + desktop; dark + light.
// Prints one line per screen: PASS (same), CHANGED (x% of pixels differ, diff image saved) or NEW/GONE.
// Informational: a CHANGED line is a prompt to look at <outDir>/diff-*.png, not a failure. Exit 1 only on crash or a missing screen.
const { chromium } = require('playwright'); const fs = require('fs'), path = require('path');
const args = process.argv.slice(2).filter(a => !a.startsWith('--')); const flag = n => (process.argv.find(a => a.startsWith('--' + n + '=')) || '').split('=')[1];
const [BASE, HEAD, OUT] = args; if (!BASE || !HEAD || !OUT) { console.error('usage: visual-diff.js <baseRoot> <headRoot> <outDir> [--quick] [--max=0.5]'); process.exit(2); }
const quick = process.argv.includes('--quick'), MAX = Number(flag('max') || 0.5);
fs.mkdirSync(OUT, { recursive: true });
const DIALOGS = ['profile-modal', 'privacy-modal', 'tos-modal', 'secq-setup-modal', 'devices-modal', 'new-group-modal', 'about-modal', 'help-modal'];
async function capture(root, dir) {
  process.env.SCB_ROOT = path.resolve(root); delete require.cache[require.resolve('./serve')]; delete require.cache[require.resolve('./app-helper')];
  const { openApp } = require('./app-helper'); const b = await chromium.launch(); const shots = [];
  for (const scheme of quick ? ['dark'] : ['dark', 'light']) for (const [vn, vp] of [['phone', { width: 390, height: 844 }], ['desktop', { width: 1280, height: 800 }]]) {
    const { p } = await openApp(b, { viewport: vp }); await p.emulateMedia({ colorScheme: scheme, reducedMotion: 'reduce' });
    await p.addStyleTag({ content: '*{animation:none!important;transition:none!important;caret-color:transparent!important}' });
    await p.evaluate(s => { try { localStorage.setItem('cc_secq_prompted_1111', '1'); localStorage.setItem('scb_theme', s); if (typeof setTheme === 'function') setTheme(s); } catch (e) {} }, scheme);
    const snap = async name => { await p.waitForTimeout(250); const f = `${scheme}-${vn}-${name}.png`; await p.screenshot({ path: path.join(dir, f) }); shots.push(f); };
    await snap('home');
    await p.evaluate(() => { const c = contacts.find(x => x.number === 2222); if (c) openChat(c); }); await p.waitForTimeout(600); await snap('chat');
    await p.evaluate(() => { try { const g = convoByKey('grp_one'); if (g) openChat(g); } catch (e) {} }); await p.waitForTimeout(600); await snap('group');
    await p.evaluate(() => showSettings()); await p.waitForTimeout(300); await snap('settings'); await p.evaluate(() => hideAll());
    for (const id of quick ? DIALOGS.slice(0, 4) : DIALOGS) { const ok = await p.evaluate(id => { if (!document.getElementById(id)) return false; openModal(id); return true; }, id); if (!ok) continue; await snap(id); await p.evaluate(id => closeModal(id), id); }
    await p.context().close();
  }
  await b.close(); return shots;
}
async function compare(a, b, out) {
  const br = await chromium.launch(); const p = await br.newPage();
  const r = await p.evaluate(async ([A, B]) => {
    const load = s => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = 'data:image/png;base64,' + s; });
    const [ia, ib] = await Promise.all([load(A), load(B)]); const w = Math.max(ia.width, ib.width), h = Math.max(ia.height, ib.height);
    const get = i => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.drawImage(i, 0, 0); return x.getImageData(0, 0, w, h); };
    const da = get(ia), db = get(ib), o = new ImageData(w, h); let n = 0;
    for (let k = 0; k < da.data.length; k += 4) { const d = Math.abs(da.data[k] - db.data[k]) + Math.abs(da.data[k + 1] - db.data[k + 1]) + Math.abs(da.data[k + 2] - db.data[k + 2]);
      if (d > 12) { n++; o.data[k] = 255; o.data[k + 1] = 0; o.data[k + 2] = 80; o.data[k + 3] = 255; } else { o.data[k] = da.data[k] >> 1; o.data[k + 1] = da.data[k + 1] >> 1; o.data[k + 2] = da.data[k + 2] >> 1; o.data[k + 3] = 255; } }
    const c = document.createElement('canvas'); c.width = w; c.height = h; c.getContext('2d').putImageData(o, 0, 0);
    return { pct: n * 100 / (w * h), png: c.toDataURL('image/png').split(',')[1], sizeChanged: ia.width !== ib.width || ia.height !== ib.height };
  }, [fs.readFileSync(a).toString('base64'), fs.readFileSync(b).toString('base64')]);
  await br.close(); if (r.pct > 0) fs.writeFileSync(out, Buffer.from(r.png, 'base64')); return r;
}
(async () => {
  const dA = path.join(OUT, 'base'), dB = path.join(OUT, 'head'); fs.mkdirSync(dA, { recursive: true }); fs.mkdirSync(dB, { recursive: true });
  const sa = await capture(BASE, dA), sb = await capture(HEAD, dB); let changed = 0, missing = 0;
  for (const f of new Set([...sa, ...sb])) {
    if (!sa.includes(f)) { console.log('NEW     ' + f); continue; } if (!sb.includes(f)) { console.log('GONE    ' + f); missing++; continue; }
    const r = await compare(path.join(dA, f), path.join(dB, f), path.join(OUT, 'diff-' + f));
    if (r.pct > MAX || r.sizeChanged) { console.log(`CHANGED ${f}  ${r.pct.toFixed(2)}% of pixels${r.sizeChanged ? ' (size changed)' : ''}`); changed++; } else console.log(`PASS    ${f}  ${r.pct.toFixed(2)}%`);
  }
  console.log(`\n${sb.length} screens compared: ${changed} changed above ${MAX}%, ${missing} gone. Diff images in ${OUT}`); process.exit(missing ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
