// Developer key in the app: shown once with copy and download, asked before destructive actions.
// Run: node scripts/local-test/dev-key.test.js
const { chromium } = require('playwright'); const { openApp } = require('./app-helper');
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
(async () => {
  const b = await chromium.launch();
  const { p, ctx, errs } = await openApp(b);
  const wait = () => p.waitForTimeout(150);
  await p.evaluate(() => {
    window.devKeyAllow = _devKeyAllowReal; window.__sent = []; me.number = ADMIN_NUMBER;
    window._parentWorker = async (route, body) => { __sent.push(body); return body.action === 'create' ? { ok: true, data: { code: '4815162342' } }
      : body.action === 'status' ? { ok: true, data: { has: false } } : body.code === '4815162342' ? { ok: true, data: {} } : { ok: false, status: 403, error: 'Wrong developer key' }; };
    window.__ran = 0; window.confirm = () => { __ran++; return false; };
  });
  const press = name => p.evaluate(n => { const x = [...document.querySelectorAll('#devkey-modal button')].find(b => b.textContent === n); x.click(); }, name);
  await p.evaluate(() => openDevKey()); await press('Create key'); await wait();
  ok(await p.textContent('#devkey-code') === '4815162342', 'the new key is shown');
  const [dl] = await Promise.all([p.waitForEvent('download'), press('Download .txt')]);
  ok(require('fs').readFileSync(await dl.path(), 'utf8').includes('4815162342'), 'and downloads as ' + dl.suggestedFilename());
  await press('Done');
  ok(!(await p.textContent('#devkey-modal')).includes('4815162342'), 'after Done it is gone from the page');
  const attempt = async code => {
    await p.evaluate(() => { window.__done = adminDeleteGroup('grp_x'); }); await wait();
    if (code === null) await p.keyboard.press('Escape'); else { await p.fill('#devkey-input', code); await press('Confirm'); }
    await p.evaluate(() => __done); return p.evaluate(() => __ran);
  };
  ok(await attempt(null) === 0, 'backing out stops the action');
  ok(await attempt('0000000000') === 0, 'a wrong key stops it');
  ok(await attempt('4815162342') === 1, 'the right key lets it through');
  ok(await attempt('4815162342') === 2, 'and it is asked again the next time');
  await p.evaluate(() => { me.number = 1111; me.adminAccess = null; }); await p.evaluate(() => adminDeleteGroup('grp_x'));
  ok(await p.evaluate(() => !document.getElementById('devkey-modal').classList.contains('visible')), 'someone with no admin access is never asked');
  ok(!errs.length, 'no page errors ' + (errs[0] || ''));
  await ctx.close(); await b.close(); process.exit(failed ? 1 : 0);
})();
