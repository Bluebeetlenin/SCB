// Conditional Settings sections (System Status for admins, Accessibility for older accounts) show only on their own tab.
const { chromium } = require('playwright'); const { openApp } = require('./app-helper');
let bad = 0; const t = (n, ok, d) => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : '  ' + d)); if (!ok) bad++; };
(async () => {
  const b = await chromium.launch(); const { p, ctx, errs } = await openApp(b);
  await p.evaluate(() => { window.hasAnyAdminAccess = () => true; window.myTier = () => 'elderly'; showSettings(); });
  const tabs = await p.evaluate(() => [...document.querySelectorAll('.stab')].map(e => e.getAttribute('data-tab')));
  t('settings has several tabs', tabs.length >= 4, tabs.join());
  for (const tab of tabs) {
    await p.evaluate(tb => switchSettingsTab(tb), tab); await p.waitForTimeout(80);
    const v = await p.evaluate(() => ({ st: getComputedStyle(document.getElementById('scb-status-section')).display !== 'none', ac: getComputedStyle(document.getElementById('scb-accessibility-section')).display !== 'none' }));
    t(tab + ': System Status ' + (tab === 'more' ? 'shows' : 'is hidden'), v.st === (tab === 'more'), JSON.stringify(v));
    t(tab + ': Accessibility ' + (tab === 'looks' ? 'shows' : 'is hidden'), v.ac === (tab === 'looks'), JSON.stringify(v));
  }
  t('no script errors', errs.length === 0, errs[0]);
  await ctx.close(); await b.close(); console.log(bad + ' FAIL'); process.exit(bad ? 1 : 0);
})();
