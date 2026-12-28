// Owner Tools → Rules Manager: the buttons load, publish and restore rules through the Worker.
// Run: node scripts/local-test/rules-manager.test.js
const { chromium } = require('playwright'); const { openApp } = require('./app-helper');
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
(async () => {
  const b = await chromium.launch();
  const { p, ctx, errs } = await openApp(b);
  await p.evaluate(() => {
    window.__sent = [];
    window._parentWorker = async (route, body) => { __sent.push({ route, ...body }); return body.action === 'publish' ? { ok: true, status: 200, data: { ok: true } } : { ok: true, status: 200, data: { rules: body.action === 'previous' ? 'OLD' : 'LIVE' } }; };
    window.confirm = () => true; window.devKeyAsk = async () => '0123456789';
    me.number = ADMIN_NUMBER;
    const box = document.createElement('div'); box.id = 'admin-dashboard-body'; document.getElementById('admin-dashboard-body')?.remove(); document.body.appendChild(box);
    renderAdminOwnerToolsTab();
    box.querySelectorAll('details').forEach(d => d.open = true);
  });
  const press = id => p.evaluate(async id => { document.getElementById(id).onclick(); await new Promise(r => setTimeout(r, 200)); return document.getElementById('admin-rules-input').value; }, id);
  ok(await press('admin-rules-load') === 'LIVE', 'Load shows the live rules');
  ok(await press('admin-rules-previous') === 'OLD', 'Load Previous shows the earlier ones');
  await press('admin-rules-push');
  const last = await p.evaluate(() => __sent[__sent.length - 1]);
  ok(last.route === 'admin/rules' && last.action === 'publish' && last.rules === 'OLD' && last.devKey === '0123456789', 'Push sends what is in the box: ' + JSON.stringify(last));
  ok(!errs.length, 'no page errors ' + (errs[0] || ''));
  await ctx.close(); await b.close(); process.exit(failed ? 1 : 0);
})();
