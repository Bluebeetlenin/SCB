// Opening Cloudy must move the sidebar highlight to Cloudy (it used to stay on the previous chat).
const { chromium } = require('playwright'); const { openApp } = require('./app-helper');
let bad = 0; const t = (n, ok, d) => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (ok ? '' : '  ' + d)); if (!ok) bad++; };
(async () => {
  const b = await chromium.launch(); const { p, ctx, errs } = await openApp(b);
  const active = () => p.evaluate(() => [...document.querySelectorAll('#sidebar-list .sb-item.active, .sb-item.active')].map(e => (e.querySelector('.sb-item-name') || e).textContent.trim()));
  await p.evaluate(() => { const c = contacts.find(x => String(x.number) === '2222'); openChat(c); }); await p.waitForTimeout(500);
  const a1 = await active(); t('opening Bob highlights Bob only', a1.length === 1 && /Bob/.test(a1[0]), JSON.stringify(a1));
  await p.evaluate(() => openChat(CLOUDY_CONTACT)); await p.waitForTimeout(500);
  const a2 = await active(); t('opening Cloudy highlights Cloudy only', a2.length === 1 && /Cloudy/.test(a2[0]), JSON.stringify(a2));
  t('no script errors', errs.length === 0, errs[0]);
  await ctx.close(); await b.close(); console.log(bad + ' FAIL'); process.exit(bad ? 1 : 0);
})();
