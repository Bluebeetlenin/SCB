// Landing page buttons open the right tab, and Turnstile errors are handled (from v0 branch v0/turnstile-error-callback).
// Run: node scripts/local-test/landing-auth-tab.test.js
const { chromium } = require('playwright'); const s = require('./serve'); const fs = require('fs');
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
(async () => {
  const b = await chromium.launch();
  const html = fs.readFileSync(__dirname + '/../../SoCloudyBro.html', 'utf8');
  ok(/id="scb-turnstile"[^>]*data-error-callback="onTurnstileError"/.test(html), 'the Turnstile box names an error callback');
  for (const [btn, tab] of [['lp-signin-btn', 'login'], ['lp-getstarted-btn', 'signup'], ['lp-join-btn', 'signup']]) {
    const p = await b.newPage({ viewport: { width: 1280, height: 800 } }); const errs = [];
    p.on('pageerror', e => errs.push(e.message));
    await s.install(p, { 'firebase-app-compat': fs.readFileSync(__dirname + '/fake-firebase.js', 'utf8'), 'firebase-(database|auth|storage)-compat': '/*stub*/' });
    await p.goto(s.ORIGIN + '/SoCloudyBro.html', { waitUntil: 'load' }); await p.waitForTimeout(2000);
    const has = await p.evaluate(id => !!document.getElementById(id) && document.getElementById('landing-page') && getComputedStyle(document.getElementById('landing-page')).display !== 'none', btn);
    if (!has) { console.log('  SKIP ' + btn + ' (landing page not shown in this setup)'); await p.close(); continue; }
    await p.evaluate(id => document.getElementById(id).click(), btn); await p.waitForTimeout(400);
    const active = await p.evaluate(() => ({ login: document.getElementById('tab-login').classList.contains('active'), signup: document.getElementById('tab-signup').classList.contains('active') }));
    ok(active[tab] && !active[tab === 'login' ? 'signup' : 'login'], btn + ' opens the ' + tab + ' tab');
    ok(errs.length === 0, 'no uncaught errors' + (errs[0] ? ': ' + errs[0] : ''));
    await p.close();
  }
  const p = await b.newPage();
  await s.install(p, { 'firebase-app-compat': fs.readFileSync(__dirname + '/fake-firebase.js', 'utf8'), 'firebase-(database|auth|storage)-compat': '/*stub*/' });
  await p.goto(s.ORIGIN + '/SoCloudyBro.html', { waitUntil: 'load' }); await p.waitForTimeout(1500);
  const r = await p.evaluate(() => { onTurnstileSuccess('tok'); const a = _turnstileToken; const ret = onTurnstileError('110200'); return { a, after: _turnstileToken, ret }; });
  ok(r.a === 'tok' && r.after === null && r.ret === true, 'a Turnstile error clears the token and is handled');
  await b.close(); console.log(failed ? '\n' + failed + ' FAILED' : '\nall passed'); process.exit(failed ? 1 : 0);
})();
