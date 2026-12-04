// Page loads against the fake backend, every key global exists, no errors,
// and no CSP/console errors. Run: node scripts/local-test/smoke.test.js
const { chromium } = require('playwright'); const s = require('./serve'); const fs = require('fs');
const REQUIRED = ['renderSidebar', 'openChat', 'sendMsg', 'showToast', '_saveDraft', '_loadDraft', 'openModal', 'closeModal', 'knownContacts', 'unreadMessagesIn', 'openUserProfile', 'showUserHoverCard', 'renderAdminErrorsTab'];
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
(async () => {
  const b = await chromium.launch();
  for (const [label, vp] of [['desktop', { width: 1280, height: 800 }], ['mobile', { width: 390, height: 844 }]]) {
    const p = await b.newPage({ viewport: vp }); const errs = [], cons = [];
    p.on('pageerror', e => errs.push(e.message));
    p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|net::ERR/.test(m.text())) cons.push(m.text()); });
    await s.install(p, { 'firebase-app-compat': fs.readFileSync(__dirname + '/fake-firebase.js', 'utf8'), 'firebase-(database|auth|storage)-compat': '/*stub*/' });
    await p.goto(s.ORIGIN + '/SoCloudyBro.html', { waitUntil: 'load' }); await p.waitForTimeout(2500);
    console.log(label);
    ok(errs.length === 0, 'no uncaught JS errors' + (errs.length ? ': ' + errs[0] : ''));
    ok(cons.length === 0, 'no console errors' + (cons.length ? ': ' + cons[0].slice(0, 120) : ''));
    const missing = await p.evaluate(n => n.filter(x => { try { return typeof (0, eval)(x) !== 'function'; } catch (e) { return true; } }), REQUIRED);
    ok(missing.length === 0, 'required globals exist' + (missing.length ? ': ' + missing.join(', ') : ''));
    const over = await p.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2);
    ok(!over, 'no horizontal overflow on the first screen');
    await p.close();
  }
  console.log(failed ? `\n${failed} FAILED` : '\nall passed'); await b.close(); process.exit(failed ? 1 : 0);
})();
