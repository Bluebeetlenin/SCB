// The bot check and the call library are only fetched when they are needed (front page speed).
// Run: node scripts/local-test/lazy-load.test.js
const { chromium } = require('playwright'); const s = require('./serve'); const fs = require('fs');
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  const seen = []; p.on('request', r => seen.push(r.url())); const errs = []; p.on('pageerror', e => errs.push(e.message));
  const count = re => seen.filter(u => re.test(u)).length;
  await s.install(p, {
    'firebase-app-compat': fs.readFileSync(__dirname + '/fake-firebase.js', 'utf8'), 'firebase-(database|auth|storage)-compat': '/*stub*/',
    'challenges\\.cloudflare\\.com': '/*stub*/'
  });
  // Registered last, so it answers for the library: the first try fails, the second works.
  let tries = 0;
  await p.route(/livekit-client/, r => (++tries === 1 ? r.abort() : r.fulfill({ status: 200, contentType: 'application/javascript', headers: { 'access-control-allow-origin': '*' }, body: 'window.LivekitClient={};' })));
  await p.goto(s.ORIGIN + '/SoCloudyBro.html', { waitUntil: 'load' }); await p.waitForTimeout(2000);
  ok(count(/challenges\.cloudflare\.com/) === 0, 'the front page does not fetch the bot check');
  ok(count(/livekit-client/) === 0, 'the front page does not fetch the call library');
  await p.evaluate(() => document.getElementById('lp-getstarted-btn').click()); await p.waitForTimeout(800);
  ok(count(/turnstile\/v0\/api\.js/) === 1, 'opening sign-up fetches the bot check, once');
  await p.evaluate(() => { switchAuthTab('login'); switchAuthTab('signup'); }); await p.waitForTimeout(500);
  ok(count(/turnstile\/v0\/api\.js/) === 1, 'switching tabs does not fetch it again');
  ok(await p.evaluate(() => livekitConfigured()), 'calls count as set up before the library is there');
  // The test server swaps the library's bytes, so its integrity hash cannot match here.
  await p.evaluate(() => { const make = document.createElement.bind(document); document.createElement = t => { const el = make(t); if (t === 'script') Object.defineProperty(el, 'integrity', { set() {} }); return el; }; });
  ok(await p.evaluate(() => loadLiveKitSdk()) === false, 'a failed library load is reported');
  ok(await p.evaluate(() => loadLiveKitSdk()) === true, 'and it can be tried again');
  ok(errs.length === 0, 'no uncaught errors' + (errs[0] ? ': ' + errs[0] : ''));
  // A blocked bot check (ad blocker, no network) must not be asked for over and over.
  const q = await b.newPage({ viewport: { width: 390, height: 844 } }); let asks = 0;
  await s.install(q, { 'firebase-app-compat': fs.readFileSync(__dirname + '/fake-firebase.js', 'utf8'), 'firebase-(database|auth|storage)-compat': '/*stub*/' });
  await q.route(/challenges\.cloudflare\.com/, r => { asks++; r.abort(); });
  await q.goto(s.ORIGIN + '/SoCloudyBro.html', { waitUntil: 'load' }); await q.waitForTimeout(1500);
  await q.evaluate(() => document.getElementById('lp-getstarted-btn').click()); await q.waitForTimeout(2000);
  ok(asks === 1, 'a blocked bot check is asked for once, not in a loop (' + asks + ')');
  await q.evaluate(() => switchAuthTab('login')); await q.waitForTimeout(300);
  await q.evaluate(() => switchAuthTab('signup')); await q.waitForTimeout(1000);
  ok(asks === 2, 'coming back to sign-up tries again (' + asks + ')');
  await q.evaluate(() => submitSetup()); await q.waitForTimeout(1000);
  ok(asks === 3, 'pressing Create account tries again (' + asks + ')');
  await b.close(); console.log(failed ? '\n' + failed + ' FAILED' : '\nall passed'); process.exit(failed ? 1 : 0);
})();
