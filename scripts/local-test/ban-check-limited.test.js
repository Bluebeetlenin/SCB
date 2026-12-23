// A ban check refused for asking too often is "try later": not "not banned", and not a saved ban.
// Run: node scripts/local-test/ban-check-limited.test.js
const { chromium } = require('playwright'); const { openApp } = require('./app-helper');
let failed = 0; const ok = (c, m) => { console.log((c ? '  PASS ' : '  FAIL ') + m); if (!c) failed++; };
(async () => {
  const b = await chromium.launch(); const { p, errs } = await openApp(b);
  const run = status => p.evaluate(async status => {
    localStorage.removeItem('cc_age_blocked');
    const real = window.fetch;
    window.fetch = async (u, i) => String(u).includes('blacklist-check') ? new Response(JSON.stringify(status === 200 ? { blocked: false } : {}), { status }) : real(u, i);
    try { return { answer: await isDeviceOrIPBlacklisted('a@x.com'), saved: localStorage.getItem('cc_age_blocked') }; }
    finally { window.fetch = real; }
  }, status);
  const limited = await run(429);
  ok(limited.answer === 'limited', 'a 429 stops this attempt');
  ok(limited.saved === null, 'and is not remembered as a ban');
  ok((await run(200)).answer === false, 'a normal "not blocked" answer still passes');
  ok(!errs.length, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close(); console.log(failed ? failed + ' failed' : 'all passed'); process.exit(failed ? 1 : 0);
})();
