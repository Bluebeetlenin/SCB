// Full or blocked browser storage must not break a screen, and the person is told.
const fs = require('fs'), path = require('path'); const { chromium } = require('playwright'); const { openApp } = require('./app-helper');
let failed = 0; const ok = (c, m, d) => { console.log((c ? '  PASS ' : '  FAIL ') + m + (c || !d ? '' : '  ' + d)); if (!c) failed++; };
(async () => {
  const b = await chromium.launch(); const { p, errs } = await openApp(b);
  await p.evaluate(() => { window.__told = []; const t = window.showToast; window.showToast = (a, c) => { __told.push(a + ' ' + c); return t(a, c); }; Storage.prototype.setItem = () => { throw new DOMException('full', 'QuotaExceededError'); }; });
  for (const code of ["setTheme('light')", 'showSettings()', 'hideAll()', "openChat(convoByKey('grp_one'))", 'saveStorage()', "setTheme('dark')"]) {
    const why = await p.evaluate(c => { try { eval(c); return ''; } catch (e) { return e.message; } }, code);
    ok(!why, code + ' works with storage full', why);
  }
  ok((await p.evaluate(() => __told.filter(t => /can't be saved/.test(t)).length)) === 1, 'the person is told once');
  ok(!errs.length, 'no script errors', errs[0]);
  await b.close(); console.log(failed ? failed + ' FAILED' : 'all passed'); process.exit(failed ? 1 : 0);
})();
